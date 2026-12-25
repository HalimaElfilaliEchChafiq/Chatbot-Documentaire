import type { Metadata } from 'next';
import { Suspense } from 'react';

import { AccessScreen } from '~/components/access/access-screen';
import { SkeletonRows } from '~/components/ui/states';

export const metadata: Metadata = { title: 'Access' };

export default function Page() {
  return (
    <Suspense fallback={<SkeletonRows />}>
      <AccessScreen />
    </Suspense>
  );
}
