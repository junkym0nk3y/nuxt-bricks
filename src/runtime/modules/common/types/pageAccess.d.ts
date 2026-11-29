/**
 * Types of the access of a page: its author, the closing of the access and the list of
 * the editors the author let in.
 *
 * They live in common: the server checks a write against them, and the client draws the
 * same answer — the lock of a list row, the strip of the builder — without asking.
 *
 * Closing is opt-in. A page whose access is open is edited by any editor, the way every
 * page was before there were authors: the author is recorded at creation, but recording
 * it locks nothing. Only an explicit "close the access" of the author or of an admin
 * narrows the editors of the page to the author, the list and the admins.
 */

import type { TBricksUserRole } from './auth';

/**
 * The access fields a page row carries wherever the list of pages travels: enough for
 * the client to answer "may I edit it" for every row without a request per page.
 */
export interface IPageAccessFields {
    /** The account that created the page; null — none (an old page or a deleted account) */
    authorId: number | null;
    /** The name of the author to show: the display name, else the login; null — no author */
    authorName: string | null;
    /** Whether only the author, the listed editors and the admins may edit the page */
    accessRestricted: boolean;
    /** The ids of the editors the author let in; meaningful only for a closed page */
    editorIds: number[];
}

/** A person in the access of a page: the author, a listed editor or a candidate for either */
export interface IPageAccessUser {
    id: number;
    username: string;
    /** Display name; null — the login is shown */
    displayName: string | null;
    role: TBricksUserRole;
}

/** The access of one page as `GET`/`PATCH /api/bricks/:id/access` return it */
export interface IPageAccess {
    author: IPageAccessUser | null;
    accessRestricted: boolean;
    editors: IPageAccessUser[];
}

/**
 * A change of the access of a page (`PATCH /api/bricks/:id/access`). Every field is
 * optional, and the ones present are applied together.
 *
 * Who may send what: the editors and the closing — the author or an admin; the author —
 * an admin only.
 */
export interface IPageAccessUpdatePayload {
    /** Accounts of the role editor to let in */
    addEditorIds?: number[];
    /** Accounts to take off the list */
    removeEditorIds?: number[];
    /** Closes or opens the access; closing a page with no author is refused */
    accessRestricted?: boolean;
    /** The new author; the former one stays in the list of editors */
    authorId?: number;
}

/** Who asks: the account and its role; userId null — no accounts (the basic auth mode) */
export interface IPageAccessViewer {
    userId: number | null;
    role: TBricksUserRole;
}
