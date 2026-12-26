import { evidenceOf } from './evidence';
import { citationPlace, SCOPE_LABEL } from './format';
import type { Turn } from './hooks/use-chat';

/** Writes a conversation as Markdown, with the sources of each answer. */
export function toMarkdown(turns: Turn[]): string {
  return turns
    .map((turn) => {
      const sources = turn.citations.map(
        (item) =>
          `${item.number}. ${item.title}, ${citationPlace(item, evidenceOf(turn.text, item))} (${SCOPE_LABEL[item.scope]})`,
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

/** Spreadsheets run text that starts like a formula, so such text gets a leading apostrophe. */
const csvCell = (text: string) => `"${(/^[=+@\t\r-]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;

export const toCsv = (rows: string[][]) => rows.map((row) => row.map(csvCell).join(',')).join('\r\n');

export function downloadText(filename: string, text: string, type = 'text/markdown') {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}
