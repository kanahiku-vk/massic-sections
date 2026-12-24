import { isManagedFormAction, managedFieldInputName } from './managed-form.ts';

type ValueControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
type Answer = string | string[] | boolean;

/**
 * Site endpoint contract: POST application/json with { name, fields }.
 * Keys in fields are published field IDs. Scalar controls send strings (choices use
 * their published IDs/values), standalone checkboxes send booleans, and checkbox
 * groups send arrays. Unavailable linked fields are omitted. Return a 2xx only after
 * accepting the submission; redirects, network errors and non-2xx are not success.
 */
class ManagedFormElement extends HTMLElement {
  #initialized = false;

  connectedCallback() {
    if (this.#initialized) return;
    const form = this.querySelector('form');
    const controls = form?.querySelector<HTMLFieldSetElement>('[data-managed-controls]');
    const submit = form?.querySelector<HTMLButtonElement>('button[type=submit]');
    const back = form?.querySelector<HTMLButtonElement>('[data-managed-back]');
    const status = this.querySelector<HTMLElement>('[data-managed-status]');
    const error = this.querySelector<HTMLElement>('[data-managed-error]');
    const name = this.dataset.name;
    const submitLabel = this.dataset.submitLabel;
    const action = form?.getAttribute('action');
    if (!form || !controls || !submit || !status || !error || !name || !submitLabel || !isManagedFormAction(action))
      return;
    const endpoint = new URL(action, window.location.origin);
    if (endpoint.origin !== window.location.origin) return;

    const steps = [...form.querySelectorAll<HTMLElement>('[data-managed-step]')];
    if (!steps.length) return;
    const position = form.querySelector<HTMLElement>('[data-managed-position]');
    const progress = form.querySelector('progress');
    const indicators = [...form.querySelectorAll<HTMLElement>('[data-managed-indicator]')];
    const fields = [...form.querySelectorAll<HTMLElement>('[data-managed-field]')];
    const fieldsById = new Map(fields.map((field) => [field.dataset.managedField, field]));
    const linked = fields.flatMap((field) => {
      const parent = fieldsById.get(field.dataset.parent);
      if (!field.dataset.parent || !parent) return [];
      const target = field.querySelector<HTMLElement>('[data-managed-choices]');
      const hint = field.querySelector<HTMLElement>('[data-managed-hint]');
      if (!target || !hint) return [];
      return [
        {
          parent,
          target,
          hint,
          branches: new Map(
            [...field.querySelectorAll('template')].map((template) => [template.dataset.answer, template])
          ),
          answer: '',
        },
      ];
    });

    // Field order is dependency order, so replacing a branch also clears its stale descendants.
    const refresh = () => {
      for (const link of linked) {
        const answer =
          link.parent.querySelector<HTMLInputElement | HTMLSelectElement>('select, input:checked')?.value || '';
        if (link.answer === answer) continue;
        link.answer = answer;
        const branch = link.branches.get(answer);
        link.target.replaceChildren(...(branch ? [branch.content.cloneNode(true)] : []));
        link.hint.hidden = Boolean(branch);
      }
      for (const group of form.querySelectorAll('[data-managed-required-choices]')) {
        const first = group.querySelector('input');
        first?.setCustomValidity(group.querySelector(':checked') ? '' : 'Choose at least one option.');
      }
    };

    let active = 0;
    let submitting = false;
    const show = (index: number, focus = false) => {
      active = index;
      steps.forEach((step, i) => {
        step.hidden = i !== index;
      });
      indicators.forEach((indicator, i) => {
        if (i === index) indicator.setAttribute('aria-current', 'step');
        else indicator.removeAttribute('aria-current');
      });
      if (progress) progress.value = index + 1;
      if (position) position.textContent = `Step ${index + 1} of ${steps.length}`;
      if (back) back.hidden = index === 0;
      submit.textContent = index === steps.length - 1 ? submitLabel : 'Next';
      if (focus) steps[index].querySelector<HTMLElement>('[tabindex="-1"]')?.focus();
    };

    const validate = (index: number) => {
      const invalid = [...steps[index].querySelectorAll<ValueControl>('input, select, textarea')].find(
        (control) => control.willValidate && !control.validity.valid
      );
      if (!invalid) return true;
      // Native validity UI can only focus a control once its step is visible.
      if (active !== index) show(index, true);
      invalid.reportValidity();
      return false;
    };

    this.#initialized = true;
    form.addEventListener('input', refresh);
    form.addEventListener('change', refresh);
    back?.addEventListener('click', () => {
      if (submitting || active === 0) return;
      error.textContent = '';
      show(active - 1, true);
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (submitting) return;
      error.textContent = '';
      refresh();
      if (active < steps.length - 1) {
        if (validate(active)) show(active + 1, true);
        return;
      }
      if (!steps.every((_, index) => validate(index))) return;
      const data = new FormData(form);
      const answers: Record<string, Answer> = Object.create(null);
      for (const field of fields) {
        const id = field.dataset.managedField;
        if (!id || !field.querySelector('input, select, textarea')) continue;
        const key = managedFieldInputName(id);
        answers[id] =
          field.dataset.kind === 'checkbox'
            ? data.has(key)
            : field.dataset.kind === 'choices'
              ? data.getAll(key).map(String)
              : String(data.get(key) ?? '');
      }
      submitting = true;
      controls.disabled = true;
      form.setAttribute('aria-busy', 'true');
      submit.textContent = 'Submitting…';
      status.textContent = 'Submitting…';
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          mode: 'same-origin',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, fields: answers }),
        });
        if (!response.ok) throw new Error('Submission was not accepted');
        form.hidden = true;
        status.textContent = this.dataset.thankYou ?? '';
        status.focus();
      } catch {
        submitting = false;
        controls.disabled = false;
        submit.textContent = submitLabel;
        status.textContent = '';
        error.textContent = 'We couldn’t submit the form. Please try again.';
        if (document.activeElement === document.body) submit.focus();
      } finally {
        form.removeAttribute('aria-busy');
      }
    });
    // We report native validity on the active step ourselves; hidden steps must not
    // prevent submit events (including implicit submit from the keyboard).
    form.noValidate = true;
    refresh();
    show(0);
    form.hidden = false;
  }
}

if (!customElements.get('ms-managed-form')) customElements.define('ms-managed-form', ManagedFormElement);
