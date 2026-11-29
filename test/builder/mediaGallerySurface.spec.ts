/**
 * The model shared by the two surfaces of the media library: the folders, the files of
 * the open folder or of a search, and the wiring of the actions over the folders.
 *
 * The modal and the dashboard section used to hold a copy each, differing only in
 * where the open folder and the search string come from. What is under test here is
 * the model itself: the folder and the query arrive as getters, the command to open a
 * folder travels back up — and only the folder does, because the search of the
 * dashboard is dropped by an action of its own.
 */

// #region Imports
// Vitest
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Types
import type {
    IMediaCategory,
    IMediaGalleryPickFilter,
    IMediaItem,
} from '../../src/runtime/modules/common/types/media';
import type {
    IMediaCategoryActionsOptions,
    IMediaFolderDeletionNotice,
} from '../../src/runtime/modules/builder/media/types/composables';
import type { IMediaGallerySurfaceHarness } from './types';

// Vue
import { effectScope, nextTick, ref, type Ref } from 'vue';
// #endregion

// #region Mocks
const { mediaStoreBridge, categoryActionsBridge, categoriesStoreBridge } = vi.hoisted(() => ({
    categoriesStoreBridge: {
        store: null as {
            hasLoadedCategoriesSnapshot: boolean;
            hasCategoriesLoadFailed: boolean;
        } | null,
    },
    mediaStoreBridge: {
        store: null as {
            items: IMediaItem[];
            isUploading: boolean;
            hasLoadedItemsSnapshot: boolean;
        } | null,
    },
    categoryActionsBridge: {
        /** The options of every surface raised, in the order they were raised */
        options: [] as IMediaCategoryActionsOptions[],
        categories: null as Ref<IMediaCategory[]> | null,
    },
}));

vi.mock('../../src/runtime/modules/builder/media/stores/mediaCategories', async () => {
    const { reactive } = await import('vue');
    const store = reactive({ hasLoadedCategoriesSnapshot: false, hasCategoriesLoadFailed: false });

    categoriesStoreBridge.store = store;

    return { useMediaCategoriesStore: () => store };
});

vi.mock('../../src/runtime/modules/builder/core/composables/useBuilderPermissions', async () => {
    const { ref: createRef } = await import('vue');

    return {
        useBuilderPermissions: () => ({ canEdit: createRef(true) }),
    };
});

vi.mock('../../src/runtime/modules/builder/media/composables/useMediaItemMove', () => ({
    useMediaItemMove: () => ({ moveItemToFolder: () => Promise.resolve() }),
}));

vi.mock('../../src/runtime/modules/builder/media/stores/media', async () => {
    const { reactive } = await import('vue');
    const store = reactive({
        items: [] as IMediaItem[],
        isUploading: false,
        hasLoadedItemsSnapshot: false,
    });

    mediaStoreBridge.store = store;

    return { useMediaStore: () => store };
});

/**
 * The actions over the categories are substituted: what is under test is the wiring,
 * not the actions themselves (their own rights and their own store are checked in
 * `mediaPermissions.spec.ts`). The double hands the options it was given back out —
 * that is how the surface learns about a deletion.
 *
 * The list of categories is shared by every double on purpose: in the application it
 * is the store of categories, one for the whole page. The confirmation refs, on the
 * contrary, are created anew on every call — that is what makes the isolation of two
 * surfaces provable rather than assumed.
 */
vi.mock('../../src/runtime/modules/builder/media/composables/useMediaCategoryActions', async () => {
    const { ref: createRef } = await import('vue');
    const categories = createRef<IMediaCategory[]>([]);
    categoryActionsBridge.categories = categories;

    return {
        useMediaCategoryActions: (options: IMediaCategoryActionsOptions) => {
            categoryActionsBridge.options.push(options);

            return {
                categories,
                isCreatingCategory: createRef(false),
                categoryPendingDeletion: createRef<string | null>(null),
                isDeletingCategory: createRef(false),
                categoryPendingDeletionLabel: createRef(''),
                categoryPendingDeletionCount: createRef(0),
                handleCreateCategory: vi.fn(() => Promise.resolve()),
                handleRequestCategoryDelete: vi.fn(),
                handleCloseCategoryDelete: vi.fn(),
                handleConfirmCategoryDelete: vi.fn(() => Promise.resolve()),
                handleCancelCategoryRename: vi.fn(),
                resetCategoryActions: vi.fn(),
            };
        },
    };
});
// #endregion

