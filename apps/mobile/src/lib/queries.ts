import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, type ListItem, type ShoppingList, type Sharing } from './api';

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 5_000, retry: 1 } },
});

export const keys = {
  me: ['me'] as const,
  lists: ['lists'] as const,
  list: (id: string) => ['lists', id] as const,
};

export const useMe = () => useQuery({ queryKey: keys.me, queryFn: api.me });
export const useLists = () => useQuery({ queryKey: keys.lists, queryFn: api.lists });

/**
 * One list with its items. Refreshes every few seconds so changes from other
 * family members show up; live updates over a socket replace this later.
 */
export const useList = (id: string) =>
  useQuery({ queryKey: keys.list(id), queryFn: () => api.list(id), refetchInterval: 5_000 });

export function useCreateList() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.createList,
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.lists }),
  });
}

export function useDeleteList() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.deleteList,
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.lists }),
  });
}

export function useSetSharing(listId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sharing: Sharing) => api.setSharing(listId, sharing),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.lists }),
  });
}

export function useAddItem(listId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (item: Parameters<typeof api.addItem>[1]) => api.addItem(listId, item),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.lists }),
  });
}

/** Ticking an item off updates the screen at once, before the server answers. */
export function useToggleItem(listId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (item: ListItem) => api.updateItem(listId, item.id, { checked: !item.checked }),
    onMutate: async (item) => {
      await qc.cancelQueries({ queryKey: keys.list(listId) });
      const previous = qc.getQueryData<ShoppingList>(keys.list(listId));
      if (previous) {
        qc.setQueryData<ShoppingList>(keys.list(listId), {
          ...previous,
          items: previous.items.map((i) => (i.id === item.id ? { ...i, checked: !i.checked } : i)),
        });
      }
      return { previous };
    },
    onError: (_error, _item, context) => {
      if (context?.previous) qc.setQueryData(keys.list(listId), context.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.lists }),
  });
}

export function useDeleteItem(listId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) => api.deleteItem(listId, itemId),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.lists }),
  });
}
