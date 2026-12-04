import { fromMarkdown } from 'mdast-util-from-markdown';
import type { Nodes } from 'mdast';

/** Characters that can start inline Markdown. A string without them reads the same as plain text. */
export const inlineMarkdownSyntax = /[*_`[\\<&]|\n/;

function plainText(node: Nodes): string {
  if (node.type === 'html') return '';
  if (node.type === 'image') return node.alt ?? '';
  if (node.type === 'break') return ' ';
  if ('children' in node)
    return node.children.map((child) => plainText(child as Nodes)).join(node.type === 'root' ? ' ' : '');
  return 'value' in node && typeof node.value === 'string' ? node.value : '';
}

/** A short field's words without its inline Markdown, for places that take plain text: titles, labels, contents lists. */
export function inlineText(value: string) {
  const source = value.trim();
  if (!inlineMarkdownSyntax.test(source)) return source;
  return plainText(fromMarkdown(source)).replace(/\s+/g, ' ').trim();
}
