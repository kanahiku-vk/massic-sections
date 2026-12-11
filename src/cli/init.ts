import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { addDependency } from 'nypm';
import { ChangeSet } from './changeset.ts';
import { ProjectScanner, type SiteProject, type StudioProject } from './detect/project.ts';
import { LocalDoctor } from './doctor/local.ts';
import { AstroConfigEdit, type AstroMassicState } from './edits/astroConfig.ts';
import { configureAutoUpdates } from './edits/autoUpdates.ts';
import { LegacySiteHandlers } from './edits/legacySite.ts';
import { SiteFilesEdit } from './edits/siteFiles.ts';
import { StudioConfigEdit } from './edits/studioConfig.ts';
import { StudioStructureEdit } from './edits/studioStructure.ts';
import { packageName, packageVersion, read } from './files.ts';
import { initExit, type Finding, type InitAnswers } from './models.ts';
import { Cancelled, NeedsInput, Ui } from './ui.ts';

type InitFlags = {
  dryRun: boolean;
  yes: boolean;
  install: boolean;
  autoUpdates: boolean;
  layout?: string;
  studio?: string;
  workspace?: string;
  preset?: string;
  edgeMiddleware?: string;
};

/**
 * `massic init`: wires an Astro + Sanity site for site-wide Massic publishing. Reads everything first, plans every
 * edit in memory, applies them together, installs the Studio dependency, then runs the local doctor checks.
 */
class MassicInit {
  readonly #root: string;
  readonly #flags: InitFlags;
  readonly #ui: Ui;
  readonly #findings: Finding[] = [];

  constructor(root: string, flags: InitFlags, ui: Ui) {
    this.#root = root;
    this.#flags = flags;
    this.#ui = ui;
  }

