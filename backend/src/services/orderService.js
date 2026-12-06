import ClothType from '../models/ClothType.js';
import ClothSubType from '../models/ClothSubType.js';
import MeasurementMaster from '../models/MeasurementMaster.js';
import EmbroideryMaster from '../models/EmbroideryMaster.js';
import MakkhiMaster from '../models/MakkhiMaster.js';
import moduleMasterService from './moduleMasterService.js';
import customerService from './customerService.js';
import common from '../utils/common.js';

// Flags of the modules the order screen reads from (each module's own flag,
// present on WebsiteMaster and CompanyMaster).
const SUB_TYPES_FLAG = 'isSubTypesOfClothesFeatureOn';

// Safety caps on what one form load reads. The vendors' plan limits are far
// below these; they only stop an "unlimited" vendor from loading a huge list.
const MAX_CLOTH_TYPES = 500;
const MAX_SUB_TYPES = 5000;
const MAX_MEASUREMENTS = 500;
const MAX_DESIGNS = 1000;

// Prices travel with the clothes and designs so the screen can work out each
// amount; design images are shown (and opened full size) in the tag picker.
const TYPE_PROJECTION = { name: 1, price: 1 };
const SUB_TYPE_PROJECTION = { name: 1, price: 1, clothTypeId: 1 };
const MEASUREMENT_PROJECTION = { name: 1, code: 1 };
const DESIGN_PROJECTION = { name: 1, code: 1, description: 1, price: 1, images: 1 };

// Embroidery / Makkhi can be tagged on an order whenever the module is
// assigned to the vendor - even with either on/off flag switched off.
const DESIGN_MODULES = Object.freeze({ embroidery: 'EMBROIDERY_MASTER', makkhi: 'MAKKHI_MASTER' });
const BY_PRECEDENCE = { precedence: 1, _id: 1 };

// Which of the source modules this vendor can read right now: actively
// assigned AND switched on platform-wide (the vendor's own flag off only
// makes a module read-only - reading it for an order is still fine).
// @returns {Promise<{ result } | { codes: Set<string> }>}
const fetchReadableModuleCodes = async (companyMasterData, websiteMasterData) => {
    try {
        const result = await moduleMasterService.fetchVisibleModulesForVendor(companyMasterData, websiteMasterData);
        if (!result.isSuccess) return { result };
        return { codes: new Set(result.meta.modules.map((module) => module.code)) };
    } catch (err) {
        throw err;
    }
};

// Codes of the modules actively assigned to the vendor (flags ignored), from
// the cached module catalogue - no database read.
// @returns {Promise<{ result } | { codes: Set<string> }>}
const fetchAssignedModuleCodes = async (companyMasterData) => {
    try {
        const result = await moduleMasterService.fetchAllActiveModules();
        if (!result.isSuccess) return { result };
        const codeById = new Map(result.meta.modules.map((module) => [String(module._id), module.code]));
        const now = new Date();
        const codes = new Set();
        (companyMasterData?.assignedModules || []).forEach((assignment) => {
            if (!moduleMasterService.isAssignmentActive(assignment, now)) return;
            const code = codeById.get(String(assignment.moduleId));
            if (code) codes.add(code);
        });
        return { codes };
    } catch (err) {
        throw err;
    }
};

// Active designs (Embroidery / Makkhi Master) in the vendor's order.
const fetchActiveDesigns = async (Model, vendorId) => {
    try {
        return await Model.find({ vendorId, status: 'A' }, DESIGN_PROJECTION)
            .sort(BY_PRECEDENCE)
            .limit(MAX_DESIGNS)
            .lean();
    } catch (err) {
        throw err;
    }
};

// Active cloth types in the vendor's order, each with its active sub types
// (also in order) when sub types are on.
const fetchClothTypesWithSubTypes = async (vendorId, includeSubTypes) => {
    try {
        const types = await ClothType.find({ vendorId, status: 'A' }, TYPE_PROJECTION)
            .sort(BY_PRECEDENCE)
            .limit(MAX_CLOTH_TYPES)
            .lean();
        if (!includeSubTypes || types.length === 0) {
            return types.map((type) => ({ ...type, subTypes: [] }));
        }

        // One query for every type's sub types - served by the
        // { vendorId, clothTypeId, status, precedence } index.
        const subTypes = await ClothSubType.find(
            { vendorId, clothTypeId: { $in: types.map((type) => type._id) }, status: 'A' },
            SUB_TYPE_PROJECTION
        )
            .sort({ clothTypeId: 1, ...BY_PRECEDENCE })
            .limit(MAX_SUB_TYPES)
            .lean();

        const subTypesByType = new Map();
        subTypes.forEach((subType) => {
            const key = String(subType.clothTypeId);
            if (!subTypesByType.has(key)) subTypesByType.set(key, []);
            subTypesByType.get(key).push({ _id: subType._id, name: subType.name, price: subType.price });
        });
        return types.map((type) => ({ ...type, subTypes: subTypesByType.get(String(type._id)) || [] }));
    } catch (err) {
        throw err;
    }
};

