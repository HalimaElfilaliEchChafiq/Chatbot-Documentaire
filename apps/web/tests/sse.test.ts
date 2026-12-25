import { describe, expect, it } from 'vitest';

import { readEvents } from '~/lib/api/sse';

function stream(chunks: Uint8Array<ArrayBuffer>[]) {
  return new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk));
      controller.close();
    },
  });
}

describe('readEvents', () => {
  it('reads the same events wherever the network cuts the stream', async () => {
    const bytes = new TextEncoder().encode(
      'event: token\ndata: {"text":"Fès"}\n\nevent: done\ndata: {"outcome":"answered"}\n\n',
    );
    for (let cut = 1; cut < bytes.length; cut++) {
      const events = [];
      for await (const event of readEvents(stream([bytes.slice(0, cut), bytes.slice(cut)])))
        events.push(event);
      expect(events).toEqual([
        { event: 'token', data: { text: 'Fès' } },
        { event: 'done', data: { outcome: 'answered' } },
      ]);
    }
  });
});
