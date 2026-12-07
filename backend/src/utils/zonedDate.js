// Calendar-day helpers for dates that are whole days in a timezone (e.g. an
// access expiry date): "12 Dec" means the whole of 12 Dec in that zone, so it
// is stored as 23:59:59.999 on that day there - on 13 Dec it has passed.
// Same rule as frontend/src/utils/zonedDate.js.

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
const DAY_MS = 24 * 60 * 60 * 1000;

// Built once - creating an Intl formatter is the expensive part.
const formatters = new Map();
const getFormatter = (timezone) => {
    try {
        if (!formatters.has(timezone)) {
            formatters.set(timezone, new Intl.DateTimeFormat('en-CA', {
                timeZone: timezone,
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hourCycle: 'h23'
            }));
        }
        return formatters.get(timezone);
    } catch (err) {
        throw err;
    }
};

// The zone's offset from UTC at `instant`, in ms (e.g. +05:30 -> 19800000).
const zoneOffsetMs = (instant, timezone) => {
    try {
        const parts = Object.fromEntries(getFormatter(timezone).formatToParts(instant).map((p) => [p.type, p.value]));
        const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
        return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
    } catch (err) {
        throw err;
    }
};

/** "YYYY-MM-DD" of `instant` in `timezone`. */
export const toDayString = (instant, timezone = DEFAULT_TIMEZONE) => {
    try {
        const parts = Object.fromEntries(getFormatter(timezone).formatToParts(instant).map((p) => [p.type, p.value]));
        return `${parts.year}-${parts.month}-${parts.day}`;
    } catch (err) {
        throw err;
    }
};

/** Today's "YYYY-MM-DD" in `timezone`. */
export const todayString = (timezone = DEFAULT_TIMEZONE) => {
    try {
        return toDayString(new Date(), timezone);
    } catch (err) {
        throw err;
    }
};

/**
 * The last instant (23:59:59.999) of the day "YYYY-MM-DD" in `timezone`.
 * The caller validates the format first.
 */
export const endOfDay = (dayString, timezone = DEFAULT_TIMEZONE) => {
    try {
        const [year, month, day] = dayString.split('-').map(Number);
        const nextMidnightUtc = Date.UTC(year, month - 1, day) + DAY_MS;
        // Offset taken near the end of that day (correct across DST changes).
        const offset = zoneOffsetMs(new Date(nextMidnightUtc - 1), timezone);
        return new Date(nextMidnightUtc - offset - 1);
    } catch (err) {
        throw err;
    }
};

/**
 * The first instant (00:00:00.000) of the day "YYYY-MM-DD" in `timezone`.
 * The caller validates the format first.
 */
export const startOfDay = (dayString, timezone = DEFAULT_TIMEZONE) => {
    try {
        const [year, month, day] = dayString.split('-').map(Number);
        const midnightUtc = Date.UTC(year, month - 1, day);
        // Offset taken at the start of that day (correct across DST changes).
        const offset = zoneOffsetMs(new Date(midnightUtc), timezone);
        return new Date(midnightUtc - offset);
    } catch (err) {
        throw err;
    }
};

/**
 * The calendar month holding `instant`, in `timezone`:
 * { start, end } - start = 00:00 on the 1st, end = 00:00 on the 1st of the
 * next month (exclusive), so a filter is { $gte: start, $lt: end }.
 */
export const monthRange = (instant = new Date(), timezone = DEFAULT_TIMEZONE) => {
    try {
        const [year, month] = toDayString(instant, timezone).split('-').map(Number);
        const nextYear = month === 12 ? year + 1 : year;
        const nextMonth = month === 12 ? 1 : month + 1;
        const pad = (value) => String(value).padStart(2, '0');
        return {
            start: startOfDay(`${year}-${pad(month)}-01`, timezone),
            end: startOfDay(`${nextYear}-${pad(nextMonth)}-01`, timezone)
        };
    } catch (err) {
        throw err;
    }
};

/** true when `expiryDate` (stored end-of-day instant) has passed. null = never expires. */
export const isExpired = (expiryDate, now = new Date()) => {
    try {
        return !!expiryDate && now.getTime() > new Date(expiryDate).getTime();
    } catch (err) {
        throw err;
    }
};

export default { DEFAULT_TIMEZONE, toDayString, todayString, startOfDay, endOfDay, monthRange, isExpired };
