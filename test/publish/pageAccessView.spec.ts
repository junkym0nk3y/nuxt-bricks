// #region Imports
// Vitest
import { describe, expect, it } from 'vitest';

// Types
import type { IPageAccessViewer } from '../../src/runtime/modules/common/types/pageAccess';

// Utils
import { isPageClosedToEditor } from '../../src/runtime/modules/builder/publish/utils/pageAccessView';
import { createPageBuilder } from '../helpers/publishFixtures';
// #endregion

const buildPage = createPageBuilder({ authorId: 3, authorName: 'Oleg', editorIds: [10] });

const EDITOR: IPageAccessViewer = { userId: 7, role: 'editor' };

/**
 * The "View only" pill of a row (and the pencil it replaces) is decided by one rule. The
 * closing is opt-in, and the pill speaks only to an editor: a viewer edits nothing by the
 * role, an admin edits everything.
 */
describe('isPageClosedToEditor: the "View only" mark of a row', () => {
    it('marks a closed page for an editor who is neither its author nor on its list', () => {
        expect(isPageClosedToEditor(EDITOR, buildPage({ accessRestricted: true }))).toBe(true);
    });

    it('leaves a page open by default, author or not', () => {
        expect(isPageClosedToEditor(EDITOR, buildPage({ accessRestricted: false }))).toBe(false);
        expect(isPageClosedToEditor(EDITOR, buildPage({ authorId: null }))).toBe(false);
    });

    it('lets in the author and a listed editor of a closed page', () => {
        expect(
            isPageClosedToEditor(EDITOR, buildPage({ accessRestricted: true, authorId: 7 }))
        ).toBe(false);
        expect(
            isPageClosedToEditor(EDITOR, buildPage({ accessRestricted: true, editorIds: [7] }))
        ).toBe(false);
    });

    it('draws no mark for a viewer or an admin', () => {
        const page = buildPage({ accessRestricted: true });

        expect(isPageClosedToEditor({ userId: 8, role: 'viewer' }, page)).toBe(false);
        expect(isPageClosedToEditor({ userId: 9, role: 'admin' }, page)).toBe(false);
    });
});
