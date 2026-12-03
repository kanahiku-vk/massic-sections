import * as clack from '@clack/prompts';
import color from 'picocolors';

export type Choice<T extends string> = { value: T; label: string; hint?: string };

/** A decision the CLI could not make on its own and could not ask about (no TTY, or `--yes`). */
export class NeedsInput extends Error {
  readonly flag: string;
  readonly choices: string[];

  constructor(message: string, flag: string, choices: string[]) {
    super(message);
    this.flag = flag;
    this.choices = choices;
  }
}

export class Cancelled extends Error {
  constructor() {
    super('Cancelled.');
  }
}

export type CheckStatus = 'pass' | 'warn' | 'fail';
export type CheckLine = { status: CheckStatus; label: string; detail?: string; fix?: string };

/** Terminal output for the setup commands: clack on a TTY, plain lines everywhere else. */
export class Ui {
  readonly interactive: boolean;
  readonly color = color;

  constructor({ interactive }: { interactive: boolean }) {
    this.interactive = interactive;
  }

  static create({ yes = false }: { yes?: boolean } = {}) {
    return new Ui({ interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY) && !yes && !clack.isCI() });
  }

  intro(title: string) {
    clack.intro(color.bgCyan(color.black(` ${title} `)));
  }

  outro(message: string) {
    clack.outro(message);
  }

  step(message: string) {
    clack.log.step(message);
  }

  info(message: string) {
    clack.log.info(message);
  }

  success(message: string) {
    clack.log.success(message);
  }

  warn(message: string) {
    clack.log.warn(message);
  }

  error(message: string) {
    clack.log.error(message);
  }

  message(message: string) {
    clack.log.message(message);
  }

  note(body: string, title?: string) {
    clack.note(body, title);
  }

  /** Coloured unified diff. */
  diff(patch: string) {
    const lines = patch
      .split('\n')
      .filter((line) => !line.startsWith('===') && line !== '\\ No newline at end of file')
      .map((line) => {
        if (line.startsWith('+++') || line.startsWith('---')) return color.bold(line);
        if (line.startsWith('@@')) return color.cyan(line);
        if (line.startsWith('+')) return color.green(line);
        if (line.startsWith('-')) return color.red(line);
        return color.dim(line);
      });
    process.stdout.write(`${lines.join('\n').trimEnd()}\n\n`);
  }

  checks(title: string, checks: CheckLine[]) {
    const icon = { pass: color.green('✓'), warn: color.yellow('▲'), fail: color.red('✗') };
    const body = checks
      .map((check) => {
        const lines = [`${icon[check.status]} ${check.label}${check.detail ? color.dim(` — ${check.detail}`) : ''}`];
        if (check.fix && check.status !== 'pass') lines.push(`  ${color.dim('fix:')} ${check.fix}`);
        return lines.join('\n');
      })
      .join('\n');
    this.note(body, title);
  }

  /** Asks on a TTY; otherwise throws `NeedsInput` naming the flag that answers the question. */
  async select<T extends string>(question: string, choices: Choice<T>[], flag: string): Promise<T> {
    if (!this.interactive)
      throw new NeedsInput(
        question,
        flag,
        choices.map((choice) => choice.value)
      );
    const answer = await clack.select<T>({
      message: question,
      options: choices.map((choice) => ({ value: choice.value, label: choice.label, hint: choice.hint })) as never,
    });
    if (clack.isCancel(answer)) throw new Cancelled();
    return answer as T;
  }

  async confirm(question: string, fallback: boolean): Promise<boolean> {
    if (!this.interactive) return fallback;
    const answer = await clack.confirm({ message: question, initialValue: fallback });
    if (clack.isCancel(answer)) throw new Cancelled();
    return answer;
  }

  spinner(label: string) {
    if (!this.interactive) {
      this.step(label);
      return {
        stop: (message?: string) => message && this.success(message),
        fail: (message: string) => this.error(message),
      };
    }
    const spin = clack.spinner();
    spin.start(label);
    return {
      stop: (message?: string) => spin.stop(message ?? label),
      fail: (message: string) => spin.error(message),
    };
  }
}