import { useMediaGallerySurface } from '../../src/runtime/modules/builder/media/composables/useMediaGallerySurface';

// #region Helpers
/** The outcome of a folder deletion as the category actions hand it over */
const DELETION_NOTICE: IMediaFolderDeletionNotice = {
    message: 'Folder deleted',
    hasTrashedFiles: false,
};

/**
 * A media file with the given fields.
 *
 * @param overrides - The fields differing from the base ones.
 * @returns The media record.
 */
function makeItem(overrides: Partial<IMediaItem> = {}): IMediaItem {
    return {
        id: 1,
        url: 'https://cdn.example.com/a.webp',
        filename: 'a.webp',
        alt: '',
        size: 100,
        uploadedAt: '2026-01-01T00:00:00.000Z',
        mimeType: 'image/webp',
        category: null,
        svgContent: null,
        width: 800,
        height: 600,
        previewUrl: null,
        mockUrl: null,
        ...overrides,
    };
}

/**
 * Raises a surface in an effect scope of its own.
 *
 * @param pickFilter - What the surface offers; null for the whole library.
 * @returns The surface and its inputs.
 */
function createSurface(
    pickFilter: IMediaGalleryPickFilter | null = null
): IMediaGallerySurfaceHarness {
    const categoryFilter = ref('all');
    const searchQuery = ref('');
    const openCalls: string[][] = [];
    const errors: string[] = [];
    const folderNotices: IMediaFolderDeletionNotice[] = [];
    const scope = effectScope();
    const surface = scope.run(() =>
        useMediaGallerySurface({
            categoryFilter: () => categoryFilter.value,
            pickFilter: () => pickFilter,
            searchQuery: () => searchQuery.value,
            onOpenFolder: (folder: string) => openCalls.push([folder, searchQuery.value]),
            onError: (message: string) => errors.push(message),
            onFolderDeleted: (notice: IMediaFolderDeletionNotice) => folderNotices.push(notice),
        })
    );
    const categoryActionsOptions = categoryActionsBridge.options.at(-1);

    if (!surface || !categoryActionsOptions) {
        throw new Error('The composable returned no surface');
    }

    return {
        surface,
        categoryFilter,
        searchQuery,
        openCalls,
        errors,
        folderNotices,
        categoryActionsOptions,
    };
}

/**
 * Puts a list of files into the media store.
 *
 * @param items - The files.
 */
function setItems(items: IMediaItem[]): void {
    const store = mediaStoreBridge.store;

    if (!store) {
        throw new Error('The media store is not substituted');
    }

    store.items = items;
}

/**
 * Puts a list of categories into the substituted category actions.
 *
 * @param categories - The categories.
 */
function setCategories(categories: IMediaCategory[]): void {
    const known = categoryActionsBridge.categories;

    if (!known) {
        throw new Error('The category actions are not substituted');
    }

    known.value = categories;
}
// #endregion

beforeEach(() => {
    setItems([]);
    setCategories([]);
    categoryActionsBridge.options = [];

    if (categoriesStoreBridge.store) {
        categoriesStoreBridge.store.hasLoadedCategoriesSnapshot = false;
        categoriesStoreBridge.store.hasCategoriesLoadFailed = false;
    }
});

describe('the media surface: the counters and the weight', () => {
    it('a file with no folder misses every counter, but gives the weight and the presence', () => {
        setCategories([{ id: 1, slug: 'promo', label: 'Акции', description: '', sortOrder: 1 }]);
        setItems([
            makeItem({ id: 1, category: null, size: 100 }),
            makeItem({ id: 2, category: 'promo', size: 200 }),
        ]);

        const { surface } = createSurface();

        expect(surface.folders.value).toEqual([
            {
                slug: 'promo',
                label: 'Акции',
                description: '',
                count: 1,
                matchCount: 0,
                searchState: 'none',
            },
        ]);
        expect(surface.totalSize.value).toBe(300);
        expect(surface.hasItems.value).toBe(true);
    });
});

