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
import customerMeasurementService from './customerMeasurementService.js';
import fabricStockService from './fabricStockService.js';
import orderNumberService from './orderNumberService.js';
import orderProgressService from './orderProgressService.js';
import FabricRoll from '../models/FabricRoll.js';
import precedenceService, { settle, LIVE_STATUSES, BUSY_MESSAGE } from './common/precedenceService.js';
import { STOCK_ENTRY_ROLLS_MAX } from '../models/FabricStockEntry.js';
import { ORDERS_LIMIT_WHEN_MISSING } from '../models/Order.js';
import { DEFAULT_TIMEZONE, monthRange, startOfDay, toDayString } from '../utils/zonedDate.js';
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
const DESIGN_PROJECTION = { name: 1, embroideryType: 1, code: 1, description: 1, price: 1, images: 1 };
// Fabrics for the order's fabric picker: price per meter and how much is in
// stock (when stock is tracked).
const FABRIC_PROJECTION = { name: 1, code: 1, pricePerMeter: 1, totalMeters: 1, totalRolls: 1, images: 1 };
const FABRIC_MODULE = 'FABRIC_MASTER';
const PROFILES_MODULE = 'CUSTOMER_MEASUREMENTS';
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
 *   fabrics     - Fabric Master readable: every piece needs a fabric. Off =
 *                 only the customer's own cloth can be noted (optional)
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
        const profilesOn = codes.has(PROFILES_MODULE);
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
                },
                // Customer Measurements: fill the order from them / keep them up to date.
                profiles: {
                    read: profilesOn,
                    write: profilesOn && moduleMasterService.isModuleFeatureEnabled(PROFILES_MODULE, websiteMasterData, companyMasterData),
                    multiple: profilesOn && !!(websiteMasterData?.isMultipleMeasurementProfilesOn && companyMasterData?.isMultipleMeasurementProfilesOn)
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
            features.embroidery ? active(EmbroideryMaster, ids.embroideries, { name: 1, embroideryType: 1, code: 1, price: 1 }) : [],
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
            saved.push({
                designId: design._id,
                name: design.name,
                code: design.code || null,
                embroideryType: design.embroideryType ?? null,
                price: design.price ?? null,
                pieces: tag.pieces,
                amount: fromCents(amount)
            });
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
        const pieces = lines.reduce((sum, line) => sum + line.pieces, 0);
        if (!features.fabrics) {
            // No Fabric Master: only the cloth the customer brought can be
            // noted, for some or all of the pieces.
            if (lines.some((line) => line.source !== 'customer')) return { error: `${where}: shop fabrics cannot be chosen for your account.` };
            if (pieces > quantity) {
                return { error: `${where}: the customer's fabric covers ${pieces} pieces, but this measurement has only ${quantity}.` };
            }
        } else if (lines.length === 0) {
            return { error: `${where}: choose the fabric for its pieces.` };
        } else if (pieces !== quantity) {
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
                    metersBrought: line.metersBrought,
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
                metersBrought: null,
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
            set: { key: set.key, quantity: set.quantity, description: set.description, measurements, ...tags, fabrics: fabrics.saved },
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
            // Sub types are only loaded while they are on (and, on an edit,
            // as the order had them) - so "has any" decides the cloth's shape.
            const subTypes = masters.subTypesByType.get(String(clothType._id)) || new Map();
            const hasSubTypes = subTypes.size > 0;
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

// The order's customer as saved on it, or a refusal. kept: on an edit, the
// customer the order already has - kept as saved (even if no longer active).
const resolveOrderCustomer = async (vendorId, customerId, features, kept = null) => {
    try {
        if (kept && customerId && String(kept._id) === String(customerId)) return { customer: kept };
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
 * The delivery date to save: the start of that day (shop timezone), or
 * null. Refused before the order date.
 * @param {string|null} day - 'YYYY-MM-DD'
 * @param {Date} orderDate
 * @returns {{ date: Date|null, result?: Object }}
 */
const resolveDeliveryDate = (day, orderDate) => {
    try {
        if (!day) return { date: null };
        if (day < toDayString(orderDate, DEFAULT_TIMEZONE)) {
            return { date: null, result: common.returnResult(false, 400, 'Delivery date cannot be before the order date.') };
        }
        return { date: startOfDay(day, DEFAULT_TIMEZONE) };
    } catch (err) {
        throw err;
    }
};

/**
 * The payment to save, or a refusal: the advance cannot be more than the
 * order's total. A method without its amount (nothing paid in advance /
 * nothing left to pay) means nothing, so it is not kept.
 * @param {Object|undefined} payment - { advance, advanceMethod, balanceMethod }
 * @param {number} totalCents - the order's total
 * @returns {{ payment } | { result }}
 */
const resolvePayment = (payment, totalCents) => {
    try {
        const advanceCents = toCents(payment?.advance);
        if (advanceCents > totalCents) {
            return { result: common.returnResult(false, 400, `The advance (${fromCents(advanceCents)}) cannot be more than the order's total (${fromCents(totalCents)}).`) };
        }
        return {
            payment: {
                advance: payment?.advance ?? null,
                advanceMethod: advanceCents > 0 ? (payment.advanceMethod ?? null) : null,
                balanceMethod: totalCents > advanceCents ? (payment?.balanceMethod ?? null) : null
            }
        };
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
const createOrder = async (vendorId, data, userId, { websiteMasterData, companyMasterData, companySettingsData, actorName = null }) => {
    try {
        const resolved = await resolveFeatures(websiteMasterData, companyMasterData);
        if (resolved.result) return resolved.result;
        const { features } = resolved;
        if (!features.clothTypes) return common.returnResult(false, 403, 'Types of Clothes is not available for your account, so an order cannot be taken.');

        const limitRefusal = await checkOrderLimits(vendorId, companyMasterData);
        if (limitRefusal) return limitRefusal;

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

        orderProgressService.assignSetKeys(data.items);
        const masters = await loadOrderMasters(vendorId, data.items, features);
        const built = buildOrderItems(data.items, masters, features);
        if (built.result) return built.result;
        const paid = resolvePayment(data.payment, built.totalCents);
        if (paid.result) return paid.result;
        // Each cloth starts on the vendor's default flow (changed on the work screen).
        await orderProgressService.applyItemFlows(vendorId, built.items);

        const orderDate = new Date();
        const delivery = resolveDeliveryDate(data.deliveryDate, orderDate);
        if (delivery.result) return delivery.result;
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
                deliveryDate: delivery.date,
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
                payment: paid.payment,
                status: 'A',
                createdBy: userId || null,
                activeMarkedBy: userId || null,
                activeMarkedDate: orderDate
            };
            const result = await cutAndSave(vendorId, doc, built.cuts, userId, nextNumber);
            if (result.isSuccess) {
                const note = await customerMeasurementService.syncFromOrder(
                    vendorId, result.meta.order, data.items, { _id: userId, name: actorName }, websiteMasterData, companyMasterData
                );
                return { ...result, meta: { ...result.meta, measurementsNote: note.trim() || null } };
            }
            if (!(isAuto && result.meta?.duplicateNumber)) return result;
        }
        return common.returnResult(false, 503, 'Could not give this order a number right now. Please try again.');
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Limits (CompanyMaster)
//   numberOfOrdersAllowed        - active + inactive orders
//   numberOfOrdersAllowedInMonth - orders taken this calendar month (IST),
//                                  deleted ones included
// null = no limit; not set at all = ORDERS_LIMIT_WHEN_MISSING.
// ---------------------------------------------------------------------------

const LIMIT_FIELDS = Object.freeze({ total: 'numberOfOrdersAllowed', month: 'numberOfOrdersAllowedInMonth' });
const ALL_STATUSES = Object.freeze(['A', 'I', 'D']);

const resolveLimit = (companyMasterData, field) => {
    try {
        const limit = companyMasterData?.[field];
        return limit === undefined ? ORDERS_LIMIT_WHEN_MISSING : limit;
    } catch (err) {
        throw err;
    }
};

// Both counts are served by the { vendorId, status, orderDate } index.
const countOrders = async (vendorId, { total = true, month = true } = {}) => {
    try {
        const range = monthRange(new Date(), DEFAULT_TIMEZONE);
        const [totalCount, monthCount] = await Promise.all([
            total ? Order.countDocuments({ vendorId, status: { $in: LIVE_STATUSES } }) : null,
            month ? Order.countDocuments({ vendorId, status: { $in: ALL_STATUSES }, orderDate: { $gte: range.start, $lt: range.end } }) : null
        ]);
        return { total: totalCount, month: monthCount };
    } catch (err) {
        throw err;
    }
};

const usageOf = (used, limit) => {
    try {
        return { used, limit, remaining: limit === null ? null : Math.max(limit - used, 0) };
    } catch (err) {
        throw err;
    }
};

/**
 * How many orders the vendor has against both limits.
 * @returns returnResult - meta { usage: { total, month } } - each { used, limit, remaining }
 */
const fetchUsage = async (vendorId, companyMasterData) => {
    try {
        const counts = await countOrders(vendorId);
        return common.returnResult(true, 200, 'Order usage fetched successfully', {
            usage: {
                total: usageOf(counts.total, resolveLimit(companyMasterData, LIMIT_FIELDS.total)),
                month: usageOf(counts.month, resolveLimit(companyMasterData, LIMIT_FIELDS.month))
            }
        });
    } catch (err) {
        throw err;
    }
};

// A refusal when either limit is reached, else null. Unlimited ones are not counted.
const checkOrderLimits = async (vendorId, companyMasterData) => {
    try {
        const totalLimit = resolveLimit(companyMasterData, LIMIT_FIELDS.total);
        const monthLimit = resolveLimit(companyMasterData, LIMIT_FIELDS.month);
        if (totalLimit === null && monthLimit === null) return null;
        if (totalLimit === 0 || monthLimit === 0) {
            return common.returnResult(false, 403, 'Your plan does not include taking orders. Contact support to raise the limit.');
        }
        const counts = await countOrders(vendorId, { total: totalLimit !== null, month: monthLimit !== null });
        if (totalLimit !== null && counts.total >= totalLimit) {
            return common.returnResult(false, 403, `You can have at most ${totalLimit} orders. Delete one or contact support to raise the limit.`);
        }
        if (monthLimit !== null && counts.month >= monthLimit) {
            return common.returnResult(false, 403, `You can take at most ${monthLimit} orders in a month, and this month's are used up (deleted orders count too). Contact support to raise the limit.`);
        }
        return null;
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Orders list / one order
// ---------------------------------------------------------------------------

const LIST_PROJECTION = Object.freeze({
    orderNumber: 1, orderDate: 1, deliveryDate: 1, customer: 1, totalQuantity: 1, totalAmount: 1, status: 1, workStage: 1, deliveredQuantity: 1, createdAt: 1, updatedAt: 1
});
// Each served by an index starting { vendorId, status }.
const LIST_SORTS = Object.freeze({
    newest: { orderDate: -1, _id: -1 },
    oldest: { orderDate: 1, _id: 1 },
    amountHigh: { totalAmount: -1, _id: -1 },
    amountLow: { totalAmount: 1, _id: 1 }
});

const escapeRegex = (text) => {
    try {
        return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    } catch (err) {
        throw err;
    }
};

// Order number, customer name, phone or bill number - starts with / contains.
const buildListSearchFilter = (search, searchMode) => {
    try {
        if (!search) return {};
        const pattern = `${searchMode === 'contains' ? '' : '^'}${escapeRegex(search)}`;
        return {
            $or: [
                { orderNumber: { $regex: pattern.toUpperCase() } },
                { 'customer.name': { $regex: pattern, $options: 'i' } },
                { 'customer.phoneNumber': { $regex: pattern } },
                { 'customer.billNumber': { $regex: pattern, $options: 'i' } }
            ]
        };
    } catch (err) {
        throw err;
    }
};

// Whether fabric stock is kept for the vendor right now.
const isStockTracked = async (websiteMasterData, companyMasterData) => {
    try {
        const resolved = await resolveFeatures(websiteMasterData, companyMasterData);
        return !resolved.result && resolved.features.fabricStock;
    } catch (err) {
        throw err;
    }
};

/**
 * The orders list (active / inactive), with the usage against both limits.
 * hasStockCuts: the order still has fabric cut from stock (only while stock
 * is tracked) - deleting it then asks whether to return the fabric.
 * @param {Object} query - validated listOrdersQuerySchema
 * @returns returnResult - meta { orders, pagination, usage, stockTracked }
 */
const fetchOrders = async (vendorId, websiteMasterData, companyMasterData, query) => {
    try {
        const { page, limit, search, searchMode, status, sortBy, fromDate, toDate, workStage } = query;
        const filter = buildListSearchFilter(search, searchMode);
        if (workStage && workStage !== 'all') filter.workStage = workStage;
        if (fromDate || toDate) {
            filter.orderDate = {};
            if (fromDate) filter.orderDate.$gte = fromDate;
            if (toDate) filter.orderDate.$lte = toDate;
        }

        const [listResult, usageResult, stockTracked] = await Promise.all([
            common.getDocuments(Order, vendorId, filter, {
                status: status === 'all' ? LIVE_STATUSES : status,
                sort: LIST_SORTS[sortBy] || LIST_SORTS.newest,
                select: LIST_PROJECTION,
                page,
                limit
            }),
            fetchUsage(vendorId, companyMasterData),
            isStockTracked(websiteMasterData, companyMasterData)
        ]);
        if (!listResult.isSuccess) return listResult;

        const { documents, total } = listResult.meta;
        const withCuts = stockTracked
            ? await fabricStockService.fetchOrdersWithCuts(vendorId, documents.map((order) => order._id))
            : new Set();
        return common.returnResult(true, 200, 'Orders fetched successfully', {
            orders: documents.map((order) => ({ ...order, hasStockCuts: withCuts.has(String(order._id)) })),
            pagination: {
                total,
                page: listResult.meta.page,
                limit: listResult.meta.limit,
                totalPages: Math.max(Math.ceil(total / listResult.meta.limit), 1)
            },
            usage: usageResult.meta.usage,
            stockTracked
        });
    } catch (err) {
        throw err;
    }
};

const findLiveOrder = async (vendorId, orderId, projection = null) => {
    try {
        return await Order.findOne({ _id: orderId, vendorId, status: { $in: LIVE_STATUSES } }, projection).lean();
    } catch (err) {
        throw err;
    }
};

/**
 * One order as saved, for the read-only view: who took / last changed it,
 * and whether it still has fabric cut from stock.
 * @returns returnResult - meta { order, createdByName, updatedByName, hasStockCuts, stockTracked }
 */
const fetchOrderById = async (vendorId, orderId, websiteMasterData, companyMasterData) => {
    try {
        const order = await findLiveOrder(vendorId, orderId, { vendorId: 0, __v: 0 });
        if (!order) return common.returnResult(false, 404, 'Order not found.');
        const [names, stockTracked] = await Promise.all([
            fabricStockService.fetchUserNames(vendorId, [order.createdBy, order.updatedBy]),
            isStockTracked(websiteMasterData, companyMasterData)
        ]);
        const cuts = stockTracked ? await fabricStockService.fetchOrderNetCuts(vendorId, order._id) : new Map();
        return common.returnResult(true, 200, 'Order fetched successfully', {
            order,
            createdByName: names[String(order.createdBy)] ?? null,
            updatedByName: order.updatedBy ? names[String(order.updatedBy)] ?? null : null,
            hasStockCuts: cuts.size > 0,
            stockTracked
        });
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Editing
// What the order already has stays as it was saved - its name and price at
// the time - even when the master has since changed its price, or is no
// longer active. Only what the edit adds comes from the masters as they are
// now (active ones only). The order number and date never change.
// ---------------------------------------------------------------------------

const BUSY_ORDER_MESSAGE = 'This order is being changed by another request. Please try again in a moment.';

// Runs fn with this order locked, so two edits / an edit and a delete never
// change its stock at the same time.
const withOrderLock = async (vendorId, orderId, fn) => {
    try {
        const result = await precedenceService.withScopeLocks(vendorId, [{ Model: Order, scope: { orderId: String(orderId) } }], fn);
        if (!result.isSuccess && result.statusCode === 409 && result.message === BUSY_MESSAGE) {
            return common.returnResult(false, 409, BUSY_ORDER_MESSAGE);
        }
        return result;
    } catch (err) {
        throw err;
    }
};

/**
 * Everything a saved order refers to, as saved:
 *   clothTypes   - clothTypeId -> { _id, name, ownPrice (undefined = the
 *                  cloth's own block is not on the order), usesSubTypes,
 *                  subTypes: subTypeId -> { _id, name, price } }
 *   measurements / designs.{embroidery, makkhi} / fabrics - id -> as saved
 *   includes     - { embroidery, makkhi }: some cloth includes that kind
 *   hasShopFabric (some pieces are cut from the shop's fabric), rollInfo (rollId -> { _id, rollNumber, rollSize }), customer
 */
const buildOrderSnapshot = (order) => {
    try {
        const snapshot = {
            clothTypes: new Map(),
            measurements: new Map(),
            designs: { embroidery: new Map(), makkhi: new Map() },
            fabrics: new Map(),
            includes: { embroidery: false, makkhi: false },
            hasShopFabric: false,
            rollInfo: new Map(),
            customer: order.customerId ? { _id: order.customerId, ...order.customer } : null
        };
        const addTags = (tags, catalog) => tags.forEach((tag) => catalog.set(String(tag.designId), {
            _id: tag.designId,
            name: tag.name,
            code: tag.code,
            price: tag.price ?? null,
            // Left out when not saved, so the master's type now is used.
            ...(tag.embroideryType ? { embroideryType: tag.embroideryType } : {})
        }));
        order.items.forEach((item) => {
            const cloth = { _id: item.clothTypeId, name: item.clothTypeName, ownPrice: undefined, usesSubTypes: false, subTypes: new Map() };
            if (item.includeEmbroidery) snapshot.includes.embroidery = true;
            if (item.includeMakkhi) snapshot.includes.makkhi = true;
            item.blocks.forEach((block) => {
                if (block.subTypeId) {
                    cloth.usesSubTypes = true;
                    cloth.subTypes.set(String(block.subTypeId), { _id: block.subTypeId, name: block.subTypeName, price: block.unitPrice ?? null });
                } else {
                    cloth.ownPrice = block.unitPrice ?? null;
                }
                block.sets.forEach((set) => {
                    set.measurements.forEach((m) => snapshot.measurements.set(String(m.measurementId), { _id: m.measurementId, name: m.name, code: m.code }));
                    addTags(set.embroideries, snapshot.designs.embroidery);
                    addTags(set.makkhis, snapshot.designs.makkhi);
                    set.fabrics.forEach((line) => {
                        if (line.source === 'shop' && line.fabricId) {
                            snapshot.hasShopFabric = true;
                            snapshot.fabrics.set(String(line.fabricId), {
                                _id: line.fabricId, name: line.fabricName, code: line.fabricCode, pricePerMeter: line.pricePerMeter ?? null
                            });
                        }
                        line.rolls.forEach((cut) => snapshot.rollInfo.set(String(cut.rollId), { _id: cut.rollId, rollNumber: cut.rollNumber, rollSize: cut.rollSize }));
                    });
                });
            });
            snapshot.clothTypes.set(String(item.clothTypeId), cloth);
        });
        return snapshot;
    } catch (err) {
        throw err;
    }
};

// What the edit may use: the vendor's features now, plus whatever the order
// already uses (a design kind / shop fabrics that are no longer available stay
// editable on it). Stock tracking is never widened - it is as it is now.
const editFeatures = (features, snapshot) => {
    try {
        return {
            ...features,
            embroidery: features.embroidery || snapshot.includes.embroidery,
            makkhi: features.makkhi || snapshot.includes.makkhi,
            fabrics: features.fabrics || snapshot.hasShopFabric,
            subTypes: features.subTypes || [...snapshot.clothTypes.values()].some((cloth) => cloth.usesSubTypes)
        };
    } catch (err) {
        throw err;
    }
};

// The masters (active ones, loadOrderMasters) with the order's own records
// laid over them. A cloth keeps the shape it has on the order: with sub
// types (the active ones + its own) or without.
const mergeSnapshot = (masters, snapshot) => {
    try {
        snapshot.clothTypes.forEach((cloth, key) => {
            const live = masters.types.get(key);
            masters.types.set(key, { _id: cloth._id, name: cloth.name, price: cloth.ownPrice !== undefined ? cloth.ownPrice : (live?.price ?? null) });
            if (!cloth.usesSubTypes) {
                masters.subTypesByType.set(key, new Map());
                return;
            }
            const merged = new Map(masters.subTypesByType.get(key) || []);
            cloth.subTypes.forEach((subType, id) => merged.set(id, subType));
            masters.subTypesByType.set(key, merged);
        });
        snapshot.measurements.forEach((measurement, key) => masters.measurements.set(key, measurement));
        snapshot.designs.embroidery.forEach((design, key) => masters.designs.embroidery.set(key, {
            ...design, embroideryType: design.embroideryType ?? masters.designs.embroidery.get(key)?.embroideryType ?? null
        }));
        snapshot.designs.makkhi.forEach((design, key) => masters.designs.makkhi.set(key, design));
        snapshot.fabrics.forEach((fabric, key) => masters.fabrics.set(key, fabric));
        return masters;
    } catch (err) {
        throw err;
    }
};

// A list from the form data with the order's records laid over it (as
// saved) and the ones no longer active added at the end.
const mergeList = (list, snapshotMap, extra) => {
    try {
        const listed = new Set();
        const merged = list.map((item) => {
            const key = String(item._id);
            listed.add(key);
            const saved = snapshotMap.get(key);
            return saved ? { ...item, ...saved } : item;
        });
        snapshotMap.forEach((saved, key) => {
            if (!listed.has(key)) merged.push({ ...extra, ...saved });
        });
        return merged;
    } catch (err) {
        throw err;
    }
};

// One cloth of the form data as the order has it (see mergeSnapshot).
const clothForEdit = (type, cloth) => {
    try {
        const price = cloth.ownPrice !== undefined ? cloth.ownPrice : type.price;
        if (!cloth.usesSubTypes) return { ...type, name: cloth.name, price, subTypes: [] };
        const subTypes = mergeList(type.subTypes, cloth.subTypes, {});
        return { ...type, name: cloth.name, price, subTypes };
    } catch (err) {
        throw err;
    }
};

// The Create Order screen's data for editing this order (see mergeSnapshot).
const formDataForEdit = (meta, snapshot, features) => {
    try {
        const listed = new Set();
        const clothTypes = meta.clothTypes.map((type) => {
            const key = String(type._id);
            listed.add(key);
            const cloth = snapshot.clothTypes.get(key);
            return cloth ? clothForEdit(type, cloth) : type;
        });
        snapshot.clothTypes.forEach((cloth, key) => {
            if (!listed.has(key)) clothTypes.push(clothForEdit({ _id: cloth._id, name: cloth.name, price: null, subTypes: [] }, cloth));
        });
        const noDesignExtras = { description: '', images: [] };
        return {
            ...meta,
            clothTypes,
            measurements: mergeList(meta.measurements, snapshot.measurements, {}),
            embroideries: mergeList(meta.embroideries, snapshot.designs.embroidery, noDesignExtras),
            makkhis: mergeList(meta.makkhis, snapshot.designs.makkhi, noDesignExtras),
            fabrics: mergeList(meta.fabrics, snapshot.fabrics, { totalMeters: 0, totalRolls: 0, images: [] }),
            features: editFeatures(features, snapshot)
        };
    } catch (err) {
        throw err;
    }
};

/**
 * The Create Order screen's data for editing one order, plus the order.
 * The lists hold the order's own records too (as saved, prices included),
 * so the screen prices them exactly as the server will.
 * @returns returnResult - meta { ...fetchOrderFormData's meta, order }
 */
const fetchOrderForEdit = async (vendorId, orderId, websiteMasterData, companyMasterData, companySettingsData) => {
    try {
        const order = await findLiveOrder(vendorId, orderId);
        if (!order) return common.returnResult(false, 404, 'Order not found.');
        const form = await fetchOrderFormData(vendorId, websiteMasterData, companyMasterData, companySettingsData);
        if (!form.isSuccess) return form;
        const snapshot = buildOrderSnapshot(order);
        return common.returnResult(true, 200, 'Order fetched for editing', {
            ...formDataForEdit(form.meta, snapshot, form.meta.features),
            order
        });
    } catch (err) {
        throw err;
    }
};

/**
 * One fabric's rolls for an order being edited: what is free for THIS order
 * (in stock + what it already cuts). An inactive fabric only when the order
 * already uses it.
 * @returns returnResult - meta { fabric, rolls }
 */
const fetchOrderFabricRolls = async (vendorId, orderId, fabricId, websiteMasterData, companyMasterData) => {
    try {
        if (!(await isStockTracked(websiteMasterData, companyMasterData))) {
            return common.returnResult(false, 403, 'Fabric stock is not kept for your account, so there are no rolls to pick.');
        }
        const order = await findLiveOrder(vendorId, orderId, { 'items.blocks.sets.fabrics.fabricId': 1 });
        if (!order) return common.returnResult(false, 404, 'Order not found.');
        const cuts = await fabricStockService.fetchOrderNetCuts(vendorId, order._id);
        const result = await fabricStockService.fetchRollsForOrderEdit(vendorId, fabricId, cuts, companyMasterData);
        if (!result.isSuccess) return result;
        if (result.meta.fabric.status !== 'A') {
            const onOrder = order.items.some((item) => item.blocks.some((block) => block.sets.some((set) => (
                set.fabrics.some((line) => String(line.fabricId) === String(fabricId))
            ))));
            if (!onOrder) return common.returnResult(false, 404, 'This fabric is no longer active.');
        }
        return result;
    } catch (err) {
        throw err;
    }
};

const sumMeters = (metersByRoll) => {
    try {
        return round2([...metersByRoll.values()].reduce((sum, meters) => sum + meters, 0));
    } catch (err) {
        throw err;
    }
};

const skippedNote = (meters) => {
    try {
        return meters > EPSILON
            ? ` ${meters} m could not go back to stock - those rolls (or their fabric) no longer exist.`
            : '';
    } catch (err) {
        throw err;
    }
};

/**
 * Applies planned stock steps in order (each { kind: 'cut' | 'return',
 * fabric, changes }), then save(); if a step or the save fails, everything
 * done is undone.
 * @returns returnResult - save()'s, or a step's refusal
 */
const applyStockSteps = async (vendorId, steps, userId, order, returnNote, save) => {
    try {
        const undos = [];
        for (const step of steps) {
            const details = { orderId: order._id, orderNumber: order.orderNumber };
            const outcome = await settle(step.kind === 'cut'
                ? fabricStockService.cutRollsForOrder(vendorId, step.fabric, step.changes, userId, { ...details, entryDate: new Date() })
                : fabricStockService.returnRollsForOrder(vendorId, step.fabric, step.changes, userId, { ...details, note: returnNote }));
            if (outcome.error || !outcome.value.isSuccess) {
                await undoCuts(undos);
                if (outcome.error) throw outcome.error;
                return outcome.value;
            }
            undos.push(outcome.value.meta.undo);
        }
        const saved = await settle(save());
        if (saved.error) {
            await undoCuts(undos);
            throw saved.error;
        }
        return saved.value;
    } catch (err) {
        throw err;
    }
};

// fabricId -> { cut: rollId -> meters, back: rollId -> meters }: what the
// edit cuts more / gives back, roll by roll. null = a roll moved between
// fabrics (only possible with a tampered request).
const planEditDeltas = (wantedCuts, currentCuts) => {
    try {
        const wanted = new Map();
        wantedCuts.forEach(({ byRoll }, fabricKey) => byRoll.forEach((meters, rollKey) => wanted.set(rollKey, { fabricId: fabricKey, meters })));
        const plan = new Map();
        const entryOf = (fabricKey) => {
            if (!plan.has(fabricKey)) plan.set(fabricKey, { cut: new Map(), back: new Map() });
            return plan.get(fabricKey);
        };
        for (const rollKey of new Set([...wanted.keys(), ...currentCuts.keys()])) {
            const want = wanted.get(rollKey);
            const have = currentCuts.get(rollKey);
            if (want && have && want.fabricId !== String(have.fabricId)) return null;
            const delta = round2((want?.meters || 0) - (have?.meters || 0));
            if (delta > EPSILON) entryOf(want.fabricId).cut.set(rollKey, delta);
            else if (delta < -EPSILON) entryOf(String(have.fabricId)).back.set(rollKey, -delta);
        }
        return plan;
    } catch (err) {
        throw err;
    }
};

// Every roll the edited order lists, with its number and size: read now, or
// as the order saved it (a roll it keeps that has since gone). null = one is
// unknown.
const loadRollDetails = async (vendorId, items, snapshot) => {
    try {
        const ids = new Set();
        items.forEach((item) => item.blocks.forEach((block) => block.sets.forEach((set) => set.fabrics.forEach((line) => (
            line.rolls.forEach((cut) => ids.add(String(cut.rollId)))
        )))));
        if (ids.size === 0) return new Map();
        const rolls = await FabricRoll.find({ _id: { $in: [...ids] }, vendorId }, { rollNumber: 1, rollSize: 1 }).lean();
        const byRoll = new Map(rolls.map((roll) => [String(roll._id), roll]));
        for (const id of ids) {
            if (!byRoll.has(id)) {
                if (!snapshot.rollInfo.has(id)) return null;
                byRoll.set(id, snapshot.rollInfo.get(id));
            }
        }
        return byRoll;
    } catch (err) {
        throw err;
    }
};

/**
 * Saves an edited order and brings its stock in line with it (while stock
 * is tracked): rolls it now cuts more from are cut ("Used for order"), rolls
 * it cuts less from get the meters back ("Returned from order"). Measured
 * against what the order really has cut (its stock history). Call with the
 * order locked.
 */
const saveEdit = async (vendorId, order, update, built, snapshot, stockTracked, userId) => {
    try {
        const filter = { _id: order._id, vendorId, status: { $in: LIVE_STATUSES } };
        const save = () => Order.updateOne(filter, { $set: update });
        const done = (note = '') => common.returnResult(true, 200, `Order ${order.orderNumber} updated.${note}`, {
            order: { _id: order._id, orderNumber: order.orderNumber, totalQuantity: update.totalQuantity, totalAmount: update.totalAmount }
        });
        if (!stockTracked) {
            await save();
            return done();
        }

        const plan = planEditDeltas(built.cuts, await fabricStockService.fetchOrderNetCuts(vendorId, order._id));
        if (!plan) return stale('Some rolls picked belong to another fabric.');
        const run = async () => {
            try {
                const rollsById = await loadRollDetails(vendorId, update.items, snapshot);
                if (!rollsById) return stale('Some rolls picked no longer exist.');
                fillRollDetails(update.items, rollsById);

                const steps = [];
                let skipped = 0;
                for (const [fabricKey, { cut, back }] of plan) {
                    const live = await fabricStockService.findLiveFabric(vendorId, fabricKey);
                    if (cut.size) {
                        const name = built.cuts.get(fabricKey)?.fabric.name || 'this fabric';
                        if (!live) {
                            return common.returnResult(false, 409, `"${name}" has been deleted, so no more can be cut from it. Keep its meters as they were, or choose another fabric.`);
                        }
                        if (live.status !== 'A' && !snapshot.fabrics.has(fabricKey)) return stale(`The fabric "${name}" is no longer active.`);
                        const planned = await fabricStockService.planOrderCuts(vendorId, live, cut);
                        if (!planned.isSuccess) return planned;
                        steps.push({ kind: 'cut', fabric: live, changes: planned.meta.changes });
                    }
                    if (back.size) {
                        if (!live) {
                            skipped += sumMeters(back);
                            continue;
                        }
                        const returns = await fabricStockService.planOrderReturns(vendorId, live, back);
                        skipped += returns.skippedMeters;
                        if (returns.changes.length) steps.push({ kind: 'return', fabric: live, changes: returns.changes });
                    }
                }

                const result = await applyStockSteps(vendorId, steps, userId, order, `Order ${order.orderNumber} edited`, save);
                if (result && result.isSuccess === false) return result;
                return done(skippedNote(round2(skipped)));
            } catch (err) {
                throw err;
            }
        };
        if (plan.size === 0) return await run();
        return await fabricStockService.withFabricsLock(vendorId, [...plan.keys()], run);
    } catch (err) {
        throw err;
    }
};

/**
 * Saves changes to an order: everything but its number and date. Checked
 * and priced like a new order (see the section comment for prices), and its
 * fabric stock follows the change.
 * @param {Object} data - validated updateOrderSchema, ids decoded
 * @returns returnResult - meta { order: { _id, orderNumber, totalQuantity, totalAmount } }
 */
const updateOrder = async (vendorId, orderId, data, userId, { websiteMasterData, companyMasterData, actorName = null }) => {
    try {
        return await withOrderLock(vendorId, orderId, async () => {
            try {
                const order = await findLiveOrder(vendorId, orderId);
                if (!order) return common.returnResult(false, 404, 'Order not found.');
                const resolved = await resolveFeatures(websiteMasterData, companyMasterData);
                if (resolved.result) return resolved.result;
                const { features } = resolved;
                const snapshot = buildOrderSnapshot(order);
                const delivery = resolveDeliveryDate(data.deliveryDate, order.orderDate);
                if (delivery.result) return delivery.result;

                const customer = await resolveOrderCustomer(vendorId, data.customerId, features, snapshot.customer);
                if (customer.result) return customer.result;

                orderProgressService.assignSetKeys(data.items, order);
                const masters = mergeSnapshot(await loadOrderMasters(vendorId, data.items, features), snapshot);
                const built = buildOrderItems(data.items, masters, editFeatures(features, snapshot));
                if (built.result) return built.result;
                // Not sent = kept as saved (still checked against the new total).
                const paid = resolvePayment(data.payment ?? order.payment, built.totalCents);
                if (paid.result) return paid.result;
                await orderProgressService.applyItemFlows(vendorId, built.items, order);
                // Work given / pieces delivered must still fit.
                const workConflict = await orderProgressService.checkOrderEdit(vendorId, order, built.items);
                if (workConflict) return workConflict;

                const update = {
                    customerId: customer.customer?._id ?? null,
                    customer: {
                        name: customer.customer?.name ?? null,
                        billNumber: customer.customer?.billNumber ?? null,
                        phoneNumber: customer.customer?.phoneNumber ?? null
                    },
                    deliveryDate: delivery.date,
                    items: built.items,
                    totalQuantity: built.totalQuantity,
                    totalAmount: fromCents(built.totalCents),
                    payment: paid.payment,
                    updatedBy: userId || null
                };
                const saved = await saveEdit(vendorId, order, update, built, snapshot, features.fabricStock, userId);
                if (!saved?.isSuccess) return saved;
                await orderProgressService.syncAfterOrderEdit(vendorId, order._id);
                const note = await customerMeasurementService.syncFromOrder(
                    vendorId, { ...order, ...update, _id: order._id }, data.items, { _id: userId, name: actorName }, websiteMasterData, companyMasterData
                );
                return { ...saved, meta: { ...saved.meta, measurementsNote: note.trim() || null } };
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Status / delete
// Making an order inactive never touches its stock; only deleting it can
// give the fabric back - when the user says so.
// ---------------------------------------------------------------------------

/**
 * Active <-> inactive.
 * @param {'A'|'I'} nextStatus
 */
const changeOrderStatus = async (vendorId, orderId, nextStatus, userId) => {
    try {
        const now = new Date();
        const set = nextStatus === 'A'
            ? { status: 'A', activeMarkedBy: userId || null, activeMarkedDate: now, updatedBy: userId || null }
            : { status: 'I', inActiveMarkedBy: userId || null, inActiveMarkedDate: now, updatedBy: userId || null };
        const updated = await Order.findOneAndUpdate(
            { _id: orderId, vendorId, status: nextStatus === 'A' ? 'I' : 'A' },
            { $set: set },
            { projection: { orderNumber: 1 }, lean: true }
        );
        if (!updated) {
            const already = await Order.exists({ _id: orderId, vendorId, status: nextStatus });
            return already
                ? common.returnResult(false, 400, `This order is already ${nextStatus === 'A' ? 'active' : 'inactive'}.`)
                : common.returnResult(false, 404, 'Order not found.');
        }
        return common.returnResult(true, 200, `Order ${updated.orderNumber} marked ${nextStatus === 'A' ? 'active' : 'inactive'}.`);
    } catch (err) {
        throw err;
    }
};

/**
 * Deletes an order (soft delete; its number is never used again).
 * returnToStock: the meters it still has cut go back on their rolls (only
 * while stock is tracked); rolls / fabrics that no longer exist are skipped
 * and reported.
 */
const deleteOrder = async (vendorId, orderId, userId, { returnToStock, actorName = null }, { websiteMasterData, companyMasterData }) => {
    try {
        return await withOrderLock(vendorId, orderId, async () => {
            try {
                const order = await findLiveOrder(vendorId, orderId, { orderNumber: 1 });
                if (!order) return common.returnResult(false, 404, 'Order not found.');
                // Pieces still with workers must come back first.
                const workConflict = await orderProgressService.checkOrderDelete(vendorId, order._id);
                if (workConflict) return workConflict;
                const markDeleted = async () => {
                    try {
                        await Order.updateOne(
                            { _id: order._id, vendorId, status: { $in: LIVE_STATUSES } },
                            { $set: { status: 'D', deletedBy: userId || null, deletedAt: new Date() } }
                        );
                        await orderProgressService.cancelPlannedWork(vendorId, order._id, { _id: userId, name: actorName }, 'Order deleted');
                    } catch (err) {
                        throw err;
                    }
                };
                const deleted = `Order ${order.orderNumber} deleted.`;

                const cuts = returnToStock && (await isStockTracked(websiteMasterData, companyMasterData))
                    ? await fabricStockService.fetchOrderNetCuts(vendorId, order._id)
                    : new Map();
                if (cuts.size === 0) {
                    await markDeleted();
                    return common.returnResult(true, 200, deleted);
                }

                const byFabric = new Map();
                cuts.forEach(({ fabricId, meters }, rollKey) => {
                    const key = String(fabricId);
                    if (!byFabric.has(key)) byFabric.set(key, new Map());
                    byFabric.get(key).set(rollKey, meters);
                });
                return await fabricStockService.withFabricsLock(vendorId, [...byFabric.keys()], async () => {
                    try {
                        const steps = [];
                        let skipped = 0;
                        let returned = 0;
                        for (const [fabricKey, back] of byFabric) {
                            const live = await fabricStockService.findLiveFabric(vendorId, fabricKey);
                            if (!live) {
                                skipped += sumMeters(back);
                                continue;
                            }
                            const plan = await fabricStockService.planOrderReturns(vendorId, live, back);
                            skipped += plan.skippedMeters;
                            returned += sumMeters(back) - plan.skippedMeters;
                            if (plan.changes.length) steps.push({ kind: 'return', fabric: live, changes: plan.changes });
                        }
                        const result = await applyStockSteps(vendorId, steps, userId, order, `Order ${order.orderNumber} deleted`, markDeleted);
                        if (result && result.isSuccess === false) return result;
                        const back = round2(returned) > EPSILON ? ` ${round2(returned)} m returned to stock.` : '';
                        return common.returnResult(true, 200, `${deleted}${back}${skippedNote(round2(skipped))}`);
                    } catch (err) {
                        throw err;
                    }
                });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

export default {
    withOrderLock,
    findLiveOrder,
    fetchOrderFormData,
    fetchFabricRolls,
    createOrder,
    searchCustomers,
    createCustomer,
    fetchUsage,
    fetchOrders,
    fetchOrderById,
    fetchOrderForEdit,
    fetchOrderFabricRolls,
    updateOrder,
    changeOrderStatus,
    deleteOrder
};
