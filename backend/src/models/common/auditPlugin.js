import { getRequestContext } from '../../middlewares/requestContext.js';
import logger from '../../utils/logger.js';

// Audit Trail recorder, added to every model (models/common/
// registerAuditPlugin.js). For each write made while serving a signed-in
// user's request - and only while the vendor has the Audit Trail on - it
// reads the records before, and after, and hands both to auditTrailService,
// which keeps each changed field's old and new value:
//   save / create / insertMany        -> created or changed records
//   updateOne / updateMany / findOneAndUpdate / replaceOne / bulkWrite
//   deleteOne / deleteMany / findOneAndDelete (and doc.deleteOne())
// Seeds, migrations and other work outside a request record nothing.
//
// A problem here never fails the user's write: it is logged and skipped.

// Not worth recording: the log itself, technical bookkeeping, sessions, and
// what only the platform changes.
const SKIPPED_MODELS = new Set([
    'AuditLog', 'ErrorLog', 'RefreshToken', 'BillNumberCounter', 'OrderNumberCounter', 'PrecedenceLock',
    'ModuleMaster', 'WebsiteMaster', 'Vendor', 'StorageAsset'
]);
// At most this many records are compared for one "many" write.
const MANY_MAX = 100;
const MANY_OPS = new Set(['updateMany', 'deleteMany']);
const UPDATE_OPS = ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne'];
const DELETE_OPS = ['deleteOne', 'deleteMany', 'findOneAndDelete'];
const STATE = Symbol('auditState');
const BULK_STATES = Symbol('auditBulkStates');

let servicePromise = null;
// Loaded on first use: the service needs the models this plugin is added to.
const loadService = () => {
    try {
        if (!servicePromise) servicePromise = import('../../services/auditTrailService.js').then((module) => module.default);
        return servicePromise;
    } catch (err) {
        throw err;
    }
};

const settle = (promise) => promise.then((value) => ({ value }), (error) => ({ error }));

const warn = (where, modelName, error) => {
    try {
        logger.logWarning(`auditPlugin: ${where} - change not recorded`, { error, model: modelName });
    } catch (err) {
        throw err;
    }
};

/** The request's audit context for this model, or null (record nothing). */
const contextFor = async (modelName) => {
    try {
        if (!modelName || SKIPPED_MODELS.has(modelName)) return null;
        if (!getRequestContext()?.req?.user) return null;
        const service = await loadService();
        return service.currentAuditContext();
    } catch (err) {
        throw err;
    }
};

const plainOf = (doc) => {
    try {
        return doc && typeof doc.toObject === 'function' ? doc.toObject({ depopulate: true, virtuals: false }) : doc;
    } catch (err) {
        throw err;
    }
};

const record = async (ctx, modelName, pairs) => {
    try {
        const service = await loadService();
        service.recordChanges(ctx, modelName, pairs);
    } catch (err) {
        throw err;
    }
};

// Runs one hook's work; a failure is only logged.
const guarded = async (where, modelName, work) => {
    try {
        const outcome = await settle(work());
        if (outcome.error) warn(where, modelName, outcome.error);
    } catch (err) {
        throw err;
    }
};

// --- Query writes ------------------------------------------------------------

