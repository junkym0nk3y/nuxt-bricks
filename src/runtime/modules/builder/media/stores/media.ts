// #region Imports
import { defineStore } from 'pinia';
import { translateBricksKey as t } from '../../../common/utils/globalI18n';
import type {
    IBricksMediaOptimization,
    IMediaItem,
    IMediaUpdateCategoryRequest,
    IMediaUpdateMetaRequest,
    TMediaCategoryFilesMode,
} from '../../../common/types/media';
import type { IApiFetcher } from '../../../common/types/composables';
import { useApiClient } from '../../../common/composables/useApiClient';
import { isRequestTimeoutError } from '../../../common/utils/apiRequestPolicy';
import { toStoreInstanceKey } from '../../../common/utils/storeInstanceKey';
import { isMediaListResponse, toMediaRequestError } from '../utils/requestErrors';
import { normalizeMediaItem } from '../utils/normalizeMediaItem';
import { requestMediaStorageImport } from '../utils/storageImport';
import type { IMediaStorageImportResult } from '../types/storageImport';
import { useMediaWriteOrderStore } from './mediaWriteOrder';
import { BRICKS_MEDIA_UPLOAD_TIMEOUT_MS } from '../../../common/constants/apiTimeouts';
import { ALL_MEDIA_CATEGORIES_FILTER } from '../../../common/constants/mediaCategories';
// #endregion

// #region Helpers
/**
 * The storage walk in flight — one per instance of the store.
 *
 * Held outside the state: a Promise, and the state of a store is serialized. Keyed by the
 * store (`toStoreInstanceKey`), not the module: one shared Promise would mix up the SSR
 * requests of different users, handing one the contents of a library fetched for another.
 */
const pendingStorageImports = new WeakMap<object, Promise<IMediaStorageImportResult>>();
// #endregion

