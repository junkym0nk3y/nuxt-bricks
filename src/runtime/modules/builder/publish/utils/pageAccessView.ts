/**
 * What the access of a page means for the screen: whose page it is, whether it reads as
 * "view only", how its author is named in a row. Pure functions over the access fields
 * of the list, so that the dashboard and the builder ask one rule rather than two.
 */

// Types
import type { TPublishedPageSummary } from '../../../common/types/bricks-api';
import type { IPageAccessViewer } from '../../../common/types/pageAccess';
import type { TPageAuthorKind } from '../types/pageAccess';

// Utils
import { canEditPage, readPageAccessFields } from '../../../common/utils/pageAccess';

// Constants
import { BRICKS_ROLE_RANK } from '../../../common/constants/auth';

/**
 * Whether the page is "mine": I am its author or on its list of editors. The answer to
 * "what may I edit" rather than "what did I create" — a page the author let me into is
 * part of my work too.
 *
 * @param viewer - Who asks.
 * @param page - A row of the list.
 * @returns Whether it is.
 */
export function isMyPage(viewer: IPageAccessViewer, page: TPublishedPageSummary): boolean {
    if (viewer.userId === null) {
        return false;
    }

    const fields = readPageAccessFields(page);

    return fields.authorId === viewer.userId || fields.editorIds.includes(viewer.userId);
}

/**
 * Whether the page is closed to this person while the role would let them edit it. Only
 * an editor can land here: a viewer edits nothing by the role, and the interface tells
 * that by the role alone — a "view only" mark on every row would say nothing new; an
 * admin edits everything.
 *
 * @param viewer - Who asks.
 * @param page - A row of the list.
 * @returns Whether the page reads as "view only" for them.
 */
export function isPageClosedToEditor(
    viewer: IPageAccessViewer,
    page: TPublishedPageSummary
): boolean {
    return (
        BRICKS_ROLE_RANK[viewer.role] >= BRICKS_ROLE_RANK.editor &&
        !canEditPage(viewer, readPageAccessFields(page))
    );
}

/**
 * How the author of a page is named: "you", by name, or not at all.
 *
 * @param viewer - Who asks.
 * @param page - A row of the list.
 * @returns The kind of the name.
 */
export function resolvePageAuthorKind(
    viewer: IPageAccessViewer,
    page: TPublishedPageSummary
): TPageAuthorKind {
    const fields = readPageAccessFields(page);

    if (fields.authorId === null) {
        return 'none';
    }

    return fields.authorId === viewer.userId ? 'self' : 'other';
}
