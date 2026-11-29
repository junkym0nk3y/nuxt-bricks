/**
 * The builder over a page closed to this editor.
 *
 * What is guarded here:
 *
 * 1. A save refused with 403 PAGE_ACCESS_DENIED turns the builder read-only: the toast
 *    offers to keep the work as a copy, the list is read anew, and the row that now says
 *    "closed" switches the editing right off. Without it the next edit would fail the
 *    same way, and the autosave would keep writing a draft that can never be saved.
 * 2. The lock is taken synchronously with the page: the opening of a session reads the
 *    draft by the editing right right after it has written the fresh access of the page,
 *    and a lock arriving a tick later would let the draft of a closed page be offered.
 * 3. A reopened row lets the lock go only while the session opens. An editing right coming
 *    back in the middle of a session came with a draft nobody had read, and the paths that
 *    remove a draft took away the unfinished work of an earlier visit. A save as a copy,
 *    emptying the page for the time of its POST, does not let it go either.
 */

// #region Imports
// Vitest
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Vue
import { computed, effectScope, ref } from 'vue';

// Pinia
import { createPinia, setActivePinia } from 'pinia';

// Types
import type { IBuilderSessionToken } from '../../src/runtime/modules/builder/app/types/session';

// Utils
import { createPageBuilder, seedLoadedPages } from '../helpers/publishFixtures';
// #endregion

// #region Mocks
const { apiFetcherMock, showToastMock, showActionToastMock } = vi.hoisted(() => ({
    apiFetcherMock: vi.fn(),
    showToastMock: vi.fn(),
    showActionToastMock: vi.fn(),
}));

vi.mock('#imports', async (importOriginal) => {
    const actual = await importOriginal<Record<string, unknown>>();

    return {
        ...actual,
        useRuntimeConfig: () => ({ public: { bricksAuthMode: 'database' } }),
        useRequestEvent: () => ({ context: { bricksUser: { role: 'editor', id: 7 } } }),
    };
});

vi.mock('../../src/runtime/modules/common/composables/useApiClient', () => ({
    useApiClient: () => ({ apiFetcher: apiFetcherMock }),
}));

vi.mock('vue-i18n', () => ({
    useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../src/runtime/modules/builder/core/composables/useBuilderToast', () => ({
    useBuilderToast: () => ({ showToast: showToastMock, showActionToast: showActionToastMock }),
}));

vi.mock('../../src/runtime/modules/builder/app/composables/usePageThumbnail', () => ({
    usePageThumbnail: () => ({ captureAndUploadThumbnail: vi.fn() }),
}));
// #endregion

const { useBuilderPageWrite } =
    await import('../../src/runtime/modules/builder/app/composables/useBuilderPageWrite');
const { useBuilderPageLock } =
    await import('../../src/runtime/modules/builder/app/composables/useBuilderPageLock');
const { useBuilderPermissions } =
    await import('../../src/runtime/modules/builder/core/composables/useBuilderPermissions');
const { usePublishStore } =
    await import('../../src/runtime/modules/builder/publish/stores/publish');
const { writePageAccessFieldsInList } =
    await import('../../src/runtime/modules/builder/publish/utils/pagesListWrite');
const { resetNuxtStateStub } = await import('../stubs/nuxt-imports');

const buildPage = createPageBuilder({
    title: 'Promo',
    description: 'The spring promo of the company',
    authorId: 3,
    authorName: 'Oleg',
    editorIds: [],
});

/** A session token that never moves: the session stays on the page under test */
const SESSION_TOKEN: IBuilderSessionToken = {
    token: computed(() => 1),
    capture: () => 1,
    isCurrent: () => true,
    invalidate: () => undefined,
};

/**
 * Builds the refusal of a write to a page closed to this account, as ofetch reports it.
 *
 * @returns The 403 fetch error.
 */
function makeAccessDeniedFetchError(): Error {
    return Object.assign(new Error('403 Forbidden'), {
        statusCode: 403,
        data: {
            statusCode: 403,
            message: 'Page access denied',
            data: { code: 'PAGE_ACCESS_DENIED' },
        },
    });
}

describe('builder page lock: a page closed to this editor', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        resetNuxtStateStub();
        apiFetcherMock.mockReset();
        showToastMock.mockReset();
        showActionToastMock.mockReset();
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    it('turns the builder read-only after a save refused with PAGE_ACCESS_DENIED', async () => {
        const store = usePublishStore();
        seedLoadedPages(store, [buildPage({ id: 5, accessRestricted: false, revision: 1 })]);

        const { canEdit } = useBuilderPermissions();
        effectScope().run(() => useBuilderPageLock({ isSessionReady: ref(true) }));
        store.startEditingPage(5);

        expect(canEdit.value).toBe(true);

        // The author closes the page while it is open here: the save is refused, and the
        // list read after it carries the closed row
        apiFetcherMock.mockImplementation((_url: string, options?: { method?: string }) =>
            options?.method
                ? Promise.reject(makeAccessDeniedFetchError())
                : Promise.resolve([buildPage({ id: 5, accessRestricted: true, revision: 1 })])
        );

        const { handleSaveDraft } = useBuilderPageWrite({
            sessionToken: SESSION_TOKEN,
            renameSession: vi.fn(),
            switchToSavedPage: vi.fn(),
            commitSavedSnapshot: vi.fn(),
            ensurePublishSettingsVisible: vi.fn(),
        });

        await handleSaveDraft();
        await vi.waitFor(() => expect(canEdit.value).toBe(false));

        expect(showActionToastMock).toHaveBeenCalledWith(
            expect.objectContaining({
                message: 'bricks.publish.access.saveDenied',
                actionLabel: 'bricks.publish.access.saveAsCopy',
            })
        );
    });

    it('takes the lock synchronously with the page and lets it go on another page', () => {
        const store = usePublishStore();
        seedLoadedPages(store, [
            buildPage({ id: 5, accessRestricted: true }),
            buildPage({ id: 6, authorId: 7, accessRestricted: true }),
        ]);

        const { canEdit } = useBuilderPermissions();
        effectScope().run(() => useBuilderPageLock({ isSessionReady: ref(true) }));

        store.startEditingPage(5);
        expect(canEdit.value).toBe(false);

        store.startEditingPage(6);
        expect(canEdit.value).toBe(true);
    });

    it('lets the lock go by a reopened row only while the session opens', () => {
        const store = usePublishStore();
        seedLoadedPages(store, [buildPage({ id: 5, accessRestricted: true })]);

        const closed = { authorId: 3, authorName: 'Oleg', accessRestricted: true, editorIds: [] };
        const reopened = { ...closed, accessRestricted: false };
        const isSessionReady = ref(false);
        const { canEdit } = useBuilderPermissions();
        effectScope().run(() => useBuilderPageLock({ isSessionReady }));

        // The opening: the cached row locks, the point lookup says the page is open again
        store.startEditingPage(5);
        expect(canEdit.value).toBe(false);
        writePageAccessFieldsInList(store, 5, reopened);
        expect(canEdit.value).toBe(true);

        // The ready session: closed in the middle of the work, and held so when reopened
        isSessionReady.value = true;
        writePageAccessFieldsInList(store, 5, closed);
        expect(canEdit.value).toBe(false);
        writePageAccessFieldsInList(store, 5, reopened);
        expect(canEdit.value).toBe(false);

        // A save as a copy empties the page for the time of its POST and puts it back on a
        // refusal: neither is a move, and the lock holds through both
        store.editingPageId = null;
        expect(canEdit.value).toBe(false);
        store.editingPageId = 5;
        expect(canEdit.value).toBe(false);
    });
});
