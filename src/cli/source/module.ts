import { parse, type ParserPlugin } from '@babel/parser';
import type * as t from '@babel/types';

type Edit = { start: number; end: number; text: string };

/**
 * A JS/TS module edited by precise text splices at AST positions, so everything Massic does not touch keeps the
 * site's own formatting and comments. Every result is parsed again before it is accepted.
 */
export class ModuleSource {
  readonly file: string;
  readonly text: string;
  readonly ast: t.File;
  readonly #edits: Edit[] = [];
  readonly #newImports: string[] = [];
  readonly #removedImports = new Set<t.ImportDeclaration>();

  constructor(file: string, text: string) {
    this.file = file;
    this.text = text;
    this.ast = ModuleSource.parse(file, text);
  }

  static plugins(file: string): ParserPlugin[] {
    const plugins: ParserPlugin[] = ['typescript', 'importAttributes', 'topLevelAwait'];
    if (/\.[jt]sx$/.test(file)) plugins.push('jsx');
    return plugins;
  }

  static parse(file: string, text: string): t.File {
    return parse(text, { sourceType: 'module', plugins: ModuleSource.plugins(file), errorRecovery: false });
  }

  /** Throws when `text` is not a valid module. */
  static validate(file: string, text: string) {
    ModuleSource.parse(file, text);
  }

  get changed() {
    return this.#edits.length > 0 || this.#newImports.length > 0;
  }

  source(node: t.Node) {
    return this.text.slice(node.start ?? 0, node.end ?? 0);
  }

  replace(node: t.Node, text: string) {
    this.#edits.push({ start: node.start ?? 0, end: node.end ?? 0, text });
  }

  insert(at: number, text: string) {
    this.#edits.push({ start: at, end: at, text });
  }

  remove(start: number, end: number) {
    this.#edits.push({ start, end, text: '' });
  }

  /** The edited text with imports that only the removed code used dropped as well. */
  finish(): string {
    const after = new ModuleSource(this.file, this.output());
    const orphaned = (declaration: t.ImportDeclaration) =>
      declaration.specifiers
        .map((item) => item.local.name)
        .filter((name) => this.references(name).length > 0 && after.references(name).length === 0);
    for (const declaration of after.imports()) {
      const names = orphaned(declaration);
      if (names.length) after.removeImportSpecifiers(declaration, names);
    }
    return after.output();
  }

