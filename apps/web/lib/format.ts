import type { Citation, Rule, Scope } from './api/client';

const UNITS = ['B', 'KB', 'MB', 'GB'];
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const moment = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

export const formatDate = (iso: string) => day.format(new Date(iso));
export const formatClock = (iso: string) => clock.format(new Date(iso));
export const formatMoment = (iso: string) => moment.format(new Date(iso));

export function formatBytes(bytes: number): string {
  const power = Math.min(Math.floor(Math.log(Math.max(bytes, 1)) / Math.log(1024)), UNITS.length - 1);
  const value = bytes / 1024 ** power;
  return `${value.toFixed(power > 1 && value < 10 ? 1 : 0)} ${UNITS[power]}`;
}

export function formatTime(seconds: number): string {
  const whole = Math.floor(seconds);
  const parts = [Math.floor(whole / 3600), Math.floor((whole % 3600) / 60), whole % 60];
  const shown = parts[0] === 0 ? parts.slice(1) : parts;
  return shown
    .map((part, index) => (index === 0 && shown.length === 3 ? `${part}` : `${part}`.padStart(2, '0')))
    .join(':');
}

export const initials = (name: string) =>
  name
    .split(' ')
    .map((part) => part[0] ?? '')
    .slice(0, 2)
    .join('');

export const SCOPES: Scope[] = ['personal', 'team', 'corporate'];
export const SCOPE_LABEL: Record<Scope, string> = {
  personal: 'Personal',
  team: 'Team',
  corporate: 'Corporate',
};
export const SCOPE_HELP: Record<Scope, string> = {
  personal: 'Only you',
  team: 'You and the people above you',
  corporate: 'You and everyone who reports to you, at every level',
};

export function explainRule(rule: Rule, ownerName: string): string {
  if (rule === 'owner') return 'Your own document';
  if (rule === 'reports_to_you') return `Team file of ${ownerName}, who reports to you`;
  return `Corporate file of ${ownerName}, who is above you`;
}

/** The same reason next to a column that names the owner. */
export const OWNER_RULE: Record<Rule, string> = {
  owner: 'You own it',
  reports_to_you: 'Owner reports to you',
  shared_from_above: 'Owner is above you',
};

/** The same reason in a few words. */
export function shortRule(rule: Rule, ownerName: string): string {
  if (rule === 'owner') return 'You own it';
  if (rule === 'reports_to_you') return `${ownerName} reports to you`;
  return `${ownerName} is above you`;
}

const KINDS: [RegExp, string][] = [
  [/pdf/, 'PDF'],
  [/wordprocessing/, 'Word'],
  [/presentation/, 'Slides'],
  [/^image/, 'Image'],
  [/^audio/, 'Audio'],
  [/^video/, 'Video'],
  [/csv/, 'CSV'],
  [/markdown/, 'Markdown'],
];
export const mediaKind = (mediaType: string) =>
  KINDS.find(([pattern]) => pattern.test(mediaType))?.[1] ?? 'Text';

/** Where in its document a cited passage sits: a time, a page or a section. */
export function citationPlace(citation: Citation): string {
  if (citation.t_start !== null) return formatTime(citation.t_start);
  if (citation.page !== null) return `Page ${citation.page}`;
  return citation.section ?? mediaKind(citation.media_type);
}
