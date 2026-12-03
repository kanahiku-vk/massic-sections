import { existsSync } from 'node:fs';
import { dirname, posix, relative, resolve } from 'node:path';
import type * as t from '@babel/types';
import type { ChangeSet } from '../changeset.ts';
import { packageName } from '../files.ts';
import type { Finding, InitAnswers } from '../models.ts';
import { ModuleSource } from '../source/module.ts';

type NativePage = { path: string; template: string; target: string };

export type AstroMassicState = {
  installed: boolean;
  layout: string | null;
  preset: 'astrowind' | 'none' | null;
  /** `conditional` means an expression such as `flag && { ... }`. */
  publishing: 'missing' | 'off' | 'on' | 'conditional';
  workspace: string | null;
  deprecated: string[];
  guide: boolean;
  adapter: string | null;
  edgeMiddleware: boolean;
  output: string | null;
};

/** The site's `astro.config.*`: the Massic integration with site-wide publishing, plus legacy cleanup. */
export class AstroConfigEdit {
  readonly #changes: ChangeSet;
  readonly #file: string;
  readonly #answers: InitAnswers;
  readonly findings: Finding[] = [];
  #source!: ModuleSource;
  /** Identifiers whose references this edit removed, so their now-unused imports can go too. */
  readonly #dropped = new Map<string, number>();

  static readonly deprecated = ['catchAll', 'replacementPaths'];

  constructor(changes: ChangeSet, file: string, answers: InitAnswers) {
    this.#changes = changes;
    this.#file = file;
    this.#answers = answers;
  }

  /** What the config already says about Massic, read before any edit. */
  static inspect(text: string, file: string): AstroMassicState {
    const source = new ModuleSource(file, text);
    const config = source.configObjects()[0];
    const local = source.localName(`${packageName}/integration`, 'default');
    const call = config && local ? source.calls(local, config)[0] : undefined;
    const options = call?.arguments[0]?.type === 'ObjectExpression' ? call.arguments[0] : undefined;
    const publishingValue = options && ModuleSource.value(options, 'publishing');
    const publishingObject =
      publishingValue?.type === 'ObjectExpression'
        ? publishingValue
        : publishingValue?.type === 'LogicalExpression' &&
            ModuleSource.unwrap(publishingValue.right).type === 'ObjectExpression'
          ? (ModuleSource.unwrap(publishingValue.right) as t.ObjectExpression)
          : undefined;
    const presetValue = options && ModuleSource.stringValue(ModuleSource.value(options, 'preset'));
    const publishing: AstroMassicState['publishing'] = !call
      ? 'missing'
      : !publishingValue || (publishingValue.type === 'BooleanLiteral' && !publishingValue.value)
        ? 'off'
        : publishingValue.type === 'ObjectExpression' || publishingValue.type === 'BooleanLiteral'
          ? 'on'
          : 'conditional';
    return {
      installed: Boolean(call),
      layout: (options && ModuleSource.stringValue(ModuleSource.value(options, 'layout'))) ?? null,
      preset: presetValue === 'none' || presetValue === 'astrowind' ? presetValue : null,
      publishing,
      workspace:
        (publishingObject && ModuleSource.stringValue(ModuleSource.value(publishingObject, 'workspace'))) ?? null,
      deprecated: [
        ...(options && ModuleSource.property(options, 'nativePages') ? ['nativePages'] : []),
        ...AstroConfigEdit.deprecated.filter(
          (name) => publishingObject && ModuleSource.property(publishingObject, name)
        ),
      ],
      guide: Boolean(
        options &&
        ModuleSource.value(options, 'guide')?.type === 'BooleanLiteral' &&
        source.source(ModuleSource.value(options, 'guide')!) === 'true'
      ),
      adapter: AstroConfigEdit.adapter(text, file),
      edgeMiddleware: AstroConfigEdit.edgeMiddleware(text, file),
      output: (config && ModuleSource.stringValue(ModuleSource.value(config, 'output'))) ?? null,
    };
  }

