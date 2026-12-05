import Customer, { DEFAULT_CUSTOMERS_ALLOWED } from '../models/Customer.js';
import billNumberService from './billNumberService.js';
import common from '../utils/common.js';

// Statuses that count as an existing customer (toward the limit). Deleted
// ('D') customers count for nothing - but keep their bill number for ever.
const LIVE_STATUSES = ['A', 'I'];

// Retries when an auto-generated bill number was typed manually by another
// request in the same instant (unique index hit on insert).
const MAX_AUTO_BILL_NUMBER_RETRIES = 5;

const BASE_PROJECTION = {
    name: 1,
    phoneNumber: 1,
    whatsappNumber: 1,
    isWhatsappSameAsPhone: 1,
    email: 1,
    address: 1,
    billNumber: 1,
    status: 1,
    createdAt: 1,
    updatedAt: 1
};
const PROJECTION_WITH_ITS = { ...BASE_PROJECTION, itsNumber: 1 };

const SORTS = {
    newest: { createdAt: -1, _id: -1 },
    oldest: { createdAt: 1, _id: 1 },
    nameAsc: { nameKey: 1, _id: 1 },
    nameDesc: { nameKey: -1, _id: -1 },
    recentlyUpdated: { updatedAt: -1, _id: -1 }
};

// Which fields a search term can possibly match - a field is only queried
// when the term fits its characters (no point looking for "abc" in phone numbers).
const NAME_SEARCH = /^[a-z .]+$/i;
const MOBILE_SEARCH = /^\d{1,10}$/;
const ITS_SEARCH = /^\d{1,8}$/;
const EMAIL_SEARCH = /^[a-z0-9._%+@-]+$/i;
const BILL_SEARCH = /^[a-z0-9/-]+$/i;

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Whether this vendor uses the ITS number field (CompanyMaster).
const isItsEnabled = (companyMasterData) => {
    try {
        return companyMasterData?.displayITSNumberField === true;
    } catch (err) {
        throw err;
    }
};

const projectionFor = (showIts) => {
    try {
        return showIts ? PROJECTION_WITH_ITS : BASE_PROJECTION;
    } catch (err) {
        throw err;
    }
};

// CompanyMaster.numberOfCustomersAllowed: null = unlimited; a document
// written before the field existed (undefined) gets the model default.
const resolveLimit = (companyMasterData) => {
    try {
        const limit = companyMasterData?.numberOfCustomersAllowed;
        return limit === undefined ? DEFAULT_CUSTOMERS_ALLOWED : limit;
    } catch (err) {
        throw err;
    }
};

// Resolves a promise to { value } or { error } so a duplicate-key error can
// be answered as a 409 without handling it in a catch block.
const settle = async (promise) => {
    try {
        return await promise.then((value) => ({ value }), (error) => ({ error }));
    } catch (err) {
        throw err;
    }
};

const isDuplicateKey = (error, field) => {
    try {
        return error?.code === 11000 && !!(error.keyPattern?.[field] || error.keyValue?.[field] !== undefined);
    } catch (err) {
        throw err;
    }
};

const itsTakenResult = (itsNumber) => common.returnResult(false, 409, `ITS number "${itsNumber}" is already assigned to another customer.`);

// Only the fields a client may set (validated by Joi), plus their derived
// keys. The ITS fields are left out entirely when the vendor does not use them,
// so a stored ITS number is never changed or cleared from a hidden field.
const buildCustomerFields = (data, showIts) => {
    try {
        const fields = {
            name: data.name,
            nameKey: data.name ? data.name.toLowerCase() : null,
            phoneNumber: data.phoneNumber,
            whatsappNumber: data.isWhatsappSameAsPhone ? data.phoneNumber : data.whatsappNumber,
            isWhatsappSameAsPhone: data.isWhatsappSameAsPhone,
            email: data.email,
            address: data.address
        };
        if (showIts) {
            fields.itsNumber = data.itsNumber;
            fields.itsKey = data.itsNumber;
        }
        return fields;
    } catch (err) {
        throw err;
    }
};

// Plain, response-ready customer (only projected fields, never the keys).
const pickCustomer = (document, showIts) => {
    try {
        const customer = { _id: document._id };
        Object.keys(projectionFor(showIts)).forEach((field) => {
            customer[field] = document[field] ?? null;
        });
        return customer;
    } catch (err) {
        throw err;
    }
};

