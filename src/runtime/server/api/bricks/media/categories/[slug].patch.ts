import { createError, defineEventHandler, getRouterParam } from 'h3';
import { useBricksStorageAdapter } from '../../../../../modules/persistence/server/registry';
import {
    readNormalizedBody,
    toHttpError,
} from '../../../../../modules/persistence/server/utils/handlerHelpers';
import {
    validateMediaCategory,
    validateUpdateMediaCategoryPayload,
} from '../../../../../modules/persistence/server/utils/mediaPayloadValidation';

/**
 * PATCH /api/bricks/media/categories/:slug — renames a folder, changes its description, or
 * both.
 *
 * The label changes and the slug stays: the files and the filter refer to the slug, so
 * a rename moves no file. An editor's action, as creating and deleting a folder are. A
 * label matching another folder is caught by the UI, the way it is on creation: the
 * server keeps no uniqueness of labels to check it against.
 */
export default defineEventHandler(async (event) => {
    try {
        const slug = validateMediaCategory(getRouterParam(event, 'slug'));
        const payload = validateUpdateMediaCategoryPayload(
            await readNormalizedBody<Record<string, unknown>>(event)
        );

        const category = await useBricksStorageAdapter().updateMediaCategory(slug, payload);

        if (!category) {
            throw createError({
                statusCode: 404,
                statusMessage: 'Media category not found',
            });
        }

        return category;
    } catch (error: unknown) {
        toHttpError(error, 'Failed to update media category');
    }
});
