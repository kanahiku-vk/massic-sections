import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { LocalDoctor } from './doctor/local.ts';
import { SiteDoctor } from './doctor/site.ts';
import { packageName, packageVersion } from './files.ts';
import { Ui, type CheckLine } from './ui.ts';

export async function runDoctor(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      root: { type: 'string' },
      config: { type: 'string' },
      studio: { type: 'string' },
      site: { type: 'string' },
      limit: { type: 'string' },
      bypass: { type: 'string' },
      json: { type: 'boolean' },
    },
  });
  const root = resolve(values.root ?? '.');
  const ui = Ui.create();
  const json = Boolean(values.json);
  if (!json) ui.intro(`massic doctor · ${packageName} ${packageVersion()}`);

  const sections: { title: string; checks: CheckLine[] }[] = [];
  if (values.site) {
    const limit = Number(values.limit ?? 500);
    if (!Number.isInteger(limit) || limit < 1) throw new Error('--limit must be a positive whole number.');
    const bypass = values.bypass ?? process.env.VERCEL_AUTOMATION_BYPASS_SECRET ?? null;
    const doctor = new SiteDoctor(values.site, { limit, bypass });
    const spin = json ? null : ui.spinner(`Checking ${doctor.origin}`);
    const report = await doctor.run();
    spin?.stop(`Checked ${report.urls.length} URLs on ${doctor.origin}`);
    sections.push({ title: doctor.origin, checks: report.checks });
    if (json) {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
      if (report.checks.some((check) => check.status === 'fail')) process.exitCode = 1;
      return;
    }
  } else {
    const checks = await new LocalDoctor(root, values.studio).run();
    sections.push({ title: 'Setup', checks });
    if (json) {
      process.stdout.write(`${JSON.stringify(checks, null, 2)}\n`);
      if (checks.some((check) => check.status === 'fail')) process.exitCode = 1;
      return;
    }
  }
  for (const section of sections) ui.checks(section.title, section.checks);
  const all = sections.flatMap((section) => section.checks);
  const failures = all.filter((check) => check.status === 'fail').length;
  const warnings = all.filter((check) => check.status === 'warn').length;
  if (failures) {
    process.exitCode = 1;
    ui.outro(ui.color.red(`${failures} failing, ${warnings} warnings`));
  } else
    ui.outro(
      warnings
        ? ui.color.yellow(`Ready with ${warnings} warnings`)
        : ui.color.green(values.site ? 'Deployed site is ready for Massic publishing' : 'Ready')
    );
}
