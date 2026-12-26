import type { Citation } from './api/client';

/** Finds the sentence of a cited passage that supports a statement of the answer. */

const CITED = /\[(\d{1,2})\]/g;
// A sentence ends at its punctuation, or after the source numbers that follow the punctuation.
const SENTENCE_END = /(?<=[.!?](?:\s?\[\d{1,2}\])*)\s+(?!\[\d)|\n+/;
const COMMON = new Set(
  'the and for are was were has have had that this with from which when what who how not but you your they their there will can must may should into than then also each any all per its our out one'.split(
    ' ',
  ),
);
const MIN_SHARED = 2;

const CODE = /(`[^`]*`)/;
const LATE_CITATION = /((?:\s*\[\d{1,2}\])+)([.,;:!?])(?!\d)/g;

/** Puts source numbers after the punctuation, as in printed text: "95 Nm [1]." becomes "95 Nm.[1]". Code stays. */
export const citationsLast = (text: string) =>
  text
    .split(CODE)
    .map((part, index) =>
      index % 2 === 1
        ? part
        : part.replace(
            LATE_CITATION,
            (_, cited: string, mark: string) => `${mark}${cited.replace(/\s+/g, '')}`,
          ),
    )
    .join('');

export const sentences = (text: string) =>
  text
    .split(SENTENCE_END)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

const isFigure = (term: string) => /^\d/.test(term);

/** The words that carry meaning, and every figure in one piece, so that "1,500" and "1500" are the same. */
const terms = (text: string) =>
  new Set(
    (text.toLowerCase().match(/\d+(?:[.,]\d+)*|[\p{L}\p{N}]+/gu) ?? [])
      .map((term) => (isFigure(term) ? term.replaceAll(',', '') : term))
      .filter((term) => /\d/.test(term) || (term.length > 2 && !COMMON.has(term))),
  );

/** The statements of an answer that point to one source. */
export function claimOf(answer: string, number: number): string {
  return sentences(citationsLast(answer))
    .filter((sentence) => [...sentence.matchAll(CITED)].some((match) => Number(match[1]) === number))
    .join(' ')
    .replace(CITED, '');
}

/** The sentences of a passage. Questions are kept together with the sentence that answers them, as in a meeting. */
function statements(passage: string): string[] {
  const found: string[] = [];
  let start = -1;
  let end = 0;
  for (const part of sentences(passage)) {
    const at = passage.indexOf(part, end);
    end = at + part.length;
    if (start < 0) start = at;
    if (part.endsWith('?')) continue;
    found.push(passage.slice(start, end));
    start = -1;
  }
  if (start >= 0) found.push(passage.slice(start, end));
  return found;
}

/**
 * The sentence closest to the claim, or null when none is clearly about it. Figures decide first: a sentence with
 * another figure would seem to contradict the answer.
 */
export function supportingSentence(passage: string, claim: string): string | null {
  const wanted = terms(claim);
  const needsFigure = [...wanted].some(isFigure);
  let best: { sentence: string; figures: number; score: number } | null = null;
  for (const sentence of statements(passage)) {
    const own = terms(sentence);
    const shared = [...own].filter((term) => wanted.has(term));
    const figures = shared.filter(isFigure).length;
    if (shared.length < MIN_SHARED || (needsFigure && figures === 0)) continue;
    const score = shared.length / Math.sqrt(own.size);
    if (!best || figures > best.figures || (figures === best.figures && score > best.score)) {
      best = { sentence, figures, score };
    }
  }
  return best?.sentence ?? null;
}

type Source = { number: number; quote: string };

/** The sentence of a source that supports what the answer says with its number. */
export const evidenceOf = (answer: string, { number, quote }: Source) =>
  supportingSentence(quote, claimOf(answer, number));

/** A quoted table row without its column marks: the first cell names the row. */
export function readable(quote: string): string {
  if (!/^\|.*\|$/.test(quote.trim())) return quote;
  const [name, ...cells] = quote
    .trim()
    .slice(1, -1)
    .split('|')
    .map((cell) => cell.trim())
    .filter(Boolean);
  return cells.length > 0 ? `${name}: ${cells.join(', ')}` : (name ?? quote);
}

export type Moment = { start: number; end: number | null };

/** When the supporting sentence of a recording is spoken. Without a sentence, when the whole passage is. */
export function momentOf(citation: Citation, sentence: string | null): Moment | null {
  if (citation.t_start === null) return null;
  const at = sentence ? citation.quote.indexOf(sentence) : -1;
  if (at < 0 || !sentence) return { start: citation.t_start, end: citation.t_end };
  const start = citation.cues.findLast(([position]) => position <= at)?.[1] ?? citation.t_start;
  const next = citation.cues.find(([position]) => position >= at + sentence.length);
  return { start, end: next?.[1] ?? citation.t_end };
}

type Place = { node: Text; offset: number };

/** Finds a sentence in the text of an element, ignoring spaces, punctuation and line breaks. One range per text node. */
export function rangesOf(root: Element, sentence: string): Range[] {
  const letters: string[] = [];
  const places: Place[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    for (let offset = 0; offset < node.data.length; offset++) {
      for (const letter of plain(node.data.charAt(offset))) {
        letters.push(letter);
        places.push({ node, offset });
      }
    }
  }
  const wanted = plain(sentence).join('');
  const start = wanted ? letters.join('').indexOf(wanted) : -1;
  if (start < 0) return [];
  const ranges = new Map<Text, Range>();
  for (const { node, offset } of places.slice(start, start + wanted.length)) {
    let range = ranges.get(node);
    if (!range) {
      range = document.createRange();
      range.setStart(node, offset);
      ranges.set(node, range);
    }
    range.setEnd(node, offset + 1);
  }
  return [...ranges.values()];
}

/** Letters and digits in lower case, with joined letters such as "ﬁ" taken apart. One UTF-16 unit per entry. */
const plain = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .match(/[\p{L}\p{N}]/gu) ?? [];
