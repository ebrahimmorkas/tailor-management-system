import myDashboardService from '../services/myDashboardService.js';
import recordImagesService from '../services/common/recordImagesService.js';
import { toDay } from '../services/workAssignmentService.js';
import { formatAssignment } from './workAssignmentController.js';
import { WORK_ASSIGNMENT_LIMITS } from '../middlewares/validations/workAssignmentValidations.js';
import { todayString } from '../utils/zonedDate.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

const getMyDashboard = async (req, res) => {
    try {
        const result = await myDashboardService.fetchMyDashboard(req.vendorId, req.authUser);
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        const { cards, work, totalWork, recentDone, workNames } = result.meta;
        const today = todayString();
        return common.sendSuccess(res, result.statusCode, result.message, {
            today,
            cards,
            work: work.map((assignment) => formatAssignment(assignment, today)),
            totalWork,
            recentDone: recentDone.map((assignment) => formatAssignment(assignment, today)),
            workNames,
            limits: WORK_ASSIGNMENT_LIMITS
        });
    } catch (error) {
        logger.logException('myDashboardController: getMyDashboard - Exception while fetching my dashboard', { error });
    }
};

const formatDesigns = (tags, imagesById) => {
    try {
        return (tags || []).map((tag) => ({
            name: tag.name,
            code: tag.code || null,
            embroideryType: tag.embroideryType ?? null,
            pieces: tag.pieces,
            images: recordImagesService.formatImages(imagesById.get(String(tag.designId)))
        }));
    } catch (err) {
        throw err;
    }
};

// What to make - never any price.
const formatSet = (set, images) => {
    try {
        if (!set) return null;
        return {
            quantity: set.quantity,
            description: set.description || null,
            measurements: (set.measurements || []).map((m) => ({ name: m.name, code: m.code || null, value: m.value })),
            embroideries: formatDesigns(set.embroideries, images.embroidery),
            makkhis: formatDesigns(set.makkhis, images.makkhi),
            fabrics: (set.fabrics || []).map((line) => ({
                source: line.source,
                name: line.fabricName || null,
                code: line.fabricCode || null,
                pieces: line.pieces,
                metersPerPiece: line.metersPerPiece ?? null,
                rolls: (line.rolls || []).map((cut) => ({ rollNumber: cut.rollNumber, rollSize: cut.rollSize, meters: cut.meters }))
            }))
        };
    } catch (err) {
        throw err;
    }
};

const getMyWorkDetails = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) return common.sendError(res, 400, 'Invalid work assignment id.');
        const result = await myDashboardService.fetchMyWorkDetails(req.vendorId, req.user._id, id);
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        const { assignment, order, set, flow, images } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            assignment: formatAssignment(assignment, todayString()),
            orderDate: toDay(order?.orderDate),
            deliveryDate: toDay(order?.deliveryDate),
            set: formatSet(set, images),
            steps: (flow?.steps || []).map((step) => ({ name: step.name, isMine: String(step.workId) === String(assignment.workId) }))
        });
    } catch (error) {
        logger.logException('myDashboardController: getMyWorkDetails - Exception while fetching work details', { error });
    }
};

export default { getMyDashboard, getMyWorkDetails };
