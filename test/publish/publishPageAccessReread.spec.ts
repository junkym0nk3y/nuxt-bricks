/**
 * The access section of the details panel against a row fresher than its read.
 *
 * What is guarded here:
 *
 * 1. A read in flight is repeated when the row of its page changes. Its late answer
 *    carries the author from before the change: laid over the fresh row, it locked the
 *    controls of the new author, and the next expansion found the access read and asked
 *    nothing. A row that came back to the access read before the read changes nothing in
 *    this.
 * 2. A list read after the access has it read anew when they differ, even with its row
 *    unchanged: the page handed over and back leaves the row as it was, while the access
 *    read in between names the author of the moment.
 * 3. A refused write has every section of the page read the access anew. The undo of a
 *    removal runs from a toast that outlives the details panel, and its refusal, read into
 *    the closed panel alone, left the panel opened since offering the controls the server
 *    had refused. The controls stay busy until the last read of the section lands: let go
 *    with the end of the write, or with a read cut off by a later one, they offered the
 *    former author one more refusal in between.
 * 4. A section opened on a row naming the refused author later, or switched back to it,
 *    reads the access before offering the controls. A publication toggle puts a new row with
 *    the same stale author, so the row object proves nothing; a write of the access that
 *    answers ends it. A row come back to the refused author under an open section is read
 *    once: a second read let its failure drop the answer of the first.
 * 5. A list read that left before a refusal lands, and its row stays suspect by its author,
 *    whatever else changed meanwhile. Compared by all the fields, an editor let in from
 *    another tab took it out of suspicion; devalued, it left the reload after a revision
 *    conflict, which waits for that very read, without the fresh revision.
 */

// #region Imports
// Vitest
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Vue
import { effectScope, nextTick, ref, type EffectScope } from 'vue';

// Pinia
import { createPinia, setActivePinia } from 'pinia';

// Types
import type { TPublishedPageSummary } from '../../src/runtime/modules/common/types/bricks-api';
import type {
    IPageAccess,
    IPageAccessUser,
} from '../../src/runtime/modules/common/types/pageAccess';
import type {
    IPublishPageAccess,
    IPublishPageAccessOptions,
} from '../../src/runtime/modules/builder/publish/types/pageAccess';

// Utils
import { createPageBuilder, seedLoadedPages } from '../helpers/publishFixtures';
// #endregion

// #region Mocks
const { fetchPageAccessMock, updatePageAccessMock, fetchAllPagesMock } = vi.hoisted(() => ({
    fetchPageAccessMock: vi.fn(),
    updatePageAccessMock: vi.fn(),
    fetchAllPagesMock: vi.fn(),
}));

vi.mock('#imports', async (importOriginal) => {
    const actual = await importOriginal<Record<string, unknown>>();

    return {
        ...actual,
        useRuntimeConfig: () => ({ public: { bricksAuthMode: 'database' } }),
        useRequestEvent: () => ({ context: { bricksUser: { role: 'editor', id: 7 } } }),
    };
});

vi.mock('../../src/runtime/modules/builder/publish/utils/publishApi', async (importOriginal) => {
    const actual = await importOriginal<Record<string, unknown>>();

    return {
        ...actual,
        fetchPageAccessRequest: fetchPageAccessMock,
        updatePageAccessRequest: updatePageAccessMock,
        fetchAllPagesRequest: fetchAllPagesMock,
    };
});

vi.mock('vue-i18n', () => ({
    useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../src/runtime/modules/builder/core/composables/useBuilderToast', () => ({
    useBuilderToast: () => ({ showToast: vi.fn(), showActionToast: vi.fn() }),
}));
// #endregion

const { usePublishPageAccess } =
    await import('../../src/runtime/modules/builder/publish/composables/usePublishPageAccess');
const { usePublishStore } =
    await import('../../src/runtime/modules/builder/publish/stores/publish');
const { writePageAccessFieldsInList } =
    await import('../../src/runtime/modules/builder/publish/utils/pagesListWrite');
const { resetNuxtStateStub } = await import('../stubs/nuxt-imports');