describe('the media surface: the open folder', () => {
    it('the root holds the folder cards and the files of no known folder', () => {
        setCategories([{ id: 1, slug: 'promo', label: 'Акции', description: '', sortOrder: 1 }]);
        setItems([
            makeItem({ id: 1, category: null }),
            makeItem({ id: 2, category: 'promo' }),
            makeItem({ id: 3, category: 'gone' }),
        ]);

        const { surface, categoryFilter } = createSurface();

        // Before the folders are read the category of a file is trusted as is: the root
        // would otherwise flash every file of every folder on the first frame
        expect(surface.filteredMediaItems.value.map((item) => item.id)).toEqual([1]);

        // Once they are read, a slug the list does not have lies at the root — otherwise
        // the file would sit in no view at all
        if (categoriesStoreBridge.store) {
            categoriesStoreBridge.store.hasLoadedCategoriesSnapshot = true;
        }

        // Newest first: the uploads share a second here, so the later id leads
        expect(surface.filteredMediaItems.value.map((item) => item.id)).toEqual([3, 1]);
        expect(surface.visibleFolders.value.map((folder) => folder.slug)).toEqual(['promo']);

        categoryFilter.value = 'promo';

        expect(surface.filteredMediaItems.value.map((item) => item.id)).toEqual([2]);
        expect(surface.visibleFolders.value).toEqual([]);
        expect(surface.currentFolder.value?.label).toBe('Акции');
    });

    it('a refused read of the folders shows every file at the root', () => {
        setItems([makeItem({ id: 1, category: null }), makeItem({ id: 2, category: 'promo' })]);
        const { surface } = createSurface();

        expect(surface.filteredMediaItems.value.map((item) => item.id)).toEqual([1]);

        // No folder card can be shown, so a file of a folder must not stay out of the root
        if (categoriesStoreBridge.store) {
            categoriesStoreBridge.store.hasCategoriesLoadFailed = true;
        }

        expect(surface.filteredMediaItems.value.map((item) => item.id)).toEqual([2, 1]);
    });

    it('an open folder the settled list no longer knows goes back to the root', async () => {
        setCategories([{ id: 1, slug: 'promo', label: 'Акции', description: '', sortOrder: 1 }]);

        const { categoryFilter, openCalls } = createSurface();
        categoryFilter.value = 'promo';

        if (categoriesStoreBridge.store) {
            categoriesStoreBridge.store.hasLoadedCategoriesSnapshot = true;
        }

        await nextTick();
        expect(openCalls).toEqual([]);

        // Deleted in another tab and found out by a reread
        setCategories([]);
        await nextTick();

        expect(openCalls).toEqual([['all', '']]);
    });

    it('a search narrows the open folder instead of leaving it', () => {
        setItems([
            makeItem({ id: 1, filename: 'promo-hero.webp', category: 'promo' }),
            makeItem({ id: 2, filename: 'promo-hero.webp', category: 'news' }),
        ]);

        const { surface, categoryFilter, searchQuery } = createSurface();

        categoryFilter.value = 'promo';
        searchQuery.value = 'promo-hero';

        expect(surface.filteredMediaItems.value.map((item) => item.id)).toEqual([1]);
        expect(surface.isSearching.value).toBe(true);
    });
});

describe('the media surface: the filtering of the grid', () => {
    it('at the root a search narrows the root files and lights the folders by what they hold', () => {
        setCategories([
            { id: 1, slug: 'promo', label: 'Акции', description: '', sortOrder: 1 },
            {
                id: 2,
                slug: 'icons',
                label: 'Иконки',
                description: 'Глифы интерфейса',
                sortOrder: 2,
            },
            { id: 3, slug: 'news', label: 'Новости', description: '', sortOrder: 3 },
        ]);
        setItems([
            makeItem({ id: 1, filename: 'banner.webp', alt: '', category: null }),
            makeItem({ id: 2, filename: 'x.webp', alt: 'Зимний баннер', category: null }),
            makeItem({ id: 3, filename: 'banner-2.webp', alt: '', category: 'promo' }),
            makeItem({ id: 4, filename: 'logo.svg', alt: '', category: 'news' }),
        ]);

        const { surface, searchQuery } = createSurface();
        const states = (): [string, string, number][] =>
            surface.visibleFolders.value.map((folder) => [
                folder.slug,
                folder.searchState,
                folder.matchCount,
            ]);

        searchQuery.value = 'banner';
        expect(surface.filteredMediaItems.value.map((item) => item.id)).toEqual([1]);
        expect(states()).toEqual([
            ['promo', 'match', 1],
            ['icons', 'muted', 0],
            ['news', 'muted', 0],
        ]);
        expect(surface.searchFound.value).toEqual({ here: 1, inFolders: 1 });

        // The alt is searched too; the caption of a folder is not a property of its files
        searchQuery.value = 'зимний';
        expect(surface.filteredMediaItems.value.map((item) => item.id)).toEqual([2]);

        // A folder named by the query is lit with nothing inside matching
        searchQuery.value = 'глифы';
        expect(surface.filteredMediaItems.value).toEqual([]);
        expect(states()[1]).toEqual(['icons', 'match', 0]);
        expect(surface.hasBrowserContent.value).toBe(true);

        // Nothing but stepped-back folders is "nothing found"
        searchQuery.value = 'nothing-like-this';
        expect(surface.hasBrowserContent.value).toBe(false);
    });

    it('a picker folder with files but none on offer draws no lone upload tile', () => {
        setCategories([{ id: 1, slug: 'promo', label: 'Promo', description: '', sortOrder: 1 }]);
        setItems([makeItem({ id: 1, mimeType: 'application/pdf', category: 'promo' })]);
        const { surface, categoryFilter } = createSurface({ kinds: ['image', 'video'] });
        categoryFilter.value = 'promo';

        // The state that says "nothing to pick here" is drawn instead of the grid
        expect(surface.currentFolderHoldsFiles.value).toBe(true);
        expect(surface.showBrowser.value).toBe(false);
    });

    it('an empty result of the filter is seen as a sign of its own', () => {
        setItems([makeItem({ id: 1, category: 'promo' })]);

        const { surface, categoryFilter } = createSurface();

        categoryFilter.value = 'news';

        expect(surface.filteredMediaItems.value).toEqual([]);
        expect(surface.hasFilteredItems.value).toBe(false);
        expect(surface.hasItems.value).toBe(true);
    });
});

