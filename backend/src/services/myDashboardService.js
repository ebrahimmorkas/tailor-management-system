import mongoose from 'mongoose';
import Order from '../models/Order.js';
import WorkMaster from '../models/WorkMaster.js';
import EmbroideryMaster from '../models/EmbroideryMaster.js';
import MakkhiMaster from '../models/MakkhiMaster.js';
import WorkAssignment, { WORK_STATUSES, OPEN_WORK_STATUSES } from '../models/WorkAssignment.js';
import { LIVE_STATUSES } from './common/precedenceService.js';
import { DEFAULT_TIMEZONE, todayString, startOfDay, monthRange } from '../utils/zonedDate.js';
import common from '../utils/common.js';

// ---------------------------------------------------------------------------
// The signed-in user's own dashboard: the work given to THEM, in house and
// out house. Every query is limited to the user's own assignments, so it
// needs no permission. Customer phone numbers and prices are never read.
// ---------------------------------------------------------------------------

const TIMEZONE = DEFAULT_TIMEZONE;
const DAY_MS = 24 * 60 * 60 * 1000;
// Open work listed at once; the cards still count all of it.
const OPEN_LIST_LIMIT = 100;
const RECENT_DONE_LIMIT = 5;
const DONE_DAYS = 7;

// The user's open work: the rows (earliest due first, undated last) and the
// totals over all of it.
const fetchOpenWork = async (match, startOfToday, startOfTomorrow) => {
    try {
        const left = { $subtract: ['$pieces', '$completedPieces'] };
        const hasDate = { $ne: [{ $ifNull: ['$endDate', null] }, null] };
        const countIf = (condition) => ({ $sum: { $cond: [condition, 1, 0] } });
        const [result] = await WorkAssignment.aggregate([
            { $match: { ...match, workStatus: { $in: OPEN_WORK_STATUSES } } },
            {
                $facet: {
                    rows: [
                        { $project: { history: 0 } },
                        { $set: { undated: { $cond: [hasDate, 0, 1] } } },
                        { $sort: { undated: 1, endDate: 1, priorityRank: -1, createdAt: 1, _id: 1 } },
                        { $limit: OPEN_LIST_LIMIT },
                        { $unset: 'undated' }
                    ],
                    totals: [
                        {
                            $group: {
                                _id: null,
                                works: { $sum: 1 },
                                pieces: { $sum: left },
                                late: countIf({ $and: [hasDate, { $lt: ['$endDate', startOfToday] }] }),
                                dueToday: countIf({ $and: [{ $gte: ['$endDate', startOfToday] }, { $lt: ['$endDate', startOfTomorrow] }] })
                            }
                        }
                    ]
                }
            }
        ]);
        const totals = result?.totals[0];
        return {
            rows: result?.rows || [],
            totals: { works: totals?.works || 0, pieces: totals?.pieces || 0, late: totals?.late || 0, dueToday: totals?.dueToday || 0 }
        };
    } catch (err) {
        throw err;
    }
};

// Pieces the user finished today, in the last DONE_DAYS days and this month.
const fetchDonePieces = async (match, startOfToday) => {
    try {
        const weekStart = new Date(startOfToday.getTime() - (DONE_DAYS - 1) * DAY_MS);
        const monthStart = monthRange(new Date(), TIMEZONE).start;
        const from = weekStart < monthStart ? weekStart : monthStart;
        const piecesSince = (date) => ({ $sum: { $cond: [{ $gte: ['$receipts.date', date] }, '$receipts.pieces', 0] } });
        const [done] = await WorkAssignment.aggregate([
            // A receipt is never dated in the future, so work not touched
            // since `from` has none to count.
            {
                $match: {
                    ...match,
                    workStatus: { $in: [WORK_STATUSES.IN_PROGRESS, WORK_STATUSES.COMPLETED] },
                    updatedAt: { $gte: from },
                    'receipts.date': { $gte: from }
                }
            },
            { $project: { 'receipts.date': 1, 'receipts.pieces': 1 } },
            { $unwind: '$receipts' },
            { $group: { _id: null, today: piecesSince(startOfToday), week: piecesSince(weekStart), month: piecesSince(monthStart) } }
        ]);
        return { today: done?.today || 0, week: done?.week || 0, month: done?.month || 0 };
    } catch (err) {
        throw err;
    }
};

