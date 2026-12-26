import { ArrowUp, Square } from 'lucide-react';
import { type FormEvent, type KeyboardEvent, useRef, useState } from 'react';

import { Button } from '~/components/ui/button';

const MAX_QUESTION = 1000;
const MIN_QUESTION = 2;
// Stop appears where Ask was. A double click on Ask must not stop the answer it has just started.
const DOUBLE_CLICK_MS = 500;

type ComposerProps = {
  busy: boolean;
  followUp: boolean;
  /** Text to start from, such as an earlier question that needs other words. */
  draft?: string;
  onAsk: (question: string) => void;
  onStop: () => void;
};

export function Composer({ busy, followUp, draft = '', onAsk, onStop }: ComposerProps) {
  const [text, setText] = useState(draft);
  const askedAt = useRef(0);
  const ready = text.trim().length >= MIN_QUESTION && !busy;
  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!ready) return;
    askedAt.current = Date.now();
    onAsk(text.trim());
    setText('');
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };
  return (
    <form
      onSubmit={submit}
      className="flex items-end gap-2 rounded-lg border border-line-strong bg-surface p-2 focus-within:border-accent focus-within:outline-1 focus-within:outline-accent"
    >
      <textarea
        aria-label="Your question"
        value={text}
        maxLength={MAX_QUESTION}
        rows={1}
        autoFocus
        placeholder={followUp ? 'Ask a follow-up question…' : 'Ask about a policy, a runbook, a meeting…'}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
        className="field-sizing-content max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-lg outline-none placeholder:text-ink-faint"
      />
      {busy ? (
        <Button
          onClick={() => {
            if (Date.now() - askedAt.current > DOUBLE_CLICK_MS) onStop();
          }}
        >
          <Square />
          Stop
        </Button>
      ) : (
        <Button type="submit" variant="primary" disabled={!ready}>
          Ask
          <ArrowUp />
        </Button>
      )}
    </form>
  );
}
