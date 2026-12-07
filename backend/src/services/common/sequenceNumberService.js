import common from '../../utils/common.js';

/*
|--------------------------------------------------------------------------
| SEQUENCE NUMBERS (bill numbers, order numbers, ...)
|--------------------------------------------------------------------------
| A number a vendor's records carry, following the vendor's settings (kept
| in CompanySettings, same shape for every kind):
|   format                 numeric (digits) | alphanumeric (A-Z 0-9)
|   generationMode         auto (next free number) | manual (typed)
|   minLength / maxLength  length of the whole number
|   prefix                 alphanumeric + auto: put before the counter
|   allowSpecialCharacters alphanumeric: also - and / inside
| A kind describes where its numbers live:
|   label         'Bill number'      - start of messages
|   settingsName  'Bill Number'      - the Company Settings section
|   recordsNoun   'customers'        - what gets the numbers
|   CounterModel  one { vendorId, sequence } document per vendor
|   RecordModel   the records; `field` holds the number (unique per vendor)
*/

// How many upcoming numbers are checked against existing ones per database
// round trip (manually typed numbers ahead of the counter are skipped).
const CANDIDATE_BATCH_SIZE = 50;
// Batches looked at before giving up (20 x 50 = 1000 taken numbers in a row).
const MAX_SCAN_ROUNDS = 20;

const NUMERIC_PATTERN = /^\d+$/;
const ALPHANUMERIC_PATTERN = /^[A-Z0-9]+$/;
// - and / allowed inside, but the number starts and ends with a letter/digit
// and never has two of them in a row.
const ALPHANUMERIC_SPECIAL_PATTERN = /^[A-Z0-9]+(?:[-/][A-Z0-9]+)*$/;

// The saved settings, falling back field by field to the defaults (nothing
// saved yet, or saved before a setting existed).
const resolveSettings = (saved, defaults) => {
    try {
        const settings = { ...defaults };
        Object.keys(settings).forEach((key) => {
            if (saved?.[key] !== undefined && saved?.[key] !== null) settings[key] = saved[key];
        });
        return settings;
    } catch (err) {
        throw err;
    }
};

// null when `value` (already trimmed + upper-cased) follows the settings,
// otherwise the reason it does not.
const getNumberError = (value, settings, label) => {
    try {
        const { format, minLength, maxLength, allowSpecialCharacters } = settings;
        if (value.length < minLength || value.length > maxLength) {
            return minLength === maxLength
                ? `${label} must be exactly ${minLength} characters long.`
                : `${label} must be ${minLength} to ${maxLength} characters long.`;
        }
        if (format === 'numeric') {
            return NUMERIC_PATTERN.test(value) ? null : `${label} must contain digits only.`;
        }
        if (allowSpecialCharacters) {
            return ALPHANUMERIC_SPECIAL_PATTERN.test(value)
                ? null
                : `${label} may contain only letters, digits, - and /, and must start and end with a letter or digit.`;
        }
        return ALPHANUMERIC_PATTERN.test(value) ? null : `${label} may contain only letters and digits.`;
    } catch (err) {
        throw err;
    }
};

// The number for counter value `sequence`, or null when it no longer fits
// in maxLength. Numeric: zero-padded to minLength (0001). Alphanumeric:
// prefix + counter, padded so the whole number reaches minLength (TM0001).
const buildNumber = (sequence, settings) => {
    try {
        const prefix = settings.format === 'alphanumeric' ? (settings.prefix || '') : '';
        const digits = String(sequence).padStart(Math.max(settings.minLength - prefix.length, 1), '0');
        const value = prefix + digits;
        return value.length > settings.maxLength ? null : value;
    } catch (err) {
        throw err;
    }
};

const overflowResult = (kind, settings) => common.returnResult(
    false,
    409,
    `${kind.label}s have reached the maximum length of ${settings.maxLength} characters. Increase the maximum length in Company Settings (${kind.settingsName}) to add more ${kind.recordsNoun}.`
);

/**
 * Hands out the next free number.
 *
 * The counter is bumped atomically ($inc), so concurrent creates each get
 * their own sequence in one round trip. Numbers already in use (typed
 * manually, or belonging to a deleted record) are skipped by checking the
 * next CANDIDATE_BATCH_SIZE numbers in one query and moving the counter
 * forward ($max) past the gap. If that jump meets a number another request
 * is inserting at the same moment, the unique index refuses one of them on
 * insert and the caller simply asks again.
 * @returns returnResult - meta.number
 */
const generateNumber = async (kind, vendorId, settings) => {
    try {
        const { CounterModel, RecordModel, field } = kind;
        const counter = await CounterModel.findOneAndUpdate(
            { vendorId },
            { $inc: { sequence: 1 }, $setOnInsert: { status: 'A' } },
            { upsert: true, returnDocument: 'after', lean: true, projection: { sequence: 1 } }
        );

        let start = counter.sequence;
        for (let round = 0; round < MAX_SCAN_ROUNDS; round++) {
            const candidates = [];
            for (let offset = 0; offset < CANDIDATE_BATCH_SIZE; offset++) {
                const value = buildNumber(start + offset, settings);
                if (value === null) break;
                candidates.push({ sequence: start + offset, value });
            }
            if (candidates.length === 0) {
                // Give back the number just taken (if nobody moved on since), so
                // raising maxLength later continues without a gap.
                await CounterModel.updateOne({ vendorId, sequence: counter.sequence }, { $inc: { sequence: -1 } });
                return overflowResult(kind, settings);
            }

            const taken = await RecordModel.find(
                { vendorId, [field]: { $in: candidates.map((c) => c.value) } },
                { [field]: 1, _id: 0 }
            ).lean();
            const takenSet = new Set(taken.map((record) => record[field]));
            const free = candidates.find((c) => !takenSet.has(c.value));

            if (free) {
                if (free.sequence > counter.sequence) {
                    await CounterModel.updateOne({ vendorId }, { $max: { sequence: free.sequence } });
                }
                return common.returnResult(true, 200, `${kind.label} generated`, { number: free.value });
            }
            // Every number that still fits in maxLength is taken.
            if (candidates.length < CANDIDATE_BATCH_SIZE) return overflowResult(kind, settings);
            start += CANDIDATE_BATCH_SIZE;
        }
        return common.returnResult(false, 503, `Could not generate a ${kind.label.toLowerCase()} right now. Please try again.`);
    } catch (err) {
        throw err;
    }
};

/**
 * Whether `value` is already used by any record of this vendor - deleted
 * ones included (their numbers are never reused).
 * @param {Object} messages - { deleted(value), taken(value) }
 * @returns returnResult - failure (409) when taken
 */
const checkNumberAvailable = async (kind, vendorId, value, messages, excludeId = null) => {
    try {
        const filter = { vendorId, [kind.field]: value };
        if (excludeId) filter._id = { $ne: excludeId };
        const existing = await kind.RecordModel.findOne(filter, { status: 1 }).lean();
        if (!existing) return common.returnResult(true, 200, `${kind.label} is available`);
        return common.returnResult(false, 409, existing.status === 'D' ? messages.deleted(value) : messages.taken(value));
    } catch (err) {
        throw err;
    }
};

export default {
    resolveSettings,
    getNumberError,
    buildNumber,
    generateNumber,
    checkNumberAvailable
};
