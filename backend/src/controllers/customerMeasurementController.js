import customerMeasurementService from '../services/customerMeasurementService.js';
import { PROFILE_LIMITS } from '../middlewares/validations/customerMeasurementValidations.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

// Raw ids never leave the server - only encoded ones.

const INVALID_ID = 'Invalid saved measurement id.';
const INVALID_CUSTOMER_ID = 'Invalid customer id.';
const INVALID_REQUEST = 'Something in this request is invalid. Please reload the page and try again.';

const actorOf = (req) => {
    try {
        return { _id: req.user._id, name: req.authUser?.name || null };
    } catch (err) {
        throw err;
    }
};

const masterData = (req) => {
    try {
        return [req.websiteMasterData, req.companyMasterData];
    } catch (err) {
        throw err;
    }
};

/** One profile as the screens get it. */
export const formatProfile = (profile) => {
    try {
        return {
            _id: common.encodeId(profile._id),
            clothTypeId: common.encodeId(profile.clothTypeId),
            clothTypeName: profile.clothTypeName,
            subTypeIds: (profile.subTypeIds || []).map((id) => common.encodeId(id)),
            name: profile.name,
            measurements: (profile.measurements || []).map((m) => ({
                measurementId: common.encodeId(m.measurementId),
                name: m.name,
                code: m.code || null,
                value: m.value
            })),
            description: profile.description || null,
            lastOrderNumber: profile.lastOrderNumber || null,
            updatedAt: profile.updatedAt
        };
    } catch (err) {
        throw err;
    }
};

/** The customer's newest order, as much as a new order is filled from. */
export const formatLastOrder = (order) => {
    try {
        if (!order) return null;
        const encodeOrNull = (id) => (id ? common.encodeId(id) : null);
        return {
            orderNumber: order.orderNumber,
            orderDate: order.orderDate,
            items: (order.items || []).map((item) => ({
                clothTypeId: common.encodeId(item.clothTypeId),
                includeEmbroidery: !!item.includeEmbroidery,
                includeMakkhi: !!item.includeMakkhi,
                blocks: (item.blocks || []).map((block) => ({
                    subTypeId: encodeOrNull(block.subTypeId),
                    sets: (block.sets || []).map((set) => ({
                        quantity: set.quantity,
                        description: set.description || null,
                        embroideries: (set.embroideries || []).map((t) => ({ designId: common.encodeId(t.designId), pieces: t.pieces })),
                        makkhis: (set.makkhis || []).map((t) => ({ designId: common.encodeId(t.designId), pieces: t.pieces })),
                        fabrics: (set.fabrics || []).map((f) => ({
                            source: f.source,
                            fabricId: encodeOrNull(f.fabricId),
                            metersPerPiece: f.metersPerPiece ?? null,
                            pieces: f.pieces
                        }))
                    }))
                }))
            }))
        };
    } catch (err) {
        throw err;
    }
};

const formatCustomer = (customer) => {
    try {
        return {
            _id: common.encodeId(customer._id),
            name: customer.name || null,
            billNumber: customer.billNumber,
            phoneNumber: customer.phoneNumber || null,
            status: customer.status
        };
    } catch (err) {
        throw err;
    }
};

const formatHistory = (entry) => {
    try {
        return {
            action: entry.action,
            source: entry.source,
            at: entry.at,
            byName: entry.byName || null,
            orderNumber: entry.orderNumber || null,
            note: entry.note || null,
            changes: (entry.changes || []).map((c) => ({ field: c.field, from: c.from ?? null, to: c.to ?? null }))
        };
    } catch (err) {
        throw err;
    }
};

// Decodes the ids of a create / update body; null when any is bad.
const decodeBody = (body) => {
    try {
        const decoded = {
            ...body,
            subTypeIds: (body.subTypeIds || []).map((id) => common.tryDecodeId(id)),
            measurements: (body.measurements || []).map((m) => ({ ...m, measurementId: common.tryDecodeId(m.measurementId) }))
        };
        if (body.customerId !== undefined) decoded.customerId = common.tryDecodeId(body.customerId);
        if (body.clothTypeId !== undefined) decoded.clothTypeId = common.tryDecodeId(body.clothTypeId);
        const bad = decoded.subTypeIds.some((id) => !id)
            || decoded.measurements.some((m) => !m.measurementId)
            || (body.customerId !== undefined && !decoded.customerId)
            || (body.clothTypeId !== undefined && !decoded.clothTypeId);
        return bad ? null : decoded;
    } catch (err) {
        throw err;
    }
};

