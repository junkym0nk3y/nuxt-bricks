import { createError, defineEventHandler } from 'h3';
import { useBricksStorageAdapter } from '../../../../modules/persistence/server/registry';
import {
    requireNumericId,
    toHttpError,
} from '../../../../modules/persistence/server/utils/handlerHelpers';

/**
 * GET /api/bricks/:id/access — who edits the page: its author, whether its access is
 * closed and its listed editors.
 *
 * Open to every role: the builder shows a viewer and a refused editor the same list,
 * "who can edit", so that they know whom to ask.
 */
export default defineEventHandler(async (event) => {
    const id = requireNumericId(event);

    try {
        const access = await useBricksStorageAdapter().getPageAccess(id);

        if (!access) {
            throw createError({ statusCode: 404, statusMessage: 'Page not found' });
        }

        return access;
    } catch (error: unknown) {
        toHttpError(error, 'Failed to read page access');
    }
});
