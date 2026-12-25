import { FileText, type LucideIcon, MessageSquareText, Network, ShieldCheck } from 'lucide-react';

type Destination = { href: string; label: string; icon: LucideIcon; adminOnly?: boolean };
export const DESTINATIONS: Destination[] = [
  { href: '/ask', label: 'Ask', icon: MessageSquareText },
  { href: '/library', label: 'Library', icon: FileText },
  { href: '/access', label: 'Access', icon: Network },
  { href: '/admin', label: 'Admin', icon: ShieldCheck, adminOnly: true },
];