const getFormData = async (req, res) => {
    try {
        const result = await customerMeasurementService.fetchFormData(req.vendorId, req.websiteMasterData, req.companyMasterData, req.companySettingsData);
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        const { clothTypes, measurements, access, customerConfig } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            clothTypes: clothTypes.map((type) => ({
                _id: common.encodeId(type._id),
                name: type.name,
                subTypes: type.subTypes.map((s) => ({ _id: common.encodeId(s._id), name: s.name }))
            })),
            measurements: measurements.map((m) => ({ _id: common.encodeId(m._id), name: m.name, code: m.code || null })),
            access,
            customerConfig,
            limits: PROFILE_LIMITS
        });
    } catch (error) {
        logger.logException('customerMeasurementController: getFormData - Exception while fetching form data', { error });
    }
};

const getCustomerProfiles = async (req, res) => {
    try {
        const customerId = common.tryDecodeId(req.params.customerId);
        if (!customerId) return common.sendError(res, 400, INVALID_CUSTOMER_ID);
        const result = await customerMeasurementService.fetchCustomerProfiles(req.vendorId, customerId);
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        return common.sendSuccess(res, result.statusCode, result.message, {
            customer: formatCustomer(result.meta.customer),
            profiles: result.meta.profiles.map(formatProfile)
        });
    } catch (error) {
        logger.logException('customerMeasurementController: getCustomerProfiles - Exception while fetching profiles', { error });
    }
};

const getProfileHistory = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) return common.sendError(res, 400, INVALID_ID);
        const result = await customerMeasurementService.fetchProfileHistory(req.vendorId, id);
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        return common.sendSuccess(res, result.statusCode, result.message, { history: result.meta.history.map(formatHistory) });
    } catch (error) {
        logger.logException('customerMeasurementController: getProfileHistory - Exception while fetching history', { error });
    }
};

const createProfile = async (req, res) => {
    try {
        const data = decodeBody(req.body);
        if (!data) return common.sendError(res, 400, INVALID_REQUEST);
        const access = await customerMeasurementService.resolveAccess(...masterData(req));
        const result = await customerMeasurementService.createProfile(req.vendorId, data, actorOf(req), access);
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        return common.sendSuccess(res, result.statusCode, result.message, formatProfile(result.meta.profile));
    } catch (error) {
        logger.logException('customerMeasurementController: createProfile - Exception while creating profile', { error });
    }
};

const updateProfile = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) return common.sendError(res, 400, INVALID_ID);
        const data = decodeBody(req.body);
        if (!data) return common.sendError(res, 400, INVALID_REQUEST);
        const access = await customerMeasurementService.resolveAccess(...masterData(req));
        const result = await customerMeasurementService.updateProfile(req.vendorId, id, data, actorOf(req), access);
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        return common.sendSuccess(res, result.statusCode, result.message, formatProfile(result.meta.profile));
    } catch (error) {
        logger.logException('customerMeasurementController: updateProfile - Exception while updating profile', { error });
    }
};

const deleteProfile = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) return common.sendError(res, 400, INVALID_ID);
        const result = await customerMeasurementService.deleteProfile(req.vendorId, id, actorOf(req));
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        return common.sendSuccess(res, result.statusCode, result.message);
    } catch (error) {
        logger.logException('customerMeasurementController: deleteProfile - Exception while deleting profile', { error });
    }
};

const searchCustomers = async (req, res) => {
    try {
        const result = await customerMeasurementService.searchCustomers(req.vendorId, req.companyMasterData, req.query);
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        return common.sendSuccess(res, result.statusCode, result.message, {
            customers: result.meta.customers.map((c) => ({ ...c, _id: common.encodeId(c._id) }))
        });
    } catch (error) {
        logger.logException('customerMeasurementController: searchCustomers - Exception while searching customers', { error });
    }
};

const createCustomer = async (req, res) => {
    try {
        const result = await customerMeasurementService.createCustomer(
            req.vendorId, req.companyMasterData, req.companySettingsData, req.body, req.user._id
        );
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        const { customer } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, { ...customer, _id: common.encodeId(customer._id) });
    } catch (error) {
        logger.logException('customerMeasurementController: createCustomer - Exception while creating customer', { error });
    }
};

export default {
    getFormData,
    getCustomerProfiles,
    getProfileHistory,
    createProfile,
    updateProfile,
    deleteProfile,
    searchCustomers,
    createCustomer
};
