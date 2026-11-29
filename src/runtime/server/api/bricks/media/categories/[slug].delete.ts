import { createError, defineEventHandler, getQuery, getRouterParam } from 'h3';
import { useBricksStorageAdapter } from '../../../../../modules/persistence/server/registry';
import { toHttpError } from '../../../../../modules/persistence/server/utils/handlerHelpers';
import {
    validateMediaCategory,
    validateMediaCategoryFilesMode,
} from '../../../../../modules/persistence/server/utils/mediaPayloadValidation';
import { resolveMediaTrashActorName } from '../../../../../modules/persistence/server/utils/mediaTrashActor';

/**
 * DELETE /api/bricks/media/categories/:slug?files=root|trash — deletes a folder together
 * with what becomes of its files.
 *
 * `root` (the default) leaves the files in the library with no folder, visible under the
 * "All" filter; `trash` moves them to the trash, where they keep the folder's label and
 * from where they come back to the root. There are no undeletable categories: the whole
 * set is created by the user, and no receiving category exists for the files. The
 * response reports how many files went each way.
 */
export default defineEventHandler(async (event) => {
    try {
        const slug = validateMediaCategory(getRouterParam(event, 'slug'));
        const files = validateMediaCategoryFilesMode(getQuery(event).files);

        const result = await useBricksStorageAdapter().deleteMediaCategory(slug, {
            files,
            deletedByName: resolveMediaTrashActorName(event),
        });

        if (!result) {
            throw createError({
                statusCode: 404,
                statusMessage: 'Media category not found',
            });
        }

        return { success: true, ...result };
    } catch (error: unknown) {
        toHttpError(error, 'Failed to delete media category');
    }
});
