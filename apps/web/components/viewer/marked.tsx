import { supportingSentence } from '~/lib/evidence';

/** A cited passage with the supporting sentence marked, or marked as a whole when no sentence stands out. */
export function Marked({ text, claim }: { text: string; claim: string }) {
  const sentence = supportingSentence(text, claim) ?? text;
  const start = text.indexOf(sentence);
  return (
    <>
      {text.slice(0, start)}
      <mark
        data-testid="citation-mark"
        className="rounded-sm bg-highlight box-decoration-clone px-0.5 text-ink"
      >
        {sentence}
      </mark>
      {text.slice(start + sentence.length)}
    </>
  );
}