const OLEG: IPageAccessUser = { id: 3, username: 'oleg', displayName: 'Oleg', role: 'editor' };
const VIEWER: IPageAccessUser = {
    id: 7,
    username: 'claude',
    displayName: 'Claude',
    role: 'editor',
};

const buildPage = createPageBuilder({
    title: 'Promo',
    description: 'The spring promo of the company',
    authorId: 3,
    authorName: 'Oleg',
    accessRestricted: true,
    editorIds: [],
});

/**
 * Builds the full access of the page with the given author.
 *
 * @param author - The author.
 * @returns The access.
 */
function buildAccess(author: IPageAccessUser): IPageAccess {
    return { author, accessRestricted: true, editors: [] };
}

/**
 * Builds a read whose answer the test gives when it chooses.
 *
 * @returns The pending read and the way to answer it.
 */
function deferRead<T>(): { read: Promise<T>; answer: (value: T) => void } {
    let answer: (value: T) => void = () => undefined;
    const read = new Promise<T>((resolve) => {
        answer = resolve;
    });

    return { read, answer };
}

// The scopes of the sections a case opens, stopped after it. The refusals are counted on
// the module level, and a section left alive from an earlier case read the access on a
// refusal of the next one, taking the answer the case had kept for its own section. The
// refusals themselves outlive a case, so a case that refuses a write takes pages of its own
const openScopes: EffectScope[] = [];

/**
 * Opens the access section of the page in a scope stopped after the case.
 *
 * @param page - The page the section shows.
 * @returns The section and its scope.
 */
function openSection(page: IPublishPageAccessOptions['page']): {
    section: IPublishPageAccess;
    scope: EffectScope;
} {
    const scope = effectScope();
    const section = scope.run(() => usePublishPageAccess({ page })) as IPublishPageAccess;

    openScopes.push(scope);

    return { section, scope };
}

/**
 * Writes the author into the row of the page, as a list read anew does.
 *
 * @param store - The publish store.
 * @param author - The author the list now names.
 */
function writeRowAuthor(store: ReturnType<typeof usePublishStore>, author: IPageAccessUser): void {
    writePageAccessFieldsInList(store, 5, {
        authorId: author.id,
        authorName: author.displayName,
        accessRestricted: true,
        editorIds: [],
    });
}

