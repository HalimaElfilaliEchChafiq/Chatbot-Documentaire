import type { components } from './schema';

type Schemas = components['schemas'];
export type Person = Schemas['Person'];
export type Me = Schemas['Me'];
export type LibraryDocument = Schemas['Document'];
export type PassageText = Schemas['PassageText'];
export type AccessEntry = Schemas['AccessEntry'];
export type AccessRequest = Schemas['AccessRequest'];
export type AccessRequestCreate = Schemas['AccessRequestCreate'];
export type AuditEntry = Schemas['AuditEntry'];
export type Conversation = Schemas['Conversation'];
export type Suggestion = Schemas['Suggestion'];
export type Scope = LibraryDocument['scope'];
export type Rule = LibraryDocument['access_reason'];

export type Box = { page: number; l: number; t: number; r: number; b: number };
export type Citation = {
  number: number;
  chunk_id: number;
  document_id: string;
  title: string;
  scope: Scope;
  media_type: string;
  section: string | null;
  page: number | null;
  t_start: number | null;
  t_end: number | null;
  /** Where each spoken sentence starts: its position in the quote and its time in seconds. */
  cues: [number, number][];
  boxes: Box[];
  quote: string;
  relevance: number;
};
export type Outcome = NonNullable<Schemas['ChatMessage']['outcome']>;
export type ChatMessage = Omit<Schemas['ChatMessage'], 'citations'> & { citations: Citation[] };

/** An error with a message written for the reader. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const UNEXPECTED = 'Something went wrong. Check your connection and try again.';
const SIGNED_OUT = 401;

/** The sentence to show for a failure. Technical messages of the browser are never shown. */
export const messageOf = (error: unknown) => (error instanceof ApiError ? error.message : UNEXPECTED);

/** Sends a reader whose session has ended to the sign-in page, and back to the same place afterwards. */
function signInAgain() {
  const { pathname, search } = window.location;
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load also clears cached data
  window.location.assign(`/sign-in?${new URLSearchParams({ ended: '1', next: pathname + search })}`);
}

export async function toApiError(response: Response): Promise<ApiError> {
  if (response.status === SIGNED_OUT) signInAgain();
  const body = (await response.json().catch(() => null)) as { code?: string; message?: string } | null;
  return new ApiError(response.status, body?.code ?? 'unknown', body?.message ?? UNEXPECTED);
}

/** Calls the API through the application's own origin. */
export async function api<Result>(
  path: string,
  init: { method?: string; json?: unknown } = {},
): Promise<Result> {
  const response = await fetch(`/api/v1${path}`, {
    method: init.method ?? 'GET',
    headers: init.json === undefined ? undefined : { 'content-type': 'application/json' },
    body: init.json === undefined ? undefined : JSON.stringify(init.json),
  });
  if (!response.ok) throw await toApiError(response);
  return (response.status === 204 ? undefined : await response.json()) as Result;
}

export const fileUrl = (documentId: string) => `/api/v1/documents/${documentId}/file`;