  /** The edited text, validated. Overlapping edits are a programming error. */
  output(): string {
    const imports = [...this.#edits, ...this.#importEdits()];
    // Applied back to front; at one position the later edit is applied first so inserts keep their call order.
    const edits = imports
      .map((edit, index) => ({ ...edit, index }))
      .sort((a, b) => b.start - a.start || b.end - a.end || b.index - a.index);
    let text = this.text;
    let floor = Number.POSITIVE_INFINITY;
    for (const edit of edits) {
      if (edit.end > floor) throw new Error(`overlapping edits in ${this.file}`);
      text = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
      floor = edit.start;
    }
    ModuleSource.validate(this.file, text);
    return text;
  }

  // ── Reading ─────────────────────────────────────────────────────────────────

  get body(): t.Statement[] {
    return this.ast.program.body;
  }

  imports(): t.ImportDeclaration[] {
    return this.body.filter((node): node is t.ImportDeclaration => node.type === 'ImportDeclaration');
  }

  importFrom(specifier: string | RegExp): t.ImportDeclaration | undefined {
    return this.imports().find((node) =>
      typeof specifier === 'string' ? node.source.value === specifier : specifier.test(node.source.value)
    );
  }

  /** Local name bound to `imported` (`default` for a default import) from `specifier`. */
  localName(specifier: string | RegExp, imported: string): string | undefined {
    const declaration = this.importFrom(specifier);
    for (const item of declaration?.specifiers ?? []) {
      if (imported === 'default' && item.type === 'ImportDefaultSpecifier') return item.local.name;
      if (
        item.type === 'ImportSpecifier' &&
        (item.imported.type === 'Identifier' ? item.imported.name : item.imported.value) === imported
      )
        return item.local.name;
    }
  }

  /** The value of `export default`, following `export default config` to its declaration. */
  defaultExport(): t.Expression | undefined {
    const exported = this.body.find(
      (node): node is t.ExportDefaultDeclaration => node.type === 'ExportDefaultDeclaration'
    )?.declaration;
    if (!exported) return;
    if (exported.type === 'Identifier') return this.variable(exported.name);
    return ModuleSource.unwrap(exported as t.Expression);
  }

  variable(name: string): t.Expression | undefined {
    for (const node of this.body) {
      const declaration =
        node.type === 'VariableDeclaration'
          ? node
          : node.type === 'ExportNamedDeclaration' && node.declaration?.type === 'VariableDeclaration'
            ? node.declaration
            : undefined;
      const found = declaration?.declarations.find((item) => item.id.type === 'Identifier' && item.id.name === name);
      if (found?.init) return ModuleSource.unwrap(found.init);
    }
  }

  /** Strips `as`, `satisfies` and parentheses. */
  static unwrap(node: t.Expression): t.Expression {
    let current: t.Node = node;
    while (
      current.type === 'TSAsExpression' ||
      current.type === 'TSSatisfiesExpression' ||
      current.type === 'ParenthesizedExpression' ||
      current.type === 'TSNonNullExpression'
    )
      current = current.expression;
    return current as t.Expression;
  }

  /** `defineConfig({...})` → the object; `defineConfig([...])` → each object; a plain object → itself. */
  configObjects(): t.ObjectExpression[] {
    const value = this.defaultExport();
    const argument = value?.type === 'CallExpression' ? value.arguments[0] : value;
    const resolved =
      argument?.type === 'Identifier'
        ? this.variable(argument.name)
        : argument && ModuleSource.unwrap(argument as t.Expression);
    if (resolved?.type === 'ObjectExpression') return [resolved];
    if (resolved?.type === 'ArrayExpression') {
      return resolved.elements.flatMap((element) => {
        const item = element && element.type !== 'SpreadElement' ? ModuleSource.unwrap(element) : undefined;
        const object = item?.type === 'Identifier' ? this.variable(item.name) : item;
        return object?.type === 'ObjectExpression' ? [object] : [];
      });
    }
    return [];
  }

  static keyName(property: t.ObjectExpression['properties'][number]): string | undefined {
    if (property.type !== 'ObjectProperty' && property.type !== 'ObjectMethod') return;
    if (property.computed) return;
    if (property.key.type === 'Identifier') return property.key.name;
    if (property.key.type === 'StringLiteral') return property.key.value;
  }

  static property(object: t.ObjectExpression, name: string): t.ObjectProperty | undefined {
    return object.properties.find(
      (property): property is t.ObjectProperty =>
        property.type === 'ObjectProperty' && ModuleSource.keyName(property) === name
    );
  }

  static value(object: t.ObjectExpression, name: string): t.Expression | undefined {
    const property = ModuleSource.property(object, name);
    return property ? ModuleSource.unwrap(property.value as t.Expression) : undefined;
  }

  /** A string literal, or the literal fallback of `process.env.X ?? 'value'`. */
  static stringValue(node: t.Expression | undefined): string | undefined {
    if (!node) return;
    if (node.type === 'StringLiteral') return node.value;
    if (node.type === 'TemplateLiteral' && node.expressions.length === 0)
      return node.quasis[0]?.value.cooked ?? undefined;
    if (node.type === 'LogicalExpression') return ModuleSource.stringValue(node.right as t.Expression);
  }

  /** Every node of `type` in the module, depth first. */
  find<T extends t.Node['type']>(type: T, from: t.Node = this.ast): Extract<t.Node, { type: T }>[] {
    const found: Extract<t.Node, { type: T }>[] = [];
    const visit = (node: unknown) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) return node.forEach(visit);
      const value = node as { type?: string };
      if (typeof value.type === 'string') {
        if (value.type === type) found.push(node as Extract<t.Node, { type: T }>);
        for (const [key, child] of Object.entries(node)) {
          if (!['loc', 'start', 'end', 'extra', 'leadingComments', 'trailingComments', 'innerComments'].includes(key))
            visit(child);
        }
      }
    };
    visit(from);
    return found;
  }

  calls(callee: string, from?: t.Node): t.CallExpression[] {
    return this.find('CallExpression', from).filter(
      (node) => node.callee.type === 'Identifier' && node.callee.name === callee
    );
  }

  /** Identifier uses outside import declarations (object keys and `a.b` property names excluded). */
  references(name: string): t.Identifier[] {
    const found: t.Identifier[] = [];
    const visit = (node: unknown, parent?: t.Node, key?: string) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) return node.forEach((child) => visit(child, parent, key));
      const value = node as t.Node;
      if (typeof value.type !== 'string') return;
      if (value.type === 'ImportDeclaration') return;
      if (value.type === 'Identifier' && value.name === name) {
        const objectKey =
          key === 'key' && (parent?.type === 'ObjectProperty' || parent?.type === 'ObjectMethod') && !parent.computed;
        const memberName =
          key === 'property' &&
          (parent?.type === 'MemberExpression' || parent?.type === 'OptionalMemberExpression') &&
          !parent.computed;
        if (!objectKey && !memberName) found.push(value);
      }
      for (const [child, entry] of Object.entries(value)) {
        if (!['loc', 'start', 'end', 'extra', 'leadingComments', 'trailingComments', 'innerComments'].includes(child))
          visit(entry, value, child);
      }
    };
    visit(this.ast.program);
    return found;
  }

  // ── Layout ──────────────────────────────────────────────────────────────────

  lineStart(position: number) {
    return this.text.lastIndexOf('\n', position - 1) + 1;
  }

  indentAt(position: number) {
    const start = this.lineStart(position);
    return /^[ \t]*/.exec(this.text.slice(start))?.[0] ?? '';
  }

  /** Indentation one level deeper than `node`'s line, using the file's own unit. */
  innerIndent(node: t.Node) {
    const base = this.indentAt(node.start ?? 0);
    const unit = /\n( +|\t)\S/.exec(this.text)?.[1] ?? '  ';
    return base + (unit.startsWith('\t') ? '\t' : unit.length > 4 ? '  ' : unit);
  }

  quote() {
    const single = (this.text.match(/'/g) ?? []).length;
    const double = (this.text.match(/"/g) ?? []).length;
    return double > single ? '"' : "'";
  }

  literal(value: string) {
    const quote = this.quote();
    return `${quote}${value.replaceAll('\\', '\\\\').replaceAll(quote, `\\${quote}`)}${quote}`;
  }

  // ── Writing ─────────────────────────────────────────────────────────────────

  /** Adds `line` after the last import that survives the planned edits (or at the top). */
  addImport(line: string) {
    if (!this.#newImports.includes(line)) this.#newImports.push(line);
  }

  #importEdits(): Edit[] {
    if (!this.#newImports.length) return [];
    const last = this.imports()
      .filter((node) => !this.#removedImports.has(node))
      .at(-1);
    const lines = this.#newImports.join('\n');
    return [
      last
        ? { start: last.end ?? 0, end: last.end ?? 0, text: `\n${lines}` }
        : { start: 0, end: 0, text: `${lines}\n` },
    ];
  }

  /** Adds a named import, joining an existing declaration from the same module when there is one. */
  addNamedImport(specifier: string, name: string) {
    if (this.localName(specifier, name)) return;
    const declaration = this.importFrom(specifier);
    const named = declaration?.specifiers.filter((item) => item.type === 'ImportSpecifier') ?? [];
    const last = named.at(-1);
    if (declaration && last && declaration.importKind !== 'type') {
      this.insert(last.end ?? 0, `, ${name}`);
      return;
    }
    const quote = this.quote();
    this.addImport(`import { ${name} } from ${quote}${specifier}${quote};`);
  }

  /** Inserts `text` as the first (or last) element of an array, matching its single- or multi-line layout. */
  insertElement(array: t.ArrayExpression, text: string, position: 'first' | 'last' = 'first') {
    const elements = array.elements.filter((element): element is NonNullable<typeof element> => Boolean(element));
    const open = (array.start ?? 0) + 1;
    const close = (array.end ?? 0) - 1;
    if (!elements.length) {
      this.insert(open, text);
      return;
    }
    const multiline = this.text.slice(open, elements[0].start ?? open).includes('\n');
    if (position === 'first') {
      const first = elements[0];
      if (multiline) this.insert(this.lineStart(first.start ?? 0), `${this.indentAt(first.start ?? 0)}${text},\n`);
      else this.insert(first.start ?? open, `${text}, `);
      return;
    }
    const last = elements.at(-1)!;
    const after = this.text.slice(last.end ?? 0, close);
    const comma = /^\s*,/.exec(after);
    if (multiline) {
      const indent = this.indentAt(last.start ?? 0);
      this.insert(
        (last.end ?? 0) + (comma ? comma[0].length : 0),
        `${comma ? '' : ','}\n${indent}${text}${comma ? ',' : ''}`
      );
    } else {
      this.insert(last.end ?? 0, `, ${text}`);
    }
  }

  /** Adds `name: value` to an object, first or last, matching its layout. */
  insertProperty(object: t.ObjectExpression, entry: string, position: 'first' | 'last' = 'last') {
    const properties = object.properties;
    const open = (object.start ?? 0) + 1;
    if (!properties.length) {
      this.insert(open, ` ${entry} `);
      return;
    }
    const multiline = this.text.slice(open, properties[0].start ?? open).includes('\n');
    if (position === 'first') {
      const first = properties[0];
      if (multiline) this.insert(this.lineStart(first.start ?? 0), `${this.indentAt(first.start ?? 0)}${entry},\n`);
      else this.insert(first.start ?? open, `${entry}, `);
      return;
    }
    const last = properties.at(-1)!;
    const after = this.text.slice(last.end ?? 0, (object.end ?? 0) - 1);
    const comma = /^\s*,/.exec(after);
    if (multiline) {
      const indent = this.indentAt(last.start ?? 0);
      this.insert(
        (last.end ?? 0) + (comma ? comma[0].length : 0),
        `${comma ? '' : ','}\n${indent}${entry}${comma ? ',' : ''}`
      );
    } else {
      this.insert(last.end ?? 0, `, ${entry}`);
    }
  }

  /** Removes one element of a list (array element, object property, import specifier) with its separator. */
  removeListItem(item: t.Node, siblings: readonly (t.Node | null)[]) {
    const items = siblings.filter((node): node is t.Node => Boolean(node));
    const index = items.indexOf(item);
    const start = item.start ?? 0;
    const end = item.end ?? 0;
    const lineStart = this.lineStart(start);
    const ownLine = /^[ \t]*$/.test(this.text.slice(lineStart, start));
    const trailing = /^[ \t]*,?[ \t]*(?:\/\/[^\n]*)?\n?/.exec(this.text.slice(end))?.[0] ?? '';
    if (ownLine && trailing.endsWith('\n')) {
      this.remove(lineStart, end + trailing.length);
      return;
    }
    const next = items[index + 1];
    if (next) {
      this.remove(start, next.start ?? end);
      return;
    }
    const previous = items[index - 1];
    this.remove(previous ? (previous.end ?? start) : start, end);
  }

  /** Removes unused named specifiers from an import, or the whole declaration when none remain. */
  removeImportSpecifiers(declaration: t.ImportDeclaration, names: string[]) {
    const remaining = declaration.specifiers.filter((item) => !names.includes(item.local.name));
    if (remaining.length === declaration.specifiers.length) return;
    if (!remaining.length) {
      this.#removedImports.add(declaration);
      const trailing = /^[ \t]*\n?/.exec(this.text.slice(declaration.end ?? 0))?.[0] ?? '';
      this.remove(declaration.start ?? 0, (declaration.end ?? 0) + trailing.length);
      return;
    }
    const defaults = remaining.filter((item) => item.type !== 'ImportSpecifier').map((item) => this.source(item));
    const named = remaining.filter((item) => item.type === 'ImportSpecifier').map((item) => this.source(item));
    const clause = [...defaults, ...(named.length ? [`{ ${named.join(', ')} }`] : [])].join(', ');
    const kind = declaration.importKind === 'type' ? 'type ' : '';
    const semicolon = this.source(declaration).trimEnd().endsWith(';') ? ';' : '';
    this.replace(declaration, `import ${kind}${clause} from ${this.source(declaration.source)}${semicolon}`);
  }
}
