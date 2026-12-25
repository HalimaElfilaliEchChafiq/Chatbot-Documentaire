import { citationPlace } from '~/components/ask/turn';

import { SCOPE_LABEL } from './format';
import type { Turn } from './hooks/use-chat';

/** Writes a conversation as Markdown, with the sources of each answer. */
export function toMarkdown(turns: Turn[]): string {
  return turns
    .map((turn) => {
      const sources = turn.citations.map(
        (item) => `${item.number}. ${item.title}, ${citationPlace(item)} (${SCOPE_LABEL[item.scope]})`,
      );
      return [
        `## ${turn.question}`,
        turn.text,
        ...(sources.length ? [`Sources:\n\n${sources.join('\n')}`] : []),
      ].join('\n\n');
    })
    .join('\n\n')
    .concat('\n');
}

export function downloadText(filename: string, text: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}
