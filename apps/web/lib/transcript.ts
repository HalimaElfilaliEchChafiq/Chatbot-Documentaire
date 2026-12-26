type Spoken = { content: string };

/** Splits text into the words that comparisons use. */
const words = (text: string) => text.split(/\s+/).filter(Boolean);

/**
 * Removes the sentence that each passage repeats from the one before. Search needs the repetition, a reader does not.
 * A passage that only repeats keeps its text.
 */
export function withoutRepetition<T extends Spoken>(passages: T[]): T[] {
  return passages.map((passage, index) => {
    const before = words(passages[index - 1]?.content ?? '');
    const own = words(passage.content);
    for (let size = Math.min(before.length, own.length - 1); size > 0; size--) {
      if (before.slice(-size).every((word, position) => word === own[position])) {
        return { ...passage, content: own.slice(size).join(' ') };
      }
    }
    return passage;
  });
}
