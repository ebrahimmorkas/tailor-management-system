// Dates picked in a form (DatePicker gives a Date at local midnight).

const isSameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/**
 * "When did it happen" for a record dated by the user (e.g. a stock entry):
 * today = right now, an earlier day = that day at 12:00 local time (a time
 * that stays on the same day in every time zone near the user's). null =
 * now.
 */
export const pickedDayToIso = (date) => {
  const now = new Date();
  if (!date || isSameDay(date, now)) return now.toISOString();
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0).toISOString();
};

/** Today at local midnight (e.g. a DatePicker's maxDate). */
export const startOfToday = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};