  async run(): Promise<number> {
    const ui = this.#ui;
    ui.intro(`massic init · ${packageName} ${packageVersion()}`);
    const project = new ProjectScanner(this.#root).scan();
    const astroText = read(join(this.#root, project.astroConfig));
    const astro = AstroConfigEdit.inspect(astroText, project.astroConfig);
    this.#preflight(project, astro);
    const studio = await this.#studio(project);
    const answers = await this.#answers(project, astro, studio);
    ui.step(
      [
        `Layout     ${ui.color.cyan(answers.layout)}`,
        `Studio     ${ui.color.cyan(studio ? `${studio.configFile} (workspace ${answers.workspace})` : 'none')}`,
        `Adapter    ${ui.color.cyan(astro.adapter ?? 'none')}`,
      ].join('\n')
    );

    const changes = new ChangeSet(this.#root);
    const legacy = new LegacySiteHandlers(changes);
    legacy.apply();
    answers.profile = legacy.profile;
    const edits = [
      legacy,
      new AstroConfigEdit(changes, project.astroConfig, answers),
      ...(studio
        ? [
            new StudioConfigEdit(changes, studio, answers.workspace),
            ...(studio.structureFile ? [new StudioStructureEdit(changes, studio.structureFile)] : []),
          ]
        : []),
      new SiteFilesEdit(changes, project, studio),
    ];
    for (const edit of edits.slice(1)) edit.apply();
    for (const edit of edits) this.#findings.push(...edit.findings);
    if (this.#flags.autoUpdates) this.#findings.push(...configureAutoUpdates(changes, studio));
    changes.validate();

    this.#report(changes);
    if (changes.empty) ui.success('Already set up. Nothing to change.');
    else if (this.#flags.dryRun) {
      for (const change of changes.files) ui.diff(changes.patch(change));
      ui.info(`Dry run: nothing was written. Run ${ui.color.cyan('npx massic init')} to apply.`);
    } else {
      if (!(await ui.confirm('Apply these changes?', true))) throw new Cancelled();
      const written = changes.apply();
      ui.success(`Updated ${written.length} file${written.length === 1 ? '' : 's'}.`);
      await this.#install(changes);
    }
    this.#printFindings();
    const blockers = this.#findings.filter((finding) => finding.level === 'blocker');
    let failed = 0;
    if (!this.#flags.dryRun) {
      const checks = await new LocalDoctor(this.#root, studio?.dir).run();
      ui.checks('Checks', checks);
      failed = checks.filter((check) => check.status === 'fail').length;
    }
    this.#nextSteps(project, studio);
    if (blockers.length || failed) {
      ui.outro(
        ui.color.yellow(
          `Setup incomplete: ${blockers.length + failed} item${blockers.length + failed === 1 ? '' : 's'} above need attention.`
        )
      );
      return initExit.incomplete;
    }
    ui.outro(ui.color.green(this.#flags.dryRun ? 'Dry run complete.' : 'Massic publishing is set up.'));
    return initExit.ok;
  }

  #preflight(project: SiteProject, astro: AstroMassicState) {
    const astroVersion = this.#installedVersion('astro');
    if (astroVersion && Number(astroVersion.split('.')[0]) < 5)
      this.#findings.push({
        level: 'blocker',
        message: `Astro ${astroVersion} is too old for site-wide publishing.`,
        fix: 'Upgrade to Astro 5 or later.',
      });
    if (!astro.adapter)
      this.#findings.push({
        level: 'blocker',
        file: project.astroConfig,
        message: 'The site has no server adapter, so published pages cannot render on request.',
        fix: 'Add an adapter (for Vercel: npx astro add vercel), then rerun init.',
      });
    else if (astro.adapter !== '@astrojs/vercel')
      this.#findings.push({
        level: 'warn',
        file: project.astroConfig,
        message: `Adapter ${astro.adapter}: request-time routes are publishable; prerendered pages are routed automatically only on Vercel.`,
      });
  }

  #installedVersion(name: string) {
    try {
      return String(JSON.parse(read(join(this.#root, 'node_modules', name, 'package.json'))).version);
    } catch {
      return null;
    }
  }

  async #studio(project: SiteProject): Promise<StudioProject | null> {
    const { studios } = project;
    if (this.#flags.studio) {
      const wanted = this.#flags.studio.replace(/\/+$/, '') || '.';
      const match = studios.find((studio) => studio.dir === wanted || studio.configFile === wanted);
      if (!match)
        throw new Error(
          `--studio ${this.#flags.studio}: no sanity.config.* there. Found: ${studios.map((studio) => studio.dir).join(', ') || 'none'}.`
        );
      return match;
    }
    if (studios.length === 1) return studios[0];
    if (!studios.length) {
      this.#findings.push({
        level: 'blocker',
        message: 'No Sanity Studio found (looked for sanity.config.* in the site, studio/, sanity/, apps/*).',
        fix: 'Pass --studio <dir> pointing at the Studio that edits this site.',
      });
      return null;
    }
    const dir = await this.#ui.select(
      'Which Sanity Studio edits this site?',
      studios.map((studio) => ({ value: studio.dir, label: studio.configFile, hint: studio.workspaces.join(', ') })),
      '--studio'
    );
    return studios.find((studio) => studio.dir === dir)!;
  }

