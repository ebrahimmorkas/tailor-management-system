import mongoose from 'mongoose';
import ClothType from '../models/ClothType.js';
import ClothSubType from '../models/ClothSubType.js';
import MeasurementMaster from '../models/MeasurementMaster.js';
import EmbroideryMaster from '../models/EmbroideryMaster.js';
import MakkhiMaster from '../models/MakkhiMaster.js';
import FabricMaster from '../models/FabricMaster.js';
import Customer from '../models/Customer.js';
import Order from '../models/Order.js';
import moduleMasterService from './moduleMasterService.js';
import customerService from './customerService.js';
import fabricStockService from './fabricStockService.js';
import orderNumberService from './orderNumberService.js';
import { settle } from './common/precedenceService.js';
import { STOCK_ENTRY_ROLLS_MAX } from '../models/FabricStockEntry.js';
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
const MAX_FABRICS = 1000;

// Prices travel with the clothes and designs so the screen can work out each
// amount; design images are shown (and opened full size) in the tag picker.
const TYPE_PROJECTION = { name: 1, price: 1 };
const SUB_TYPE_PROJECTION = { name: 1, price: 1, clothTypeId: 1 };
const MEASUREMENT_PROJECTION = { name: 1, code: 1 };
const DESIGN_PROJECTION = { name: 1, code: 1, description: 1, price: 1, images: 1 };
// Fabrics for the order's fabric picker: price per meter and how much is in
// stock (when stock is tracked).
const FABRIC_PROJECTION = { name: 1, code: 1, pricePerMeter: 1, totalMeters: 1, totalRolls: 1, images: 1 };
const FABRIC_MODULE = 'FABRIC_MASTER';
// Float noise allowed when comparing meters.
const EPSILON = 1e-6;
// Attempts at saving an order whose automatic number was taken meanwhile.
const AUTO_NUMBER_ATTEMPTS = 3;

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

// Active fabrics (Fabric Master) in the vendor's order.
const fetchActiveFabrics = async (vendorId) => {
    try {
        return await FabricMaster.find({ vendorId, status: 'A' }, FABRIC_PROJECTION)
            .sort(BY_PRECEDENCE)
            .limit(MAX_FABRICS)
            .lean();
    } catch (err) {
        throw err;
    }
};

/**
 * Which parts of the order screen this vendor has:
 *   clothTypes / subTypes / measurements - read from those modules
 *   embroidery / makkhi - the master is assigned (whatever its flags)
 *   fabrics     - Fabric Master readable: every piece needs a fabric
 *   fabricStock - Fabric Master fully on for the vendor: stock is kept, so
 *                 the rolls a fabric is cut from are picked (and cut on
 *                 save). Off = unlimited stock - priced, nothing cut.
 *   customers   - search / create
 * @returns {Promise<{ result } | { features }>}
 */
