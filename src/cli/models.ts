export type FindingLevel = 'blocker' | 'warn' | 'info';

/** Something init could not do, or wants the user to know. A blocker leaves setup incomplete (exit 3). */
export type Finding = {
  level: FindingLevel;
  file?: string;
  message: string;
  fix?: string;
};

export type InitAnswers = {
  layout: string;
  workspace: string;
  studio: string | null;
  preset: 'astrowind' | 'none';
  /** Turn off the Vercel adapter's `edgeMiddleware` so Massic's middleware runs in the function. */
  edgeMiddleware: 'off' | 'keep';
  /** True when `--workspace` was passed, so an existing workspace setting is replaced. */
  workspaceExplicit: boolean;
  /** Site profile a legacy capability endpoint reported; `null` keeps the standard profile. */
  profile: string | null;
};

export const initExit = { ok: 0, error: 1, needsInput: 2, incomplete: 3 } as const;
