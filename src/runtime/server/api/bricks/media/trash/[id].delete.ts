import { createError, defineEventHandler } from 'h3';
import {
    useBricksPublishAdapter,
    useBricksStorageAdapter,
} from '../../../../../modules/persistence/server/registry';
import {
    requireNumericId,
    toHttpError,
} from '../../../../../modules/persistence/server/utils/handlerHelpers';
import { purgeTrashedMediaWithFiles } from '../../../../../modules/persistence/server/utils/mediaOrchestration';

/**
 * DELETE /api/bricks/media/trash/:id — deletes one file of the trash for good: its object
 * from storage first, its record after (a refusal of storage is a 502, and the file stays
 * in the trash). Administrator only (`rolePolicy`); 404 — the file is not in the trash.
 */
export default defineEventHandler(async (event) => {
    const id = requireNumericId(event);

    try {
        const purged = await purgeTrashedMediaWithFiles(
            { storage: useBricksStorageAdapter(), publish: useBricksPublishAdapter() },
            id
        );

        if (!purged) {
            throw createError({
                statusCode: 404,
                statusMessage: 'Media item is not in trash',
            });
        }

        return { success: true };
    } catch (error: unknown) {
        toHttpError(error, 'Failed to purge media item');
    }
});
