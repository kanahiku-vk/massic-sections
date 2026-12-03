import type * as t from '@babel/types';
import type { ChangeSet } from '../changeset.ts';
import type { Finding } from '../models.ts';
import { ModuleSource } from '../source/module.ts';

/** A hand-written desk structure lists documents explicitly, so Massic pages need their own entry. */
export class StudioStructureEdit {
  readonly #changes: ChangeSet;
  readonly #file: string;
  readonly findings: Finding[] = [];

  constructor(changes: ChangeSet, file: string) {
    this.#changes = changes;
    this.#file = file;
  }

  apply() {
    const text = this.#changes.read(this.#file);
    if (text === null || /['"]sitePage['"]/.test(text)) return;
    const source = new ModuleSource(this.#file, text);
    const lists = source
      .find('CallExpression')
      .filter((call) => this.#isItems(call) && this.#builder(call))
      .sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
    const root = lists[0];
    if (!root) return;
    const items = root.arguments[0] as t.ArrayExpression;
    if (source.find('CallExpression', items).some((call) => this.#member(call)?.property === 'documentTypeListItems'))
      return;
    const builder = this.#builder(root)!;
    source.insertElement(
      items,
      `${builder}.documentTypeListItem(${source.literal('sitePage')}).title(${source.literal('Massic pages')})`,
      'last'
    );
    this.#changes.write(this.#file, source.output(), 'list Massic pages in the Studio sidebar');
  }

  #member(call: t.CallExpression): { object: t.Expression; property: string } | undefined {
    const callee = call.callee;
    if (callee.type !== 'MemberExpression' || callee.computed || callee.property.type !== 'Identifier') return;
    return { object: callee.object as t.Expression, property: callee.property.name };
  }

  #isItems(call: t.CallExpression) {
    return this.#member(call)?.property === 'items' && call.arguments[0]?.type === 'ArrayExpression';
  }

  /** `S` in `S.list()...items([...])`. */
  #builder(call: t.CallExpression): string | undefined {
    let node: t.Expression | undefined = this.#member(call)?.object;
    let sawList = false;
    while (node) {
      if (node.type === 'CallExpression') {
        const member = this.#member(node);
        if (member?.property === 'list') sawList = true;
        node = member?.object;
        continue;
      }
      if (node.type === 'MemberExpression') {
        node = node.object as t.Expression;
        continue;
      }
      return node.type === 'Identifier' && sawList ? node.name : undefined;
    }
  }
}
