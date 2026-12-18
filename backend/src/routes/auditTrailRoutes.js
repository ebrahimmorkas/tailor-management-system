import { Router } from 'express';
import auditTrailController from '../controllers/auditTrailController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import validate from '../middlewares/validate.js';
import { getAuditLogsQuerySchema } from '../middlewares/validations/auditTrailValidations.js';

// Only the vendor's owner, with AUDIT_TRAIL assigned and the feature on in
// BOTH masters ('write' level - nothing is recorded otherwise, so there is
// nothing to read either). Read-only: entries are never changed by hand and
// are deleted automatically when their time is up.
const owner = [
    authenticate,
    authorize('owner'),
    checkModuleAssigned('AUDIT_TRAIL'),
    checkFeatureAccess('isAuditTrailFeatureOn', 'write')
];

const router = Router();

router.get('/get-logs', ...owner, validate(getAuditLogsQuerySchema, 'query'), auditTrailController.getLogs);
router.get('/get-filter-options', ...owner, auditTrailController.getFilterOptions);

export default router;
