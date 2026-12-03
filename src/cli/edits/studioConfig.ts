import { join, posix, relative } from 'node:path';
import type * as t from '@babel/types';
import type { ChangeSet } from '../changeset.ts';
import type { StudioProject } from '../detect/project.ts';
import { packageName, walk } from '../files.ts';
import type { Finding } from '../models.ts';
import { ModuleSource } from '../source/module.ts';

/**
 * The Studio's `sanity.config.*`: Massic schema with publishing fields and the guarded publish plugin. A local
 * `massic-publishing` module from the publishing pilot is replaced by the package equivalents.
 */
export class StudioConfigEdit {
  readonly #changes: ChangeSet;
  readonly #studio: StudioProject;
  readonly #workspace: string;
  readonly findings: Finding[] = [];
  #source!: ModuleSource;

  static readonly schemaImport = `${packageName}/sanity`;
  static readonly pluginImport = `${packageName}/sanity/publishing`;
  static readonly legacyModule = /^\.{1,2}\/(?:.*\/)?massic[-_]?publishing(?:\.[jt]sx?)?$/;

  constructor(changes: ChangeSet, studio: StudioProject, workspace: string) {
    this.#changes = changes;
    this.#studio = studio;
    this.#workspace = workspace;
  }

  get #file() {
    return this.#studio.configFile;
  }

  #block(message: string, fix: string, file = this.#file) {
    this.findings.push({ level: 'blocker', file, message, fix });
  }

  apply() {
    const text = this.#changes.read(this.#file);
    if (text === null) return;
    this.#source = new ModuleSource(this.#file, text);
    const objects = this.#source.configObjects();
    const config =
      objects.find(
        (object) => (ModuleSource.stringValue(ModuleSource.value(object, 'name')) ?? 'default') === this.#workspace
      ) ?? (objects.length === 1 ? objects[0] : undefined);
    if (!config) {
      this.#block(
        `No Studio workspace named "${this.#workspace}" in the default export.`,
        `Add types: withMassicSchema(schemaTypes, { publishing: true }) and massicPublishingPlugin() to that workspace.`
      );
      return;
    }
    const legacy = this.#legacyImport();
    const legacyNames = legacy?.specifiers.map((item) => item.local.name) ?? [];
    if (!this.#schema(config, legacyNames)) return;
    this.#actions(config, legacyNames);
    this.#plugin(config);
    this.#source.addNamedImport(StudioConfigEdit.schemaImport, 'withMassicSchema');
    if (!this.#source.localName(StudioConfigEdit.pluginImport, 'massicPublishingPlugin'))
      this.#source.addNamedImport(StudioConfigEdit.pluginImport, 'massicPublishingPlugin');
    if (legacy) {
      const remaining = legacyNames.filter((name) => this.#survives(name));
      if (remaining.length) {
        this.#block(
          `Still uses ${remaining.join(', ')} from ${legacy.source.value}, the hand-written publishing module.`,
          `Remove those uses; withMassicSchema(types, { publishing: true }) and massicPublishingPlugin() replace them.`
        );
        return;
      }
      this.#source.removeImportSpecifiers(legacy, legacyNames);
    }
    if (this.#source.changed)
      this.#changes.write(
        this.#file,
        this.#source.finish(),
        'Massic page schema, publishing fields and guarded publish'
      );
    if (legacy) this.#removeLegacyModule(legacy.source.value);
    this.#checkSchemas();
  }

  #legacyImport() {
    return this.#source.imports().find((item) => StudioConfigEdit.legacyModule.test(item.source.value));
  }

  /** True when `name` is still referenced once the planned removals land. */
  #survives(name: string) {
    const planned = new ModuleSource(this.#file, this.#source.output());
    return planned.references(name).length > 0;
  }

  #schema(config: t.ObjectExpression, legacyNames: string[]): boolean {
    const schema = ModuleSource.value(config, 'schema');
    const fix = 'Set schema.types to withMassicSchema(schemaTypes, { publishing: true }).';
    if (schema?.type !== 'ObjectExpression') {
      this.#block('The workspace has no schema object init can edit.', fix);
      return false;
    }
    const property = ModuleSource.property(schema, 'types');
    if (!property) {
      this.#block('schema has no types list.', fix);
      return false;
    }
    const value = ModuleSource.unwrap(property.value as t.Expression);
    if (value.type === 'ArrowFunctionExpression' || value.type === 'FunctionExpression') {
      this.#block(
        'schema.types is a function, so init cannot wrap it.',
        'Return withMassicSchema(types, { publishing: true }) from it.'
      );
      return false;
    }
    const wrapper = this.#source.localName(StudioConfigEdit.schemaImport, 'withMassicSchema') ?? 'withMassicSchema';
    const inner = this.#source.calls(wrapper, value)[0];
    const usesLegacy = legacyNames.some((name) =>
      this.#source.references(name).some((node) => this.#within(node, value))
    );
    if (value.type === 'CallExpression' && value === inner) {
      this.#ensurePublishingOption(value);
      return true;
    }
    if (usesLegacy && inner) {
      // The pilot mapped publication fields and read-only paths by hand; `publishing: true` does the same.
      const types = inner.arguments[0];
      this.#source.replace(
        value,
        `withMassicSchema(${types ? this.#source.source(types) : '[]'}, { publishing: true })`
      );
      return true;
    }
    if (usesLegacy) {
      this.#block('schema.types adds hand-written publishing types.', fix);
      return false;
    }
    if (inner) {
      this.#ensurePublishingOption(inner);
      return true;
    }
    this.#source.replace(value, `withMassicSchema(${this.#source.source(value)}, { publishing: true })`);
    return true;
  }

  #within(node: t.Node, container: t.Node) {
    return (node.start ?? 0) >= (container.start ?? 0) && (node.end ?? 0) <= (container.end ?? 0);
  }

  #ensurePublishingOption(call: t.CallExpression) {
    const options = call.arguments[1];
    if (!options) {
      const first = call.arguments[0];
      if (first) this.#source.insert(first.end ?? 0, ', { publishing: true }');
      else this.#source.insert((call.end ?? 1) - 1, '[], { publishing: true }');
      return;
    }
    if (options.type !== 'ObjectExpression') {
      this.#block('withMassicSchema options are computed.', 'Make sure they include publishing: true.');
      return;
    }
    const publishing = ModuleSource.property(options, 'publishing');
    if (!publishing) this.#source.insertProperty(options, 'publishing: true');
    else if (
      ModuleSource.unwrap(publishing.value as t.Expression).type === 'BooleanLiteral' &&
      this.#source.source(publishing.value) !== 'true'
    )
      this.#source.replace(publishing.value, 'true');
  }

  /** `document.actions` that only delegated to the pilot module: the plugin guards publish now. */
  #actions(config: t.ObjectExpression, legacyNames: string[]) {
    if (!legacyNames.length) return;
    const document = ModuleSource.value(config, 'document');
    if (document?.type !== 'ObjectExpression') return;
    const actions = ModuleSource.property(document, 'actions');
    if (!actions) return;
    const names = this.#source.find('Identifier', actions.value).map((node) => node.name);
    if (!names.some((name) => legacyNames.includes(name))) return;
    if (document.properties.length === 1) {
      const property = ModuleSource.property(config, 'document')!;
      this.#source.removeListItem(property, config.properties);
    } else this.#source.removeListItem(actions, document.properties);
  }

  #plugin(config: t.ObjectExpression) {
    const local =
      this.#source.localName(StudioConfigEdit.pluginImport, 'massicPublishingPlugin') ?? 'massicPublishingPlugin';
    const property = ModuleSource.property(config, 'plugins');
    const plugins = property && ModuleSource.unwrap(property.value as t.Expression);
    if (plugins && this.#source.calls(local, plugins).length) return;
    if (!property) {
      this.#source.insertProperty(config, 'plugins: [massicPublishingPlugin()]');
      return;
    }
    if (plugins?.type !== 'ArrayExpression') {
      this.#block(
        'plugins is computed, so init cannot add the Massic publish guard.',
        'Add massicPublishingPlugin() to the plugins list.'
      );
      return;
    }
    this.#source.insertElement(plugins, 'massicPublishingPlugin()', 'last');
  }

  #studioFiles() {
    const dir = join(this.#changes.root, this.#studio.dir);
    return walk(dir, ['.ts', '.tsx', '.js', '.jsx', '.mjs']).map((file) =>
      relative(this.#changes.root, file).replaceAll('\\', '/')
    );
  }

  #removeLegacyModule(specifier: string) {
    const base = posix.join(posix.dirname(this.#file), specifier).replace(/\.[jt]sx?$/, '');
    const file = this.#studioFiles().find((path) => path.replace(/\.[jt]sx?$/, '') === base);
    if (!file) return;
    const stem = posix.basename(base);
    const importers = this.#studioFiles().filter(
      (path) => path !== file && new RegExp(`['"][^'"]*${stem}(?:\\.[jt]sx?)?['"]`).test(this.#changes.read(path) ?? '')
    );
    if (importers.length) return;
    this.#changes.delete(
      file,
      'replaced by massicPublishingPlugin() and withMassicSchema(types, { publishing: true })'
    );
  }

  /** Hand-written Massic documents in the Studio's own schemas. */
  #checkSchemas() {
    for (const file of this.#studioFiles()) {
      if (file === this.#file) continue;
      const text = this.#changes.read(file) ?? '';
      if (/name:\s*['"]massicPublishingRoute['"]/.test(text))
        this.#block(
          `${file} defines its own massicPublishingRoute type.`,
          'Remove it; withMassicSchema(types, { publishing: true }) registers the route type.',
          file
        );
      if (
        /name:\s*['"]sitePage['"]/.test(text) &&
        /defineType|type:\s*['"]document['"]/.test(text) &&
        !/massicHero|withMassic\(/.test(text)
      )
        this.#block(
          `${file} defines its own sitePage without the Massic fields.`,
          'Wrap the definition with withMassic(...) from @massic/sections/sanity, or delete it to use the package sitePage.',
          file
        );
    }
  }
}
