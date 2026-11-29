import { createError, defineEventHandler } from 'h3';
import {
    useBricksPublishAdapter,
    useBricksStorageAdapter,
} from '../../../modules/persistence/server/registry';
import { assertCanDeletePage } from '../../../modules/persistence/server/utils/pageAccessGuard';
import { prunePageThumbnails } from '../../../modules/persistence/server/utils/pageThumbnails';
import {
    requireNumericId,
    toHttpError,
} from '../../../modules/persistence/server/utils/handlerHelpers';

/**
 * DELETE /api/bricks/:id — deletes a page by id (its versions go by the database
 * cascade) and cleans up the thumbnail files in the publication storage on a
 * best-effort basis.
 *
 * The cleanup runs over the prefixes of the page with an empty list of needed
 * URLs: a page has as many frames as it has versions, and a single URL taken from
 * its row would leave the rest orphaned. The protection of recent uploads is
 * lifted here — a deleted page will get no further cleanup pass, and a deferred
 * file would stay in the storage forever.
 *
 * The `thumbnailUrl` of the row is deliberately not deleted on its own: the field is
 * writable through PATCH, so it may name any object of the bucket — another page's
 * frame, a template preview, an avatar. Deleting it would let an editor who deletes
 * their own page delete whatever they wrote there. The frames the builder writes
 * always lie under the page's own prefixes, and the prefix cleanup takes them.
 *
 * An editor deletes only the pages they are the author of, an admin any (403
 * `PAGE_ACCESS_DENIED` otherwise): the role lets an editor through the access matrix, and
 * the page narrows it here.
 */
export default defineEventHandler(async (event) => {
    const id = requireNumericId(event);

    try {
        const storage = useBricksStorageAdapter();

        await assertCanDeletePage(event, storage, id);

        if (!(await storage.deletePage(id))) {
            throw createError({
                statusCode: 404,
                statusMessage: 'Page not found',
            });
        }

        const publish = useBricksPublishAdapter();
        await prunePageThumbnails(publish, id, [], { includeRecentUploads: true });

        return { success: true };
    } catch (error: unknown) {
        toHttpError(error, 'Failed to delete page');
    }
});
