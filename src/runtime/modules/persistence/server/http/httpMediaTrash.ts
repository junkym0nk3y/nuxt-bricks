/**
 * The trash of the HTTP adapter's media part. Spread into the media methods
 * (`createHttpMediaMethods`); the endpoints are described in
 * docs/external-backend-contract.md, the rationale of the methods in
 * `IStorageMediaTrashMethods`.
 */
import type { IBackendHttpClient } from './httpClient';
import {
    isNotFoundError,
    normalizeRow,
    normalizeRows,
    unwrapItemsList,
} from './httpAdapterHelpers';
import type { IStorageMediaTrashMethods, TRemoveMediaFiles } from '../../types/mediaTrashAdapters';
import type { IMediaItem, IMediaTrashItem } from '../../../common/types/media';

/**
 * Creates the trash methods of the HTTP adapter.
 *
 * @param client - The external backend's HTTP client.
 * @returns The trash methods of the storage contract.
 */
export function createHttpMediaTrashMethods(client: IBackendHttpClient): IStorageMediaTrashMethods {
    /**
     * The external backend's trash — the shared primitive of the listing and of the
     * purge, which has no point lookup of a trashed record to go by.
     */
    async function fetchTrashList(): Promise<IMediaTrashItem[]> {
        const raw = await client.request('GET', 'media/trash');

        return normalizeRows<IMediaTrashItem>(
            unwrapItemsList(raw, 'GET media/trash'),
            'GET media/trash'
        );
    }

    return {
        /**
         * Moves a record to the trash (`DELETE {base}/media/:id` with
         * `{ deletedByName }`); a 404 → false. The backend takes the label of the folder
         * itself: it is the one that knows the record's category at that moment.
         */
        async trashMedia(id: number, deletedByName: string | null): Promise<boolean> {
            try {
                await client.request('DELETE', `media/${id}`, { deletedByName });

                return true;
            } catch (error: unknown) {
                if (isNotFoundError(error)) {
                    return false;
                }

                throw error;
            }
        },

        /**
         * The trashed records (`GET {base}/media/trash`): a flat array or an `{ items }`
         * envelope, the latest deletion first.
         */
        async listTrashedMedia(): Promise<IMediaTrashItem[]> {
            return fetchTrashList();
        },

        /**
         * Takes a record out of the trash (`POST {base}/media/:id/restore`); a 404 →
         * null.
         */
        async restoreMedia(id: number): Promise<IMediaItem | null> {
            try {
                const raw = await client.request('POST', `media/${id}/restore`);

                return normalizeRow<IMediaItem>(raw, `POST media/${id}/restore`);
            } catch (error: unknown) {
                if (isNotFoundError(error)) {
                    return null;
                }

                throw error;
            }
        },

        /**
         * Deletes a trashed record for good: the objects through `removeFiles`, then the
         * record (`DELETE {base}/media/trash/:id`).
         *
         * No lock spans the two systems, so a restore that lands between the halves
         * brings back a record whose object is gone; the backend then answers 404, and the
         * purge is reported done — the objects are deleted by then, and the warning names
         * the record to look at. The order still holds the other way: a refusal of
         * storage keeps the record in the trash.
         */
        async purgeTrashedMedia(id: number, removeFiles: TRemoveMediaFiles): Promise<boolean> {
            const item = (await fetchTrashList()).find((candidate) => candidate.id === id);

            if (!item) {
                return false;
            }

            await removeFiles(item);

            try {
                await client.request('DELETE', `media/trash/${id}`);
            } catch (error: unknown) {
                if (!isNotFoundError(error)) {
                    throw error;
                }

                console.warn(
                    '[Bricks Backend] A purged media record left the trash before its deletion:',
                    id
                );
            }

            return true;
        },
    };
}
