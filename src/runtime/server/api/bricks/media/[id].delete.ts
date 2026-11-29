import { createError, defineEventHandler } from 'h3';
import { useBricksStorageAdapter } from '../../../../modules/persistence/server/registry';
import {
    requireNumericId,
    toHttpError,
} from '../../../../modules/persistence/server/utils/handlerHelpers';
import { resolveMediaTrashActorName } from '../../../../modules/persistence/server/utils/mediaTrashActor';

/**
 * DELETE /api/bricks/media/:id — moves a file to the trash.
 *
 * The file leaves the library, while its record and its object in storage stay: pages
 * that use it keep showing it, and it comes back with POST /media/:id/restore. Deleting
 * for good is a separate action of an administrator (DELETE /media/trash/:id). A file
 * already in the trash answers 404, as one that never existed.
 */
export default defineEventHandler(async (event) => {
    const id = requireNumericId(event);

    try {
        const trashed = await useBricksStorageAdapter().trashMedia(
            id,
            resolveMediaTrashActorName(event)
        );

        if (!trashed) {
            throw createError({
                statusCode: 404,
                statusMessage: 'Media item not found',
            });
        }

        return { success: true };
    } catch (error: unknown) {
        toHttpError(error, 'Failed to move media item to trash');
    }
});