  async #answers(project: SiteProject, astro: AstroMassicState, studio: StudioProject | null): Promise<InitAnswers> {
    const ui = this.#ui;
    let layout = this.#flags.layout ?? astro.layout;
    if (!layout) {
      const [first, second] = project.layouts;
      if (!first)
        throw new Error('No layout component found under src/layouts. Pass --layout ./src/layouts/YourLayout.astro.');
      const clear = !second || first.homepage || first.pages > second.pages;
      layout = clear
        ? first.path
        : await ui.select(
            'Which layout wraps your pages (header and footer)?',
            project.layouts.slice(0, 8).map((candidate) => ({
              value: candidate.path,
              label: candidate.path,
              hint: `${candidate.pages} page${candidate.pages === 1 ? '' : 's'}${candidate.homepage ? ', homepage' : ''}`,
            })),
            '--layout'
          );
    }
    if (!/\.astro$/.test(layout)) throw new Error(`--layout must point at an .astro component (got ${layout}).`);
    if (!read(resolve(this.#root, layout))) throw new Error(`Layout ${layout} does not exist.`);
    layout = layout.startsWith('.') ? layout : `./${layout}`;

    const workspaces = studio?.workspaces ?? [];
    let workspace = this.#flags.workspace ?? astro.workspace ?? undefined;
    if (!workspace) {
      if (workspaces.length <= 1) workspace = workspaces[0] ?? 'default';
      else
        workspace = await ui.select(
          'Which Studio workspace should Massic publish into?',
          workspaces.map((name) => ({ value: name, label: name })),
          '--workspace'
        );
    }
    if (studio && !workspaces.includes(workspace) && workspaces.length)
      this.#findings.push({
        level: 'warn',
        file: studio.configFile,
        message: `Workspace "${workspace}" is not one of ${workspaces.join(', ')}.`,
        fix: 'Pass --workspace with the Studio workspace name.',
      });

    const preset = (this.#flags.preset ?? astro.preset ?? project.preset) as InitAnswers['preset'];
    if (!['astrowind', 'none'].includes(preset)) throw new Error('--preset must be astrowind or none.');

    let edgeMiddleware: InitAnswers['edgeMiddleware'] = 'off';
    if (astro.edgeMiddleware) {
      const flag = this.#flags.edgeMiddleware;
      if (flag && !['off', 'keep'].includes(flag)) throw new Error('--edge-middleware must be off or keep.');
      edgeMiddleware =
        (flag as InitAnswers['edgeMiddleware'] | undefined) ??
        (this.#flags.yes
          ? 'off'
          : await ui.select(
              'The Vercel adapter runs middleware at the edge, where Massic cannot render pages. Turn edgeMiddleware off?',
              [
                {
                  value: 'off',
                  label: 'Turn it off (recommended)',
                  hint: 'site middleware runs inside the page function',
                },
                { value: 'keep', label: 'Keep it', hint: 'publishing stays incomplete' },
              ],
              '--edge-middleware'
            ));
      if (edgeMiddleware === 'keep')
        this.#findings.push({
          level: 'blocker',
          file: project.astroConfig,
          message: 'edgeMiddleware is on, so Massic middleware would run at the edge.',
          fix: 'Remove edgeMiddleware from the Vercel adapter options.',
        });
    }
    return {
      layout,
      workspace,
      studio: studio?.dir ?? null,
      preset,
      edgeMiddleware,
      workspaceExplicit: Boolean(this.#flags.workspace),
      profile: null,
    };
  }

  #report(changes: ChangeSet) {
    const ui = this.#ui;
    if (changes.empty) return;
    const lines = changes.files.map((change) => {
      const mark =
        change.before === null ? ui.color.green('+') : change.after === null ? ui.color.red('-') : ui.color.yellow('~');
      return `${mark} ${change.path}  ${ui.color.dim(change.reasons.join('; '))}`;
    });
    for (const install of changes.installs)
      lines.push(
        `${ui.color.cyan('↓')} ${install.name}@${install.spec} in ${install.directory}  ${ui.color.dim(install.reason)}`
      );
    ui.note(lines.join('\n'), this.#flags.dryRun ? 'Planned changes' : 'Changes');
  }

