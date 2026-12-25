import { useQuery } from '@tanstack/react-query';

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
} from '~/lib/api/client';

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/me') });
export const usePeople = () => useQuery({ queryKey: ['people'], queryFn: () => api<Person[]>('/people') });
export const useDocuments = () =>
  useQuery({ queryKey: ['documents'], queryFn: () => api<LibraryDocument[]>('/documents') });
export const useConversations = (enabled = true) =>
  useQuery({ queryKey: ['conversations'], queryFn: () => api<Conversation[]>('/conversations'), enabled });
export const useAccess = (personId: string | undefined) =>
  useQuery({
    queryKey: ['access', personId],
    queryFn: () => api<AccessEntry[]>(`/people/${personId}/access`),
    enabled: Boolean(personId),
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
  });
export const useRequests = () =>
  useQuery({ queryKey: ['requests'], queryFn: () => api<AccessRequest[]>('/access-requests') });
export const useAudit = () => useQuery({ queryKey: ['audit'], queryFn: () => api<AuditEntry[]>('/audit') });