export const useMediaStore = defineStore('bricksMedia', {
    state: () => ({
        items: [] as IMediaItem[],
        // A counter rather than a flag: with two parallel uploads the `finally` of the
        // first would take the indicator down while the second was still running
        uploadingCount: 0,
        // The number of the list request that started last: answers that came out of order
        // or were overtaken by a local write are cut off by it (see `loadItems`)
        itemsRequestId: 0,
        // A list read is in flight: a local write that displaces it starts it anew
        isLoadingItems: false,
        // Whether the whole contents of the media library have been seen. `items.length > 0`
        // does not mean that: an upload puts its file into the list before any GET. It matters
        // where a URL missing from the list reads as "the library holds no such image" (the
        // comparison of a schema import). A refusal does not clear the flag: the last
        // successful answer stays a trustworthy snapshot even if the next request failed.
        hasLoadedItemsSnapshot: false,
        // Whether pulling the bucket into the library has been tried already. Once per
        // session: the import is idempotent, but it walks the whole managed prefix of the
        // storage, and repeating that on every opening of an empty gallery is pointless.
        hasAttemptedStorageImport: false,
    }),

    getters: {
        /**
         * Whether at least one file upload is running.
         */
        isUploading: (state): boolean => state.uploadingCount > 0,
    },

    actions: {
        /**
         * Invalidates a list request already in flight: its answer knows nothing of the
         * local write, so it would bring a deleted file back into the gallery, lose one
         * just uploaded and roll an edit of the metadata back.
         *
         * The displaced read is started anew, as with the folders and the trash, or its news
         * is lost; started after the write's answer, the new read already holds that write.
         */
        invalidatePendingItemsLoad(): void {
            const hadPendingRead = this.isLoadingItems;
            this.itemsRequestId += 1;

            if (hadPendingRead) {
                this.reloadItemsDetached();
            }
        },

        /**
         * Loads the media list out of the backend (S3 + the database).
         *
         * A refusal does not empty the list: a gallery already on screen outlives a
         * transient refusal of a repeated opening, and it is the caller who gets the
         * message. An unrecognized response shape is a refusal too rather than an empty
         * gallery: emptying it silently would look like "there are no files".
         */
        async loadItems(): Promise<void> {
            const { apiFetcher } = useApiClient();
            const requestId = ++this.itemsRequestId;
            this.isLoadingItems = true;

            try {
                // Until the bucket import ends the list lacks files it is still registering
                const pendingImport = pendingStorageImports.get(toStoreInstanceKey(this));
                if (pendingImport) {
                    await pendingImport;
                }
                const response = await apiFetcher<unknown>('/api/bricks/media/');

                if (!isMediaListResponse(response)) {
                    throw new Error(t('bricks.media.listResponseInvalid'));
                }

                if (requestId !== this.itemsRequestId) {
                    return;
                }

                const items = response.items.length
                    ? response.items
                    : await this.importFromStorage(apiFetcher);

                if (requestId !== this.itemsRequestId) {
                    return;
                }

                this.items = items.map(normalizeMediaItem);
                // Only here: an accepted answer equals the library as of that answer, while a
                // displaced request leaves above, and its out-of-date list declares nothing
                this.hasLoadedItemsSnapshot = true;
            } catch (error: unknown) {
                // A displaced request keeps its refusal from the caller: a toast about a stale
                // attempt would cover a fresher one that has already shown the list
                if (requestId !== this.itemsRequestId) {
                    return;
                }

                console.error('[Media Store] Failed to load items from backend:', error);

                throw toMediaRequestError(error, 'GET', t, t('bricks.media.loadFailed'));
            } finally {
                // A displaced read leaves the flag to the one that displaced it
                if (requestId === this.itemsRequestId) {
                    this.isLoadingItems = false;
                }
            }
        },

        /**
         * Pulls into the media library the files that already lie in the publish
         * storage. Called when the list arrived empty.
         *
         * The walk over the storage happens no more than once per session — but only if
         * the attempt did take place. A temporary refusal (a broken connection, a 5xx)
         * does not raise the flag: otherwise a single failure would leave an editor
         * with an empty gallery until the page was reloaded. A refusal by rights is
         * final.
         *
         * The fetcher is a required parameter: the only caller gets here after an await, and on
         * the server `useApiClient()` throws by then — on an integrator's first, empty run.
         *
         * @param apiFetcher - Fetcher of the caller, taken while the context was there.
         * @returns The contents of the library after the import; empty — there was
         * nothing to import, or the attempt failed.
         */
        async importFromStorage(apiFetcher: IApiFetcher): Promise<IMediaItem[]> {
            // A second call made while the first is still in flight waits on that same
            // answer instead of getting an empty list: otherwise it would declare itself
            // the last request, show an empty gallery — and the result of an import that
            // had already succeeded would be thrown away as stale
            const pending = pendingStorageImports.get(toStoreInstanceKey(this));

            if (pending) {
                return (await pending).items;
            }

            if (this.hasAttemptedStorageImport) {
                return [];
            }

            this.hasAttemptedStorageImport = true;

            const request = requestMediaStorageImport(apiFetcher);
            pendingStorageImports.set(toStoreInstanceKey(this), request);

            try {
                const result = await request;

                if (result.isRetryable) {
                    this.hasAttemptedStorageImport = false;
                }

                return result.items;
            } finally {
                pendingStorageImports.delete(toStoreInstanceKey(this));
            }
        },

        /**
         * Starts a reread of the list and forgets it: what the caller needs is the fact
         * that it started, and the result guarantees nothing here — the request is able to
         * overtake a server write still under way. A refusal is swallowed right here,
         * otherwise the rejection would go into a promise nobody handles.
         */
        reloadItemsDetached(): void {
            this.loadItems().catch((error: unknown) => {
                console.warn('[Media Store] Items reload failed:', error);
            });
        },

        /**
         * Closes an operation over an item and rereads the list when a check against the
         * server has come due: the item has seen a refusal and no other write over it is
         * still in flight.
         *
         * That check is not there "just in case": a refusal of a fresher write leaves the
         * success of an earlier one unapplied, because it counts as stale by the order of
         * the starts while who won on the server is unknown. Waiting for silence is a
         * must: a GET fired straight out of the `catch` would overtake a PATCH still
         * under way and read the state from before it.
         *
         * @param id - Id of the media item.
         * @param failed - The operation ended in a refusal.
         */
        finishItemOperation(id: number, failed: boolean): void {
            if (useMediaWriteOrderStore().endItemOperation(id, failed)) {
                this.reloadItemsDetached();
            }
        },

        /**
         * Applies to a list item the fields the finished operation owns. The item is
         * looked up by `id` anew: an index taken before the request could have shifted (a
         * neighbor was deleted, the list was reloaded), and a splice by it would replace
         * somebody else's item. Replacing the whole item with the answer does not do
         * either — the answers of two parallel PATCHes carry one fresh field each, and
         * the later one would roll the edit of the earlier one back.
         *
         * A successful answer for an item gone from the list rereads it: a folder deleted
         * with its files took out a file the server had moved elsewhere first.
         *
         * @param id - Id of the media item.
         * @param patch - The fields of the operation, out of the server's answer.
         */
        applyItemPatch(id: number, patch: Partial<IMediaItem>): void {
            const targetIndex = this.items.findIndex((item) => item.id === id);

            if (targetIndex === -1) {
                this.reloadItemsDetached();
                return;
            }

            this.invalidatePendingItemsLoad();
            this.items.splice(targetIndex, 1, { ...this.items[targetIndex], ...patch });
        },

        /**
         * Uploads a file into the media library in a single request: the server puts the
         * file into the publish storage and registers its metadata in the database
         * (POST /api/bricks/media/upload). The fate of the file on a refusal is the
         * server's to decide: it deletes the file only when the record is guaranteed not
         * to have been created, and repeats the registration otherwise. The error is
         * passed on to the caller.
         *
         * @param file - The file to upload.
         * @param category - The category to assign; without it the file is uploaded with
         *   no category.
         * @returns A promise of the stored media item.
         */
        async uploadFile(
            file: File,
            category?: string | null,
            optimization?: IBricksMediaOptimization
        ): Promise<IMediaItem> {
            const { apiFetcher } = useApiClient();
            this.uploadingCount += 1;

            try {
                const resolvedCategory =
                    category && category !== ALL_MEDIA_CATEGORIES_FILTER ? category : null;

                const formData = new FormData();

                // The fields go BEFORE the file: the server reads the form as a stream,
                // so a category ahead of the bytes is checked before the upload is paid
                // for, while one behind them costs an upload and a deletion. The field
                // is not sent at all when there is no category — an empty string in a
                // multipart would reach the validator as an invalid slug
                if (resolvedCategory) {
                    formData.append('category', resolvedCategory);
                }

                // The parameters travel only once picked: with no such fields the server
                // takes the defaults of the config, and sending a client copy is pointless
                if (optimization) {
                    formData.append('format', optimization.format);
                    formData.append('quality', String(optimization.quality));
                    formData.append('maxWidth', String(optimization.maxWidth));
                }

                formData.append('file', file);

                const response = await apiFetcher<IMediaItem>('/api/bricks/media/upload', {
                    method: 'POST',
                    body: formData,
                    // Videos run to 100 MB by default, and the common write ceiling would break
                    // a slow connection in the middle of a perfectly good upload
                    timeout: BRICKS_MEDIA_UPLOAD_TIMEOUT_MS,
                });

                const mediaItem = normalizeMediaItem(response);

                this.invalidatePendingItemsLoad();
                // A read served after the insert may have the file, and its copy is no older
                if (!this.items.some((item) => item.id === mediaItem.id)) {
                    this.items.unshift(mediaItem);
                }

                return mediaItem;
            } catch (error: unknown) {
                console.error('[Media Store] Upload failed:', error);

                // No id to wait over in `endItemOperation`: a timeout rereads at once. Any other
                // refusal reads as no file; a record the server wrote anyway shows on next read
                if (isRequestTimeoutError(error)) {
                    this.reloadItemsDetached();
                }

                throw toMediaRequestError(error, 'POST', t, t('bricks.media.uploadFailed'));
            } finally {
                this.uploadingCount -= 1;
            }
        },

        /**
         * Moves a media file to the trash (DELETE /api/bricks/media/:id): its record and
         * its object stay on the server, the file leaves the list. The error is passed on
         * to the caller — the item stays in the list and the operation is safe to repeat.
         *
         * @param id - Id of the media file being deleted.
         */
        async removeItem(id: number): Promise<void> {
            const { apiFetcher } = useApiClient();
            const writeOrder = useMediaWriteOrderStore();
            writeOrder.beginItemOperation(id);

            try {
                await apiFetcher(`/api/bricks/media/${encodeURIComponent(id)}/`, {
                    method: 'DELETE',
                });
            } catch (error: unknown) {
                console.error('[Media Store] Failed to delete item:', error);
                this.finishItemOperation(id, true);

                throw toMediaRequestError(error, 'DELETE', t, t('bricks.media.deleteFailed'));
            }

            this.invalidatePendingItemsLoad();
            this.items = this.items.filter((item) => item.id !== id);
            writeOrder.forgetItem(id);
            this.finishItemOperation(id, false);
        },

        /**
         * Updates the category of one particular media file. The error is passed on
         * to the caller: without that a change of category would look applied although
         * the server had turned it down.
         *
         * @param id - Id of the media item.
         * @param category - The new category; null takes it off the file.
         */
        async updateItemCategory(id: number, category: string | null): Promise<void> {
            const { apiFetcher } = useApiClient();

            if (!this.items.some((item) => item.id === id)) {
                return;
            }

            const writeOrder = useMediaWriteOrderStore();
            const writeId = writeOrder.startItemWrite(id, 'category');
            // The generation of the category BEING ASSIGNED: a deletion of any other
            // one does not contradict this PATCH
            const categoryGeneration = writeOrder.readCategoryGeneration(category);
            let response: IMediaItem;

            writeOrder.beginItemOperation(id);

            try {
                response = await apiFetcher<IMediaItem>(
                    `/api/bricks/media/${encodeURIComponent(id)}/`,
                    { method: 'PATCH', body: { category } satisfies IMediaUpdateCategoryRequest }
                );
            } catch (error: unknown) {
                console.error('[Media Store] Failed to update category:', error);
                this.finishItemOperation(id, true);

                throw toMediaRequestError(
                    error,
                    'PATCH',
                    t,
                    t('bricks.media.updateCategoryFailed')
                );
            }

            // A refusal is always reported to the caller, but only an answer that
            // still holds is APPLIED: the request succeeded, it is its value that went
            // stale
            const isCurrent =
                writeOrder.isCurrentItemWrite(id, 'category', writeId) &&
                categoryGeneration === writeOrder.readCategoryGeneration(category);

            if (isCurrent) {
                this.applyItemPatch(id, { category: normalizeMediaItem(response).category });
            }

            this.finishItemOperation(id, false);
        },

        /**
         * Updates the filename and/or the alt of one media file. The error is passed on
         * to the caller: without that a rename would look applied although the server had
         * turned it down.
         *
         * @param id - Id of the media item.
         * @param meta - The fields being updated (filename, alt).
         */
        async updateItemMeta(id: number, meta: IMediaUpdateMetaRequest): Promise<void> {
            const { apiFetcher } = useApiClient();

            if (!this.items.some((item) => item.id === id)) {
                return;
            }

            // A number is taken for every field being sent: the PATCHes of filename
            // and of alt are independent, and a stale answer of one must not take the
            // edit of the other down — nor the other way round
            const writeOrder = useMediaWriteOrderStore();
            const filenameWriteId =
                meta.filename === undefined ? null : writeOrder.startItemWrite(id, 'filename');
            const altWriteId = meta.alt === undefined ? null : writeOrder.startItemWrite(id, 'alt');
            let response: IMediaItem;

            writeOrder.beginItemOperation(id);

            try {
                response = await apiFetcher<IMediaItem>(
                    `/api/bricks/media/${encodeURIComponent(id)}/`,
                    { method: 'PATCH', body: meta }
                );
            } catch (error: unknown) {
                console.error('[Media Store] Failed to update meta:', error);
                this.finishItemOperation(id, true);

                throw toMediaRequestError(error, 'PATCH', t, t('bricks.media.updateMetaFailed'));
            }

            const updatedItem = normalizeMediaItem(response);
            const patch: Partial<IMediaItem> = {};

            if (
                filenameWriteId !== null &&
                writeOrder.isCurrentItemWrite(id, 'filename', filenameWriteId)
            ) {
                patch.filename = updatedItem.filename;
            }

            if (altWriteId !== null && writeOrder.isCurrentItemWrite(id, 'alt', altWriteId)) {
                patch.alt = updatedItem.alt;
            }

            // A stale answer applies nothing: the request succeeded, but both of its
            // edits have been overtyped by fresher ones already
            if (Object.keys(patch).length > 0) {
                this.applyItemPatch(id, patch);
            }

            this.finishItemOperation(id, false);
        },

        /**
         * Mirrors what the server did to the files of a deleted category: took the
         * category off them (`root`) or moved them to the trash (`trash`).
         *
         * Lives here rather than in the category store: the list of files belongs to this
         * store, and editing it from the outside would go around the invalidation of the
         * GET in flight — the very thing that keeps the files of a deleted category from
         * dropping out of every filter until a reload.
         *
         * @param slug - The deleted category.
         * @param files - What became of its files.
         */
        clearCategoryLocally(slug: string, files: TMediaCategoryFilesMode): void {
            this.invalidatePendingItemsLoad();
            // In-flight assignments of THIS category are invalidated: their answer
            // carries a slug that is gone and would bring the deleted category back
            // into the item — exactly what this taking-off guards against. Assignments
            // of other categories do not contradict the deletion and stay in force
            useMediaWriteOrderStore().invalidateCategory(slug);
            this.items =
                files === 'trash'
                    ? this.items.filter((item) => item.category !== slug)
                    : this.items.map((item) =>
                          item.category === slug ? { ...item, category: null } : item
                      );
        },
    },
});
