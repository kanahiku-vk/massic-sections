const singleChoice = ['select', 'radio', 'buttons'] as const;
const choiceKinds = [...singleChoice, 'choices'] as const;
const fieldKinds = ['text', 'textarea', 'email', 'phone', 'number', 'date', 'checkbox', ...choiceKinds] as const;
type FieldKind = (typeof fieldKinds)[number];
type ChoiceKind = (typeof choiceKinds)[number];
type Choice = { id: string; label: string };
type LinkedChoices = { fieldId: string; optionsByAnswer: Record<string, Choice[]> };
type FormCopy = { heading?: string; text?: string };
type BaseField = { id: string; label: string; required: boolean };
export type ManagedFormField = BaseField &
  (
    | { kind: Exclude<FieldKind, ChoiceKind> }
    | ({ kind: ChoiceKind } & ({ options: Choice[]; linked?: never } | { linked: LinkedChoices; options?: never }))
  );
type ManagedForm = FormCopy & {
  version: 2;
  kind: 'form';
  name: string;
  submit_label: string;
  submit_path?: string;
  thankYouMessage?: string;
} & ({ fields: ManagedFormField[]; steps?: never } | { steps: ManagedFormStep[]; fields?: never });
type ManagedFormStep = FormCopy & { heading: string; fields: ManagedFormField[] };

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const fieldId = /^(?!(?:__proto__|constructor|prototype)$)[A-Za-z0-9_-]{1,80}$/;
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const includes = <T>(values: readonly T[], value: unknown): value is T => values.some((item) => item === value);
const copy = (value: Record<string, unknown>): FormCopy => ({
  heading: text(value.heading) || undefined,
  text: text(value.text) || undefined,
});

function readOptions(raw: unknown, ids?: unknown, linked = false): Choice[] | undefined {
  if (!Array.isArray(raw) || !raw.length) return;
  if (ids !== undefined && (!Array.isArray(ids) || raw.length !== ids.length)) return;
  const choices: Choice[] = [];
  const seen = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const objectOption = record(item);
    if (linked && !objectOption) return;
    const label = text(objectOption ? item.label : item);
    const id: unknown = Array.isArray(ids) ? ids[index] : objectOption ? item.id : label;
    if (!label || typeof id !== 'string' || ((ids !== undefined || objectOption) && !fieldId.test(id)) || seen.has(id))
      return;
    seen.add(id);
    choices.push({ id, label });
  }
  return choices;
}

/** Read the v2 publication snapshot; normalize all choice formats into stable values and labels. */
export function readManagedForm(value: unknown): ManagedForm | undefined {
  if (
    !record(value) ||
    value.version !== 2 ||
    value.kind !== 'form' ||
    typeof value.name !== 'string' ||
    !slug.test(value.name)
  )
    return;
  const submitLabel = text(value.submit_label);
  if (!submitLabel) return;
  const submitPath = value.submit_path;
  if (
    submitPath !== undefined &&
    (typeof submitPath !== 'string' ||
      submitPath.length > 255 ||
      !/^\/api\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\/?$/.test(submitPath) ||
      submitPath !== submitPath.trim())
  )
    return;
  const seen = new Map<string, { kind: FieldKind; answers: string[] }>();
  const readFields = (raw: unknown): ManagedFormField[] | undefined => {
    if (!Array.isArray(raw) || !raw.length) return;
    const fields: ManagedFormField[] = [];
    for (const field of raw) {
      if (!record(field)) return;
      const { id, kind, required } = field;
      const label = text(field.label);
      if (
        typeof id !== 'string' ||
        !fieldId.test(id) ||
        seen.has(id) ||
        !includes(fieldKinds, kind) ||
        !label ||
        typeof required !== 'boolean'
      )
        return;
      const base = { id, label, required };
      let answers: string[] = [];
      if (includes(choiceKinds, kind)) {
        if (field.linked != null) {
          if (!record(field.linked) || field.options != null || field.optionIds != null) return;
          const { fieldId: parentId, optionsByAnswer } = field.linked;
          if (typeof parentId !== 'string' || !record(optionsByAnswer)) return;
          const parent = seen.get(parentId);
          if (
            !parent ||
            !includes(singleChoice, parent.kind) ||
            Object.keys(optionsByAnswer).length !== parent.answers.length
          )
            return;
          const choicesByAnswer: Record<string, Choice[]> = {};
          const choiceIds = new Set<string>();
          for (const answer of parent.answers) {
            if (!fieldId.test(answer) || !Object.hasOwn(optionsByAnswer, answer)) return;
            const choices = readOptions(optionsByAnswer[answer], undefined, true);
            if (!choices) return;
            for (const choice of choices) {
              if (choiceIds.has(choice.id)) return;
              choiceIds.add(choice.id);
            }
            choicesByAnswer[answer] = choices;
          }
          answers = [...choiceIds];
          fields.push({ ...base, kind, linked: { fieldId: parentId, optionsByAnswer: choicesByAnswer } });
        } else {
          const options = readOptions(field.options, field.optionIds);
          if (!options) return;
          answers = options.map((choice) => choice.id);
          fields.push({ ...base, kind, options });
        }
      } else {
        if (field.linked != null || field.options != null || field.optionIds != null) return;
        fields.push({ ...base, kind });
      }
      seen.set(id, { kind, answers });
    }
    return fields;
  };
  const form = {
    version: 2 as const,
    kind: 'form' as const,
    name: value.name,
    submit_label: submitLabel,
    submit_path: submitPath,
    thankYouMessage: text(value.thankYouMessage) || undefined,
    ...copy(value),
  };
  if (value.steps != null) {
    if (!Array.isArray(value.steps) || !value.steps.length || value.fields != null) return;
    const steps: ManagedFormStep[] = [];
    for (const step of value.steps) {
      if (!record(step)) return;
      const heading = text(step.heading);
      const fields = readFields(step.fields);
      if (!heading || !fields) return;
      steps.push({ ...copy(step), heading, fields });
    }
    return { ...form, steps };
  }
  const fields = readFields(value.fields);
  if (fields) return { ...form, fields };
}

export { isManagedFormAction } from '../../core/config.ts';

/** Namespace the names so a field ID cannot shadow a form's native properties. */
export const managedFieldInputName = (id: string) => `field[${id}]`;
