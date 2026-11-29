/**
 * The store of the media trash: the files deleted from the library, waiting there to be
 * restored or deleted for good.
 *
 * Kept apart from `media.ts` along the border of the entity, as the categories are: the
 * trash has endpoints of its own, a list of its own and a request number of its own, and
 * a file in it is no longer a file of the library — it is offered by no picker and counted
 * by no folder. The ties to the library list run one way: a restore makes the library
 * reread its list, while the library itself knows nothing of this store and its callers
 * tell the trash when a deletion put something into it.
 *
 * The list is read on demand — by the trash view and the counter of its entry — and only
 * then kept fresh: a deletion made elsewhere rereads it only once it has been seen
 * (`reloadTrashIfSeen`), so the gallery modal of the builder, which has no trash view,
 * sends no trash request at all.
 */

// #region Imports
import { defineStore } from 'pinia';
import { translateBricksKey as t } from '../../../common/utils/globalI18n';
import type { IMediaTrashItem, IMediaTrashPurgeResponse } from '../../../common/types/media';
import type { TMediaTrashPurgeCounts } from '../types/trash';
import { useApiClient } from '../../../common/composables/useApiClient';
import { isRequestTimeoutError } from '../../../common/utils/apiRequestPolicy';
import { normalizeMediaTrashItem } from '../utils/normalizeMediaItem';
import { isMediaTrashListResponse, toMediaRequestError } from '../utils/requestErrors';
import { useMediaStore } from './media';
// #endregion

