// Same ceiling as the backend (validations/common/precedenceValidations.js).
export const PRECEDENCE_MAX = 100000;

/**
 * Client check matching the backend: '' is fine (server decides), otherwise
 * a whole number 1..PRECEDENCE_MAX. Returns an error message or ''.
 */
export const precedenceError = (value) => {
  if (value === '') return '';
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) return 'Precedence must be 1 or more.';
  if (number > PRECEDENCE_MAX) return `Precedence must be at most ${PRECEDENCE_MAX}.`;
  return '';
};