async function beforeQueryWrite() {
    try {
        const query = this;
        const modelName = query.model?.modelName;
        await guarded(`before ${query.op}`, modelName, async () => {
            try {
                const ctx = await contextFor(modelName);
                if (!ctx) return;
                const sort = query.getOptions()?.sort || null;
                const before = await query.model.find(query.getFilter()).sort(sort).limit(MANY_OPS.has(query.op) ? MANY_MAX : 1).lean();
                if (before.length) query[STATE] = { ctx, before };
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
}

async function afterQueryUpdate() {
    try {
        const query = this;
        const state = query[STATE];
        if (!state) return;
        query[STATE] = null;
        const modelName = query.model.modelName;
        await guarded(`after ${query.op}`, modelName, async () => {
            try {
                const ids = state.before.map((doc) => doc._id);
                const after = await query.model.find({ _id: { $in: ids } }).lean();
                const byId = new Map(after.map((doc) => [String(doc._id), doc]));
                await record(state.ctx, modelName, state.before.map((before) => ({ before, after: byId.get(String(before._id)) || null })));
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
}

async function afterQueryDelete() {
    try {
        const query = this;
        const state = query[STATE];
        if (!state) return;
        query[STATE] = null;
        const modelName = query.model.modelName;
        await guarded(`after ${query.op}`, modelName, () => record(state.ctx, modelName, state.before.map((before) => ({ before, after: null }))));
    } catch (err) {
        throw err;
    }
}

// --- Document writes ---------------------------------------------------------

async function beforeSave() {
    try {
        const doc = this;
        if (doc.$isSubdocument) return;
        const modelName = doc.constructor?.modelName;
        await guarded('before save', modelName, async () => {
            try {
                const ctx = await contextFor(modelName);
                if (!ctx) return;
                if (doc.isNew) {
                    doc.$locals[STATE] = { ctx, isNew: true, before: null };
                    return;
                }
                if (!doc.isModified()) return;
                const before = await doc.constructor.findById(doc._id).lean();
                doc.$locals[STATE] = { ctx, isNew: false, before };
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
}

async function afterSave(doc) {
    try {
        const state = doc?.$locals?.[STATE];
        if (!state) return;
        delete doc.$locals[STATE];
        const modelName = doc.constructor.modelName;
        await guarded('after save', modelName, () => record(state.ctx, modelName, [{ before: state.before, after: plainOf(doc) }]));
    } catch (err) {
        throw err;
    }
}

async function beforeDocDelete() {
    try {
        const doc = this;
        if (doc.$isSubdocument) return;
        const modelName = doc.constructor?.modelName;
        await guarded('before delete', modelName, async () => {
            try {
                const ctx = await contextFor(modelName);
                if (ctx) doc.$locals[STATE] = { ctx, before: plainOf(doc) };
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
}

async function afterDocDelete(doc) {
    try {
        const state = doc?.$locals?.[STATE];
        if (!state) return;
        delete doc.$locals[STATE];
        const modelName = doc.constructor.modelName;
        await guarded('after delete', modelName, () => record(state.ctx, modelName, [{ before: state.before, after: null }]));
    } catch (err) {
        throw err;
    }
}

async function afterInsertMany(docs) {
    try {
        const Model = this;
        const modelName = Model.modelName;
        await guarded('after insertMany', modelName, async () => {
            try {
                const ctx = await contextFor(modelName);
                if (!ctx || !Array.isArray(docs)) return;
                await record(ctx, modelName, docs.slice(0, MANY_MAX).map((doc) => ({ before: null, after: plainOf(doc) })));
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
}

// --- bulkWrite -----------------------------------------------------------------
// The post hook only gets the result, so what was read before waits on the
// request (per model, first in first out) until it runs.

const BULK_OP_KINDS = ['updateOne', 'updateMany', 'replaceOne', 'deleteOne', 'deleteMany'];

const idsOfOps = (ops) => {
    try {
        const ids = [];
        (ops || []).forEach((op) => {
            const kind = BULK_OP_KINDS.find((key) => op?.[key]);
            const id = kind ? op[kind].filter?._id : null;
            if (!id) return;
            if (id.$in && Array.isArray(id.$in)) ids.push(...id.$in);
            else if (typeof id !== 'object' || id._bsontype) ids.push(id);
        });
        return ids.slice(0, MANY_MAX);
    } catch (err) {
        throw err;
    }
};

const bulkQueue = (modelName) => {
    try {
        const store = getRequestContext();
        if (!store) return null;
        if (!store[BULK_STATES]) store[BULK_STATES] = new Map();
        if (!store[BULK_STATES].has(modelName)) store[BULK_STATES].set(modelName, []);
        return store[BULK_STATES].get(modelName);
    } catch (err) {
        throw err;
    }
};

async function beforeBulkWrite(ops) {
    try {
        const Model = this;
        const modelName = Model.modelName;
        await guarded('before bulkWrite', modelName, async () => {
            try {
                const ctx = await contextFor(modelName);
                const queue = ctx ? bulkQueue(modelName) : null;
                if (!queue) return;
                const ids = idsOfOps(ops);
                const before = ids.length ? await Model.find({ _id: { $in: ids } }).lean() : [];
                queue.push({ ctx, before });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
}

async function afterBulkWrite() {
    try {
        const Model = this;
        const modelName = Model.modelName;
        await guarded('after bulkWrite', modelName, async () => {
            try {
                const queue = getRequestContext()?.[BULK_STATES]?.get(modelName);
                const state = queue?.shift();
                if (!state || state.before.length === 0) return;
                const after = await Model.find({ _id: { $in: state.before.map((doc) => doc._id) } }).lean();
                const byId = new Map(after.map((doc) => [String(doc._id), doc]));
                await record(state.ctx, modelName, state.before.map((before) => ({ before, after: byId.get(String(before._id)) || null })));
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
}

/** The plugin: hooks every write of the schema's model. */
const auditPlugin = (schema) => {
    try {
        schema.pre(UPDATE_OPS, { document: false, query: true }, beforeQueryWrite);
        schema.post(UPDATE_OPS, { document: false, query: true }, afterQueryUpdate);
        schema.pre(DELETE_OPS, { document: false, query: true }, beforeQueryWrite);
        schema.post(DELETE_OPS, { document: false, query: true }, afterQueryDelete);
        schema.pre('save', beforeSave);
        schema.post('save', afterSave);
        schema.pre('deleteOne', { document: true, query: false }, beforeDocDelete);
        schema.post('deleteOne', { document: true, query: false }, afterDocDelete);
        schema.post('insertMany', afterInsertMany);
        schema.pre('bulkWrite', beforeBulkWrite);
        schema.post('bulkWrite', afterBulkWrite);
    } catch (err) {
        throw err;
    }
};

export default auditPlugin;
