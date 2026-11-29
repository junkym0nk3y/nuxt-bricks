import { defineEventHandler } from 'h3';
import { useBricksStorageAdapter } from '../../../modules/persistence/server/registry';
import {
    readNormalizedBody,
    toPageHttpError,
} from '../../../modules/persistence/server/utils/handlerHelpers';
import { validateCreatePagePayload } from '../../../modules/persistence/server/utils/payloadValidation';
import { getConfiguredPageAddressContext } from '../../../modules/persistence/server/utils/pageAddressContext';
import { resolvePageAccessViewer } from '../../../modules/persistence/server/utils/pageAccessGuard';

/**
 * POST /api/bricks — creates a new page and returns it in full.
 * Address uniqueness is enforced by a database constraint: a race of simultaneous
 * creates is caught as BricksPageAddressConflictError → 409 (no pre-check SELECT
 * is needed).
 *
 * The author of the page is the account of the session, never a field of the body: a
 * create, a duplicate and a save as a copy all come here, and each makes the page of the
 * one who pressed. Without accounts (the basic mode) the page has no author.
 */
export default defineEventHandler(async (event) => {
    try {
        const body = validateCreatePagePayload(
            await readNormalizedBody<Record<string, unknown>>(event),
            getConfiguredPageAddressContext()
        );

        return await useBricksStorageAdapter().createPage(
            body,
            resolvePageAccessViewer(event).userId
        );
    } catch (error: unknown) {
        toPageHttpError(error, 'Failed to publish page');
    }
});