const fetchActiveMeasurements = async (vendorId) => {
    try {
        return await MeasurementMaster.find({ vendorId, status: 'A' }, MEASUREMENT_PROJECTION)
            .sort(BY_PRECEDENCE)
            .limit(MAX_MEASUREMENTS)
            .lean();
    } catch (err) {
        throw err;
    }
};

/**
 * Everything the Create Order screen needs, in one round trip:
 *   clothTypes   - active types (vendor's order) with their price, each with
 *                  its active sub types and their prices (empty when sub
 *                  types are off / the type has none)
 *   measurements - active Measurement Master entries (vendor's order)
 *   embroideries / makkhis - active Embroidery / Makkhi Master entries
 *                  (vendor's order) with price and images, when the module
 *                  is assigned, whatever its on/off flags
 *   features     - which parts are available: a source module that is not
 *                  assigned or is switched off platform-wide simply yields
 *                  nothing; customers.create also needs the vendor's own
 *                  Customers flag (writing a customer)
 *   customerConfig - the customer form's settings (ITS field, bill number
 *                  rules), null when customers cannot be created here
 * Raw ids - the controller encodes them.
 */
const fetchOrderFormData = async (vendorId, websiteMasterData, companyMasterData, companySettingsData) => {
    try {
        const [readable, assigned] = await Promise.all([
            fetchReadableModuleCodes(companyMasterData, websiteMasterData),
            fetchAssignedModuleCodes(companyMasterData)
        ]);
        if (readable.result) return readable.result;
        if (assigned.result) return assigned.result;
        const { codes } = readable;
        const embroideryOn = assigned.codes.has(DESIGN_MODULES.embroidery);
        const makkhiOn = assigned.codes.has(DESIGN_MODULES.makkhi);

        const clothTypesOn = codes.has('TYPES_OF_CLOTHES');
        const subTypesOn = clothTypesOn && !!websiteMasterData?.[SUB_TYPES_FLAG];
        const measurementsOn = codes.has('MEASUREMENT_MASTER');
        const customerSearchOn = codes.has('CUSTOMERS');
        const customerCreateOn = customerSearchOn
            && moduleMasterService.isModuleFeatureEnabled('CUSTOMERS', websiteMasterData, companyMasterData);

        const [clothTypes, measurements, embroideries, makkhis] = await Promise.all([
            clothTypesOn ? fetchClothTypesWithSubTypes(vendorId, subTypesOn) : [],
            measurementsOn ? fetchActiveMeasurements(vendorId) : [],
            embroideryOn ? fetchActiveDesigns(EmbroideryMaster, vendorId) : [],
            makkhiOn ? fetchActiveDesigns(MakkhiMaster, vendorId) : []
        ]);

        return common.returnResult(true, 200, 'Order form data fetched successfully', {
            clothTypes,
            measurements,
            embroideries,
            makkhis,
            features: {
                clothTypes: clothTypesOn,
                subTypes: subTypesOn,
                measurements: measurementsOn,
                embroidery: embroideryOn,
                makkhi: makkhiOn,
                customers: { search: customerSearchOn, create: customerCreateOn }
            },
            customerConfig: customerCreateOn ? customerService.buildFormConfig(companyMasterData, companySettingsData) : null
        });
    } catch (err) {
        throw err;
    }
};

// Customer picker on the order screen (active customers only).
const searchCustomers = async (vendorId, companyMasterData, query) => {
    try {
        return await customerService.searchCustomersForPicker(vendorId, companyMasterData, query);
    } catch (err) {
        throw err;
    }
};

// A new customer typed on the order screen: saved straight away, with the
// Customers module's own rules (limit, bill number, ITS).
const createCustomer = async (vendorId, companyMasterData, companySettingsData, data, userId) => {
    try {
        return await customerService.createCustomer(vendorId, companyMasterData, companySettingsData, data, userId);
    } catch (err) {
        throw err;
    }
};

export default {
    fetchOrderFormData,
    searchCustomers,
    createCustomer
};