  /** The adapter package the config uses, read before any edit. */
  static adapter(text: string, file: string): string | null {
    const source = new ModuleSource(file, text);
    const config = source.configObjects()[0];
    const adapter = config && ModuleSource.value(config, 'adapter');
    if (adapter?.type !== 'CallExpression' || adapter.callee.type !== 'Identifier') return null;
    const name = adapter.callee.name;
    const declaration = source
      .imports()
      .find((item) => item.specifiers.some((specifier) => specifier.local.name === name));
    return declaration ? declaration.source.value.replace(/\/(serverless|static|edge)$/, '') : null;
  }

  static edgeMiddleware(text: string, file: string): boolean {
    const source = new ModuleSource(file, text);
    const options = AstroConfigEdit.#adapterOptions(source);
    const value = options && ModuleSource.value(options, 'edgeMiddleware');
    return value?.type === 'BooleanLiteral' ? value.value : Boolean(value);
  }

  static #adapterOptions(source: ModuleSource): t.ObjectExpression | undefined {
    const config = source.configObjects()[0];
    const adapter = config && ModuleSource.value(config, 'adapter');
    const options = adapter?.type === 'CallExpression' ? adapter.arguments[0] : undefined;
    return options?.type === 'ObjectExpression' ? options : undefined;
  }

  apply() {
    const text = this.#changes.read(this.#file);
    if (text === null) return;
    this.#source = new ModuleSource(this.#file, text);
    const config = this.#source.configObjects()[0];
    if (!config) {
      this.findings.push({
        level: 'blocker',
        file: this.#file,
        message: 'The default export is not defineConfig({ ... }), so init cannot find the integrations list.',
        fix: `Add massic({ layout: '${this.#answers.layout}', publishing: { workspace: '${this.#answers.workspace}' } }) to integrations.`,
      });
      return;
    }
    const call = this.#massicCall(config);
    if (call === null) return;
    if (call) this.#upgrade(call);
    this.#edgeMiddleware();
    if (this.#source.changed)
      this.#changes.write(this.#file, this.#source.finish(), 'Massic integration with site-wide publishing');
  }

  #call() {
    const preset = this.#answers.preset === 'none' ? `, preset: 'none'` : '';
    return `massic({ layout: ${this.#source.literal(this.#answers.layout)}${preset}, publishing: ${this.#publishingLiteral()} })`;
  }

  #publishingLiteral() {
    const profile = this.#answers.profile ? `, profile: ${this.#source.literal(this.#answers.profile)}` : '';
    return `{ workspace: ${this.#source.literal(this.#answers.workspace)}${profile} }`;
  }

  /** Existing `massic(...)` call, or `undefined` after inserting a new one; `null` when blocked. */
  #massicCall(config: t.ObjectExpression): t.CallExpression | undefined | null {
    const local = this.#source.localName(`${packageName}/integration`, 'default');
    const existing = local ? this.#source.calls(local, config)[0] : undefined;
    if (existing) return existing;
    const integrations = ModuleSource.property(config, 'integrations');
    const list = integrations && ModuleSource.unwrap(integrations.value as t.Expression);
    if (integrations && list?.type !== 'ArrayExpression') {
      this.findings.push({
        level: 'blocker',
        file: this.#file,
        message: '`integrations` is computed, so init cannot add Massic to it safely.',
        fix: `Add ${this.#call()} to the integrations list.`,
      });
      return null;
    }
    if (!local) this.#source.addImport(`import massic from ${this.#source.literal(`${packageName}/integration`)};`);
    if (list?.type === 'ArrayExpression') this.#source.insertElement(list, this.#call(), 'first');
    else this.#source.insertProperty(config, `integrations: [${this.#call()}]`);
    return undefined;
  }

  #upgrade(call: t.CallExpression) {
    const options = call.arguments[0];
    if (!options) {
      this.#source.replace(call, this.#call());
      return;
    }
    if (options.type !== 'ObjectExpression') {
      this.findings.push({
        level: 'blocker',
        file: this.#file,
        message: 'massic() is called with computed options, so init cannot turn publishing on.',
        fix: `Pass publishing: { workspace: '${this.#answers.workspace}' } to massic().`,
      });
      return;
    }
    if (!ModuleSource.property(options, 'layout'))
      this.#source.insertProperty(options, `layout: ${this.#source.literal(this.#answers.layout)}`, 'first');
    this.#nativePages(options);
    this.#publishing(options);
  }

  #publishing(options: t.ObjectExpression) {
    const property = ModuleSource.property(options, 'publishing');
    const fresh = this.#publishingLiteral();
    if (!property) {
      this.#source.insertProperty(options, `publishing: ${fresh}`);
      return;
    }
    const value = ModuleSource.unwrap(property.value as t.Expression);
    if (value.type === 'BooleanLiteral') {
      this.#source.replace(value, fresh);
      return;
    }
    if (value.type === 'ObjectExpression') {
      this.#publishingObject(value);
      return;
    }
    const gate = this.#legacyGate(value);
    if (gate) {
      this.#source.remove(value.start ?? 0, gate.object.start ?? 0);
      this.#drop(gate.name);
      this.#publishingObject(gate.object);
      this.#isrGate(gate.name);
      this.#removeGateDeclaration(gate.name);
      this.findings.push({
        level: 'info',
        file: this.#file,
        message: `Removed the ${gate.env} gate: publishing is on for every deploy and ISR stays on.`,
      });
      return;
    }
    this.findings.push({
      level: 'warn',
      file: this.#file,
      message: 'publishing is set by an expression init does not recognise, so it was left as is.',
      fix: `Make sure it evaluates to { workspace: '${this.#answers.workspace}' } in production.`,
    });
  }

  #publishingObject(object: t.ObjectExpression) {
    const workspace = ModuleSource.property(object, 'workspace');
    const literal = this.#source.literal(this.#answers.workspace);
    if (!workspace) this.#source.insertProperty(object, `workspace: ${literal}`, 'first');
    else if (
      this.#answers.workspaceExplicit &&
      ModuleSource.stringValue(workspace.value as t.Expression) !== this.#answers.workspace
    )
      this.#source.replace(workspace.value, literal);
    if (this.#answers.profile && !ModuleSource.property(object, 'profile'))
      this.#source.insertProperty(object, `profile: ${this.#source.literal(this.#answers.profile)}`, 'first');
    for (const name of AstroConfigEdit.deprecated) {
      const property = ModuleSource.property(object, name);
      if (!property) continue;
      this.#source.removeListItem(property, object.properties);
      this.#countDropped(property.value);
    }
  }

  /** `flag && { ... }` where `flag` is a `process.env.MASSIC_*` switch from the publishing pilot. */
  #legacyGate(value: t.Expression): { name: string; env: string; object: t.ObjectExpression } | undefined {
    if (value.type !== 'LogicalExpression' || value.operator !== '&&' || value.left.type !== 'Identifier') return;
    const object = ModuleSource.unwrap(value.right);
    if (object.type !== 'ObjectExpression') return;
    const init = this.#source.variable(value.left.name);
    const env = init && /process\.env\.(MASSIC_[A-Z_]+)/.exec(this.#source.source(init))?.[1];
    return env ? { name: value.left.name, env, object } : undefined;
  }

  /** `isr: !flag && { ... }` turned ISR off while publishing; routing now keeps pages out of ISR instead. */
  #isrGate(name: string) {
    const options = AstroConfigEdit.#adapterOptions(this.#source);
    const isr = options && ModuleSource.property(options, 'isr');
    const value = isr && ModuleSource.unwrap(isr.value as t.Expression);
    if (
      value?.type === 'LogicalExpression' &&
      value.operator === '&&' &&
      value.left.type === 'UnaryExpression' &&
      value.left.operator === '!' &&
      value.left.argument.type === 'Identifier' &&
      value.left.argument.name === name
    ) {
      this.#source.remove(value.start ?? 0, value.right.start ?? 0);
      this.#drop(name);
    }
  }

  #removeGateDeclaration(name: string) {
    const uses = this.#source.references(name).length - 1;
    if (uses > (this.#dropped.get(name) ?? 0)) return;
    const statement = this.#source.body.find(
      (node) =>
        node.type === 'VariableDeclaration' &&
        node.declarations.length === 1 &&
        node.declarations[0].id.type === 'Identifier' &&
        node.declarations[0].id.name === name
    );
    if (!statement) return;
    const start = this.#source.lineStart(statement.start ?? 0);
    const trailing = /^[ \t]*\n?/.exec(this.#source.text.slice(statement.end ?? 0))?.[0] ?? '';
    this.#source.remove(start, (statement.end ?? 0) + trailing.length);
  }

  #edgeMiddleware() {
    const options = AstroConfigEdit.#adapterOptions(this.#source);
    const property = options && ModuleSource.property(options, 'edgeMiddleware');
    if (!property || this.#answers.edgeMiddleware !== 'off') return;
    const value = ModuleSource.unwrap(property.value as t.Expression);
    if (value.type === 'BooleanLiteral' && !value.value) return;
    this.#source.removeListItem(property, options!.properties);
    this.findings.push({
      level: 'info',
      file: this.#file,
      message: 'Turned off the Vercel edgeMiddleware option: site middleware now runs inside the page function.',
    });
  }

  // ── nativePages ─────────────────────────────────────────────────────────────

  /** Restores each `nativePages` template to its route and removes the option. Leaves everything when any move is unsafe. */
  #nativePages(options: t.ObjectExpression) {
    const property = ModuleSource.property(options, 'nativePages');
    if (!property) return;
    const pages = this.#readNativePages(property.value as t.Expression);
    if (!pages) return;
    const blocked = pages.filter((page) => !this.#movable(page));
    if (blocked.length) return;
    for (const page of pages) {
      const content = AstroConfigEdit.rebase(this.#changes.read(page.template)!, page.template, page.target);
      this.#changes.write(page.target, content, `restore ${page.path} as a normal page (nativePages is gone)`);
      this.#changes.delete(page.template, `moved back to ${page.target}`);
    }
    this.#source.removeListItem(property, options.properties);
    this.#countDropped(property.value);
    this.#dropNativeSpreads(property.value as t.Expression);
    this.findings.push({
      level: 'info',
      file: this.#file,
      message: `Removed nativePages: ${pages.map((page) => page.path).join(', ')} ${pages.length === 1 ? 'is a normal page again and stays' : 'are normal pages again and stay'} replaceable.`,
    });
  }

  /** Re-points relative import specifiers when an Astro file moves from `from` to `to`. */
  static rebase(text: string, from: string, to: string) {
    return text.replace(
      /((?:from\s+|import\s*\(\s*|import\s+)['"])(\.{1,2}\/[^'"]+)(['"])/g,
      (_match, open, specifier, close) => {
        const target = posix.join(posix.dirname(from), specifier);
        const next = posix.relative(posix.dirname(to), target);
        return `${open}${next.startsWith('.') ? next : `./${next}`}${close}`;
      }
    );
  }

  #readNativePages(value: t.Expression): NativePage[] | undefined {
    const resolved = ModuleSource.unwrap(value);
    let object: t.Expression | undefined = resolved.type === 'ObjectExpression' ? resolved : undefined;
    if (resolved.type === 'Identifier') {
      object = this.#source.variable(resolved.name) ?? this.#importedValue(resolved.name);
    }
    if (object?.type !== 'ObjectExpression') {
      this.findings.push({
        level: 'warn',
        file: this.#file,
        message:
          'nativePages is computed, so init left it. Every page is replaceable now; remove the option once the templates are back under src/pages.',
      });
      return;
    }
    const pages: NativePage[] = [];
    for (const entry of object.properties) {
      const path = ModuleSource.keyName(entry);
      const template =
        entry.type === 'ObjectProperty' ? ModuleSource.stringValue(entry.value as t.Expression) : undefined;
      if (!path || !template) return;
      const clean = posix.normalize(template.replace(/^\.\//, ''));
      const trimmed = path.replace(/^\/+|\/+$/g, '');
      pages.push({
        path,
        template: clean,
        target: trimmed ? `src/pages/${trimmed}/index.astro` : 'src/pages/index.astro',
      });
    }
    return pages;
  }

  #importedValue(name: string): t.Expression | undefined {
    const declaration = this.#source
      .imports()
      .find((item) => item.specifiers.some((specifier) => specifier.local.name === name));
    if (!declaration || !declaration.source.value.startsWith('.')) return;
    const base = resolve(this.#changes.root, dirname(this.#file), declaration.source.value);
    const file = ['', '.ts', '.js', '.mjs', '/index.ts']
      .map((suffix) => base + suffix)
      .find((path) => existsSync(path));
    if (!file) return;
    const relativePath = relative(this.#changes.root, file);
    const module = new ModuleSource(relativePath, this.#changes.read(relativePath) ?? '');
    const specifier = declaration.specifiers.find((item) => item.local.name === name);
    const imported =
      specifier?.type === 'ImportSpecifier'
        ? specifier.imported.type === 'Identifier'
          ? specifier.imported.name
          : specifier.imported.value
        : name;
    return module.variable(imported);
  }

  #movable(page: NativePage) {
    const template = this.#changes.read(page.template);
    const routeFile = page.target.replace(/\/index\.astro$/, '.astro');
    const fix = `Move ${page.template} to ${page.target} by hand, then remove nativePages from massic().`;
    if (template === null) {
      this.findings.push({
        level: 'warn',
        file: this.#file,
        message: `nativePages template ${page.template} does not exist.`,
        fix,
      });
      return false;
    }
    if (this.#changes.exists(page.target) || this.#changes.exists(routeFile)) {
      this.findings.push({
        level: 'warn',
        file: this.#file,
        message: `${page.path} already has a page file, so nativePages was left.`,
        fix,
      });
      return false;
    }
    if (/\bsrc=['"]\.\.?\/|Astro\.glob\(|import\.meta\.glob\(/.test(template)) {
      this.findings.push({
        level: 'warn',
        file: page.template,
        message: `${page.template} loads files by relative path, so nativePages was left.`,
        fix,
      });
      return false;
    }
    if (/Astro\.props/.test(template)) {
      this.findings.push({
        level: 'warn',
        file: page.template,
        message: `${page.template} reads Astro.props, so it cannot become a page as is.`,
        fix,
      });
      return false;
    }
    return true;
  }

  /** `...nativePagePaths` in the ISR exclude list came from the same module as nativePages. */
  #dropNativeSpreads(value: t.Expression) {
    if (value.type !== 'Identifier') return;
    const declaration = this.#source
      .imports()
      .find((item) => item.specifiers.some((specifier) => specifier.local.name === value.name));
    const siblings = declaration?.specifiers.map((specifier) => specifier.local.name) ?? [];
    const options = AstroConfigEdit.#adapterOptions(this.#source);
    const isr = options && ModuleSource.value(options, 'isr');
    const object = isr?.type === 'LogicalExpression' ? ModuleSource.unwrap(isr.right) : isr;
    const exclude = object?.type === 'ObjectExpression' ? ModuleSource.value(object, 'exclude') : undefined;
    if (exclude?.type !== 'ArrayExpression') return;
    for (const element of exclude.elements) {
      if (
        element?.type === 'SpreadElement' &&
        element.argument.type === 'Identifier' &&
        siblings.includes(element.argument.name)
      ) {
        this.#source.removeListItem(element, exclude.elements);
        this.#drop(element.argument.name);
      }
    }
  }

  #drop(name: string) {
    this.#dropped.set(name, (this.#dropped.get(name) ?? 0) + 1);
  }

  #countDropped(node: t.Node) {
    for (const identifier of this.#source.find('Identifier', node)) this.#drop(identifier.name);
  }
}