describe('page access section: a row fresher than the read in flight', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        resetNuxtStateStub();
        fetchPageAccessMock.mockReset();
        updatePageAccessMock.mockReset();
        fetchAllPagesMock.mockReset();
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        openScopes.splice(0).forEach((scope) => scope.stop());
    });

    it('reads the access anew, and the late answer of the first read loses', async () => {
        const store = usePublishStore();
        seedLoadedPages(store, [buildPage({ id: 5 })]);

        let answerFirstRead: (access: IPageAccess) => void = () => undefined;
        fetchPageAccessMock
            .mockImplementationOnce(
                () =>
                    new Promise<IPageAccess>((resolve) => {
                        answerFirstRead = resolve;
                    })
            )
            .mockImplementationOnce(() => Promise.resolve(buildAccess(VIEWER)));

        const { section } = openSection(() => store.getPageById(5) ?? null);

        const firstRead = section.loadAccess();

        // The admin hands the page to this editor while the first read flies
        writePageAccessFieldsInList(store, 5, {
            authorId: 7,
            authorName: 'Claude',
            accessRestricted: true,
            editorIds: [],
        });
        await nextTick();

        answerFirstRead(buildAccess(OLEG));
        await firstRead;
        await vi.waitFor(() => expect(section.isLoading.value).toBe(false));

        expect(fetchPageAccessMock).toHaveBeenCalledTimes(2);
        expect(section.access.value?.author?.id).toBe(7);
        expect(section.canManage.value).toBe(true);
    });

    it('repeats a read in flight when the row comes back to the access read', async () => {
        const store = usePublishStore();
        seedLoadedPages(store, [buildPage({ id: 5 })]);

        const handover = deferRead<IPageAccess>();
        fetchPageAccessMock
            .mockImplementationOnce(() => Promise.resolve(buildAccess(OLEG)))
            .mockImplementationOnce(() => handover.read)
            .mockImplementationOnce(() => Promise.resolve(buildAccess(OLEG)));

        const { section } = openSection(() => store.getPageById(5) ?? null);
        await section.loadAccess();

        // The page goes to this editor and comes back to Oleg before the read of the
        // handover answers
        writeRowAuthor(store, VIEWER);
        await nextTick();
        writeRowAuthor(store, OLEG);
        await nextTick();

        handover.answer(buildAccess(VIEWER));
        await vi.waitFor(() => expect(section.isLoading.value).toBe(false));

        expect(fetchPageAccessMock).toHaveBeenCalledTimes(3);
        expect(section.access.value?.author?.id).toBe(3);
    });

    it('has a section opened since read the access anew after a refusal', async () => {
        const store = usePublishStore();
        seedLoadedPages(store, [buildPage({ id: 5, authorId: 7, authorName: 'Claude' })]);

        const recheck = deferRead<IPageAccess>();
        const rowRead = deferRead<IPageAccess>();
        fetchPageAccessMock
            .mockImplementationOnce(() => Promise.resolve(buildAccess(VIEWER)))
            .mockImplementationOnce(() => recheck.read)
            .mockImplementationOnce(() => rowRead.read);
        updatePageAccessMock.mockRejectedValue(
            Object.assign(new Error('403 Forbidden'), {
                statusCode: 403,
                data: { code: 'PAGE_ACCESS_DENIED' },
            })
        );

        const page: IPublishPageAccessOptions['page'] = () => store.getPageById(5) ?? null;
        const { section: closedPanel, scope: closedScope } = openSection(page);
        closedScope.stop();
        const { section: openPanel } = openSection(page);

        await openPanel.loadAccess();
        expect(openPanel.canManage.value).toBe(true);

        // An admin has handed the page to Oleg; the undo from the toast of the closed
        // panel is refused
        await closedPanel.addEditor(OLEG);

        // The refused write is over, while the rights are not known yet
        expect(openPanel.isSaving.value).toBe(true);

        // A list read lands meanwhile, and its row has the read repeated: the first read,
        // cut off, settles nothing
        writeRowAuthor(store, OLEG);
        await nextTick();
        recheck.answer(buildAccess(OLEG));
        await recheck.read;
        await nextTick();
        expect(openPanel.isSaving.value).toBe(true);

        rowRead.answer(buildAccess(OLEG));
        await vi.waitFor(() => expect(openPanel.isSaving.value).toBe(false));

        expect(openPanel.canManage.value).toBe(false);
        expect(fetchPageAccessMock).toHaveBeenCalledTimes(3);
    });

    it('reads the access anew by a list read since, though its row has not changed', async () => {
        const store = usePublishStore();
        seedLoadedPages(store, [buildPage({ id: 5 })]);

        // The point read knows of a handover the list has not seen; the page then goes back
        fetchPageAccessMock
            .mockImplementationOnce(() => Promise.resolve(buildAccess(VIEWER)))
            .mockImplementationOnce(() => Promise.resolve(buildAccess(OLEG)));

        const { section } = openSection(() => store.getPageById(5) ?? null);
        await section.loadAccess();
        expect(section.canManage.value).toBe(true);

        // The list read after the page came back carries the very row it held before
        store.publishedPages = store.publishedPages.map((row) => ({ ...row }));
        await vi.waitFor(() => expect(section.access.value?.author?.id).toBe(3));

        expect(section.canManage.value).toBe(false);
    });

    it('has a section on the refused row read the access before offering the controls', async () => {
        const store = usePublishStore();
        seedLoadedPages(store, [
            buildPage({ id: 8, authorId: 7, authorName: 'Claude' }),
            buildPage({ id: 9 }),
        ]);

        const refusedRead = deferRead<IPageAccess>();
        const reopenedRead = deferRead<IPageAccess>();
        const returnedRead = deferRead<IPageAccess>();
        const handedBackRead = deferRead<IPageAccess>();
        fetchPageAccessMock
            .mockImplementationOnce(() => refusedRead.read)
            .mockImplementationOnce(() => reopenedRead.read)
            .mockImplementationOnce(() => returnedRead.read)
            .mockImplementationOnce(() => handedBackRead.read);
        updatePageAccessMock.mockRejectedValue(
            Object.assign(new Error('403 Forbidden'), {
                statusCode: 403,
                data: { code: 'PAGE_ACCESS_DENIED' },
            })
        );

        const selectedId = ref(8);
        const page: IPublishPageAccessOptions['page'] = () =>
            store.getPageById(selectedId.value) ?? null;

        // An admin has handed the page to Oleg; the row still names this editor
        const { section: refusedPanel, scope: refusedScope } = openSection(page);
        await refusedPanel.addEditor(OLEG);
        refusedScope.stop();

        // A publication toggle replaces the row, its access fields as stale as they were
        store.publishedPages = store.publishedPages.map((row) => ({ ...row }));

        // The panel is opened again before the read of the refused one answers
        const { section: reopenedPanel } = openSection(page);
        expect(reopenedPanel.isSaving.value).toBe(true);

        refusedRead.answer(buildAccess(OLEG));
        await refusedRead.read;
        await nextTick();
        expect(reopenedPanel.isSaving.value).toBe(true);

        reopenedRead.answer(buildAccess(OLEG));
        await vi.waitFor(() => expect(reopenedPanel.isSaving.value).toBe(false));
        expect(reopenedPanel.canManage.value).toBe(false);

        // Away to another page and back: the row is as stale as it was
        selectedId.value = 9;
        await nextTick();
        expect(reopenedPanel.isSaving.value).toBe(false);
        selectedId.value = 8;
        await nextTick();
        expect(reopenedPanel.isSaving.value).toBe(true);

        returnedRead.answer(buildAccess(OLEG));
        await vi.waitFor(() => expect(reopenedPanel.isSaving.value).toBe(false));

        expect(reopenedPanel.canManage.value).toBe(false);
        expect(fetchPageAccessMock).toHaveBeenCalledTimes(3);

        // The list catches up with the handover, then with the page handed back
        writePageAccessFieldsInList(store, 8, {
            authorId: 3,
            authorName: 'Oleg',
            accessRestricted: true,
            editorIds: [],
        });
        await nextTick();
        writePageAccessFieldsInList(store, 8, {
            authorId: 7,
            authorName: 'Claude',
            accessRestricted: true,
            editorIds: [],
        });
        await nextTick();
        handedBackRead.answer(buildAccess(VIEWER));
        await vi.waitFor(() => expect(reopenedPanel.access.value?.author?.id).toBe(7));
        expect(fetchPageAccessMock).toHaveBeenCalledTimes(4);

        // A write of the access answers with the very fields the refusal came on
        updatePageAccessMock.mockResolvedValueOnce(buildAccess(VIEWER));
        await reopenedPanel.setRestricted(true);
        expect(openSection(page).section.isSaving.value).toBe(false);
    });

    it('keeps the refused author suspect in a list read that left before', async () => {
        const store = usePublishStore();
        seedLoadedPages(store, [buildPage({ id: 10, authorId: 7, authorName: 'Claude' })]);

        const listRead = deferRead<TPublishedPageSummary[]>();
        fetchAllPagesMock.mockImplementationOnce(() => listRead.read);
        fetchPageAccessMock.mockImplementation(() => Promise.resolve(buildAccess(OLEG)));
        updatePageAccessMock.mockRejectedValue(
            Object.assign(new Error('403 Forbidden'), {
                statusCode: 403,
                data: { code: 'PAGE_ACCESS_DENIED' },
            })
        );

        const page: IPublishPageAccessOptions['page'] = () => store.getPageById(10) ?? null;
        const { section } = openSection(page);

        // The list leaves with an editor let in from another tab; then an admin hands the
        // page to Oleg, and the write of the former author is refused
        const listLoad = store.loadAllPages();
        await section.addEditor(OLEG);

        listRead.answer([buildPage({ id: 10, authorId: 7, authorName: 'Claude', editorIds: [4] })]);
        await listLoad;

        expect(store.getPageById(10)?.editorIds).toEqual([4]);
        expect(openSection(page).section.isSaving.value).toBe(true);
    });
});
