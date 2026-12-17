import type { CreateListItem, CreateShoppingList, Role, UpdateListItem, Visibility } from '@homefarer/shared';
import { Platform } from 'react-native';

import { sessionCookie } from './auth';
import { serverUrl } from './server';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (Platform.OS !== 'web') headers.Cookie = sessionCookie();
  const res = await fetch(`${serverUrl()}${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    credentials: Platform.OS === 'web' ? 'include' : 'omit',
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: unknown };
    throw new ApiError(res.status, typeof body.error === 'string' ? body.error : `Request failed (${res.status})`);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

export interface HouseholdMember {
  userId: string;
  name: string;
  role: Role;
}

export interface Household {
  id: string;
  name: string;
  role: Role;
  members: HouseholdMember[];
}

export interface Me {
  user: { id: string; name: string; email: string };
  households: Household[];
}

export interface ShoppingListSummary {
  id: string;
  name: string;
  kind: 'personal' | 'household' | 'store';
  ownerId: string;
  householdId: string | null;
  visibility: Visibility;
  openItems: number;
  updatedAt: string;
}

export interface ListItem {
  id: string;
  text: string;
  quantity: number | null;
  unit: string | null;
  checked: boolean;
  addedBy: string | null;
}

export interface ShoppingList extends Omit<ShoppingListSummary, 'openItems'> {
  sharedWith: string[];
  items: ListItem[];
}

export interface Sharing {
  householdId: string | null;
  visibility: Visibility;
  sharedWith: string[];
}

export const api = {
  me: () => request<Me>('/api/me'),
  lists: () => request<ShoppingListSummary[]>('/api/lists'),
  list: (id: string) => request<ShoppingList>(`/api/lists/${id}`),
  createList: (body: Partial<CreateShoppingList> & { name: string }) =>
    request<ShoppingListSummary>('/api/lists', { method: 'POST', body }),
  deleteList: (id: string) => request<void>(`/api/lists/${id}`, { method: 'DELETE' }),
  setSharing: (id: string, body: Sharing) => request<ShoppingListSummary>(`/api/lists/${id}/sharing`, { method: 'PUT', body }),
  addItem: (listId: string, body: Partial<CreateListItem> & { text: string }) =>
    request<ListItem>(`/api/lists/${listId}/items`, { method: 'POST', body }),
  updateItem: (listId: string, itemId: string, body: UpdateListItem) =>
    request<ListItem>(`/api/lists/${listId}/items/${itemId}`, { method: 'PATCH', body }),
  deleteItem: (listId: string, itemId: string) =>
    request<void>(`/api/lists/${listId}/items/${itemId}`, { method: 'DELETE' }),
};
