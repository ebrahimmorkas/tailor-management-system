import React, { useState } from 'react';

/**
 * A highly reusable Input Field Component
 * 
 * @param {Object} props - Component properties
 * @param {string} props.type - Input type (text, password, email, number, tel, etc.)
 * @param {boolean} props.disabled - Enable/disable the input field
 * @param {string} props.placeholder - Placeholder text
 * @param {number} props.minLength - Minimum character length
 * @param {number} props.maxLength - Maximum character length
 * @param {string} props.defaultValue - Default value for the input
 * @param {string} props.value - Controlled value (for controlled components)
 * @param {Function} props.onChange - Change handler function
 * @param {Function} props.onBlur - Blur handler function
 * @param {Array} props.validations - Array of validation functions
 * @param {string} props.className - Additional CSS classes for styling
 * @param {string} props.label - Label text for the input
 * @param {string} props.name - Input name attribute
 * @param {string} props.id - Input id attribute
 * @param {boolean} props.required - Whether field is required
 * @param {boolean} props.showError - Whether to display error messages
 * @param {string} props.errorClassName - Custom class for error messages
 * @param {string} props.pattern - HTML5 pattern attribute
 * @param {string} props.error - Externally-controlled error message (e.g. from a parent
 *   form's submit-time validation). Shown immediately regardless of touched/blur state,
 *   unlike the internal per-keystroke `validations` errors below.
 * @param {boolean} props.showPasswordToggle - For type="password": show an eye button
 *   that shows / hides the typed password. Default true.
 */

const EyeIcon = ({ open }) => (
  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
    {open ? (
      <>
        <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </>
    ) : (
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88" />
    )}
  </svg>
);
const InputField = ({
  type = 'text',
  disabled = false,
  placeholder = '',
  minLength = null,
  maxLength = null,
  defaultValue = '',
  value,
  onChange,
  onBlur,
  validations = [],
  className = '',
  label = '',
  name = '',
  id = '',
  required = false,
  showError = true,
  errorClassName = '',
  pattern = null,
  error: externalError = '',
  showPasswordToggle = true,
  ...restProps
}) => {
  const [passwordVisible, setPasswordVisible] = useState(false);
  const hasPasswordToggle = type === 'password' && showPasswordToggle;
  const inputType = hasPasswordToggle && passwordVisible ? 'text' : type;
  // Internal state for uncontrolled component and error handling
  const [internalValue, setInternalValue] = useState(defaultValue);
  const [internalError, setError] = useState('');
  const [touched, setTouched] = useState(false);

  // An external error always wins and shows immediately; the internal
  // per-keystroke validation error only shows once the field has been touched.
  const error = externalError || (touched ? internalError : '');

  // Determine if component is controlled or uncontrolled
  const isControlled = value !== undefined;
  const currentValue = isControlled ? value : internalValue;

  /**
   * Validates the input value against all validation rules
   * @param {string} val - Value to validate
   * @returns {string} Error message or empty string
   */
  const validateInput = (val) => {
    // Required field validation
    if (required && !val.trim()) {
      return 'This field is required';
    }

    // Min length validation
    if (minLength && val.length < minLength && val.length > 0) {
      return `Minimum ${minLength} characters required`;
    }

    // Max length validation
    if (maxLength && val.length > maxLength) {
      return `Maximum ${maxLength} characters allowed`;
    }

    // Custom validations
    if (validations && validations.length > 0) {
      for (let validation of validations) {
        const validationResult = validation(val);
        if (validationResult !== true) {
          return validationResult;
        }
      }
    }

    return '';
  };

  /**
   * Handles input change events
   */
  const handleChange = (e) => {
    const newValue = e.target.value;

    // Update internal state for uncontrolled component
    if (!isControlled) {
      setInternalValue(newValue);
    }

    // Validate on change if field has been touched
    if (touched) {
      const validationError = validateInput(newValue);
      setError(validationError);
    }

    // Call parent onChange if provided
    if (onChange) {
      onChange(e);
    }
  };

  /**
   * Handles input blur events
   */
  const handleBlur = (e) => {
    setTouched(true);
    const validationError = validateInput(e.target.value);
    setError(validationError);

    // Call parent onBlur if provided
    if (onBlur) {
      onBlur(e);
    }
  };

  // Default Tailwind classes
  const defaultClasses = 'px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all duration-200';
  
  // Error state classes
  const errorClasses = error ? 'border-red-500 focus:ring-red-500' : 'border-gray-300';
  
  // Disabled state classes
  const disabledClasses = disabled ? 'bg-gray-100 cursor-not-allowed opacity-60' : 'bg-white';

  // Combined classes
  const inputClasses = `${defaultClasses} ${errorClasses} ${disabledClasses} ${hasPasswordToggle ? 'pr-11' : ''} ${className}`;

  return (
    <div className="w-full">
      {/* Label */}
      {label && (
        <label 
          htmlFor={id || name} 
          className="block text-sm font-medium text-gray-700 mb-1"
        >
          {label}
          {required && <span className="text-red-500 ml-1">*</span>}
        </label>
      )}

      {/* Input Field */}
      <div className={hasPasswordToggle ? 'relative' : 'contents'}>
      <input
        type={inputType}
        id={id || name}
        name={name}
        value={currentValue}
        onChange={handleChange}
        onBlur={handleBlur}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        minLength={minLength}
        maxLength={maxLength}
        pattern={pattern}
        className={inputClasses}
        aria-invalid={error ? 'true' : 'false'}
        aria-describedby={error ? `${id || name}-error` : undefined}
        {...restProps}
      />
      {hasPasswordToggle && (
        <button
          type="button"
          onClick={() => setPasswordVisible((v) => !v)}
          disabled={disabled}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-gray-500 hover:text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          aria-label={passwordVisible ? 'Hide password' : 'Show password'}
          aria-pressed={passwordVisible}
          title={passwordVisible ? 'Hide password' : 'Show password'}
        >
          <EyeIcon open={!passwordVisible} />
        </button>
      )}
      </div>

      {/* Error Message */}
      {showError && error && (
        <p 
          id={`${id || name}-error`}
          className={`mt-1 text-sm text-red-600 ${errorClassName}`}
          role="alert"
        >
          {error}
        </p>
      )}
    </div>
  );
};

export default InputField;
