import type { AccessRequest } from '~/lib/api/client';
import { cn } from '~/lib/cn';

const STATUS = {
  pending: { label: 'Waiting', tone: 'text-warning' },
  approved: { label: 'Approved', tone: 'text-success' },
  rejected: { label: 'Declined', tone: 'text-ink-faint' },
} as const;

export function RequestStatus({ status }: { status: AccessRequest['status'] }) {
  return <span className={cn('font-medium', STATUS[status].tone)}>{STATUS[status].label}</span>;
}
