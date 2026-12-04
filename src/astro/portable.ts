import { fromMarkdown } from 'mdast-util-from-markdown';
import type { Nodes } from 'mdast';
import { records, safeHref, text, type Data } from '../core/links.ts';
import { inlineMarkdownSyntax } from '../core/inline.ts';

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character
  );

const decorators = { strong: 'strong', em: 'em', code: 'code', underline: 'u', 'strike-through': 's' } as const;

function inline(block: Data) {
  const marks = new Map(records(block.markDefs).map((mark) => [mark._key, mark]));
  return records(block.children)
    .map((span) => {
      let result = escape(typeof span.text === 'string' ? span.text : '').replaceAll('\n', '<br>');
      for (const mark of Array.isArray(span.marks) ? span.marks : []) {
        if (typeof mark !== 'string') continue;
        if (Object.hasOwn(decorators, mark)) {
          const tag = decorators[mark as keyof typeof decorators];
          result = `<${tag}>${result}</${tag}>`;
          continue;
        }
        const annotation = marks.get(mark);
        const href = annotation?._type === 'link' && safeHref(annotation.href);
        if (href) result = `<a href="${escape(href)}">${result}</a>`;
      }
      return result;
    })
    .join('');
}

function listType(block: Data) {
  return block.listItem === 'number' ? 'ol' : 'ul';
}

function listLevel(block: Data) {
  return typeof block.level === 'number' ? Math.max(1, Math.min(20, block.level)) : 1;
}

function renderList(blocks: Data[], start: number, level: number): { html: string; end: number } {
  const tag = listType(blocks[start]);
  let html = '<' + tag + '>';
  let end = start;
  while (end < blocks.length) {
    const block = blocks[end];
    if (!block.listItem || listLevel(block) < level || listType(block) !== tag) break;
    html += '<li>' + inline(block);
    end++;
    while (end < blocks.length && blocks[end].listItem && listLevel(blocks[end]) > level) {
      const child = renderList(blocks, end, listLevel(blocks[end]));
      html += child.html;
      end = child.end;
    }
    html += '</li>';
  }
  return { html: html + '</' + tag + '>', end };
}

const blockParents = new Set(['root', 'blockquote', 'list', 'listItem', 'table', 'tableRow']);

function inlineMarkdown(node: Nodes, links: boolean): string {
  switch (node.type) {
    case 'text':
      return escape(node.value);
    case 'break':
      return '<br>';
    case 'inlineCode':
      return `<code>${escape(node.value)}</code>`;
    case 'strong':
    case 'emphasis': {
      const tag = node.type === 'strong' ? 'strong' : 'em';
      return `<${tag}>${node.children.map((child) => inlineMarkdown(child, links)).join('')}</${tag}>`;
    }
    case 'link': {
      const label = node.children.map((child) => inlineMarkdown(child, links)).join('');
      const href = links && safeHref(node.url);
      return href ? `<a href="${escape(href)}">${label}</a>` : label;
    }
    case 'html':
      return '';
    case 'image':
      return escape(node.alt ?? '');
    default:
      if ('children' in node) {
        const separator = blockParents.has(node.type) ? '\n' : '';
        return node.children.map((child) => inlineMarkdown(child as Nodes, links)).join(separator);
      }
      return 'value' in node && typeof node.value === 'string' ? escape(node.value) : '';
  }
}

/**
 * A short text field as HTML. Massic stores inline Markdown in these fields: bold, italic, code, links and hard
 * breaks render, other syntax keeps only its text, and raw HTML is dropped. `links: false` is for text already inside
 * a link.
 */
export function inlineHtml(value: unknown, links = true) {
  const source = text(value);
  if (!inlineMarkdownSyntax.test(source)) return escape(source);
  return inlineMarkdown(fromMarkdown(source), links);
}

export function portableHtml(value: unknown, headingId?: (key: unknown) => string | undefined) {
  const blocks = records(value).filter((block) => block._type === 'block');
  let html = '';
  for (let index = 0; index < blocks.length;) {
    const block = blocks[index];
    if (block.listItem) {
      const list = renderList(blocks, index, listLevel(block));
      html += list.html;
      index = list.end;
      continue;
    }
    const style = text(block.style);
    const id = style === 'h2' ? headingId?.(block._key) : undefined;
    const tag = id
      ? 'h2'
      : style === 'h2' || style === 'h3'
        ? 'h3'
        : style === 'h4' || style === 'blockquote'
          ? style
          : 'p';
    html += `<${tag}${id ? ` id="${escape(id)}"` : ''}>${inline(block)}</${tag}>`;
    index++;
  }
  return html;
}
