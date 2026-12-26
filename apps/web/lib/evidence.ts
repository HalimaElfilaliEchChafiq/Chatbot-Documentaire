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

/** Puts source numbers after the punctuation, as in printed text: "95 Nm [1]." becomes "95 Nm.[1]". */
export const citationsLast = (text: string) =>
  text.replace(
    /((?:\s*\[\d{1,2}\])+)([.,;:!?])(?!\d)/g,
    (_, cited: string, mark: string) => `${mark}${cited.replace(/\s+/g, '')}`,
  );

export const sentences = (text: string) =>
  text
    .split(SENTENCE_END)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

/** The words that carry meaning. Numbers always count, because a figure is what a reader checks first. */
const terms = (text: string) =>
  new Set(
    (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(
      (word) => /\d/.test(word) || (word.length > 2 && !COMMON.has(word)),
    ),
  );

/** The statements of an answer that point to one source. */
export function claimOf(answer: string, number: number): string {
  return sentences(citationsLast(answer))
    .filter((sentence) => [...sentence.matchAll(CITED)].some((match) => Number(match[1]) === number))
    .join(' ')
    .replace(CITED, '');
}

/** The sentences of a passage. A question is kept together with the sentence that answers it, as in a meeting. */
function statements(passage: string): string[] {
  const parts = sentences(passage);
  return parts.flatMap((part, index) => {
    if (parts[index - 1]?.endsWith('?')) return [];
    const reply = part.endsWith('?') ? parts[index + 1] : undefined;
    if (!reply) return [part];
    const start = passage.indexOf(part);
    return [passage.slice(start, passage.indexOf(reply, start + part.length) + reply.length)];
  });
}

/** The sentence closest to the claim, or null when none is clearly about it. */
export function supportingSentence(passage: string, claim: string): string | null {
  const wanted = terms(claim);
  let best: string | null = null;
  let bestScore = 0;
  for (const sentence of statements(passage)) {
    const own = terms(sentence);
    const shared = [...own].filter((word) => wanted.has(word)).length;
    const score = shared / Math.sqrt(own.size || 1);
    if (shared >= MIN_SHARED && score > bestScore) [best, bestScore] = [sentence, score];
  }
  return best;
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
