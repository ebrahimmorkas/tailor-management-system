// A fabric roll size, in meters (e.g. 30, 45, 55.5). The vendor lists the
// sizes it buys in CompanySettings.fabricRollSizes; Fabric Master stock rows
// pick one of them. The Joi side lives in
// middlewares/validations/common/rollSizeValidations.js.

export const ROLL_SIZE_MIN = 1;
// No business maximum - this only keeps the number sane (and finite).
export const ROLL_SIZE_MAX = 1000000;
export const ROLL_SIZE_DECIMALS = 2;
// No business limit on how many sizes a vendor lists - this only caps one
// request / document so it can never grow without bound.
export const ROLL_SIZES_HARD_MAX = 500;

const SCALE = 10 ** ROLL_SIZE_DECIMALS;

// 55.499999 -> 55.5: the stored form, so two spellings of one size compare equal.
export const roundRollSize = (value) => Math.round(value * SCALE) / SCALE;

export const isValidRollSize = (value) => typeof value === 'number'
    && Number.isFinite(value)
    && value >= ROLL_SIZE_MIN
    && value <= ROLL_SIZE_MAX
    && roundRollSize(value) === value;

// Spread-able mongoose definition of one roll size.
export const rollSizeField = () => ({
    type: Number,
    required: true,
    min: ROLL_SIZE_MIN,
    max: ROLL_SIZE_MAX,
    validate: { validator: isValidRollSize, message: `A roll size can have at most ${ROLL_SIZE_DECIMALS} decimals.` }
});
