import { useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import InputField from '../../../../components/common/InputField/InputField';
import TextArea from '../../../../components/common/TextArea/TextArea';
import Switch from '../../../../components/common/Switch/Switch';
import OrderedListInput, { createOrderedListItem } from '../../../../components/common/OrderedListInput';
import PrecedenceInput, { precedenceError } from '../../../../components/common/PrecedenceInput';
import { useErrorToast } from '../../../../components/common/Toast';

// Same limits as backend/src/models/FlowMaster.js - the backend validates again.
export const FLOW_NAME_MAX_LENGTH = 100;
export const FLOW_CODE_MAX_LENGTH = 20;
export const FLOW_DESCRIPTION_MAX_LENGTH = 250;
export const FLOW_STEP_NAME_MAX_LENGTH = 100;
const CODE_PATTERN = /^[A-Z0-9_-]+$/;

const cleanText = (value) => value.replace(/\s+/g, ' ').trim();

const toStepItems = (steps) => (steps?.length ? steps.map((step) => createOrderedListItem(step.name)) : [createOrderedListItem('')]);

// { form-level field errors, step row errors } from the backend's field paths
// ("steps", "steps.2", "steps.2.name").
const splitServerErrors = (fieldErrors = {}) => {
  const fields = {};
  const stepRows = {};
  Object.entries(fieldErrors).forEach(([field, message]) => {
    const match = /^steps\.(\d+)/.exec(field);
    if (match) stepRows[Number(match[1])] = message;
    else fields[field] = message;
  });
  return { fields, stepRows };
};

/**
 * Create / edit a flow: name, code, optional description, its steps in
 * order (typed one per row), whether it is the default flow and its precedence
 * among the flows. The backend sanitizes and validates again; this only
 * catches the obvious mistakes before a round trip.
 *
 * @param {Object|null} props.flow - the one being edited, or null to create
 * @param {number} props.total - flows now (for the precedence hint)
 * @param {number} props.maxSteps - this vendor's most steps per flow
 * @param {(values: { name, code, description, precedence, isDefault, steps: string[] }) => Promise<{ success: boolean, message?: string, fieldErrors?: Object }>} props.onSubmit
 * @param {boolean} [props.canSetPrecedence] - false = no precedence field
 * @param {Function} props.onClose
 */
const FlowFormModal = ({ flow, total, maxSteps, canSetPrecedence = true, onSubmit, onClose }) => {
  const isEdit = !!flow;
  const [name, setName] = useState(flow?.name || '');
  const [code, setCode] = useState(flow?.code || '');
  const [description, setDescription] = useState(flow?.description || '');
  const [steps, setSteps] = useState(() => toStepItems(flow?.steps));
  const [isDefault, setIsDefault] = useState(!!flow?.isDefault);
  const [precedence, setPrecedence] = useState(flow ? String(flow.precedence ?? '') : '');
  const [errors, setErrors] = useState({});
  const toastErrors = useErrorToast();
  const [stepErrors, setStepErrors] = useState({});
  const [saving, setSaving] = useState(false);

  // The default can only move TO another flow (never be switched off here),
  // and only an active flow can take it.
  const defaultLocked = isEdit && flow.isDefault;
  const defaultBlocked = isEdit && !flow.isDefault && flow.status !== 'A';
  let defaultHint = 'Used for an order when no other flow is chosen.';
  if (defaultLocked) defaultHint = 'This is your default flow. To change it, mark another flow as default.';
  else if (defaultBlocked) defaultHint = 'Activate this flow before making it the default.';
  else if (!isEdit && total === 0) defaultHint = 'Your first flow becomes the default automatically.';

  const clearError = (field) => {
    if (errors[field] || errors.form) setErrors((prev) => ({ ...prev, [field]: '', form: '' }));
  };

  const validate = (values) => {
    const found = {};
    const rows = {};
    if (!values.name) found.name = 'Flow name is required.';
    else if (values.name.length > FLOW_NAME_MAX_LENGTH) found.name = `Flow name must be at most ${FLOW_NAME_MAX_LENGTH} characters long.`;
    if (!values.code) found.code = 'Code is required.';
    else if (values.code.length > FLOW_CODE_MAX_LENGTH) found.code = `Code must be at most ${FLOW_CODE_MAX_LENGTH} characters long.`;
    else if (!CODE_PATTERN.test(values.code)) found.code = 'Code can contain only letters, numbers, - and _ (no spaces).';
    if (values.description.length > FLOW_DESCRIPTION_MAX_LENGTH) {
      found.description = `Description must be at most ${FLOW_DESCRIPTION_MAX_LENGTH} characters long.`;
    }

    const seen = new Map();
    values.steps.forEach((stepName, index) => {
      if (!stepName) rows[index] = 'Enter a step name or remove this step.';
      else if (stepName.length > FLOW_STEP_NAME_MAX_LENGTH) rows[index] = `Step name must be at most ${FLOW_STEP_NAME_MAX_LENGTH} characters long.`;
      else if (seen.has(stepName.toLowerCase())) rows[index] = `Same as step ${seen.get(stepName.toLowerCase()) + 1}.`;
      else seen.set(stepName.toLowerCase(), index);
    });
    if (values.steps.length === 0) found.steps = 'Add at least 1 step.';
    else if (maxSteps && values.steps.length > maxSteps) found.steps = `A flow can have at most ${maxSteps} steps.`;

    const precedenceProblem = precedenceError(precedence) || (isEdit && precedence === '' ? 'Precedence is required.' : '');
    if (precedenceProblem) found.precedence = precedenceProblem;
    return { found, rows };
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const values = {
      name: cleanText(name),
      code: code.trim().toUpperCase(),
      description: cleanText(description),
      steps: steps.map((item) => cleanText(item.value)),
      isDefault,
    };
    const { found, rows } = validate(values);
    setErrors(found);
    toastErrors({ ...found, steps: rows });
    setStepErrors(rows);
    if (Object.keys(found).length > 0 || Object.keys(rows).length > 0) return;

    const unchangedPrecedence = isEdit && Number(precedence) === flow.precedence;
    const sameSteps = isEdit && values.steps.length === flow.steps.length
      && values.steps.every((stepName, i) => stepName === flow.steps[i].name);
    if (isEdit && unchangedPrecedence && sameSteps && values.name === flow.name && values.code === flow.code
      && values.description === (flow.description || '') && isDefault === !!flow.isDefault) {
      onClose();
      return;
    }

    setSaving(true);
    // Edit: only send a changed precedence (missing = keep its place).
    const result = await onSubmit({ ...values, precedence: unchangedPrecedence ? '' : precedence });
    setSaving(false);
    if (!result.success) {
      toastErrors(result.fieldErrors, result.message || 'Could not save. Please try again.');
      const { fields, stepRows } = splitServerErrors(result.fieldErrors);
      const hasFieldError = Object.keys(fields).length > 0 || Object.keys(stepRows).length > 0;
      // A duplicate name / code comes back as a 409 message - show it on the field.
      const message = result.message || 'Could not save the flow.';
      const isCode = !hasFieldError && /code/i.test(message);
      const isName = !hasFieldError && /named/i.test(message);
      const isSteps = !hasFieldError && !isCode && !isName && /step/i.test(message);
      setStepErrors(stepRows);
      setErrors({
        ...fields,
        ...(isCode ? { code: message } : {}),
        ...(isName ? { name: message } : {}),
        ...(isSteps ? { steps: message } : {}),
        form: hasFieldError || isCode || isName || isSteps ? '' : message,
      });
    }
  };

  return (
    <Modal
      isOpen
      onClose={saving ? undefined : onClose}
      title={isEdit ? 'Edit flow' : 'Create flow'}
      size="lg"
      footer={(
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="flow-form" loading={saving} loadingText="Saving…">
            {isEdit ? 'Save' : 'Create flow'}
          </Button>
        </div>
      )}
    >
      <form id="flow-form" onSubmit={handleSubmit} noValidate className="space-y-5">
        {errors.form && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errors.form}</p>}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <InputField
              label="Flow name"
              name="name"
              id="flow-name"
              placeholder="e.g. Test flow"
              value={name}
              maxLength={FLOW_NAME_MAX_LENGTH}
              required
              autoFocus
              autoComplete="off"
              error={errors.name}
              onChange={(e) => {
                setName(e.target.value);
                clearError('name');
              }}
            />
          </div>
          <InputField
            label="Code"
            name="code"
            id="flow-code"
            placeholder="e.g. FLW-01"
            value={code}
            maxLength={FLOW_CODE_MAX_LENGTH}
            required
            autoComplete="off"
            error={errors.code}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              clearError('code');
            }}
          />
        </div>

        <div>
          <TextArea
            label="Description (optional)"
            name="description"
            id="flow-description"
            value={description}
            maxLength={FLOW_DESCRIPTION_MAX_LENGTH}
            rows={2}
            showCharCount
            onChange={(e) => {
              setDescription(e.target.value);
              clearError('description');
            }}
          />
          {errors.description && <p className="mt-1 text-sm text-red-600">{errors.description}</p>}
        </div>

        <div className="rounded-lg border border-gray-200 bg-gray-50/60 p-3 sm:p-4">
          <OrderedListInput
            id="flow-step"
            label="Steps"
            helperText="In the order the work happens. Press Enter to add the next step."
            itemNoun="step"
            placeholder="e.g. Cutting"
            required
            items={steps}
            minItems={1}
            maxItems={maxSteps}
            maxLength={FLOW_STEP_NAME_MAX_LENGTH}
            itemErrors={stepErrors}
            error={errors.steps}
            disabled={saving}
            onChange={(next) => {
              setSteps(next);
              if (Object.keys(stepErrors).length) setStepErrors({});
              clearError('steps');
            }}
          />
        </div>

        <Switch
          id="flow-default"
          label="Default flow"
          description={defaultHint}
          checked={isDefault}
          disabled={saving || defaultLocked || defaultBlocked}
          onChange={(e) => setIsDefault(e.target.checked)}
        />

        {canSetPrecedence && (
          <PrecedenceInput
            id="flow-precedence"
            value={precedence}
            isEdit={isEdit}
            total={total}
            error={errors.precedence}
            onChange={(value) => {
              setPrecedence(value);
              clearError('precedence');
            }}
          />
        )}
      </form>
    </Modal>
  );
};

export default FlowFormModal;