// { $or: [...] } for the search term, {} for no term, or null when the term
// cannot match any field (the list is then empty without a query).
// startsWith = anchored, case-matched regex - served by the per-field indexes.
const buildSearchFilter = (search, searchMode, showIts) => {
    try {
        if (!search) return {};
        const toRegex = (text) => ({ $regex: searchMode === 'contains' ? escapeRegex(text) : `^${escapeRegex(text)}` });
        const lower = search.toLowerCase();
        const branches = [];

        if (NAME_SEARCH.test(search)) branches.push({ nameKey: toRegex(lower) });
        if (MOBILE_SEARCH.test(search)) branches.push({ phoneNumber: toRegex(search) }, { whatsappNumber: toRegex(search) });
        if (showIts && ITS_SEARCH.test(search)) branches.push({ itsKey: toRegex(search) });
        if (EMAIL_SEARCH.test(search)) branches.push({ email: toRegex(lower) });
        if (BILL_SEARCH.test(search)) branches.push({ billNumber: toRegex(search.toUpperCase()) });

        return branches.length ? { $or: branches } : null;
    } catch (err) {
        throw err;
    }
};

const countLiveCustomers = async (vendorId) => {
    try {
        return await Customer.countDocuments({ vendorId, status: { $in: LIVE_STATUSES } });
    } catch (err) {
        throw err;
    }
};

// { used, limit, remaining } for the progress bar. limit/remaining null = unlimited.
const fetchUsage = async (vendorId, companyMasterData) => {
    try {
        const limit = resolveLimit(companyMasterData);
        const used = await countLiveCustomers(vendorId);
        const remaining = limit === null ? null : Math.max(limit - used, 0);
        return common.returnResult(true, 200, 'Customer usage fetched successfully', { usage: { used, limit, remaining } });
    } catch (err) {
        throw err;
    }
};

// What the customer form needs to know about this vendor.
const buildFormConfig = (companyMasterData, companySettingsData) => {
    try {
        const settings = billNumberService.resolveBillNumberSettings(companySettingsData);
        return {
            displayITSNumberField: isItsEnabled(companyMasterData),
            billNumber: {
                format: settings.format,
                generationMode: settings.generationMode,
                minLength: settings.minLength,
                maxLength: settings.maxLength,
                allowSpecialCharacters: settings.format === 'alphanumeric' && settings.allowSpecialCharacters
            }
        };
    } catch (err) {
        throw err;
    }
};

const fetchCustomers = async (vendorId, companyMasterData, companySettingsData, query) => {
    try {
        const { page, limit, search, searchMode, status, sortBy, fromDate, toDate } = query;
        const showIts = isItsEnabled(companyMasterData);
        const config = buildFormConfig(companyMasterData, companySettingsData);
        const searchFilter = buildSearchFilter(search, searchMode, showIts);

        // A term no field can contain: nothing to look up.
        if (searchFilter === null) {
            const usageResult = await fetchUsage(vendorId, companyMasterData);
            return common.returnResult(true, 200, 'Customers fetched successfully', {
                customers: [],
                pagination: { total: 0, page: 1, limit, totalPages: 1 },
                usage: usageResult.meta.usage,
                config
            });
        }

        const filter = { ...searchFilter };
        if (fromDate || toDate) {
            filter.createdAt = {};
            if (fromDate) filter.createdAt.$gte = fromDate;
            if (toDate) filter.createdAt.$lte = toDate;
        }

        // getDocuments always adds vendorId and the status rule on top of filter.
        const [listResult, usageResult] = await Promise.all([
            common.getDocuments(Customer, vendorId, filter, {
                status: status === 'all' ? LIVE_STATUSES : status,
                sort: SORTS[sortBy] || SORTS.newest,
                select: projectionFor(showIts),
                page,
                limit
            }),
            fetchUsage(vendorId, companyMasterData)
        ]);

        if (!listResult.isSuccess) return listResult;

        const { documents, total } = listResult.meta;
        return common.returnResult(true, 200, 'Customers fetched successfully', {
            customers: documents,
            pagination: {
                total,
                page: listResult.meta.page,
                limit: listResult.meta.limit,
                totalPages: Math.max(Math.ceil(total / listResult.meta.limit), 1)
            },
            usage: usageResult.meta.usage,
            config
        });
    } catch (err) {
        throw err;
    }
};

