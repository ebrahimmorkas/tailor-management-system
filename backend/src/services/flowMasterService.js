import FlowMaster, { DEFAULT_FLOWS_ALLOWED, DEFAULT_STEPS_ALLOWED_IN_FLOW, FLOW_STEPS_HARD_MAX } from '../models/FlowMaster.js';
import WorkMaster from '../models/WorkMaster.js';
import precedenceService, { LIVE_STATUSES, settle } from './common/precedenceService.js';
import common from '../utils/common.js';

// Only these fields ever leave the service.
const PROJECTION = {
    name: 1, code: 1, description: 1, precedence: 1, isDefault: 1, steps: 1, status: 1, createdAt: 1, updatedAt: 1
};

const SORTS = {
    precedence: { precedence: 1, _id: 1 },
    newest: { createdAt: -1, _id: -1 },
    oldest: { createdAt: 1, _id: 1 },
    nameAsc: { nameKey: 1, _id: 1 },
    nameDesc: { nameKey: -1, _id: -1 },
    codeAsc: { codeKey: 1, _id: 1 },
    codeDesc: { codeKey: -1, _id: -1 },
    recentlyUpdated: { updatedAt: -1, _id: -1 }
};

const DEFAULT_ONLY_MESSAGE = 'This is your default flow. Mark another flow as default first.';

const toNameKey = (name) => {
    try {
        return name.toLowerCase();
    } catch (err) {
        throw err;
    }
};

const escapeRegex = (text) => {
    try {
        return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    } catch (err) {
        throw err;
    }
};

// The ordered list: all of this vendor's flows. The same lock also guards
// the default flag, so two requests can never leave two defaults / none.
const scopeOf = (vendorId) => {
    try {
        return { vendorId };
    } catch (err) {
        throw err;
    }
};

const lockOf = (vendorId) => {
    try {
        return { Model: FlowMaster, scope: scopeOf(vendorId) };
    } catch (err) {
        throw err;
    }
};

// The works of these flows' steps, by id string: { _id, name, workLocation,
// status } (deleted works included - shown as deleted).
const loadStepWorks = async (vendorId, flows) => {
    try {
        const ids = new Set();
        flows.forEach((flow) => (flow.steps || []).forEach((step) => {
            if (step.workId) ids.add(String(step.workId));
        }));
        if (ids.size === 0) return new Map();
        const works = await WorkMaster.find(
            { _id: { $in: [...ids] }, vendorId },
            { name: 1, workLocation: 1, status: 1 }
        ).lean();
        return new Map(works.map((work) => [String(work._id), work]));
    } catch (err) {
        throw err;
    }
};

// Each step with its work as it is now: step.work = { _id, name,
// workLocation, status } or null (not linked / work gone).
const withStepWorks = async (vendorId, flows) => {
    try {
        const works = await loadStepWorks(vendorId, flows);
        return flows.map((flow) => ({
            ...flow,
            steps: (flow.steps || []).map((step) => ({
                ...step,
                work: step.workId ? works.get(String(step.workId)) || null : null
            }))
        }));
    } catch (err) {
        throw err;
    }
};

/**
 * The steps as stored: [{ workId, name }] in order, or { result }. Every work
 * must be one of this vendor's live works; a work NOT already in the flow
 * (currentSteps) must also be active - an inactive one already there may
 * stay.
 */
const resolveSteps = async (vendorId, steps, currentSteps = []) => {
    try {
        const ids = steps.map((step) => String(step.workId));
        const works = await WorkMaster.find(
            { _id: { $in: ids }, vendorId, status: { $in: LIVE_STATUSES } },
            { name: 1, status: 1 }
        ).lean();
        const byId = new Map(works.map((work) => [String(work._id), work]));
        const kept = new Set(currentSteps.filter((step) => step.workId).map((step) => String(step.workId)));
        const stored = [];
        for (const [index, id] of ids.entries()) {
            const work = byId.get(id);
            if (!work) {
                return { result: common.returnResult(false, 400, `Step ${index + 1}: this work no longer exists. Pick another work.`) };
            }
            if (work.status !== 'A' && !kept.has(id)) {
                return { result: common.returnResult(false, 400, `Step ${index + 1}: "${work.name}" is inactive. Activate it in Work Master or pick another work.`) };
            }
            stored.push({ workId: work._id, name: work.name });
        }
        return { steps: stored };
    } catch (err) {
        throw err;
    }
};

