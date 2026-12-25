import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LibraryScreen } from '~/components/library/library-screen';
import { SkeletonRows } from '~/components/ui/states';

export const metadata: Metadata = { title: 'Library' };

export default function Page() {
  return (
    <Suspense fallback={<SkeletonRows />}>
      <LibraryScreen />
    </Suspense>
  );
}