const resolveFeatures = async (websiteMasterData, companyMasterData) => {
    try {
        const [readable, assigned] = await Promise.all([
            fetchReadableModuleCodes(companyMasterData, websiteMasterData),
            fetchAssignedModuleCodes(companyMasterData)
        ]);
        if (readable.result) return readable;
        if (assigned.result) return assigned;
        const { codes } = readable;
        const clothTypesOn = codes.has('TYPES_OF_CLOTHES');
        const fabricsOn = codes.has(FABRIC_MODULE);
        const customerSearchOn = codes.has('CUSTOMERS');
        return {
            features: {
                clothTypes: clothTypesOn,
                subTypes: clothTypesOn && !!websiteMasterData?.[SUB_TYPES_FLAG],
                measurements: codes.has('MEASUREMENT_MASTER'),
                embroidery: assigned.codes.has(DESIGN_MODULES.embroidery),
                makkhi: assigned.codes.has(DESIGN_MODULES.makkhi),
                fabrics: fabricsOn,
                fabricStock: fabricsOn && moduleMasterService.isModuleFeatureEnabled(FABRIC_MODULE, websiteMasterData, companyMasterData),
                customers: {
                    search: customerSearchOn,
                    create: customerSearchOn && moduleMasterService.isModuleFeatureEnabled('CUSTOMERS', websiteMasterData, companyMasterData)
                }
            }
        };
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
 *   fabrics      - active Fabric Master entries with price per meter (and
 *                  meters in stock when tracked)
 *   features     - see resolveFeatures
 *   customerConfig - the customer form's settings (ITS field, bill number
 *                  rules), null when customers cannot be created here
 *   orderNumber  - the order number settings (manual = typed on the screen)
 * Raw ids - the controller encodes them.
 */
const fetchOrderFormData = async (vendorId, websiteMasterData, companyMasterData, companySettingsData) => {
    try {
        const resolved = await resolveFeatures(websiteMasterData, companyMasterData);
        if (resolved.result) return resolved.result;
        const { features } = resolved;

        const [clothTypes, measurements, embroideries, makkhis, fabrics] = await Promise.all([
            features.clothTypes ? fetchClothTypesWithSubTypes(vendorId, features.subTypes) : [],
            features.measurements ? fetchActiveMeasurements(vendorId) : [],
            features.embroidery ? fetchActiveDesigns(EmbroideryMaster, vendorId) : [],
            features.makkhi ? fetchActiveDesigns(MakkhiMaster, vendorId) : [],
            features.fabrics ? fetchActiveFabrics(vendorId) : []
        ]);

        return common.returnResult(true, 200, 'Order form data fetched successfully', {
            clothTypes,
            measurements,
            embroideries,
            makkhis,
            fabrics,
            features,
            customerConfig: features.customers.create ? customerService.buildFormConfig(companyMasterData, companySettingsData) : null,
            orderNumber: orderNumberService.resolveOrderNumberSettings(companySettingsData)
        });
    } catch (err) {
        throw err;
    }
};

/**
 * The rolls in stock of one active fabric, for the order's roll picker
 * (only while stock is tracked for the vendor).
 * @returns returnResult - meta { fabric, rolls }
 */
const fetchFabricRolls = async (vendorId, fabricId, websiteMasterData, companyMasterData) => {
    try {
        const resolved = await resolveFeatures(websiteMasterData, companyMasterData);
        if (resolved.result) return resolved.result;
        if (!resolved.features.fabricStock) {
            return common.returnResult(false, 403, 'Fabric stock is not kept for your account, so there are no rolls to pick.');
        }
        const result = await fabricStockService.fetchFabricRolls(vendorId, fabricId, companyMasterData, { includeFinished: false });
        if (!result.isSuccess) return result;
        if (result.meta.fabric.status !== 'A') return common.returnResult(false, 404, 'This fabric is no longer active.');
        return result;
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

// ---------------------------------------------------------------------------
// Saving an order
// ---------------------------------------------------------------------------

const toCents = (value) => {
    try {
        return value === null || value === undefined ? 0 : Math.round(value * 100);
    } catch (err) {
        throw err;
    }
};

const fromCents = (cents) => {
    try {
        return Math.round(cents) / 100;
    } catch (err) {
        throw err;
    }
};

const round2 = (value) => {
    try {
        return Math.round(value * 100) / 100;
    } catch (err) {
        throw err;
    }
};

const byId = (docs) => {
    try {
        return new Map(docs.map((doc) => [String(doc._id), doc]));
    } catch (err) {
        throw err;
    }
};

// Refusal for something picked on the screen that changed since it was loaded.
const stale = (message) => {
    try {
        return common.returnResult(false, 409, `${message} Please reload the page and try again.`);
    } catch (err) {
        throw err;
    }
};

// Every master record the order refers to, active ones only, in a few queries.
const loadOrderMasters = async (vendorId, items, features) => {
    try {
        const ids = { types: new Set(), measurements: new Set(), embroideries: new Set(), makkhis: new Set(), fabrics: new Set() };
        items.forEach((item) => {
            ids.types.add(String(item.clothTypeId));
            item.blocks.forEach((block) => block.sets.forEach((set) => {
                set.measurements.forEach((m) => ids.measurements.add(String(m.measurementId)));
                if (item.includeEmbroidery) set.embroideries.forEach((tag) => ids.embroideries.add(String(tag.designId)));
                if (item.includeMakkhi) set.makkhis.forEach((tag) => ids.makkhis.add(String(tag.designId)));
                set.fabrics.forEach((line) => { if (line.fabricId) ids.fabrics.add(String(line.fabricId)); });
            }));
        });
        const active = (Model, idSet, projection) => (idSet.size
            ? Model.find({ _id: { $in: [...idSet] }, vendorId, status: 'A' }, projection).lean()
            : []);
        const [types, subTypes, measurements, embroideries, makkhis, fabrics] = await Promise.all([
            features.clothTypes ? active(ClothType, ids.types, TYPE_PROJECTION) : [],
            features.subTypes && ids.types.size
                ? ClothSubType.find({ vendorId, clothTypeId: { $in: [...ids.types] }, status: 'A' }, SUB_TYPE_PROJECTION).limit(MAX_SUB_TYPES).lean()
                : [],
            features.measurements ? active(MeasurementMaster, ids.measurements, MEASUREMENT_PROJECTION) : [],
            features.embroidery ? active(EmbroideryMaster, ids.embroideries, { name: 1, code: 1, price: 1 }) : [],
            features.makkhi ? active(MakkhiMaster, ids.makkhis, { name: 1, code: 1, price: 1 }) : [],
            features.fabrics ? active(FabricMaster, ids.fabrics, { name: 1, code: 1, pricePerMeter: 1 }) : []
        ]);
        const subTypesByType = new Map();
        subTypes.forEach((subType) => {
            const key = String(subType.clothTypeId);
            if (!subTypesByType.has(key)) subTypesByType.set(key, new Map());
            subTypesByType.get(key).set(String(subType._id), subType);
        });
        return {
            types: byId(types),
            subTypesByType,
            measurements: byId(measurements),
            designs: { embroidery: byId(embroideries), makkhi: byId(makkhis) },
            fabrics: byId(fabrics)
        };
    } catch (err) {
        throw err;
    }
};

// Tags of one kind on a set -> the saved tags + their amount (cents), or { error }.
const buildDesignTags = (tags, catalog, label, quantity, where) => {
    try {
        let used = 0;
        let cents = 0;
        const saved = [];
        for (const tag of tags) {
            const design = catalog.get(String(tag.designId));
            if (!design) return { error: `${where}: a ${label.toLowerCase()} picked is no longer active. Please reload the page and try again.` };
            used += tag.pieces;
            const amount = tag.pieces * toCents(design.price);
            cents += amount;
            saved.push({ designId: design._id, name: design.name, code: design.code || null, price: design.price ?? null, pieces: tag.pieces, amount: fromCents(amount) });
        }
        if (used > quantity) {
            return { error: `${where}: ${label} is set on ${used} pieces, but this measurement has only ${quantity}.` };
        }
        return { saved, cents };
    } catch (err) {
        throw err;
    }
};

// Fabric rows of a set -> the saved rows + their amount (cents), or { error }.
// cuts: fabricId -> { fabric, byRoll: rollId -> meters } for the whole
// order, added to here.
const buildFabricLines = (lines, masters, features, quantity, where, cuts) => {
    try {
        if (!features.fabrics) {
            if (lines.length) return { error: `${where}: fabrics cannot be chosen for your account.` };
            return { saved: [], cents: 0 };
        }
        if (lines.length === 0) return { error: `${where}: choose the fabric for its pieces.` };
        const pieces = lines.reduce((sum, line) => sum + line.pieces, 0);
        if (pieces !== quantity) {
            return { error: `${where}: the fabrics cover ${pieces} piece${pieces === 1 ? '' : 's'}, but this measurement has ${quantity}. Every piece needs exactly one fabric.` };
        }

        let cents = 0;
        const saved = [];
        for (const line of lines) {
            if (line.source === 'customer') {
                saved.push({
                    source: 'customer',
                    fabricId: null,
                    fabricName: null,
                    fabricCode: null,
                    pricePerMeter: null,
                    pieces: line.pieces,
                    metersPerPiece: line.metersPerPiece,
                    totalMeters: line.metersPerPiece === null ? null : round2(line.pieces * line.metersPerPiece),
                    amount: 0,
                    rolls: []
                });
                continue;
            }
            const fabric = masters.fabrics.get(String(line.fabricId));
            if (!fabric) return { error: `${where}: a fabric picked is no longer active. Please reload the page and try again.` };
            const totalMeters = round2(line.pieces * line.metersPerPiece);
            const amount = Math.round(totalMeters * toCents(fabric.pricePerMeter));
            cents += amount;

            let rolls = [];
            if (features.fabricStock) {
                if (line.rolls.length === 0) return { error: `${where}: pick the rolls "${fabric.name}" is cut from.` };
                const picked = round2(line.rolls.reduce((sum, roll) => sum + roll.meters, 0));
                if (Math.abs(picked - totalMeters) > EPSILON) {
                    return { error: `${where}: "${fabric.name}" needs ${totalMeters} m, but ${picked} m is picked from its rolls.` };
                }
                const fabricKey = String(fabric._id);
                if (!cuts.has(fabricKey)) cuts.set(fabricKey, { fabric, byRoll: new Map() });
                const { byRoll } = cuts.get(fabricKey);
                line.rolls.forEach((roll) => {
                    const key = String(roll.rollId);
                    byRoll.set(key, round2((byRoll.get(key) || 0) + roll.meters));
                });
                // Roll number / size are filled in once the rolls are read.
                rolls = line.rolls.map((roll) => ({ rollId: roll.rollId, meters: roll.meters }));
            } else if (line.rolls.length) {
                return { error: `${where}: fabric stock is not kept for your account, so no rolls can be picked.` };
            }

            saved.push({
                source: 'shop',
                fabricId: fabric._id,
                fabricName: fabric.name,
                fabricCode: fabric.code,
                pricePerMeter: fabric.pricePerMeter ?? null,
                pieces: line.pieces,
                metersPerPiece: line.metersPerPiece,
                totalMeters,
                amount: fromCents(amount),
                rolls
            });
        }
        return { saved, cents };
    } catch (err) {
        throw err;
    }
};

const DESIGN_FIELDS = Object.freeze([['embroidery', 'embroideries', 'Embroidery'], ['makkhi', 'makkhis', 'Makkhi']]);

// One set as saved, with its designs' and fabrics' amounts (cents), or { result }.
const buildSet = (set, masters, features, include, where, cuts) => {
    try {
        const measurements = [];
        for (const value of set.measurements) {
            const measurement = masters.measurements.get(String(value.measurementId));
            if (!measurement) return { result: stale(`${where}: a measurement field is no longer active.`) };
            measurements.push({ measurementId: measurement._id, name: measurement.name, code: measurement.code || null, value: value.value });
        }

        const tags = {};
        let designsCents = 0;
        for (const [kind, field, label] of DESIGN_FIELDS) {
            tags[field] = [];
            if (!include[kind]) continue;
            const builtTags = buildDesignTags(set[field], masters.designs[kind], label, set.quantity, where);
            if (builtTags.error) return { result: common.returnResult(false, 400, builtTags.error) };
            tags[field] = builtTags.saved;
            designsCents += builtTags.cents;
        }

        const fabrics = buildFabricLines(set.fabrics, masters, features, set.quantity, where, cuts);
        if (fabrics.error) return { result: common.returnResult(false, 400, fabrics.error) };

        return {
            set: { quantity: set.quantity, description: set.description, measurements, ...tags, fabrics: fabrics.saved },
            designsCents,
            fabricCents: fabrics.cents
        };
    } catch (err) {
        throw err;
    }
};

// One block (sub type) as saved with its amounts, or { result }.
const buildBlock = (block, clothType, subType, masters, features, include, cuts) => {
    try {
        const unitPrice = subType ? (subType.price ?? null) : (clothType.price ?? null);
        const blockName = subType ? `${clothType.name} › ${subType.name}` : clothType.name;
        const sets = [];
        let quantity = 0;
        let designsCents = 0;
        let fabricCents = 0;
        for (const [index, set] of block.sets.entries()) {
            const built = buildSet(set, masters, features, include, `${blockName} › Measurement ${index + 1}`, cuts);
            if (built.result) return built;
            sets.push(built.set);
            quantity += set.quantity;
            designsCents += built.designsCents;
            fabricCents += built.fabricCents;
        }
        const stitchingCents = quantity * toCents(unitPrice);
        const calculatedCents = stitchingCents + designsCents + fabricCents;
        const amountCents = block.amount === null ? calculatedCents : toCents(block.amount);
        return {
            amountCents,
            block: {
                subTypeId: subType ? subType._id : null,
                subTypeName: subType ? subType.name : null,
                unitPrice,
                quantity,
                stitchingAmount: fromCents(stitchingCents),
                designsAmount: fromCents(designsCents),
                fabricAmount: fromCents(fabricCents),
                calculatedAmount: fromCents(calculatedCents),
                amount: fromCents(amountCents),
                amountOverridden: block.amount !== null,
                sets
            }
        };
    } catch (err) {
        throw err;
    }
};

/**
 * The order as it will be saved (prices from the masters, amounts worked
 * out), plus what it cuts from which rolls - or a refusal.
 * @returns {{ result } | { items, totalQuantity, totalCents, cuts }}
 */
const buildOrderItems = (items, masters, features) => {
    try {
        const cuts = new Map();
        const built = [];
        let totalQuantity = 0;
        let totalCents = 0;

        for (const item of items) {
            const clothType = masters.types.get(String(item.clothTypeId));
            if (!clothType) return { result: stale('A cloth picked is no longer active.') };
            const subTypes = masters.subTypesByType.get(String(clothType._id)) || new Map();
            const hasSubTypes = features.subTypes && subTypes.size > 0;
            const include = {
                embroidery: item.includeEmbroidery && features.embroidery,
                makkhi: item.includeMakkhi && features.makkhi
            };
            if (!hasSubTypes && (item.blocks.length !== 1 || item.blocks[0].subTypeId !== null)) {
                return { result: stale(`The sub types of ${clothType.name} have changed.`) };
            }

            const blocks = [];
            let itemQuantity = 0;
            let itemCents = 0;
            for (const block of item.blocks) {
                let subType = null;
                if (hasSubTypes) {
                    subType = block.subTypeId ? subTypes.get(String(block.subTypeId)) : null;
                    if (!subType) return { result: stale(`A sub type of ${clothType.name} is no longer active.`) };
                }
                const builtBlock = buildBlock(block, clothType, subType, masters, features, include, cuts);
                if (builtBlock.result) return builtBlock;
                blocks.push(builtBlock.block);
                itemQuantity += builtBlock.block.quantity;
                itemCents += builtBlock.amountCents;
            }

            built.push({
                clothTypeId: clothType._id,
                clothTypeName: clothType.name,
                includeEmbroidery: include.embroidery,
                includeMakkhi: include.makkhi,
                quantity: itemQuantity,
                subtotal: fromCents(itemCents),
                blocks
            });
            totalQuantity += itemQuantity;
            totalCents += itemCents;
        }

        for (const { fabric, byRoll } of cuts.values()) {
            if (byRoll.size > STOCK_ENTRY_ROLLS_MAX) {
                return { result: common.returnResult(false, 400, `One order can cut at most ${STOCK_ENTRY_ROLLS_MAX} rolls of "${fabric.name}".`) };
            }
        }
        return { items: built, totalQuantity, totalCents, cuts };
    } catch (err) {
        throw err;
    }
};

// The order's customer as saved on it, or a refusal.
const resolveOrderCustomer = async (vendorId, customerId, features) => {
    try {
        if (!features.customers.search) {
            return customerId ? { result: common.returnResult(false, 403, 'Customers cannot be chosen for your account.') } : { customer: null };
        }
        if (!customerId) return { result: common.returnResult(false, 400, 'Choose the customer for this order.') };
        const customer = await Customer.findOne({ _id: customerId, vendorId, status: 'A' }, { name: 1, billNumber: 1, phoneNumber: 1 }).lean();
        if (!customer) return { result: stale('The customer chosen is no longer active.') };
        return { customer };
    } catch (err) {
        throw err;
    }
};

// Fills each saved roll cut with the roll's number and size (read while the
// cuts were planned).
const fillRollDetails = (items, rollsById) => {
    try {
        items.forEach((item) => item.blocks.forEach((block) => block.sets.forEach((set) => set.fabrics.forEach((line) => {
            line.rolls = line.rolls.map((cut) => {
                const roll = rollsById.get(String(cut.rollId));
                return { rollId: roll._id, rollNumber: roll.rollNumber, rollSize: roll.rollSize, meters: cut.meters };
            });
        }))));
    } catch (err) {
        throw err;
    }
};

const isDuplicateOrderNumber = (error) => {
    try {
        return error?.code === 11000 && !!(error.keyPattern?.orderNumber || error.keyValue?.orderNumber);
    } catch (err) {
        throw err;
    }
};

// Undoes the cuts made so far, newest first.
const undoCuts = async (undos) => {
    try {
        for (const undo of [...undos].reverse()) await undo();
    } catch (err) {
        throw err;
    }
};

/**
 * Cuts the order's rolls and saves it, under the stock lock of every fabric
 * it cuts. Nothing is cut unless every roll can give its meters; if the
 * order itself is then not saved, every cut is undone. The order number is
 * taken only once the stock is known to be enough (nextNumber), so a
 * refused order does not use one up.
 * @param {() => Promise<Object>} nextNumber - returnResult with meta.orderNumber
 * @returns returnResult - meta { order } | failure (meta.duplicateNumber
 *   when the order number was taken meanwhile)
 */
const cutAndSave = async (vendorId, doc, cuts, userId, nextNumber) => {
    try {
        const run = async () => {
            try {
                // 1. Check everything before cutting anything.
                const plans = [];
                const rollsById = new Map();
                for (const { fabric, byRoll } of cuts.values()) {
                    const live = await fabricStockService.findLiveFabric(vendorId, fabric._id);
                    if (!live || live.status !== 'A') return stale(`The fabric "${fabric.name}" is no longer active.`);
                    const plan = await fabricStockService.planOrderCuts(vendorId, live, byRoll);
                    if (!plan.isSuccess) return plan;
                    plan.meta.changes.forEach(({ roll }) => rollsById.set(String(roll._id), roll));
                    plans.push({ fabric: live, changes: plan.meta.changes });
                }
                fillRollDetails(doc.items, rollsById);

                const numbered = await nextNumber();
                if (!numbered.isSuccess) return numbered;
                doc.orderNumber = numbered.meta.orderNumber;

                // 2. Cut, fabric by fabric (undone if a later step fails).
                const undos = [];
                for (const { fabric, changes } of plans) {
                    const outcome = await settle(fabricStockService.cutRollsForOrder(vendorId, fabric, changes, userId, {
                        orderId: doc._id, orderNumber: doc.orderNumber, entryDate: doc.orderDate
                    }));
                    if (outcome.error || !outcome.value.isSuccess) {
                        await undoCuts(undos);
                        if (outcome.error) throw outcome.error;
                        return outcome.value;
                    }
                    undos.push(outcome.value.meta.undo);
                }

                // 3. The order itself.
                const saved = await settle(Order.create(doc));
                if (saved.error) {
                    await undoCuts(undos);
                    if (isDuplicateOrderNumber(saved.error)) {
                        return common.returnResult(false, 409, orderNumberService.MESSAGES.taken(doc.orderNumber), { duplicateNumber: true });
                    }
                    throw saved.error;
                }
                return common.returnResult(true, 201, `Order ${doc.orderNumber} saved`, { order: saved.value.toObject() });
            } catch (err) {
                throw err;
            }
        };
        if (cuts.size === 0) return await run();
        return await fabricStockService.withFabricsLock(vendorId, [...cuts.keys()], run);
    } catch (err) {
        throw err;
    }
};

/**
 * Saves a new order. Everything is checked against the masters as they are
 * now and every price / amount is worked out here (the screen's figures are
 * only a preview); a typed-over amount is kept as typed. Fabric from the
 * shop's stock is cut from the rolls picked, recorded in Fabric Stock
 * history as "Used for order".
 * @param {Object} data - validated createOrderSchema, ids decoded
 * @returns returnResult - meta { order }
 */
const createOrder = async (vendorId, data, userId, { websiteMasterData, companyMasterData, companySettingsData }) => {
    try {
        const resolved = await resolveFeatures(websiteMasterData, companyMasterData);
        if (resolved.result) return resolved.result;
        const { features } = resolved;
        if (!features.clothTypes) return common.returnResult(false, 403, 'Types of Clothes is not available for your account, so an order cannot be taken.');

        const settings = orderNumberService.resolveOrderNumberSettings(companySettingsData);
        const isAuto = settings.generationMode === 'auto';
        if (!isAuto) {
            if (!data.orderNumber) return common.returnResult(false, 400, 'Order number is required.');
            const ruleError = orderNumberService.getOrderNumberError(data.orderNumber, settings);
            if (ruleError) return common.returnResult(false, 400, ruleError);
            const available = await orderNumberService.checkOrderNumberAvailable(vendorId, data.orderNumber);
            if (!available.isSuccess) return available;
        }

        const customer = await resolveOrderCustomer(vendorId, data.customerId, features);
        if (customer.result) return customer.result;

        const masters = await loadOrderMasters(vendorId, data.items, features);
        const built = buildOrderItems(data.items, masters, features);
        if (built.result) return built.result;

        const orderDate = new Date();
        const nextNumber = isAuto
            ? () => orderNumberService.generateOrderNumber(vendorId, settings)
            : async () => common.returnResult(true, 200, 'Order number typed', { orderNumber: data.orderNumber });
        for (let attempt = 1; attempt <= (isAuto ? AUTO_NUMBER_ATTEMPTS : 1); attempt += 1) {
            const doc = {
                _id: new mongoose.Types.ObjectId(),
                vendorId,
                // Set by cutAndSave (nextNumber).
                orderNumber: null,
                orderDate,
                customerId: customer.customer?._id ?? null,
                customer: {
                    name: customer.customer?.name ?? null,
                    billNumber: customer.customer?.billNumber ?? null,
                    phoneNumber: customer.customer?.phoneNumber ?? null
                },
                // Roll numbers / sizes are (re)filled from each attempt's check.
                items: built.items,
                totalQuantity: built.totalQuantity,
                totalAmount: fromCents(built.totalCents),
                status: 'A',
                createdBy: userId || null,
                activeMarkedBy: userId || null,
                activeMarkedDate: orderDate
            };
            const result = await cutAndSave(vendorId, doc, built.cuts, userId, nextNumber);
            if (!(isAuto && result.meta?.duplicateNumber)) return result;
        }
        return common.returnResult(false, 503, 'Could not give this order a number right now. Please try again.');
    } catch (err) {
        throw err;
    }
};

export default {
    fetchOrderFormData,
    fetchFabricRolls,
    createOrder,
    searchCustomers,
    createCustomer
};