const duplicateNameMessage = (name) => {
    try {
        return `A flow named "${name}" already exists.`;
    } catch (err) {
        throw err;
    }
};

const duplicateCodeMessage = (code) => {
    try {
        return `A flow with the code "${code}" already exists.`;
    } catch (err) {
        throw err;
    }
};

// The 409 for a duplicate-key error from the unique indexes (a race the
// exists() checks could not see), or null for any other error.
const duplicateKeyResult = (error, name, code) => {
    try {
        if (error?.code !== 11000) return null;
        const message = error.keyPattern?.codeKey ? duplicateCodeMessage(code) : duplicateNameMessage(name);
        return common.returnResult(false, 409, message);
    } catch (err) {
        throw err;
    }
};

// Name and code must both be free among this vendor's live records
// (excludeId = the record being edited). Returns the 409 result, or null.
const findDuplicate = async (vendorId, nameKey, codeKey, name, code, excludeId = null) => {
    try {
        const others = excludeId ? { _id: { $ne: excludeId } } : {};
        const [nameTaken, codeTaken] = await Promise.all([
            FlowMaster.exists({ vendorId, nameKey, ...others }),
            FlowMaster.exists({ vendorId, codeKey, ...others })
        ]);
        if (nameTaken) return common.returnResult(false, 409, duplicateNameMessage(name));
        if (codeTaken) return common.returnResult(false, 409, duplicateCodeMessage(code));
        return null;
    } catch (err) {
        throw err;
    }
};

// CompanyMaster.numberOfFlowsAllowed: null = unlimited; a document written
// before the field existed (undefined) gets the model default.
const resolveFlowsLimit = (companyMasterData) => {
    try {
        const limit = companyMasterData?.numberOfFlowsAllowed;
        return limit === undefined ? DEFAULT_FLOWS_ALLOWED : limit;
    } catch (err) {
        throw err;
    }
};

// CompanyMaster.numberOfStepsAllowedInFlow: same rule, but never above
// FLOW_STEPS_HARD_MAX (null = up to the hard max).
const resolveStepsLimit = (companyMasterData) => {
    try {
        const limit = companyMasterData?.numberOfStepsAllowedInFlow;
        const resolved = limit === undefined ? DEFAULT_STEPS_ALLOWED_IN_FLOW : limit;
        return resolved === null ? FLOW_STEPS_HARD_MAX : Math.min(resolved, FLOW_STEPS_HARD_MAX);
    } catch (err) {
        throw err;
    }
};

const limitReachedResult = (limit) => {
    try {
        return common.returnResult(false, 403, `You can create at most ${limit} flow(s). Delete one or contact support to raise the limit.`);
    } catch (err) {
        throw err;
    }
};

// 400 when the flow has more steps than this vendor may use, else null.
const stepsLimitResult = (steps, companyMasterData) => {
    try {
        const maxSteps = resolveStepsLimit(companyMasterData);
        if (steps.length <= maxSteps) return null;
        return common.returnResult(false, 400, `A flow can have at most ${maxSteps} step(s). Remove ${steps.length - maxSteps} step(s) or contact support to raise the limit.`);
    } catch (err) {
        throw err;
    }
};

// Whether this vendor has a default flow (other than excludeId).
const hasDefaultFlow = async (vendorId, excludeId = null) => {
    try {
        const others = excludeId ? { _id: { $ne: excludeId } } : {};
        return !!(await FlowMaster.exists({ vendorId, isDefault: true, ...others }));
    } catch (err) {
        throw err;
    }
};

// Active flows of this vendor other than excludeId.
const countOtherActiveFlows = async (vendorId, excludeId) => {
    try {
        return await FlowMaster.countDocuments({ vendorId, status: 'A', _id: { $ne: excludeId } });
    } catch (err) {
        throw err;
    }
};

