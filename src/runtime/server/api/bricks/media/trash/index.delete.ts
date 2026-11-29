import { defineEventHandler } from 'h3';
import {
    useBricksPublishAdapter,
    useBricksStorageAdapter,
} from '../../../../../modules/persistence/server/registry';
import { toHttpError } from '../../../../../modules/persistence/server/utils/handlerHelpers';
import { emptyMediaTrash } from '../../../../../modules/persistence/server/utils/mediaOrchestration';

/**
 * DELETE /api/bricks/media/trash — empties the trash: every file in it is deleted for good,
 * its object from storage and its record from the database.
 *
 * Administrator only (`rolePolicy`): it is the one action of the media library that
 * cannot be undone. A file storage refuses to delete stays in the trash and is counted in
 * `failedCount`; the answer is still a 200 — the rest of the trash is gone, and a retry
 * deals with what is left.
 */
export default defineEventHandler(async () => {
    try {
        const result = await emptyMediaTrash({
            storage: useBricksStorageAdapter(),
            publish: useBricksPublishAdapter(),
        });

        return { success: true, ...result };
    } catch (error: unknown) {
        toHttpError(error, 'Failed to empty media trash');
    }
});