export const useMediaTrashStore = defineStore('bricksMediaTrash', {
    state: () => ({
        items: [] as IMediaTrashItem[],
        // The number of the request that started last — the same guard the library list
        // keeps: a local removal overtakes a GET in flight, and that GET's answer would
        // otherwise bring a restored or purged file back into the trash
        trashRequestId: 0,
        // Whether the trash has been read at least once. Until then the counter of the
        // entry knows nothing, and a deletion elsewhere has no list to keep fresh
        hasLoadedTrashSnapshot: false,
        // A read is in flight — the view shows a placeholder for the first one
        isLoadingTrash: false,
    }),

    getters: {
        /** The weight of everything in the trash, for the summary of the view */
        totalSize: (state): number => state.items.reduce((sum, item) => sum + item.size, 0),
    },

    actions: {
        /**
         * Reads the trash. A refusal does not empty the list — for the same reason as in
         * `loadItems`: a list already on screen outlives a transient refusal, and it is the
         * caller who gets the message.
         */
        async loadTrash(): Promise<void> {
            const { apiFetcher } = useApiClient();
            const requestId = ++this.trashRequestId;

            this.isLoadingTrash = true;

            try {
                const response = await apiFetcher<unknown>('/api/bricks/media/trash');

                if (!isMediaTrashListResponse(response)) {
                    throw new Error(t('bricks.media.listResponseInvalid'));
                }

                if (requestId !== this.trashRequestId) {
                    return;
                }

                this.items = response.items.map(normalizeMediaTrashItem);
                this.hasLoadedTrashSnapshot = true;
            } catch (error: unknown) {
                // The refusal of a displaced request is not reported: a toast about a
                // stale attempt would cover the result of a fresher one
                if (requestId !== this.trashRequestId) {
                    return;
                }

                console.error('[Media Trash] Failed to load trash:', error);

                throw toMediaRequestError(error, 'GET', t, t('bricks.media.trash.loadFailed'));
            } finally {
                // A displaced read leaves the flag to the one that displaced it
                if (requestId === this.trashRequestId) {
                    this.isLoadingTrash = false;
                }
            }
        },

        /**
         * Starts a reread of the trash and forgets it. A refusal is swallowed here: the
         * reread only refreshes what is on screen, and the action that asked for it has
         * already reported its own outcome.
         */
        reloadTrashDetached(): void {
            this.loadTrash().catch((error: unknown) => {
                console.warn('[Media Trash] Trash reload failed:', error);
            });
        },

        /**
         * Rereads the trash after something was put into it — but only once it has been
         * seen: a surface with no trash view must not pay for a list nobody draws.
         */
        reloadTrashIfSeen(): void {
            if (this.hasLoadedTrashSnapshot) {
                this.reloadTrashDetached();
            }
        },

        /**
         * Takes files out of the local list. A read in flight is displaced — its answer
         * knows nothing of the removal — and started anew, otherwise its news would be lost
         * along with it.
         *
         * @param ids - The files that left the trash.
         */
        dropItemsLocally(ids: readonly number[]): void {
            const hadPendingRead = this.isLoadingTrash;

            this.trashRequestId += 1;
            this.items = this.items.filter((item) => !ids.includes(item.id));

            if (hadPendingRead) {
                this.reloadTrashDetached();
            }
        },

        /**
         * Restores a file (POST /api/bricks/media/:id/restore): it goes back to the folder
         * it was deleted from, or to the root when that folder is gone.
         *
         * The library list is reread rather than patched: where the file lands is decided
         * by the server, and the folder may have been deleted since. A refusal rereads the
         * trash — a 404 means the file left it some other way, and its row would stay.
         *
         * @param id - Id of the file in the trash.
         */
        async restoreItem(id: number): Promise<void> {
            const { apiFetcher } = useApiClient();

            try {
                await apiFetcher(`/api/bricks/media/${encodeURIComponent(id)}/restore`, {
                    method: 'POST',
                });
            } catch (error: unknown) {
                console.error('[Media Trash] Failed to restore item:', error);
                this.reloadTrashDetached();

                // After a break by the waiting ceiling the file may be back already
                if (isRequestTimeoutError(error)) {
                    useMediaStore().reloadItemsDetached();
                }

                throw toMediaRequestError(error, 'POST', t, t('bricks.media.trash.restoreFailed'));
            }

            this.dropItemsLocally([id]);
            useMediaStore().reloadItemsDetached();
        },

        /**
         * Deletes a file for good (DELETE /api/bricks/media/trash/:id): its record and its
         * objects in the storage. An administrator's action — the one media action that
         * cannot be undone.
         *
         * @param id - Id of the file in the trash.
         */
        async purgeItem(id: number): Promise<void> {
            const { apiFetcher } = useApiClient();

            try {
                await apiFetcher(`/api/bricks/media/trash/${encodeURIComponent(id)}`, {
                    method: 'DELETE',
                });
            } catch (error: unknown) {
                console.error('[Media Trash] Failed to purge item:', error);
                this.reloadTrashDetached();

                throw toMediaRequestError(error, 'DELETE', t, t('bricks.media.trash.purgeFailed'));
            }

            this.dropItemsLocally([id]);
        },

        /**
         * Empties the trash (DELETE /api/bricks/media/trash). A file whose storage refused
         * the deletion stays in the trash and is counted as failed.
         *
         * The trash is reread after every emptying: which files stayed is known to the
         * server alone. The server purges the list it read at the start, so a file trashed
         * while the purge ran stays too — that is why only the rows seen before the request
         * leave at once, rather than every row on screen by the answer.
         *
         * @returns How many files were deleted for good and how many stayed.
         */
        async emptyTrash(): Promise<TMediaTrashPurgeCounts> {
            const { apiFetcher } = useApiClient();
            const seenIds = this.items.map((item) => item.id);
            let response: IMediaTrashPurgeResponse;

            try {
                response = await apiFetcher<IMediaTrashPurgeResponse>('/api/bricks/media/trash', {
                    method: 'DELETE',
                });
            } catch (error: unknown) {
                console.error('[Media Trash] Failed to empty trash:', error);
                // The files are deleted one by one, so a refusal midway leaves a part gone
                this.reloadTrashDetached();

                throw toMediaRequestError(error, 'DELETE', t, t('bricks.media.trash.emptyFailed'));
            }

            const counts: TMediaTrashPurgeCounts = {
                purgedCount: response.purgedCount ?? 0,
                failedCount: response.failedCount ?? 0,
            };

            if (counts.failedCount === 0) {
                this.items = this.items.filter((item) => !seenIds.includes(item.id));
            }

            // Started after the answer, the reread displaces any read in flight before it
            this.reloadTrashDetached();

            return counts;
        },
    },
});
