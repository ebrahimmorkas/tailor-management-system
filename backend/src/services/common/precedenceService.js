import crypto from 'node:crypto';
import PrecedenceLock from '../../models/PrecedenceLock.js';
import common from '../../utils/common.js';

// ---------------------------------------------------------------------------
// Precedence: a vendor-chosen display order (1, 2, 3, ...) for any list.
//
// A "scope" is the list a row is ordered within - a plain filter that always
// includes vendorId, e.g. { vendorId } (all of this vendor's cloth types) or
// { vendorId, clothTypeId } (the sub types of one type). Every live row
// (status A or I - inactive rows keep their place) of a scope holds a unique
// precedence, 1..n with no gaps:
//   - a new row goes where asked; a missing / too-large position = last;
//     the rows from that position on move down one (openGap);
//   - a deleted row's gap is closed: the rows after it move up one (closeGap);
//   - a row can be moved to any position (moveTo) or one step (moveByStep).
//
// Every change to a scope's numbering must run inside withScopeLocks() for
// that scope, so simultaneous requests are applied one after another.
//
// Usage in a module's service (see clothTypeService.js):
//   return precedenceService.withScopeLocks(vendorId, [{ Model, scope }], async () => {
//       const count = await precedenceService.countLive(Model, scope);
//       const position = precedenceService.insertPosition(body.precedence, count);
//       await precedenceService.openGap(Model, scope, position);
//       ... create the row with precedence: position ...
//   });
// The model needs a `precedence` Number field and an index starting with the
// scope fields + status + precedence.
// ---------------------------------------------------------------------------

export const LIVE_STATUSES = ['A', 'I'];

const LOCK_TTL_MS = 15000;      // a crashed holder's lock frees itself after this
const LOCK_WAIT_MS = 8000;      // give up (409, "try again") after waiting this long
const LOCK_RETRY_MIN_MS = 15;
const LOCK_RETRY_JITTER_MS = 35;

export const BUSY_MESSAGE = 'This list is being reordered by another request. Please try again in a moment.';

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// Resolves to { value } or { error } - lets an expected failure (duplicate
// key, ...) be handled without logic inside a catch block.
export const settle = async (promise) => {
    try {
        return await promise.then((value) => ({ value }), (error) => ({ error }));
    } catch (err) {
        throw err;
    }
};

const liveFilter = (scope) => {
    try {
        return { ...scope, status: { $in: LIVE_STATUSES } };
    } catch (err) {
        throw err;
    }
};

// Stable text key of one list, e.g. "ClothSubType:clothTypeId=..|vendorId=..".
const scopeKey = (Model, scope) => {
    try {
        const parts = Object.keys(scope).sort().map((field) => `${field}=${String(scope[field])}`);
        return `${Model.modelName}:${parts.join('|')}`;
    } catch (err) {
        throw err;
    }
};

// Takes the lock on `key`, waiting while another request holds it.
// Returns the holder token, or null if it stayed busy for LOCK_WAIT_MS.
const acquireLock = async (vendorId, key) => {
    try {
        const token = crypto.randomUUID();
        const deadline = Date.now() + LOCK_WAIT_MS;

        for (;;) {
            const now = new Date();
            // Matches only a free (expired) lock document; when the lock is
            // held the upsert tries to insert a second document with the same
            // key and the unique index refuses it (11000) = busy.
            const outcome = await settle(PrecedenceLock.updateOne(
                { key, expiresAt: { $lte: now } },
                {
                    $set: { token, expiresAt: new Date(now.getTime() + LOCK_TTL_MS) },
                    $setOnInsert: { vendorId, status: 'A' }
                },
                { upsert: true }
            ));
            if (!outcome.error) return token;
            if (outcome.error.code !== 11000) throw outcome.error;
            if (Date.now() >= deadline) return null;
            await sleep(LOCK_RETRY_MIN_MS + Math.floor(Math.random() * LOCK_RETRY_JITTER_MS));
        }
    } catch (err) {
        throw err;
    }
};

const releaseLocks = async (held) => {
    try {
        if (held.length === 0) return;
        await PrecedenceLock.deleteMany({ $or: held.map(({ key, token }) => ({ key, token })) });
    } catch (err) {
        throw err;
    }
};

/**
 * Runs `fn` while holding the lock of every listed scope. Locks are taken in
 * key order, so two requests needing the same two lists can never deadlock.
 *
 * @param {*} vendorId
 * @param {Array<{ Model: import('mongoose').Model, scope: Object }>} targets
 * @param {() => Promise<Object>} fn - must resolve to a returnResult(...)
 * @returns fn's result, or returnResult(false, 409, BUSY_MESSAGE) when a lock stayed busy
 */
const withScopeLocks = async (vendorId, targets, fn) => {
    try {
        const keys = [...new Set(targets.map(({ Model, scope }) => scopeKey(Model, scope)))].sort();
        const held = [];

        for (const key of keys) {
            const token = await acquireLock(vendorId, key);
            if (!token) {
                await releaseLocks(held);
                return common.returnResult(false, 409, BUSY_MESSAGE);
            }
            held.push({ key, token });
        }

        // Always release, whether fn succeeded or threw.
        const outcome = await settle(fn());
        await releaseLocks(held);
        if (outcome.error) throw outcome.error;
        return outcome.value;
    } catch (err) {
        throw err;
    }
};