// Customer picker of another module (Create Order): a few ACTIVE customers
// matching the term, A-Z - or the newest ones while nothing is typed. Only
// what the picker shows; served by the same per-field indexes as the list.
const PICKER_PROJECTION = { name: 1, phoneNumber: 1, whatsappNumber: 1, email: 1, billNumber: 1 };
const searchCustomersForPicker = async (vendorId, companyMasterData, { search, searchMode, limit }) => {
    try {
        const showIts = isItsEnabled(companyMasterData);
        const searchFilter = buildSearchFilter(search, searchMode, showIts);
        if (searchFilter === null) {
            return common.returnResult(true, 200, 'Customers fetched successfully', { customers: [] });
        }
        const customers = await Customer.find(
            { ...searchFilter, vendorId, status: 'A' },
            showIts ? { ...PICKER_PROJECTION, itsNumber: 1 } : PICKER_PROJECTION
        )
            .sort(search ? SORTS.nameAsc : SORTS.newest)
            .limit(limit)
            .lean();
        return common.returnResult(true, 200, 'Customers fetched successfully', { customers });
    } catch (err) {
        throw err;
    }
};

const fetchCustomerById = async (vendorId, companyMasterData, id) => {
    try {
        const showIts = isItsEnabled(companyMasterData);
        const result = await common.getDocument(Customer, vendorId, id, { select: projectionFor(showIts) });
        if (!result.isSuccess) return result;
        return common.returnResult(true, 200, 'Customer fetched successfully', { customer: pickCustomer(result.meta.document, showIts) });
    } catch (err) {
        throw err;
    }
};

// A live customer (other than excludeId) already holding this ITS number?
const isItsTaken = async (vendorId, itsNumber, excludeId = null) => {
    try {
        const filter = { vendorId, itsKey: itsNumber };
        if (excludeId) filter._id = { $ne: excludeId };
        return !!(await Customer.exists(filter));
    } catch (err) {
        throw err;
    }
};

// Checks a typed bill number against the vendor's rules and existing numbers.
// @returns returnResult - failure (400/409) or success
const validateTypedBillNumber = async (vendorId, billNumber, settings, excludeId = null) => {
    try {
        const ruleError = billNumberService.getBillNumberError(billNumber, settings);
        if (ruleError) return common.returnResult(false, 400, ruleError);
        return await billNumberService.checkBillNumberAvailable(vendorId, billNumber, excludeId);
    } catch (err) {
        throw err;
    }
};

const createCustomer = async (vendorId, companyMasterData, companySettingsData, data, userId) => {
    try {
        const limit = resolveLimit(companyMasterData);
        const limitMessage = `You can add at most ${limit} customer(s). Delete one or contact support to raise the limit.`;
        if (limit !== null && (await countLiveCustomers(vendorId)) >= limit) {
            return common.returnResult(false, 403, limitMessage);
        }

        const showIts = isItsEnabled(companyMasterData);
        const settings = billNumberService.resolveBillNumberSettings(companySettingsData);
        const isAuto = settings.generationMode === 'auto';
        const fields = buildCustomerFields(data, showIts);

        // Manual mode: the vendor types the bill number. Auto mode: anything
        // sent is ignored and the server assigns the next free number.
        let billNumber = null;
        if (!isAuto) {
            if (!data.billNumber) return common.returnResult(false, 400, 'Bill number is required.');
            const billCheck = await validateTypedBillNumber(vendorId, data.billNumber, settings);
            if (!billCheck.isSuccess) return billCheck;
            billNumber = data.billNumber;
        }

        if (showIts && fields.itsNumber && (await isItsTaken(vendorId, fields.itsNumber))) {
            return itsTakenResult(fields.itsNumber);
        }

        const now = new Date();
        let created = null;
        for (let attempt = 0; attempt <= MAX_AUTO_BILL_NUMBER_RETRIES && !created; attempt++) {
            if (isAuto) {
                const generated = await billNumberService.generateBillNumber(vendorId, settings);
                if (!generated.isSuccess) return generated;
                billNumber = generated.meta.billNumber;
            }

            const outcome = await settle(Customer.create({
                ...fields,
                billNumber,
                vendorId,
                status: 'A',
                createdBy: userId || null,
                activeMarkedBy: userId || null,
                activeMarkedDate: now
            }));

            if (!outcome.error) {
                created = outcome.value;
            } else if (isDuplicateKey(outcome.error, 'billNumber')) {
                // Auto: someone typed this number a moment ago - take the next one.
                if (!isAuto) return common.returnResult(false, 409, `Bill number "${billNumber}" is already assigned to another customer.`);
            } else if (isDuplicateKey(outcome.error, 'itsKey')) {
                return itsTakenResult(fields.itsNumber);
            } else {
                throw outcome.error;
            }
        }
        if (!created) return common.returnResult(false, 503, 'Could not assign a bill number right now. Please try again.');

        // Creates racing past the count above can all insert - count only the
        // live customers created up to this one (ObjectIds grow with time), so
        // the earliest ones within the limit stay and only the excess is undone.
        if (limit !== null) {
            const rank = await Customer.countDocuments({
                vendorId,
                status: { $in: LIVE_STATUSES },
                _id: { $lte: created._id }
            });
            if (rank > limit) {
                await Customer.deleteOne({ _id: created._id, vendorId });
                return common.returnResult(false, 403, limitMessage);
            }
        }

        return common.returnResult(true, 201, `Customer created with bill number ${billNumber}`, {
            customer: pickCustomer(created.toObject(), showIts)
        });
    } catch (err) {
        throw err;
    }
};