// Makes `id` the vendor's only default flow. Call inside the list lock; the
// old default is cleared first so the unique index never sees two.
const makeDefault = async (vendorId, id, userId) => {
    try {
        await FlowMaster.updateMany(
            { vendorId, isDefault: true, _id: { $ne: id } },
            { $set: { isDefault: false, updatedBy: userId || null } }
        );
        await FlowMaster.updateOne({ _id: id, vendorId }, { $set: { isDefault: true, updatedBy: userId || null } });
    } catch (err) {
        throw err;
    }
};

// { used, limit, remaining, maxStepsPerFlow } for the progress bar and the
// form. limit/remaining null = unlimited.
const fetchUsage = async (vendorId, companyMasterData) => {
    try {
        const limit = resolveFlowsLimit(companyMasterData);
        const used = await precedenceService.countLive(FlowMaster, scopeOf(vendorId));
        const remaining = limit === null ? null : Math.max(limit - used, 0);
        return common.returnResult(true, 200, 'Flow usage fetched successfully', {
            usage: { used, limit, remaining, maxStepsPerFlow: resolveStepsLimit(companyMasterData) }
        });
    } catch (err) {
        throw err;
    }
};

/**
 * @param {Object} query - validated listFlowsQuerySchema
 */
const fetchFlows = async (vendorId, companyMasterData, { page, limit, search, status, sortBy, fromDate, toDate }) => {
    try {
        const filter = {};
        if (search) {
            const pattern = escapeRegex(search);
            // nameKey is lower-cased, codeKey upper-cased - match each as stored.
            filter.$or = [
                { nameKey: { $regex: pattern.toLowerCase() } },
                { codeKey: { $regex: pattern.toUpperCase() } },
                { 'steps.name': { $regex: pattern, $options: 'i' } }
            ];
        }
        if (fromDate || toDate) {
            filter.createdAt = {};
            if (fromDate) filter.createdAt.$gte = fromDate;
            if (toDate) filter.createdAt.$lte = toDate;
        }

        // getDocuments always adds vendorId and the status rule on top of filter.
        const [listResult, usageResult] = await Promise.all([
            common.getDocuments(FlowMaster, vendorId, filter, {
                status: status === 'all' ? LIVE_STATUSES : status,
                sort: SORTS[sortBy] || SORTS.precedence,
                select: PROJECTION,
                page,
                limit
            }),
            fetchUsage(vendorId, companyMasterData)
        ]);
        if (!listResult.isSuccess) return listResult;

        const { documents, total } = listResult.meta;
        return common.returnResult(true, 200, 'Flows fetched successfully', {
            flows: await withStepWorks(vendorId, documents),
            pagination: {
                total,
                page: listResult.meta.page,
                limit: listResult.meta.limit,
                totalPages: Math.max(Math.ceil(total / listResult.meta.limit), 1)
            },
            usage: usageResult.meta.usage
        });
    } catch (err) {
        throw err;
    }
};

// One live flow of this vendor, or null.
const findLiveFlow = async (vendorId, id, projection = PROJECTION) => {
    try {
        if (!common.validateObjectId(id).valid) return null;
        return await FlowMaster.findOne({ _id: id, vendorId, status: { $in: LIVE_STATUSES } }, projection).lean();
    } catch (err) {
        throw err;
    }
};

const fetchFlowById = async (vendorId, id) => {
    try {
        const flow = await findLiveFlow(vendorId, id);
        if (!flow) return common.returnResult(false, 404, 'Flow not found.');
        const [withWorks] = await withStepWorks(vendorId, [flow]);
        return common.returnResult(true, 200, 'Flow fetched successfully', { flow: withWorks });
    } catch (err) {
        throw err;
    }
};

/**
 * New flow at `precedence` (missing / past the end = last). The vendor's
 * first flow - or one sent with isDefault - becomes the default. The limit,
 * the name / code checks, the numbering and the default run under the list
 * lock.
 */
