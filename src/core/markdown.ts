import { fromMarkdown } from 'mdast-util-from-markdown';
import type { PhrasingContent, RootContent } from 'mdast';
import { key } from './keys.ts';

type ResolveHref = (value: string) => string | undefined;
type Span = { _key: string; _type: 'span'; text: string; marks: string[] };
type Mark = { _key: string; _type: 'link'; href: string };
type BodyBlock = {
  _key: string;
  _type: 'block';
  style: string;
  children: Span[];
  markDefs: Mark[];
  listItem?: 'bullet' | 'number';
  level?: number;
};

function portableBlock(
  id: string,
  value: string | PhrasingContent[],
  resolveHref: ResolveHref,
  style = 'normal',
  listItem?: 'bullet' | 'number',
  level = 1
): BodyBlock {
  const children: Span[] = [];
  const markDefs: Mark[] = [];
  const push = (value: string, marks: string[]) =>
    children.push({ _key: key(`${id}.span.${children.length}`), _type: 'span', text: value, marks });

  function inline(nodes: PhrasingContent[], marks: string[]) {
    for (const node of nodes) {
      switch (node.type) {
        case 'text':
          push(node.value, marks);
          break;
        case 'break':
          push('\n', marks);
          break;
        case 'inlineCode':
          push(node.value, [...marks, 'code']);
          break;
        case 'strong':
          inline(node.children, [...marks, 'strong']);
          break;
        case 'emphasis':
          inline(node.children, [...marks, 'em']);
          break;
        case 'link': {
          const href = resolveHref(node.url);
          if (!href) throw new Error(`Invalid Markdown link: ${node.url}`);
          const mark = key(`${id}.link.${markDefs.length}`);
          markDefs.push({ _key: mark, _type: 'link', href });
          inline(node.children, [...marks, mark]);
          break;
        }
        default:
          throw new Error(`Unsupported inline Markdown node: ${node.type}`);
      }
    }
  }

  if (typeof value === 'string') push(value, []);
  else inline(value, []);
  return { _key: key(id), _type: 'block', style, children, markDefs, ...(listItem && { listItem, level }) };
}

export function markdownBlocks(markdown: string, id: string, resolveHref: ResolveHref): BodyBlock[] {
  const blocks: BodyBlock[] = [];
  const append = (value: PhrasingContent[], style?: string, listItem?: 'bullet' | 'number', level?: number) =>
    blocks.push(portableBlock(`${id}.${blocks.length}`, value, resolveHref, style, listItem, level));

  function walk(nodes: RootContent[], quote = false, listItem?: 'bullet' | 'number', level = 0) {
    for (const node of nodes) {
      switch (node.type) {
        case 'paragraph':
          append(node.children, quote ? 'blockquote' : 'normal', listItem, level);
          break;
        case 'heading':
          append(node.children, `h${Math.min(4, Math.max(2, node.depth))}`);
          break;
        case 'blockquote':
          walk(node.children, true);
          break;
        case 'list':
          for (const item of node.children) walk(item.children, false, node.ordered ? 'number' : 'bullet', level + 1);
          break;
        default:
          throw new Error(`Unsupported Markdown block: ${node.type}`);
      }
    }
  }

  walk(fromMarkdown(markdown).children);
  return blocks;
}
