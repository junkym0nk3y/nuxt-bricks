import { createError, defineEventHandler } from 'h3';
import { useBricksStorageAdapter } from '../../../../../modules/persistence/server/registry';
import {
    requireNumericId,
    toHttpError,
} from '../../../../../modules/persistence/server/utils/handlerHelpers';

/**
 * POST /api/bricks/media/:id/restore — takes a file out of the trash.
 *
 * The file comes back to the folder it was deleted from, or to the root when that folder
 * is gone. An editor's action, as the deletion is: the trash is a safety net of shared
 * work, not an administrator's tool. Answers the restored record; 404 — the file is not in
 * the trash (restored already, purged, or never deleted).
 */
export default defineEventHandler(async (event) => {
    const id = requireNumericId(event);

    try {
        const restored = await useBricksStorageAdapter().restoreMedia(id);

        if (!restored) {
            throw createError({
                statusCode: 404,
                statusMessage: 'Media item is not in trash',
            });
        }

        return restored;
    } catch (error: unknown) {
        toHttpError(error, 'Failed to restore media item');
    }
});
