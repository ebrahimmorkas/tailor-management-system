import userAccessService from '../services/userAccessService.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

const PERMISSION_NAMES = {
    view: 'view',
    create: 'add',
    edit: 'edit',
    delete: 'delete',
    changeStatus: 'activate / deactivate',
    reorder: 'reorder'
};

// Route-level permission gate for staff users. The owner always passes.
//   router.post('/x', authenticate, authorize('owner', 'staff'), checkModuleAssigned('CUSTOMERS'),
//       checkPermission('CUSTOMERS', 'create'), controller);
// A staff user passes only when their effective permissions
// (userAccessService) include `permission` in module `code`. Must run after
// authenticate + ensureVendorDataCached.
const checkPermission = (code, permission) => {
    return async (req, res, next) => {
        try {
            const permissions = await userAccessService.getRequestPermissions(req);
            if (!userAccessService.hasPermission(permissions, code, permission)) {
                return common.sendError(res, 403, `You do not have permission to ${PERMISSION_NAMES[permission] || permission} here. Please contact your administrator.`);
            }
            next();
        } catch (error) {
            // Answers the request with a 500 + error reference itself.
            logger.logException('Exception in checkPermission middleware', { code, permission, error });
        }
    };
};

// Like checkPermission, but passes with ANY of `permissions` in module
// `code` - for a route shared by two screens (e.g. the order screen's
// customer picker, used both to take and to edit an order).
//   checkPermission.any('ORDERS', ['create', 'edit'])
checkPermission.any = (code, permissions) => {
    return async (req, res, next) => {
        try {
            const granted = await userAccessService.getRequestPermissions(req);
            if (!permissions.some((permission) => userAccessService.hasPermission(granted, code, permission))) {
                const names = permissions.map((permission) => PERMISSION_NAMES[permission] || permission).join(' or ');
                return common.sendError(res, 403, `You do not have permission to ${names} here. Please contact your administrator.`);
            }
            next();
        } catch (error) {
            // Answers the request with a 500 + error reference itself.
            logger.logException('Exception in checkPermission.any middleware', { code, permissions, error });
        }
    };
};

// Fields a staff user may only send with `permission` in module `code`;
// without it they are removed from the body (e.g. a position in the list is
// only taken from someone who may reorder - the record then goes last / keeps
// its place). Must run before the route's validate() of the body.
checkPermission.stripFieldsWithout = (code, permission, fields) => {
    return async (req, res, next) => {
        try {
            const permissions = await userAccessService.getRequestPermissions(req);
            if (!userAccessService.hasPermission(permissions, code, permission) && req.body && typeof req.body === 'object') {
                fields.forEach((field) => delete req.body[field]);
            }
            next();
        } catch (error) {
            // Answers the request with a 500 + error reference itself.
            logger.logException('Exception in checkPermission.stripFieldsWithout middleware', { code, permission, error });
        }
    };
};

export default checkPermission;
