import { citationsLast } from './evidence';

export type Inline =
  | { kind: 'text' | 'code'; text: string }
  | { kind: 'strong'; content: Inline[] }
  | { kind: 'cite'; number: number };
export type Block =
  | { kind: 'paragraph'; content: Inline[] }
  | { kind: 'list'; ordered: boolean; start: number; items: Inline[][] };

const INLINE = /\[(\d{1,2})\]|\*\*(.+?)\*\*|`([^`]+)`/g;
const BULLET = /^\s*[-*]\s+/;
const NUMBERED = /^\s*(\d{1,2})[.)]\s+/;

export function parseInline(text: string): Inline[] {
  const parts: Inline[] = [];
  let position = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > position) parts.push({ kind: 'text', text: text.slice(position, match.index) });
    const [whole, number, strong, code] = match;
    if (number) parts.push({ kind: 'cite', number: Number(number) });
    else if (strong) parts.push({ kind: 'strong', content: parseInline(strong) });
    else if (code) parts.push({ kind: 'code', text: code });
    position = match.index + whole.length;
  }
  if (position < text.length) parts.push({ kind: 'text', text: text.slice(position) });
  return parts;
}

/** Reads the small part of Markdown that answers use. Anything else is shown as plain text, never as HTML. */
export function parseAnswer(text: string): Block[] {
  const blocks: Block[] = [];
  let open = false;
  for (const raw of citationsLast(text).split('\n')) {
    const line = raw.replace(/^#{1,6}\s+/, '').trimEnd();
    if (!line.trim()) {
      open = false;
      continue;
    }
    const number = NUMBERED.exec(line)?.[1];
    const ordered = number !== undefined;
    const last = blocks.at(-1);
    if (ordered || BULLET.test(line)) {
      const item = parseInline(line.replace(ordered ? NUMBERED : BULLET, ''));
      if (last?.kind === 'list' && last.ordered === ordered) last.items.push(item);
      // A list that continues after other text keeps its numbers.
      else blocks.push({ kind: 'list', ordered, start: Number(number ?? 1), items: [item] });
      open = false;
    } else if (open && last?.kind === 'paragraph') {
      last.content.push({ kind: 'text', text: ' ' }, ...parseInline(line));
    } else {
      blocks.push({ kind: 'paragraph', content: parseInline(line) });
      open = true;
    }
  }
  return blocks;
}
