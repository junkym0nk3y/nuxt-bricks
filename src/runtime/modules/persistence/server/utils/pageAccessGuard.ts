/**
 * The server side of the access of a page: who asks, whether they may write the page or
 * change its access, and the answers the handlers give when they may not.
 *
 * The rule itself is `common/utils/pageAccess.ts`, shared with the client: the interface
 * draws the lock from the same answer the guard gives, so it never promises a save the
 * server then refuses. The check is made on every write rather than once at the opening
 * of the builder — the author can take an editor off the list while the page is open.
 */
import { createError, type H3Event } from 'h3';
import { BRICKS_BASIC_MODE_ROLE } from '../../../common/constants/auth';
import { BRICKS_API_ERROR_CODES } from '../../../common/constants/apiErrors';
import {
    canChangePageAuthor,
    canDeletePage,
    canEditPage,
    canManagePageAccess,
} from '../../../common/utils/pageAccess';
import { BricksPageAccessRejectedError } from './storageErrors';
import { toHttpError } from './handlerHelpers';
import type { IStorageAdapter } from '../../types/adapters';
import type {
    IPageAccess,
    IPageAccessFields,
    IPageAccessUpdatePayload,
    IPageAccessViewer,
} from '../../../common/types/pageAccess';

/**
 * Who asks. The database mode puts the account of the session into the context; without
 * it there are no accounts at all (the basic mode), and the one identity of the
 * installation has full editorial rights — the same role the middleware gives it.
 *
 * @param event - The request event.
 * @returns The account and its role; userId null — no accounts.
 */
export function resolvePageAccessViewer(event: H3Event): IPageAccessViewer {
    const user = event.context.bricksUser;

    return user
        ? { userId: user.id, role: user.role }
        : { userId: null, role: BRICKS_BASIC_MODE_ROLE };
}

/**
 * The access fields the rule reads, out of the access of a page.
 *
 * @param access - The access as the adapter returned it.
 * @returns The author, the closing and the ids of the listed editors.
 */
function toRuleFields(
    access: IPageAccess
): Pick<IPageAccessFields, 'authorId' | 'accessRestricted' | 'editorIds'> {
    return {
        authorId: access.author?.id ?? null,
        accessRestricted: access.accessRestricted,
        editorIds: access.editors.map((editor) => editor.id),
    };
}

/**
 * The refusal of a page that the role covers but the page does not.
 *
 * @param message - The developer message of the response.
 */
function throwPageAccessDenied(message: string): never {
    throw createError({
        statusCode: 403,
        statusMessage: message,
        data: { code: BRICKS_API_ERROR_CODES.pageAccessDenied },
    });
}

/**
 * Refuses a write of a page the person may not edit: a closed page of which they are
 * neither the author nor a listed editor. A missing page passes — the write answers 404
 * for it by itself.
 *
 * @param event - The request event.
 * @param storage - The storage adapter.
 * @param pageId - The page being written.
 */
export async function assertCanEditPage(
    event: H3Event,
    storage: IStorageAdapter,
    pageId: number
): Promise<void> {
    const access = await storage.getPageAccess(pageId);

    if (access && !canEditPage(resolvePageAccessViewer(event), toRuleFields(access))) {
        throwPageAccessDenied('Page access is closed to this account');
    }
}

/**
 * Refuses the deletion of a page the person may not delete: an editor deletes only the
 * pages they are the author of. A missing page passes — the deletion answers 404 for it by
 * itself.
 *
 * @param event - The request event.
 * @param storage - The storage adapter.
 * @param pageId - The page being deleted.
 */
export async function assertCanDeletePage(
    event: H3Event,
    storage: IStorageAdapter,
    pageId: number
): Promise<void> {
    const access = await storage.getPageAccess(pageId);

    if (access && !canDeletePage(resolvePageAccessViewer(event), toRuleFields(access))) {
        throwPageAccessDenied('Only the author or an admin deletes a page');
    }
}

/**
 * Refuses a change of the access the person may not make. The list and the closing are the
 * author's or an admin's; naming the author is an admin's. Without accounts (the basic mode)
 * there is nobody to let in, and nothing changes.
 *
 * @param viewer - Who asks.
 * @param access - The access of the page as it is now.
 * @param payload - The change.
 */
export function assertMayChangePageAccess(
    viewer: IPageAccessViewer,
    access: IPageAccess,
    payload: IPageAccessUpdatePayload
): void {
    if (viewer.userId === null) {
        throwPageAccessDenied('Page access needs accounts (the database auth mode)');
    }

    const touchesList =
        payload.addEditorIds !== undefined ||
        payload.removeEditorIds !== undefined ||
        payload.accessRestricted !== undefined;

    if (touchesList && !canManagePageAccess(viewer, toRuleFields(access))) {
        throwPageAccessDenied('Only the author or an admin manages the access of a page');
    }

    if (payload.authorId !== undefined && !canChangePageAuthor(viewer)) {
        throwPageAccessDenied('Only an admin names the author of a page');
    }
}

/**
 * Maps a refused change of the access onto a 400; everything else goes through
 * toHttpError. A 400 rather than a 409: the request itself asked for what the rules of
 * the access never allow — an account that is not an editor, a closed page with no author.
 *
 * @param error - The caught error.
 * @param fallbackMessage - The message for the 500 response.
 */
export function toPageAccessHttpError(error: unknown, fallbackMessage: string): never {
    if (error instanceof BricksPageAccessRejectedError) {
        throw createError({ statusCode: 400, statusMessage: error.message });
    }

    toHttpError(error, fallbackMessage);
}
