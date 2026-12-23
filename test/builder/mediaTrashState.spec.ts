// #region Imports
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useMediaTrashStore } from '../../src/runtime/modules/builder/media/stores/mediaTrash';
// #endregion

// #region Mocks
const fetcher = vi.fn();
const reload = vi.fn();
vi.mock('../../src/runtime/modules/common/composables/useApiClient', () => ({
    useApiClient: () => ({ apiFetcher: fetcher }),
}));
vi.mock('../../src/runtime/modules/builder/media/stores/media', () => ({
    useMediaStore: () => ({ reloadItemsDetached: reload }),
}));
vi.mock('../../src/runtime/modules/common/utils/globalI18n', () => ({
    translateBricksKey: (key: string) => key,
}));
// #endregion

const snapshot = {
    success: true,
    items: [
        { id: 1, size: 20 },
        { id: 2, size: 35 },
    ],
};
beforeEach(() => {
    setActivePinia(createPinia());
    fetcher.mockReset().mockResolvedValue(snapshot);
    reload.mockClear();
});
afterEach(() => {
    vi.restoreAllMocks();
});
it('restores a file into the live library and permanently purges the other one', async () => {
    const trash = useMediaTrashStore();
    trash.reloadTrashIfSeen();
    expect(fetcher).not.toHaveBeenCalled();
    await trash.loadTrash();
    expect(trash.totalSize).toBe(55);
    expect(trash.items[0].deletedByName).toBeNull();
    await trash.restoreItem(1);
    expect(fetcher).toHaveBeenLastCalledWith('/api/bricks/media/1/restore', { method: 'POST' });
    expect(reload).toHaveBeenCalledOnce();
    expect(trash.totalSize).toBe(35);
    await trash.purgeItem(2);
    expect(fetcher).toHaveBeenLastCalledWith('/api/bricks/media/trash/2', { method: 'DELETE' });
    expect(trash.items).toEqual([]);
});
it('ignores stale reads on either outcome, including a read that predates a restore', async () => {
    const trash = useMediaTrashStore();
    const stale = Promise.withResolvers<unknown>();
    const failed = Promise.withResolvers<unknown>();
    fetcher.mockReturnValueOnce(failed.promise).mockReturnValueOnce(stale.promise);
    const first = trash.loadTrash();
    const second = trash.loadTrash();
    expect(trash.isLoadingTrash).toBe(true);
    fetcher.mockResolvedValueOnce({ success: true, items: [snapshot.items[1]] });
    trash.dropItemsLocally([1]);
    stale.resolve(snapshot);
    failed.reject(new Error('late'));
    await Promise.all([first, second]);
    expect(trash.items.map((item) => item.id)).toEqual([2]);
    expect(trash.isLoadingTrash).toBe(false);
});
it('reconciles partial and complete purges with the next snapshot', async () => {
    const trash = useMediaTrashStore();
    await trash.loadTrash();
    fetcher
        .mockResolvedValueOnce({ purgedCount: 1, failedCount: 1 })
        .mockResolvedValueOnce({ success: true, items: [snapshot.items[1]] });
    expect(await trash.emptyTrash()).toEqual({ purgedCount: 1, failedCount: 1 });
    expect(trash.items.map((x) => x.id)).toEqual([2]);
    fetcher
        .mockResolvedValueOnce({ purgedCount: 1 })
        .mockResolvedValueOnce({ success: true, items: [] });
    expect(await trash.emptyTrash()).toEqual({ purgedCount: 1, failedCount: 0 });
    expect(trash.items).toEqual([]);
});
it('retains the last good snapshot on invalid responses and refreshes after write failures', async () => {
    const trash = useMediaTrashStore();
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await trash.loadTrash();
    fetcher.mockResolvedValueOnce({ items: [] });
    await expect(trash.loadTrash()).rejects.toThrow();
    for (const write of [
        () => trash.purgeItem(1),
        () => trash.restoreItem(2),
        () => trash.emptyTrash(),
    ]) {
        fetcher.mockRejectedValueOnce(new Error('offline'));
        await expect(write()).rejects.toThrow();
        expect(fetcher).toHaveBeenLastCalledWith('/api/bricks/media/trash');
        expect(trash.totalSize).toBe(55);
    }
    expect(log).toHaveBeenCalledTimes(4);
});
