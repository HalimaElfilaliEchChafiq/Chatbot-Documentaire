import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import {
  type AccessEntry,
  type AccessRequest,
  api,
  type AuditEntry,
  type ChatMessage,
  type Conversation,
  type LibraryDocument,
  type Me,
  type PassageText,
  type Person,
  type Suggestion,
} from '~/lib/api/client';

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/me') });
export const usePeople = () => useQuery({ queryKey: ['people'], queryFn: () => api<Person[]>('/people') });
export const useDocuments = () =>
  useQuery({ queryKey: ['documents'], queryFn: () => api<LibraryDocument[]>('/documents') });
/** Questions that the reader's own documents answer. */
export const useSuggestions = () =>
  useQuery({
    queryKey: ['suggestions'],
    queryFn: () => api<Suggestion[]>('/chat/suggestions'),
    // A document may have been deleted or made personal since the last visit.
    staleTime: 0,
  });
export const useConversations = (enabled = true) =>
  useQuery({ queryKey: ['conversations'], queryFn: () => api<Conversation[]>('/conversations'), enabled });
export const useAccess = (personId: string | undefined, allowed: boolean) =>
  useQuery({
    queryKey: ['access', personId],
    queryFn: () => api<AccessEntry[]>(`/people/${personId}/access`),
    enabled: allowed && Boolean(personId),
  });
export const usePassages = (documentId: string, enabled = true) =>
  useQuery({
    queryKey: ['passages', documentId],
    queryFn: () => api<PassageText[]>(`/documents/${documentId}/passages`),
    enabled,
  });
export const useConversation = (id: string | null, enabled: boolean) =>
  useQuery({
    queryKey: ['conversation', id],
    queryFn: () => api<ChatMessage[]>(`/conversations/${id}`),
    enabled: enabled && id !== null,
    gcTime: 0,
    // Read once. Questions asked afterwards are kept on the page, and a second reading would repeat them.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
export const useRequests = (enabled = true) =>
  useQuery({ queryKey: ['requests'], queryFn: () => api<AccessRequest[]>('/access-requests'), enabled });
const AUDIT_PAGE = 200;
/** The audit log, one page at a time from the newest entry. */
export const useAudit = () =>
  useInfiniteQuery({
    queryKey: ['audit'],
    queryFn: ({ pageParam }) => api<AuditEntry[]>(`/audit${pageParam ? `?before=${pageParam}` : ''}`),
    initialPageParam: 0,
    getNextPageParam: (page) => (page.length === AUDIT_PAGE ? page.at(-1)?.id : undefined),
  });
