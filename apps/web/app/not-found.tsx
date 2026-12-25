import Link from 'next/link';

import { Button } from '~/components/ui/button';

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-content-center justify-items-start gap-1 p-8">
      <h1 className="text-xl font-semibold">This page does not exist</h1>
      <p className="text-ink-soft">The address may be mistyped, or the item was deleted.</p>
      <Button asChild className="mt-3">
        <Link href="/ask">Go to Ask</Link>
      </Button>
    </main>
  );
}
