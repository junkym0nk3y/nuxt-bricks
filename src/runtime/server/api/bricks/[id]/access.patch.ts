import { createError, defineEventHandler } from 'h3';
import { useBricksStorageAdapter } from '../../../../modules/persistence/server/registry';
import {
    readNormalizedBody,
    requireNumericId,
} from '../../../../modules/persistence/server/utils/handlerHelpers';
import {
    assertMayChangePageAccess,
    resolvePageAccessViewer,
    toPageAccessHttpError,
} from '../../../../modules/persistence/server/utils/pageAccessGuard';
import { validatePageAccessUpdatePayload } from '../../../../modules/persistence/server/utils/pageAccessValidation';

/**
 * PATCH /api/bricks/:id/access — changes who edits the page and returns the access as it
 * now is.
 *
 * The list and the closing are the author's or an admin's, naming the author is an
 * admin's; the rest is refused with a 403 `PAGE_ACCESS_DENIED`. What the rules of the
 * access never allow — letting in an account that is not an active editor, naming an author
 * who is neither an active editor nor an active admin, closing a page with no author — is a
 * 400 from the adapter, nothing applied.
 *
 * The permission is read off the access as it is before the change: a payload that names
 * a new author and changes the list at once is judged by the author the page had, not by
 * the one it asks for.
 */
export default defineEventHandler(async (event) => {
    const id = requireNumericId(event);

    try {
        const payload = validatePageAccessUpdatePayload(
            await readNormalizedBody<Record<string, unknown>>(event)
        );
        const storage = useBricksStorageAdapter();
        const current = await storage.getPageAccess(id);

        if (!current) {
            throw createError({ statusCode: 404, statusMessage: 'Page not found' });
        }

        assertMayChangePageAccess(resolvePageAccessViewer(event), current, payload);

        const access = await storage.updatePageAccess(id, payload);

        if (!access) {
            throw createError({ statusCode: 404, statusMessage: 'Page not found' });
        }

        return access;
    } catch (error: unknown) {
        toPageAccessHttpError(error, 'Failed to update page access');
    }
});