describe('the media surface: a deleted folder', () => {
    it('the deletion of the open folder goes back to the root and spares the search', () => {
        const { categoryFilter, searchQuery, categoryActionsOptions, openCalls, folderNotices } =
            createSurface();

        categoryFilter.value = 'promo';
        searchQuery.value = 'баннер';
        categoryActionsOptions.onCategoryDeleted('promo', DELETION_NOTICE);

        // Only the command to open the root travels into the callback: the search string
        // is a filter of its own, and a deleted folder is none of its business
        expect(openCalls).toEqual([['all', 'баннер']]);
        expect(folderNotices).toEqual([DELETION_NOTICE]);
    });

    it('a picker counts the files of the whole library for the confirmation, not only its own', () => {
        setCategories([{ id: 1, slug: 'promo', label: 'Акции', description: '', sortOrder: 1 }]);
        setItems([
            makeItem({ id: 1, category: 'promo' }),
            makeItem({ id: 2, category: 'promo', mimeType: 'application/pdf', url: 'a.pdf' }),
        ]);

        const { surface, categoryActionsOptions } = createSurface({ kinds: ['image', 'video'] });

        // The card counts what the picker offers; the deletion takes the category off both
        expect(surface.folders.value[0]?.count).toBe(1);
        expect(categoryActionsOptions.resolveCategoryCount('promo')).toBe(2);
    });
});

describe('the media surface: two surfaces at once', () => {
    it('the filter of one is not the filter of the other', () => {
        setItems([makeItem({ id: 1, category: 'promo' }), makeItem({ id: 2, category: 'news' })]);

        const modal = createSurface();
        const section = createSurface();

        modal.categoryFilter.value = 'promo';
        section.categoryFilter.value = 'news';

        expect(modal.surface.filteredMediaItems.value.map((item) => item.id)).toEqual([1]);
        expect(section.surface.filteredMediaItems.value.map((item) => item.id)).toEqual([2]);
    });

    it('a deleted folder closes on the surface that showed it, and only there', () => {
        const modal = createSurface();
        const section = createSurface();

        modal.categoryFilter.value = 'promo';
        section.categoryFilter.value = 'news';
        modal.categoryActionsOptions.onCategoryDeleted('promo', DELETION_NOTICE);

        expect(modal.openCalls).toEqual([['all', '']]);
        expect(section.openCalls).toEqual([]);
        // The modal must not close over the section: a model kept at module level
        // would hand both surfaces one and the same reset
        expect(modal.categoryActionsOptions).not.toBe(section.categoryActionsOptions);
    });

    it('a refusal shown by one surface is not shown by the other', () => {
        const modal = createSurface();
        const section = createSurface();

        section.categoryActionsOptions.onError('The category could not be created');

        expect(section.errors).toEqual(['The category could not be created']);
        expect(modal.errors).toEqual([]);
    });
});
