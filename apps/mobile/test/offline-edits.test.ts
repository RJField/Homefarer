import { dehydrate, hydrate, onlineManager } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Stand-ins for the phone. The queue logic is what's under test, not React Native.
vi.mock('react-native', () => ({ Platform: { OS: 'web' }, AppState: { addEventListener: vi.fn() } }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));
vi.mock('@tanstack/query-async-storage-persister', () => ({ createAsyncStoragePersister: () => ({}) }));
vi.mock('expo-network', () => ({}));
vi.mock('expo-crypto', () => ({ randomUUID: () => crypto.randomUUID() }));
vi.mock('../src/lib/api', () => ({
  api: {
    addItem: vi.fn(async (_listId: string, item: { id: string }) => ({ ...item, checked: false })),
    updateItem: vi.fn(async () => ({})),
    deleteItem: vi.fn(async () => undefined),
    list: vi.fn(),
    lists: vi.fn(),
    trips: vi.fn(),
  },
}));

const { api } = await import('../src/lib/api');
const { keys, listScope, queryClient } = await import('../src/lib/queries');

const LIST = 'list-1';
const item = (id: string, checked = false) => ({ id, text: id, quantity: null, unit: null, checked, addedBy: null });

/** Starts an item edit the way the app's hooks do, by its key, so the registered defaults apply. */
function edit(kind: 'add' | 'tick' | 'delete', vars: object) {
  return queryClient
    .getMutationCache()
    .build(queryClient, { mutationKey: ['item', kind, LIST], scope: listScope(LIST) })
    .execute(vars as never);
}
const flush = () => new Promise((r) => setTimeout(r, 0));
const list = () => queryClient.getQueryData<{ items: { id: string; checked: boolean }[] }>(keys.list(LIST))!;
const summary = () => queryClient.getQueryData<{ openItems: number; checkedItems: number }[]>(keys.lists)![0]!;

beforeEach(() => {
  queryClient.clear();
  vi.mocked(api.addItem).mockClear();
  vi.mocked(api.updateItem).mockClear();
  vi.mocked(api.deleteItem).mockClear();
  // No server to refetch from: keep what's in the cache.
  vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue();
  queryClient.setQueryData(keys.list(LIST), { id: LIST, items: [item('milk'), item('eggs', true)] });
  queryClient.setQueryData(keys.lists, [{ id: LIST, openItems: 1, checkedItems: 1 }]);
  onlineManager.setOnline(false);
});

afterEach(() => {
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
});

describe('item edits made offline', () => {
  it('shows a new item straight away and sends it, with the id chosen on the device, once back online', async () => {
    void edit('add', { listId: LIST, item: { id: 'bread-id', text: 'Bread', quantity: null, unit: null } });
    await flush();

    expect(list().items.map((i) => i.id)).toEqual(['milk', 'eggs', 'bread-id']);
    expect(summary().openItems).toBe(2);
    expect(api.addItem).not.toHaveBeenCalled();

    onlineManager.setOnline(true);
    await queryClient.resumePausedMutations();
    expect(api.addItem).toHaveBeenCalledWith(LIST, expect.objectContaining({ id: 'bread-id', text: 'Bread' }));
  });

  it('sends the wanted state of a tick, not a toggle, so a replay is harmless', async () => {
    void edit('tick', { listId: LIST, itemId: 'milk', checked: true });
    await flush();

    expect(list().items.find((i) => i.id === 'milk')!.checked).toBe(true);
    expect(summary()).toMatchObject({ openItems: 0, checkedItems: 2 });

    onlineManager.setOnline(true);
    await queryClient.resumePausedMutations();
    expect(api.updateItem).toHaveBeenCalledWith(LIST, 'milk', { checked: true });
  });

  it('lowers the open count only when the deleted item was still open', async () => {
    void edit('delete', { listId: LIST, itemId: 'eggs' });
    await flush();
    expect(list().items.map((i) => i.id)).toEqual(['milk']);
    expect(summary().openItems).toBe(1);

    void edit('delete', { listId: LIST, itemId: 'milk' });
    await flush();
    expect(summary().openItems).toBe(0);
  });

  it('keeps queued edits across an app restart and sends them in order', async () => {
    void edit('add', { listId: LIST, item: { id: 'a', text: 'Apples', quantity: 2, unit: null } });
    void edit('tick', { listId: LIST, itemId: 'milk', checked: true });
    await flush();

    // What the persister saves, then a fresh start: the queue comes back from storage without its functions.
    const saved = JSON.parse(JSON.stringify(dehydrate(queryClient)));
    queryClient.getMutationCache().clear();
    hydrate(queryClient, saved);
    expect(queryClient.getMutationCache().getAll()).toHaveLength(2);

    onlineManager.setOnline(true);
    await queryClient.resumePausedMutations();
    expect(api.addItem).toHaveBeenCalledWith(LIST, expect.objectContaining({ id: 'a', text: 'Apples', quantity: 2 }));
    expect(api.updateItem).toHaveBeenCalledWith(LIST, 'milk', { checked: true });
    expect(vi.mocked(api.addItem).mock.invocationCallOrder[0]!).toBeLessThan(
      vi.mocked(api.updateItem).mock.invocationCallOrder[0]!,
    );
  });

  it('sends a tick only after the item it ticks has reached the server', async () => {
    let finishAdd!: () => void;
    vi.mocked(api.addItem).mockImplementationOnce(
      (_l, i) => new Promise((done) => (finishAdd = () => done({ ...i, checked: false } as never))),
    );
    void edit('add', { listId: LIST, item: { id: 'new', text: 'New', quantity: null, unit: null } });
    void edit('tick', { listId: LIST, itemId: 'new', checked: true });
    await flush();

    onlineManager.setOnline(true);
    const replay = queryClient.resumePausedMutations();
    await flush();
    expect(api.addItem).toHaveBeenCalled();
    expect(api.updateItem).not.toHaveBeenCalled();
    finishAdd();
    await replay;
    await flush();
    expect(api.updateItem).toHaveBeenCalledWith(LIST, 'new', { checked: true });
  });

  it("waits for a list's last queued edit before refetching it, so a refetch can't undo edits still waiting", async () => {
    void edit('add', { listId: LIST, item: { id: 'a', text: 'A', quantity: null, unit: null } });
    void edit('add', { listId: LIST, item: { id: 'b', text: 'B', quantity: null, unit: null } });
    await flush();

    onlineManager.setOnline(true);
    await queryClient.resumePausedMutations();
    await flush();
    const refetches = vi.mocked(queryClient.invalidateQueries).mock.calls.filter(
      ([f]) => JSON.stringify(f?.queryKey) === JSON.stringify(keys.list(LIST)),
    );
    expect(refetches).toHaveLength(1);
  });
});
