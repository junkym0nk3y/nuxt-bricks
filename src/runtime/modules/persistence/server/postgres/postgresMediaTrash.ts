/**
 * The trash of the Postgres adapter's media part: moving a `bricks_media` record to the
 * trash, listing, restoring and deleting it for good. Spread into the media methods
 * (`createPostgresMediaMethods`); the split is for the line ceiling of the file, the
 * rationale of the methods is in `IStorageMediaTrashMethods`.
 *
 * A trashed record is a row with `deleted_at` set. Every reading of the library filters
 * on it, apart from the lookup by URL: the object stays in storage, and the media proxy
 * keeps serving the pages that use it until the trash is emptied.
 */
import { query, queryOne, withTransaction } from './client';
import { MEDIA_SELECT_FIELDS, MEDIA_TRASH_SELECT_FIELDS } from './queryBuilders';
import type { IStorageMediaTrashMethods, TRemoveMediaFiles } from '../../types/mediaTrashAdapters';
import type { IMediaItem, IMediaTrashItem } from '../../../common/types/media';

/**
 * Creates the trash methods of the Postgres adapter.
 *
 * @returns The trash methods of the storage contract.
 */
export function createPostgresMediaTrashMethods(): IStorageMediaTrashMethods {
    return {
        /**
         * Moves a live record to the trash. The label of its folder is copied in the same
         * statement: the trash shows it after the folder is gone too.
         */
        async trashMedia(id: number, deletedByName: string | null): Promise<boolean> {
            const rows = await query<{ id: number }>(
                `UPDATE bricks_media m
            SET deleted_at = NOW(),
                deleted_by_name = $2,
                trashed_category_label = (
                    SELECT c.label FROM bricks_media_categories c WHERE c.slug = m.category
                )
            WHERE m.id = $1 AND m.deleted_at IS NULL
            RETURNING m.id`,
                [id, deletedByName]
            );

            return rows.length > 0;
        },

        /**
         * Returns the trashed records, the latest deletion first.
         */
        async listTrashedMedia(): Promise<IMediaTrashItem[]> {
            return query<IMediaTrashItem>(
                `SELECT ${MEDIA_TRASH_SELECT_FIELDS} FROM bricks_media
            WHERE deleted_at IS NOT NULL
            ORDER BY deleted_at DESC, id DESC`
            );
        },

        /**
         * Takes a record out of the trash. `category` was never touched by the trash: a
         * folder still there takes the file back, and a deleted one has already set it to
         * NULL through the foreign key — the file comes back to the root.
         */
        async restoreMedia(id: number): Promise<IMediaItem | null> {
            return queryOne<IMediaItem>(
                `UPDATE bricks_media
            SET deleted_at = NULL, deleted_by_name = NULL, trashed_category_label = NULL
            WHERE id = $1 AND deleted_at IS NOT NULL
            RETURNING ${MEDIA_SELECT_FIELDS}`,
                [id]
            );
        },

        /**
         * Deletes a trashed record for good under a lock on its row: a restore arriving
         * while the objects are being deleted waits for the end and then finds no row,
         * instead of bringing back a record whose object is gone. The lock is held through
         * the calls to storage — one row, for as long as deleting its objects takes.
         */
        async purgeTrashedMedia(id: number, removeFiles: TRemoveMediaFiles): Promise<boolean> {
            return withTransaction(async (txQuery) => {
                const [item] = await txQuery<IMediaTrashItem>(
                    `SELECT ${MEDIA_TRASH_SELECT_FIELDS} FROM bricks_media
                WHERE id = $1 AND deleted_at IS NOT NULL
                FOR UPDATE`,
                    [id]
                );

                if (!item) {
                    return false;
                }

                await removeFiles(item);
                await txQuery('DELETE FROM bricks_media WHERE id = $1', [id]);

                return true;
            });
        },
    };
}
