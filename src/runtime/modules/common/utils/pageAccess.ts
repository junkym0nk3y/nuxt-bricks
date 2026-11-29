/**
 * Who may do what with a page. One answer for the server, which refuses a write, and
 * for the client, which draws the lock and the strip of the builder — two copies of the
 * rule would let the interface promise a save the server then refuses.
 *
 * The role stays the ceiling: a viewer edits nothing, an admin edits everything. The
 * page narrows the editor only, and only once its access is closed.
 */

// Types
import type { IPageAccess, IPageAccessFields, IPageAccessViewer } from '../types/pageAccess';

// Constants
import { BRICKS_ROLE_RANK } from '../constants/auth';

/**
 * The access fields of a page with the defaults filled in. A row from an external backend
 * that knows nothing of authors carries none of them, and it reads as a page with no
 * author and an open access — the same as a page created before there were authors.
 *
 * @param page - A page row, possibly without the access fields.
 * @returns The full access fields.
 */
export function readPageAccessFields(page: Partial<IPageAccessFields>): IPageAccessFields {
    return {
        authorId: page.authorId ?? null,
        authorName: page.authorName ?? null,
        accessRestricted: page.accessRestricted ?? false,
        editorIds: page.editorIds ?? [],
    };
}

/**
 * The access fields of a page out of its full access, the way the row of the list carries
 * them: the people come down to their ids, the author to the name shown for them.
 *
 * @param access - The full access of a page.
 * @returns The access fields.
 */
export function toPageAccessFields(access: IPageAccess): IPageAccessFields {
    return {
        authorId: access.author?.id ?? null,
        authorName: access.author ? access.author.displayName || access.author.username : null,
        accessRestricted: access.accessRestricted,
        editorIds: access.editors.map((editor) => editor.id),
    };
}

/**
 * Whether two sets of access fields grant the same: the author, the closing and the list,
 * whatever the order of the list.
 *
 * @param left - One set of the fields.
 * @param right - The other.
 * @returns Whether they match.
 */
export function isSamePageAccess(left: IPageAccessFields, right: IPageAccessFields): boolean {
    const listKey = (ids: number[]): string => [...ids].sort((a, b) => a - b).join(',');

    return (
        left.authorId === right.authorId &&
        left.accessRestricted === right.accessRestricted &&
        listKey(left.editorIds) === listKey(right.editorIds)
    );
}

/**
 * Whether the person is the author of the page. With no accounts (the basic mode) there
 * is no author to be.
 *
 * @param viewer - Who asks.
 * @param page - The access fields of the page.
 * @returns Whether they are.
 */
function isPageAuthor(
    viewer: IPageAccessViewer,
    page: Pick<IPageAccessFields, 'authorId'>
): boolean {
    return viewer.userId !== null && page.authorId === viewer.userId;
}

/**
 * Whether the person may edit the page: save, publish, change the address, the SEO and
 * the devices, import a schema, restore a version.
 *
 * @param viewer - Who asks.
 * @param page - The access fields of the page.
 * @returns Whether they may.
 */
export function canEditPage(
    viewer: IPageAccessViewer,
    page: Pick<IPageAccessFields, 'authorId' | 'accessRestricted' | 'editorIds'>
): boolean {
    const rank = BRICKS_ROLE_RANK[viewer.role];

    if (rank < BRICKS_ROLE_RANK.editor) {
        return false;
    }

    if (rank >= BRICKS_ROLE_RANK.admin || !page.accessRestricted) {
        return true;
    }

    return (
        isPageAuthor(viewer, page) ||
        (viewer.userId !== null && page.editorIds.includes(viewer.userId))
    );
}

/**
 * Whether the person may close or open the access of the page and change its list of
 * editors: the author or an admin. A listed editor edits the page but does not decide
 * who else does.
 *
 * @param viewer - Who asks.
 * @param page - The access fields of the page.
 * @returns Whether they may.
 */
export function canManagePageAccess(
    viewer: IPageAccessViewer,
    page: Pick<IPageAccessFields, 'authorId'>
): boolean {
    if (BRICKS_ROLE_RANK[viewer.role] >= BRICKS_ROLE_RANK.admin) {
        return true;
    }

    return BRICKS_ROLE_RANK[viewer.role] >= BRICKS_ROLE_RANK.editor && isPageAuthor(viewer, page);
}

/**
 * Whether the person may delete the page: an admin any page, an editor the one they are the
 * author of. A place on the list does not count — it lets one edit the page, not dispose
 * of it; a page with no author is left to an admin.
 *
 * @param viewer - Who asks.
 * @param page - The access fields of the page.
 * @returns Whether they may.
 */
export function canDeletePage(
    viewer: IPageAccessViewer,
    page: Pick<IPageAccessFields, 'authorId'>
): boolean {
    const rank = BRICKS_ROLE_RANK[viewer.role];

    if (rank >= BRICKS_ROLE_RANK.admin) {
        return true;
    }

    return rank >= BRICKS_ROLE_RANK.editor && isPageAuthor(viewer, page);
}

/**
 * Whether the person may name or change the author of a page: an admin of a build with
 * accounts. In the basic mode there are no accounts to name.
 *
 * @param viewer - Who asks.
 * @returns Whether they may.
 */
export function canChangePageAuthor(viewer: IPageAccessViewer): boolean {
    return viewer.userId !== null && BRICKS_ROLE_RANK[viewer.role] >= BRICKS_ROLE_RANK.admin;
}