const fetchWorkNames = async (vendorId, workIds) => {
    try {
        if (!workIds?.length) return [];
        const works = await WorkMaster.find({ _id: { $in: workIds }, vendorId, status: 'A' }, { name: 1 }).sort({ precedence: 1 }).lean();
        return works.map((work) => work.name);
    } catch (err) {
        throw err;
    }
};

/**
 * @param {Object} user - the signed-in user (req.authUser)
 * @returns returnResult - meta { cards, work, totalWork, recentDone, workNames }
 */
const fetchMyDashboard = async (vendorId, user) => {
    try {
        const match = {
            vendorId: new mongoose.Types.ObjectId(String(vendorId)),
            workerId: new mongoose.Types.ObjectId(String(user._id)),
            status: 'A'
        };
        const startOfToday = startOfDay(todayString(TIMEZONE), TIMEZONE);
        const startOfTomorrow = new Date(startOfToday.getTime() + DAY_MS);

        const [open, done, recentDone, workNames] = await Promise.all([
            fetchOpenWork(match, startOfToday, startOfTomorrow),
            fetchDonePieces(match, startOfToday),
            WorkAssignment.find({ ...match, workStatus: WORK_STATUSES.COMPLETED }, { history: 0, receipts: 0 })
                .sort({ completedDate: -1, updatedAt: -1 }).limit(RECENT_DONE_LIMIT).lean(),
            fetchWorkNames(vendorId, user.workIds)
        ]);

        return common.returnResult(true, 200, 'Your dashboard fetched successfully', {
            cards: {
                works: open.totals.works,
                piecesLeft: open.totals.pieces,
                late: open.totals.late,
                dueToday: open.totals.dueToday,
                doneToday: done.today,
                doneWeek: done.week,
                doneMonth: done.month
            },
            work: open.rows,
            totalWork: open.totals.works,
            recentDone,
            workNames
        });
    } catch (err) {
        throw err;
    }
};

// Images of the designs tagged on a set, by design id string.
const fetchDesignImages = async (Model, vendorId, tags) => {
    try {
        if (!tags?.length) return new Map();
        const designs = await Model.find(
            { _id: { $in: tags.map((tag) => tag.designId) }, vendorId, status: { $in: LIVE_STATUSES } },
            { images: 1 }
        ).lean();
        return new Map(designs.map((design) => [String(design._id), design.images || []]));
    } catch (err) {
        throw err;
    }
};

/**
 * One of the user's own assignments with what they need to do it: the
 * measurements, designs (with images), fabric and note of its set.
 * @returns returnResult - meta { assignment, order, set, flow, images };
 *   order / set are null when the order no longer has them
 */
const fetchMyWorkDetails = async (vendorId, userId, id) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid work assignment id.');
        const assignment = await WorkAssignment.findOne({ _id: id, vendorId, workerId: userId, status: 'A' }, { history: 0 }).lean();
        if (!assignment) return common.returnResult(false, 404, 'Work assignment not found.');

        const order = await Order.findOne(
            { _id: assignment.orderId, vendorId, status: { $in: LIVE_STATUSES } },
            { orderDate: 1, deliveryDate: 1, items: 1 }
        ).lean();
        const item = order?.items.find((entry) => String(entry.clothTypeId) === String(assignment.clothTypeId));
        const block = item?.blocks.find((entry) => String(entry.subTypeId || '') === String(assignment.subTypeId || ''));
        const set = block?.sets.find((entry) => entry.key === assignment.setKey) || null;

        const [embroidery, makkhi] = await Promise.all([
            fetchDesignImages(EmbroideryMaster, vendorId, set?.embroideries),
            fetchDesignImages(MakkhiMaster, vendorId, set?.makkhis)
        ]);
        return common.returnResult(true, 200, 'Work details fetched successfully', {
            assignment,
            order: order ? { orderDate: order.orderDate, deliveryDate: order.deliveryDate || null } : null,
            set,
            flow: item?.flow || null,
            images: { embroidery, makkhi }
        });
    } catch (err) {
        throw err;
    }
};

export default { fetchMyDashboard, fetchMyWorkDetails };