  async #install(changes: ChangeSet) {
    if (!changes.installs.length) return;
    if (!this.#flags.install) {
      for (const install of changes.installs)
        this.#findings.push({
          level: 'warn',
          message: `Skipped installing ${install.name}@${install.spec} in ${install.directory}.`,
          fix: `npm i ${install.name}@${install.spec} --prefix ${install.directory}`,
        });
      return;
    }
    for (const install of changes.installs) {
      const spin = this.#ui.spinner(`Installing ${install.name}@${install.spec} in ${install.directory}`);
      try {
        await addDependency(`${install.name}@${install.spec}`, {
          cwd: resolve(this.#root, install.directory),
          silent: true,
        });
        spin.stop(`Installed ${install.name}@${install.spec} in ${install.directory}`);
      } catch (error) {
        spin.fail(`Could not install ${install.name} in ${install.directory}`);
        this.#findings.push({
          level: 'blocker',
          message: `Installing ${install.name}@${install.spec} in ${install.directory} failed: ${(error as Error).message.split('\n')[0]}`,
          fix: `npm i ${install.name}@${install.spec} --prefix ${install.directory}`,
        });
      }
    }
  }

  #printFindings() {
    const ui = this.#ui;
    for (const finding of this.#findings) {
      const where = finding.file ? `${ui.color.dim(finding.file)}  ` : '';
      const fix = finding.fix ? `\n${ui.color.dim('fix:')} ${finding.fix}` : '';
      if (finding.level === 'blocker') ui.error(`${where}${finding.message}${fix}`);
      else if (finding.level === 'warn') ui.warn(`${where}${finding.message}${fix}`);
      else ui.info(`${where}${finding.message}`);
    }
  }

  #nextSteps(project: SiteProject, studio: StudioProject | null) {
    const env = [
      ...new Set([
        project.sanityEnv.projectId[0] ?? 'SANITY_PROJECT_ID',
        project.sanityEnv.dataset[0] ?? 'SANITY_DATASET',
      ]),
    ];
    const steps = [
      this.#flags.autoUpdates &&
        'Finish GitHub setup: https://github.com/kanahiku-vk/massic-sections#automatic-client-updates',
      studio &&
        `Deploy the Studio schema: ${this.#ui.color.cyan(`cd ${studio.dir} && npx sanity schema deploy`)} (or sanity deploy)`,
      `Set ${env.join(', ')} (and SANITY_API_TOKEN for a private dataset) in the Vercel project`,
      'Deploy the site, then connect it in Massic Web V2',
      `Check the deploy: ${this.#ui.color.cyan('npx massic doctor --site https://your-domain')}`,
    ].filter(Boolean);
    this.#ui.note(steps.map((step, index) => `${index + 1}. ${step}`).join('\n'), 'Next');
  }
}

export async function runInit(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      'dry-run': { type: 'boolean' },
      write: { type: 'boolean' },
      yes: { type: 'boolean', short: 'y' },
      'skip-install': { type: 'boolean' },
      'auto-updates': { type: 'boolean' },
      layout: { type: 'string' },
      studio: { type: 'string' },
      workspace: { type: 'string' },
      preset: { type: 'string' },
      'edge-middleware': { type: 'string' },
      root: { type: 'string' },
    },
  });
  const yes = Boolean(values.yes);
  const ui = Ui.create({ yes });
  const flags: InitFlags = {
    dryRun: Boolean(values['dry-run']),
    yes,
    install: !values['skip-install'],
    autoUpdates: Boolean(values['auto-updates']),
    layout: values.layout,
    studio: values.studio,
    workspace: values.workspace,
    preset: values.preset,
    edgeMiddleware: values['edge-middleware'],
  };
  try {
    process.exitCode = await new MassicInit(resolve(values.root ?? '.'), flags, ui).run();
  } catch (error) {
    if (error instanceof NeedsInput) {
      ui.error(
        `${error.message}\nPass ${ui.color.cyan(`${error.flag} <value>`)}. Options: ${error.choices.join(', ')}`
      );
      ui.outro(ui.color.yellow('Needs input.'));
      process.exitCode = initExit.needsInput;
      return;
    }
    if (error instanceof Cancelled) {
      ui.outro('Cancelled. Nothing was written.');
      process.exitCode = initExit.error;
      return;
    }
    ui.error((error as Error).message);
    ui.outro(ui.color.red('init stopped.'));
    process.exitCode = initExit.error;
  }
}
