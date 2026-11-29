/**
 * Moving a file into a folder: the moves of one file reach the server in the order
 * they were made.
 */

// #region Imports
// Vitest
import { beforeEach, describe, expect, it, vi } from 'vitest';
// #endregion

// #region Mocks
const { storeBridge } = vi.hoisted(() => ({
    storeBridge: {
        items: [{ id: 1, category: 'a' as string | null }],
        calls: [] as Array<[number, string | null]>,
        /** The answers still owed, in the order the requests left */
        pending: [] as Array<{ succeed: () => void; fail: () => void }>,
    },
}));

vi.mock('vue-i18n', () => ({
    useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../src/runtime/modules/builder/core/composables/useBuilderPermissions', () => ({
    useBuilderPermissions: () => ({ canEdit: { value: true } }),
}));

vi.mock('../../src/runtime/modules/builder/media/stores/mediaWriteOrder', () => ({
    useMediaWriteOrderStore: () => ({ readCategoryGeneration: () => undefined }),
}));

vi.mock('../../src/runtime/modules/builder/media/stores/media', () => ({
    useMediaStore: () => ({
        items: storeBridge.items,
        updateItemCategory: (id: number, category: string | null) => {
            storeBridge.calls.push([id, category]);

            return new Promise<void>((resolve, reject) => {
                storeBridge.pending.push({
                    succeed: () => {
                        // The store shows the category after the answer
                        storeBridge.items[0].category = category;
                        resolve();
                    },
                    fail: () => reject(new Error('timeout')),
                });
            });
        },
    }),
}));
// #endregion

import { useMediaItemMove } from '../../src/runtime/modules/builder/media/composables/useMediaItemMove';

beforeEach(() => {
    storeBridge.items[0].category = 'a';
    storeBridge.calls = [];
    storeBridge.pending = [];
});

describe('moving a file into a folder', () => {
    it('a move into the folder the file lies in, with nothing in flight, sends nothing', async () => {
        const { moveItemToFolder } = useMediaItemMove({ onError: vi.fn() });

        await moveItemToFolder(1, 'a');

        expect(storeBridge.calls).toEqual([]);
    });

    it('a second move of one file leaves only after the answer to the first', async () => {
        const { moveItemToFolder } = useMediaItemMove({ onError: vi.fn() });

        const away = moveItemToFolder(1, 'b');
        const back = moveItemToFolder(1, 'a');

        await vi.waitFor(() => expect(storeBridge.calls).toEqual([[1, 'b']]));

        storeBridge.pending.shift()?.succeed();
        await vi.waitFor(() =>
            expect(storeBridge.calls).toEqual([
                [1, 'b'],
                [1, 'a'],
            ])
        );

        storeBridge.pending.shift()?.succeed();
        await Promise.all([away, back]);

        expect(storeBridge.items[0].category).toBe('a');
    });

    // After a break by the waiting ceiling the server may have written B while the
    // store still shows A — the move back must not be taken for "already there"
    it('a move queued behind a broken one is sent into the folder the store shows', async () => {
        const onError = vi.fn();
        const { moveItemToFolder } = useMediaItemMove({ onError });

        const away = moveItemToFolder(1, 'b');
        const back = moveItemToFolder(1, 'a');

        await vi.waitFor(() => expect(storeBridge.pending).toHaveLength(1));
        storeBridge.pending.shift()?.fail();

        await vi.waitFor(() =>
            expect(storeBridge.calls).toEqual([
                [1, 'b'],
                [1, 'a'],
            ])
        );

        storeBridge.pending.shift()?.succeed();
        await Promise.all([away, back]);

        expect(onError).toHaveBeenCalledTimes(1);
    });
});
