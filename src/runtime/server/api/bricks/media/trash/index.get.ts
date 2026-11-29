import { defineEventHandler } from 'h3';
import { useBricksStorageAdapter } from '../../../../../modules/persistence/server/registry';
import { toHttpError } from '../../../../../modules/persistence/server/utils/handlerHelpers';

/**
 * GET /api/bricks/media/trash — the files in the trash, the latest deletion first.
 *
 * A read like the library list itself: the trash holds nothing the library did not show
 * before the deletion. The interface keeps it from a viewer, who can act on none of it.
 */
export default defineEventHandler(async () => {
    try {
        return { success: true, items: await useBricksStorageAdapter().listTrashedMedia() };
    } catch (error: unknown) {
        toHttpError(error, 'Failed to load media trash');
    }
});
