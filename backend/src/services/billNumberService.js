import BillNumberCounter from '../models/BillNumberCounter.js';
import Customer from '../models/Customer.js';
import { DEFAULT_BILL_NUMBER_SETTINGS } from '../models/CompanySettings.js';
import common from '../utils/common.js';

// How many upcoming numbers are checked against existing bill numbers per
// database round trip (manually typed numbers ahead of the counter are skipped).
const CANDIDATE_BATCH_SIZE = 50;
// Batches looked at before giving up (20 x 50 = 1000 taken numbers in a row).
const MAX_SCAN_ROUNDS = 20;

const NUMERIC_PATTERN = /^\d+$/;
const ALPHANUMERIC_PATTERN = /^[A-Z0-9]+$/;
// - and / allowed inside, but the number starts and ends with a letter/digit
// and never has two of them in a row.
const ALPHANUMERIC_SPECIAL_PATTERN = /^[A-Z0-9]+(?:[-/][A-Z0-9]+)*$/;

// This vendor's bill number settings, falling back field by field to the
// defaults (no CompanySettings document, or one saved before the setting existed).
const resolveBillNumberSettings = (companySettingsData) => {
    try {
        const saved = companySettingsData?.billNumberSettings || {};
        const settings = { ...DEFAULT_BILL_NUMBER_SETTINGS };
        Object.keys(settings).forEach((key) => {
            if (saved[key] !== undefined && saved[key] !== null) settings[key] = saved[key];
        });
        return settings;
    } catch (err) {
        throw err;
    }
};

// null when `billNumber` (already trimmed + upper-cased) follows the
// vendor's current settings, otherwise the reason it does not.
const getBillNumberError = (billNumber, settings) => {
    try {
        const { format, minLength, maxLength, allowSpecialCharacters } = settings;
        if (billNumber.length < minLength || billNumber.length > maxLength) {
            return minLength === maxLength
                ? `Bill number must be exactly ${minLength} characters long.`
                : `Bill number must be ${minLength} to ${maxLength} characters long.`;
        }
        if (format === 'numeric') {
            return NUMERIC_PATTERN.test(billNumber) ? null : 'Bill number must contain digits only.';
        }
        if (allowSpecialCharacters) {
            return ALPHANUMERIC_SPECIAL_PATTERN.test(billNumber)
                ? null
                : 'Bill number may contain only letters, digits, - and /, and must start and end with a letter or digit.';
        }
        return ALPHANUMERIC_PATTERN.test(billNumber) ? null : 'Bill number may contain only letters and digits.';
    } catch (err) {
        throw err;
    }
};

// The bill number for counter value `sequence`, or null when it no longer
// fits in maxLength. Numeric: zero-padded to minLength (0001). Alphanumeric:
// prefix + counter, padded so the whole number reaches minLength (TM0001).
const buildBillNumber = (sequence, settings) => {
    try {
        const prefix = settings.format === 'alphanumeric' ? (settings.prefix || '') : '';
        const digits = String(sequence).padStart(Math.max(settings.minLength - prefix.length, 1), '0');
        const billNumber = prefix + digits;
        return billNumber.length > settings.maxLength ? null : billNumber;
    } catch (err) {
        throw err;
    }
};

const overflowResult = (settings) => common.returnResult(
    false,
    409,
    `Bill numbers have reached the maximum length of ${settings.maxLength} characters. Increase the maximum length in Company Settings (Bill Number) to add more customers.`
);

// Hands out the next free bill number.
//
// The counter is bumped atomically ($inc), so concurrent creates each get
// their own sequence in one round trip. Numbers already in use (typed
// manually, or belonging to a deleted customer) are skipped by checking the
// next CANDIDATE_BATCH_SIZE numbers in one query and moving the counter
// forward ($max) past the gap. If that jump meets a number another request
// is inserting at the same moment, the unique index refuses one of them on
// insert and the caller simply asks again.
// @returns returnResult - meta.billNumber
const generateBillNumber = async (vendorId, settings) => {
    try {
        const counter = await BillNumberCounter.findOneAndUpdate(
            { vendorId },
            { $inc: { sequence: 1 }, $setOnInsert: { status: 'A' } },
            { upsert: true, returnDocument: 'after', lean: true, projection: { sequence: 1 } }
        );

        let start = counter.sequence;
        for (let round = 0; round < MAX_SCAN_ROUNDS; round++) {
            const candidates = [];
            for (let offset = 0; offset < CANDIDATE_BATCH_SIZE; offset++) {
                const billNumber = buildBillNumber(start + offset, settings);
                if (billNumber === null) break;
                candidates.push({ sequence: start + offset, billNumber });
            }
            if (candidates.length === 0) {
                // Give back the number just taken (if nobody moved on since), so
                // raising maxLength later continues without a gap.
                await BillNumberCounter.updateOne({ vendorId, sequence: counter.sequence }, { $inc: { sequence: -1 } });
                return overflowResult(settings);
            }

            const taken = await Customer.find(
                { vendorId, billNumber: { $in: candidates.map((c) => c.billNumber) } },
                { billNumber: 1, _id: 0 }
            ).lean();
            const takenSet = new Set(taken.map((c) => c.billNumber));
            const free = candidates.find((c) => !takenSet.has(c.billNumber));

            if (free) {
                if (free.sequence > counter.sequence) {
                    await BillNumberCounter.updateOne({ vendorId }, { $max: { sequence: free.sequence } });
                }
                return common.returnResult(true, 200, 'Bill number generated', { billNumber: free.billNumber });
            }
            // Every number that still fits in maxLength is taken.
            if (candidates.length < CANDIDATE_BATCH_SIZE) return overflowResult(settings);
            start += CANDIDATE_BATCH_SIZE;
        }
        return common.returnResult(false, 503, 'Could not generate a bill number right now. Please try again.');
    } catch (err) {
        throw err;
    }
};

// Whether `billNumber` is already used by any customer of this vendor -
// deleted ones included (their numbers are never reused).
// @returns returnResult - failure (409) when taken
const checkBillNumberAvailable = async (vendorId, billNumber, excludeCustomerId = null) => {
    try {
        const filter = { vendorId, billNumber };
        if (excludeCustomerId) filter._id = { $ne: excludeCustomerId };
        const existing = await Customer.findOne(filter, { status: 1 }).lean();
        if (!existing) return common.returnResult(true, 200, 'Bill number is available');
        return common.returnResult(false, 409, existing.status === 'D'
            ? `Bill number "${billNumber}" belonged to a deleted customer and cannot be reused.`
            : `Bill number "${billNumber}" is already assigned to another customer.`);
    } catch (err) {
        throw err;
    }
};

export default {
    resolveBillNumberSettings,
    getBillNumberError,
    buildBillNumber,
    generateBillNumber,
    checkBillNumberAvailable
};
