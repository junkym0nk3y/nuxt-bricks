/**
 * Who may do what with a page: the role is the ceiling, and a closed page narrows the
 * editor alone to its author, its list and the admins.
 */

// #region Imports
// Vitest
import { describe, expect, it } from 'vitest';

// Types
import type { TBricksUserRole } from '../../src/runtime/modules/common/types/auth';

// Utils
import {
    canChangePageAuthor,
    canEditPage,
    canManagePageAccess,
} from '../../src/runtime/modules/common/utils/pageAccess';
// #endregion

/** The author of the closed page */
const AUTHOR_ID = 1;
/** An editor on its list */
const LISTED_ID = 2;
/** An editor nobody let in */
const STRANGER_ID = 3;

/** A page whose access the author closed */
const CLOSED_PAGE = { authorId: AUTHOR_ID, accessRestricted: true, editorIds: [LISTED_ID] };
/** The same page, open */
const OPEN_PAGE = { ...CLOSED_PAGE, accessRestricted: false };

describe('who may edit a page', () => {
    it.each<[TBricksUserRole, number, boolean, boolean]>([
        // role, account, open page, closed page
        ['viewer', AUTHOR_ID, false, false],
        ['editor', AUTHOR_ID, true, true],
        ['editor', LISTED_ID, true, true],
        ['editor', STRANGER_ID, true, false],
        ['admin', STRANGER_ID, true, true],
    ])('a %s (account %i): open %s, closed %s', (role, userId, open, closed) => {
        expect(canEditPage({ role, userId }, OPEN_PAGE)).toBe(open);
        expect(canEditPage({ role, userId }, CLOSED_PAGE)).toBe(closed);
    });
});

describe('who decides the access of a page', () => {
    it('the author and an admin manage the list, a listed editor does not', () => {
        expect(canManagePageAccess({ role: 'editor', userId: AUTHOR_ID }, CLOSED_PAGE)).toBe(true);
        expect(canManagePageAccess({ role: 'admin', userId: STRANGER_ID }, CLOSED_PAGE)).toBe(true);
        expect(canManagePageAccess({ role: 'editor', userId: LISTED_ID }, CLOSED_PAGE)).toBe(false);
    });

    it('only an admin with an account names the author', () => {
        expect(canChangePageAuthor({ role: 'admin', userId: STRANGER_ID })).toBe(true);
        expect(canChangePageAuthor({ role: 'editor', userId: AUTHOR_ID })).toBe(false);
        // The basic mode: full rights, but no accounts to name
        expect(canChangePageAuthor({ role: 'admin', userId: null })).toBe(false);
    });
});
