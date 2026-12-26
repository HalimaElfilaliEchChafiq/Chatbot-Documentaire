/** A cited passage with the supporting sentence marked, or marked as a whole when no sentence stands out. */
export function Marked({ text, sentence }: { text: string; sentence: string | null }) {
  const found = sentence ? text.indexOf(sentence) : -1;
  const [start, end] = found < 0 ? [0, text.length] : [found, found + (sentence?.length ?? 0)];
  return (
    <>
      {text.slice(0, start)}
      <mark
        data-testid="citation-mark"
        className="rounded-sm bg-highlight box-decoration-clone px-0.5 text-ink"
      >
        {text.slice(start, end)}
      </mark>
      {text.slice(end)}
    </>
  );
}