const createFlow = async (vendorId, companyMasterData, { name, code, description, precedence, isDefault, steps }, userId) => {
    try {
        const stepsProblem = stepsLimitResult(steps, companyMasterData);
        if (stepsProblem) return stepsProblem;

        const limit = resolveFlowsLimit(companyMasterData);
        const scope = scopeOf(vendorId);
        const nameKey = toNameKey(name);

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const duplicate = await findDuplicate(vendorId, nameKey, code, name, code);
                if (duplicate) return duplicate;

                const used = await precedenceService.countLive(FlowMaster, scope);
                if (limit !== null && used >= limit) return limitReachedResult(limit);

                const resolvedSteps = await resolveSteps(vendorId, steps);
                if (resolvedSteps.result) return resolvedSteps.result;

                const position = precedenceService.insertPosition(precedence, used);
                await precedenceService.openGap(FlowMaster, scope, position);

                const now = new Date();
                const created = await settle(FlowMaster.create({
                    vendorId,
                    name,
                    nameKey,
                    code,
                    codeKey: code,
                    description,
                    precedence: position,
                    isDefault: false,
                    steps: resolvedSteps.steps,
                    status: 'A',
                    createdBy: userId || null,
                    activeMarkedBy: userId || null,
                    activeMarkedDate: now
                }));
                if (created.error) {
                    // Undo the room made for it.
                    await precedenceService.closeGap(FlowMaster, scope, position);
                    const duplicateResult = duplicateKeyResult(created.error, name, code);
                    if (duplicateResult) return duplicateResult;
                    throw created.error;
                }

                const flowId = created.value._id;
                if (isDefault || !await hasDefaultFlow(vendorId, flowId)) {
                    await makeDefault(vendorId, flowId, userId);
                }

                const [flow] = await withStepWorks(vendorId, [await findLiveFlow(vendorId, flowId)]);
                return common.returnResult(true, 201, 'Flow created successfully', { flow });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

/**
 * Replaces name, code, description and steps; when `precedence` is given,
 * moves the flow there (past the end = last). isDefault true = make it the
 * default (only an active flow); false never clears the current default.
 */
const updateFlow = async (vendorId, id, { name, code, description, precedence, isDefault, steps }, userId, companyMasterData) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid flow id.');
        const stepsProblem = stepsLimitResult(steps, companyMasterData);
        if (stepsProblem) return stepsProblem;
        const nameKey = toNameKey(name);

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const current = await findLiveFlow(vendorId, id, { _id: 1, precedence: 1, isDefault: 1, status: 1, steps: 1 });
                if (!current) return common.returnResult(false, 404, 'Flow not found.');
                if (isDefault && !current.isDefault && current.status !== 'A') {
                    return common.returnResult(false, 400, 'Activate this flow before making it the default.');
                }

                const duplicate = await findDuplicate(vendorId, nameKey, code, name, code, id);
                if (duplicate) return duplicate;
                const resolvedSteps = await resolveSteps(vendorId, steps, current.steps);
                if (resolvedSteps.result) return resolvedSteps.result;

                const updated = await settle(FlowMaster.updateOne(
                    { _id: id, vendorId, status: { $in: LIVE_STATUSES } },
                    { $set: { name, nameKey, code, codeKey: code, description, steps: resolvedSteps.steps, updatedBy: userId || null } },
                    { runValidators: true }
                ));
                if (updated.error) {
                    const duplicateResult = duplicateKeyResult(updated.error, name, code);
                    if (duplicateResult) return duplicateResult;
                    throw updated.error;
                }

                if (isDefault && !current.isDefault) await makeDefault(vendorId, id, userId);
                if (precedence !== undefined) {
                    await precedenceService.moveTo(FlowMaster, scopeOf(vendorId), current, precedence, userId);
                }

                const [flow] = await withStepWorks(vendorId, [await findLiveFlow(vendorId, id)]);
                return common.returnResult(true, 200, 'Flow updated successfully', { flow });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// Makes an active flow the vendor's default.
const setDefaultFlow = async (vendorId, id, userId) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid flow id.');

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const current = await findLiveFlow(vendorId, id, { _id: 1, isDefault: 1, status: 1 });
                if (!current) return common.returnResult(false, 404, 'Flow not found.');
                if (current.isDefault) return common.returnResult(true, 200, 'Flow is already the default', { isDefault: true, changed: false });
                if (current.status !== 'A') return common.returnResult(false, 400, 'Activate this flow before making it the default.');

                await makeDefault(vendorId, id, userId);
                return common.returnResult(true, 200, 'Default flow changed', { isDefault: true, changed: true });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// One step up / down in the vendor's list of flows.
const moveFlow = async (vendorId, id, direction, userId) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid flow id.');

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const current = await findLiveFlow(vendorId, id, { _id: 1, precedence: 1 });
                if (!current) return common.returnResult(false, 404, 'Flow not found.');

                const result = await precedenceService.moveByStep(FlowMaster, scopeOf(vendorId), current, direction, userId);
                if (!result.moved) {
                    return common.returnResult(false, 400, direction === 'up' ? 'This flow is already first.' : 'This flow is already last.');
                }
                return common.returnResult(true, 200, `Flow moved ${direction}`, { precedence: result.precedence });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

/**
 * status: 'A' (activate) or 'I' (deactivate). Neither changes the live count
 * or the order.
 *   activate   - when the vendor has no default flow, this one becomes it
 *   deactivate - the default flow only when no other flow is active (its
 *                default flag is then cleared); otherwise refused
 */
const changeFlowStatus = async (vendorId, id, status, userId) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid flow id.');

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const current = await findLiveFlow(vendorId, id, { _id: 1, isDefault: 1 });
                if (!current) return common.returnResult(false, 404, 'Flow not found.');
                if (status === 'I' && current.isDefault && await countOtherActiveFlows(vendorId, id) > 0) {
                    return common.returnResult(false, 400, DEFAULT_ONLY_MESSAGE);
                }

                const result = status === 'A'
                    ? await common.activateDocument(FlowMaster, vendorId, id, userId)
                    : await common.deactivateDocument(FlowMaster, vendorId, id, userId);
                if (!result.isSuccess) return common.returnResult(false, result.statusCode, result.statusCode === 404 ? 'Flow not found.' : result.message);

                let isDefault = !!current.isDefault;
                if (status === 'I' && isDefault) {
                    await FlowMaster.updateOne({ _id: id, vendorId }, { $set: { isDefault: false } });
                    isDefault = false;
                }
                if (status === 'A' && !isDefault && !await hasDefaultFlow(vendorId)) {
                    await makeDefault(vendorId, id, userId);
                    isDefault = true;
                }

                const label = status === 'A' ? 'active' : 'inactive';
                const message = result.meta.changed ? `Flow marked ${label}` : `Flow is already ${label}`;
                return common.returnResult(true, 200, message, { status, isDefault, changed: result.meta.changed });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// Soft delete. nameKey / codeKey are removed so the unique indexes free the
// name and code, and the flows below it move up one. The default flow can
// only be deleted when no other flow is active.
const deleteFlow = async (vendorId, id, userId) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid flow id.');

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const current = await findLiveFlow(vendorId, id, { _id: 1, isDefault: 1 });
                if (!current) return common.returnResult(false, 404, 'Flow not found.');
                if (current.isDefault && await countOtherActiveFlows(vendorId, id) > 0) {
                    return common.returnResult(false, 400, DEFAULT_ONLY_MESSAGE);
                }

                const deleted = await FlowMaster.findOneAndUpdate(
                    { _id: id, vendorId, status: { $in: LIVE_STATUSES } },
                    {
                        $set: { status: 'D', isDefault: false, deletedBy: userId || null, deletedAt: new Date() },
                        $unset: { nameKey: 1, codeKey: 1 }
                    },
                    { projection: { _id: 1, precedence: 1 }, lean: true }
                );
                if (!deleted) return common.returnResult(false, 404, 'Flow not found.');

                await precedenceService.closeGap(FlowMaster, scopeOf(vendorId), deleted.precedence);
                return common.returnResult(true, 200, 'Flow deleted successfully');
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// Live works for the steps picker, in the vendor's order: active ones can be
// picked; inactive ones only show for steps that already have them.
const fetchWorkOptions = async (vendorId) => {
    try {
        const works = await WorkMaster.find({ vendorId, status: { $in: LIVE_STATUSES } }, { name: 1, workLocation: 1, status: 1 })
            .sort({ precedence: 1, _id: 1 })
            .lean();
        return common.returnResult(true, 200, 'Works fetched successfully', { works });
    } catch (err) {
        throw err;
    }
};

export default {
    fetchWorkOptions,
    fetchUsage,
    fetchFlows,
    fetchFlowById,
    createFlow,
    updateFlow,
    setDefaultFlow,
    moveFlow,
    changeFlowStatus,
    deleteFlow
};
