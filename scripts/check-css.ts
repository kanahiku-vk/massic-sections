// Keeps the token contract honest: every --ms-* the stylesheet reads is documented in the README,
// every documented token is read, and presets only fill tokens that exist.
import { readdirSync, readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const names = (source: string, pattern: RegExp) => new Set([...source.matchAll(pattern)].map((match) => match[1]));

const css = read('src/styles/massic.css');
const used = new Set([...names(css, /var\(\s*--ms-([a-z0-9-]+)/g)].filter((name) => !name.startsWith('preset-')));
const tokenTable = read('README.md').split('## Tokens')[1]?.split('\n## ')[0] ?? '';
const documented = names(tokenTable, /`--ms-([a-z0-9-]+)`/g);

const problems = [
  ...[...used].filter((name) => !documented.has(name)).map((name) => `--ms-${name} is used but not documented`),
  ...[...documented].filter((name) => !used.has(name)).map((name) => `--ms-${name} is documented but never used`),
];
for (const preset of readdirSync(new URL('../src/presets', import.meta.url))) {
  for (const name of names(read(`src/presets/${preset}`), /--ms-preset-([a-z0-9-]+)\s*:/g)) {
    if (!used.has(name)) problems.push(`${preset} sets --ms-preset-${name}, which the stylesheet never reads`);
  }
}
const unlayered = css.replace(/@layer components \{[\s\S]*\}\s*$/, '').replace(/\/\*[\s\S]*?\*\//g, '');
if (/[.#][a-z][\w-]*\s*\{/i.test(unlayered)) problems.push('massic.css has rules outside @layer components');

for (const problem of problems) console.error(`✗ ${problem}`);
console.log(problems.length ? `${problems.length} problems` : `✓ ${used.size} tokens documented and in use`);
if (problems.length) process.exitCode = 1;