// Replaces the customer's data with the submitted form. billNumber missing =
// keep the current one; changed = checked against the CURRENT settings and
// every existing number, and the old number becomes free again.
const updateCustomer = async (vendorId, companyMasterData, companySettingsData, id, data, userId) => {
    try {
        const idCheck = common.validateObjectId(id);
        if (!idCheck.valid) return common.returnResult(false, 400, idCheck.message);

        const existing = await Customer.findOne(
            { _id: id, vendorId, status: { $in: LIVE_STATUSES } },
            { billNumber: 1 }
        ).lean();
        if (!existing) return common.returnResult(false, 404, 'Customer not found.');

        const showIts = isItsEnabled(companyMasterData);
        const changes = buildCustomerFields(data, showIts);

        if (data.billNumber && data.billNumber !== existing.billNumber) {
            const settings = billNumberService.resolveBillNumberSettings(companySettingsData);
            const billCheck = await validateTypedBillNumber(vendorId, data.billNumber, settings, id);
            if (!billCheck.isSuccess) return billCheck;
            changes.billNumber = data.billNumber;
        }

        if (showIts && changes.itsNumber && (await isItsTaken(vendorId, changes.itsNumber, id))) {
            return itsTakenResult(changes.itsNumber);
        }

        const outcome = await settle(Customer.findOneAndUpdate(
            { _id: id, vendorId, status: { $in: LIVE_STATUSES } },
            { $set: { ...changes, updatedBy: userId || null } },
            { returnDocument: 'after', runValidators: true, lean: true, projection: projectionFor(showIts) }
        ));

        if (outcome.error) {
            if (isDuplicateKey(outcome.error, 'billNumber')) {
                return common.returnResult(false, 409, `Bill number "${changes.billNumber}" is already assigned to another customer.`);
            }
            if (isDuplicateKey(outcome.error, 'itsKey')) return itsTakenResult(changes.itsNumber);
            throw outcome.error;
        }
        if (!outcome.value) return common.returnResult(false, 404, 'Customer not found.');

        return common.returnResult(true, 200, 'Customer updated successfully', { customer: pickCustomer(outcome.value, showIts) });
    } catch (err) {
        throw err;
    }
};

// status: 'A' (activate) or 'I' (deactivate). Neither changes the live count.
const changeCustomerStatus = async (vendorId, id, status, userId) => {
    try {
        const result = status === 'A'
            ? await common.activateDocument(Customer, vendorId, id, userId)
            : await common.deactivateDocument(Customer, vendorId, id, userId);
        if (!result.isSuccess) return result;

        const label = status === 'A' ? 'active' : 'inactive';
        const message = result.meta.changed ? `Customer marked ${label}` : `Customer is already ${label}`;
        return common.returnResult(true, 200, message, { status, changed: result.meta.changed });
    } catch (err) {
        throw err;
    }
};

// Soft delete. The bill number stays on the record, so it can never be
// reused; the ITS key is cleared so the ITS number is free again.
const deleteCustomer = async (vendorId, id, userId) => {
    try {
        const idCheck = common.validateObjectId(id);
        if (!idCheck.valid) return common.returnResult(false, 400, idCheck.message);

        const deleted = await Customer.findOneAndUpdate(
            { _id: id, vendorId, status: { $in: LIVE_STATUSES } },
            { $set: { status: 'D', deletedBy: userId || null, deletedAt: new Date(), itsKey: null } },
            { projection: { _id: 1 }, lean: true }
        );
        if (!deleted) return common.returnResult(false, 404, 'Customer not found.');

        return common.returnResult(true, 200, 'Customer deleted successfully');
    } catch (err) {
        throw err;
    }
};

export default {
    fetchUsage,
    buildFormConfig,
    searchCustomersForPicker,
    fetchCustomers,
    fetchCustomerById,
    createCustomer,
    updateCustomer,
    changeCustomerStatus,
    deleteCustomer
};
