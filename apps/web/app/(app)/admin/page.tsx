import type { Metadata } from 'next';
import { Suspense } from 'react';

import { AdminScreen } from '~/components/admin/admin-screen';
import { SkeletonRows } from '~/components/ui/states';

export const metadata: Metadata = { title: 'Admin' };

export default function Page() {
  return (
    <Suspense fallback={<SkeletonRows />}>
      <AdminScreen />
    </Suspense>
  );
}
