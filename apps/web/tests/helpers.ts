import type { Citation, LibraryDocument, Person } from '~/lib/api/client';

export const person = (id: string, manager: string | null, extra: Partial<Person> = {}): Person => ({
  id,
  full_name: `${id} Example`,
  email: `${id}@example.test`,
  title: 'Engineer',
  department: 'Engineering',
  manager_id: manager,
  role: 'member',
  is_active: true,
  invited: false,
  ...extra,
});

export const citation = (number: number, extra: Partial<Citation> = {}): Citation => ({
  number,
  chunk_id: number,
  document_id: `document-${number}`,
  title: `Document ${number}`,
  scope: 'team',
  media_type: 'application/pdf',
  section: 'Limits',
  page: 3,
  t_start: null,
  t_end: null,
  cues: [],
  boxes: [],
  quote: 'The limit is 40.',
  relevance: 0.9,
  ...extra,
});

export const libraryDocument = (id: string, extra: Partial<LibraryDocument> = {}): LibraryDocument => ({
  id,
  title: `Document ${id}`,
  filename: `${id}.pdf`,
  scope: 'team',
  media_type: 'application/pdf',
  size_bytes: 2048,
  status: 'ready',
  stage: 'Ready',
  progress: 100,
  error: null,
  page_count: 2,
  duration_s: null,
  created_at: '2026-12-01T09:00:00Z',
  owner_id: 'owner',
  owner_name: 'Ada Example',
  access_reason: 'owner',
  can_edit: true,
  can_delete: true,
  ...extra,
});