// Live rows (active + inactive) in the list.
const countLive = async (Model, scope) => {
    try {
        return await Model.countDocuments(liveFilter(scope));
    } catch (err) {
        throw err;
    }
};

// Where a new row goes: the asked position, or last (liveCount + 1) when
// none was asked or it is past the end (3 rows, asked 10 -> 4).
const insertPosition = (requested, liveCount) => {
    try {
        const last = liveCount + 1;
        if (!Number.isInteger(requested) || requested < 1 || requested > last) return last;
        return requested;
    } catch (err) {
        throw err;
    }
};

// Makes room at `position`: every row from it on moves down one.
const openGap = async (Model, scope, position) => {
    try {
        await Model.updateMany(
            { ...liveFilter(scope), precedence: { $gte: position } },
            { $inc: { precedence: 1 } },
            { timestamps: false }
        );
    } catch (err) {
        throw err;
    }
};

// Closes the hole a removed row left at `position`: every row after it moves up one.
const closeGap = async (Model, scope, position) => {
    try {
        if (!Number.isInteger(position)) return;
        await Model.updateMany(
            { ...liveFilter(scope), precedence: { $gt: position } },
            { $inc: { precedence: -1 } },
            { timestamps: false }
        );
    } catch (err) {
        throw err;
    }
};

/**
 * Moves one live row of the list to `requested` (past the end = last). The
 * rows in between shift by one.
 *
 * @param {Object} doc - the row: { _id, precedence }
 * @returns {Promise<{ moved: boolean, precedence: number }>}
 */
const moveTo = async (Model, scope, doc, requested, userId) => {
    try {
        const liveCount = await countLive(Model, scope);
        const from = doc.precedence;
        const to = Math.min(Math.max(requested, 1), liveCount);
        if (to === from) return { moved: false, precedence: from };

        const range = to < from
            ? { filter: { $gte: to, $lt: from }, step: 1 }
            : { filter: { $gt: from, $lte: to }, step: -1 };
        await Model.updateMany(
            { ...liveFilter(scope), _id: { $ne: doc._id }, precedence: range.filter },
            { $inc: { precedence: range.step } },
            { timestamps: false }
        );
        await Model.updateOne({ _id: doc._id, ...scope }, { $set: { precedence: to, updatedBy: userId || null } });
        return { moved: true, precedence: to };
    } catch (err) {
        throw err;
    }
};

/**
 * Swaps a row with its neighbour above ('up') or below ('down') - the next
 * live row in the list, active or inactive.
 *
 * @param {Object} doc - the row: { _id, precedence }
 * @returns {Promise<{ moved: boolean, precedence: number }>} moved false = already first / last
 */
const moveByStep = async (Model, scope, doc, direction, userId) => {
    try {
        const isUp = direction === 'up';
        const neighbour = await Model.findOne(
            { ...liveFilter(scope), _id: { $ne: doc._id }, precedence: isUp ? { $lt: doc.precedence } : { $gt: doc.precedence } },
            { _id: 1, precedence: 1 }
        ).sort(isUp ? { precedence: -1, _id: -1 } : { precedence: 1, _id: 1 }).lean();
        if (!neighbour) return { moved: false, precedence: doc.precedence };

        await Model.bulkWrite([
            { updateOne: { filter: { _id: doc._id, ...scope }, update: { $set: { precedence: neighbour.precedence, updatedBy: userId || null } } } },
            { updateOne: { filter: { _id: neighbour._id, ...scope }, update: { $set: { precedence: doc.precedence } }, timestamps: false } }
        ], { ordered: true });
        return { moved: true, precedence: neighbour.precedence };
    } catch (err) {
        throw err;
    }
};

/**
 * Renumbers the whole list 1..n in `sort` order, writing only the rows whose
 * number changes. For migrations / repairs - call inside withScopeLocks.
 *
 * @returns {Promise<number>} rows renumbered
 */
const resequence = async (Model, scope, sort = { precedence: 1, createdAt: 1, _id: 1 }) => {
    try {
        const rows = await Model.find(liveFilter(scope), { _id: 1, precedence: 1 }).sort(sort).lean();
        const writes = rows
            .map((row, index) => ({ row, position: index + 1 }))
            .filter(({ row, position }) => row.precedence !== position)
            .map(({ row, position }) => ({
                updateOne: { filter: { _id: row._id, ...scope }, update: { $set: { precedence: position } }, timestamps: false }
            }));
        if (writes.length) await Model.bulkWrite(writes, { ordered: false });
        return writes.length;
    } catch (err) {
        throw err;
    }
};

export default {
    LIVE_STATUSES,
    BUSY_MESSAGE,
    settle,
    withScopeLocks,
    countLive,
    insertPosition,
    openGap,
    closeGap,
    moveTo,
    moveByStep,
    resequence
};
