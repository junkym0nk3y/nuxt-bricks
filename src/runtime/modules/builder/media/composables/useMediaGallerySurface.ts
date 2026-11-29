// #region Imports
// Types
import type { IMediaCategory, IMediaItem } from '../../../common/types/media';
import type {
    IMediaFolderDeletionNotice,
    IMediaGallerySurface,
    IMediaGallerySurfaceOptions,
    IMediaSearchFound,
} from '../types/composables';
import type { IMediaFolderEntry, TMediaFolderSearchState } from '../types/media';

// Utils
import { ALL_MEDIA_CATEGORIES_FILTER } from '../../../common/constants/mediaCategories';
import { matchesMediaPickFilter } from '../../../common/utils/mediaKind';
import { sortMediaFolders, sortMediaItems } from '../utils/mediaSort';

// Vue
import { computed, ref, watch } from 'vue';

// Pinia
import { useMediaStore } from '../stores/media';
import { useMediaCategoriesStore } from '../stores/mediaCategories';

// Composables
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';
import { useMediaCategoryActions } from './useMediaCategoryActions';
import { useMediaGalleryViewMode } from './useMediaGalleryViewMode';
import { useMediaItemMove } from './useMediaItemMove';
// #endregion

/**
 * The model of a media library surface: the folders, the filtered list of the open
 * folder and the actions over the folders.
 *
 * A folder is a category of the library, one level deep. The root holds the folder
 * cards and the files with no category; a folder holds its files. A search string
 * narrows the open level and hides no folder: at the root the files of the root are
 * filtered, and a folder with matching files inside is lit with the count of them while
 * the rest step back — the person sees where the files are and opens that folder, where
 * the same search goes on over its files. A search over the whole library at once mixed
 * the files of every folder in one list, and the crumbs could no longer tell where a
 * found file lies.
 *
 * One mechanism for two surfaces — the gallery modal and the "Media" section of the
 * dashboard. They differ in where the filter and the search string are held (refs of
 * the modal against props of the section) and in what they draw around the grid;
 * everything between those two ends used to stand in both controllers word for word.
 *
 * The lifecycle is deliberately left to the caller: the modal drops its filters and
 * its confirmations when it closes, and doing that from here would make closing the
 * modal reach into the section of the dashboard. The one exception is the field of a
 * new folder: it belongs to the root, so leaving the root for a folder or a search
 * closes it from here on both surfaces alike.
 *
 * @param options - Where the open folder and the search string come from, how the
 * root is returned to and where an error goes.
 * @returns The folders, the filtered list and the actions over the folders.
 */
export function useMediaGallerySurface(options: IMediaGallerySurfaceOptions): IMediaGallerySurface {
    // #region Data
    const mediaStore = useMediaStore();
    const categoriesStore = useMediaCategoriesStore();
    const { canEdit } = useBuilderPermissions();
    const { moveItemToFolder } = useMediaItemMove({ onError: options.onError });
    const { view, setView, sort, setSort } = useMediaGalleryViewMode();
    const isFolderCreateOpen = ref(false);
    // #endregion

    // #region Computed
    const mediaItems = computed<IMediaItem[]>(() => mediaStore.items);
    const isUploading = computed<boolean>(() => mediaStore.isUploading);
    const hasLibrarySnapshot = computed<boolean>(() => mediaStore.hasLoadedItemsSnapshot);

    /**
     * The files the surface offers at all. The counters and the "the library is empty"
     * state are computed off them rather than off the whole library: a gallery opened
     * for a document over a library of pictures has nothing to offer, and "nothing
     * found, reset the filter" would send the person to a filter that is not theirs to
     * reset.
     */
    const offeredItems = computed<IMediaItem[]>(() => {
        const pickFilter = options.pickFilter();

        return pickFilter
            ? mediaItems.value.filter((item) => matchesMediaPickFilter(item, pickFilter))
            : mediaItems.value;
    });
    const hasItems = computed<boolean>(() => offeredItems.value.length > 0);

    /**
     * How many files on offer each folder holds, by slug. Computed off the list already
     * loaded — there is no request of its own.
     */
    const categoryCounts = computed<Record<string, number>>(() =>
        offeredItems.value.reduce<Record<string, number>>((counts, item) => {
            if (item.category) {
                counts[item.category] = (counts[item.category] ?? 0) + 1;
            }

            return counts;
        }, {})
    );

    const totalSize = computed<number>(() =>
        mediaItems.value.reduce((sum, item) => sum + item.size, 0)
    );

    /**
     * The actions over the folders. The confirmation of a deletion counts the files of
     * the whole library, not those on offer like the counters of the cards: the
     * deletion takes the category off every file, and a picker of pictures would
     * understate it by the documents.
     */
    const categoryActions = useMediaCategoryActions({
        resolveCategoryCount: (slug: string) =>
            mediaItems.value.filter((item) => item.category === slug).length,
        onCategoryDeleted: handleCategoryDeleted,
        onError: options.onError,
    });

    const isSearching = computed<boolean>(() => options.searchQuery().trim() !== '');

    /** The search string as it is matched: trimmed and in lower case */
    const normalizedQuery = computed<string>(() => options.searchQuery().trim().toLowerCase());

    /**
     * How many files on offer each folder holds that match the search string, by slug;
     * empty without a search.
     */
    const categoryMatchCounts = computed<Record<string, number>>(() => {
        if (!normalizedQuery.value) {
            return {};
        }

        return offeredItems.value.reduce<Record<string, number>>((counts, item) => {
            if (item.category && matchesSearch(item)) {
                counts[item.category] = (counts[item.category] ?? 0) + 1;
            }

            return counts;
        }, {});
    });

    const folders = computed<IMediaFolderEntry[]>(() =>
        categoryActions.categories.value.map((category) => {
            const matchCount = categoryMatchCounts.value[category.slug] ?? 0;

            return {
                slug: category.slug,
                label: category.label,
                description: category.description ?? '',
                count: categoryCounts.value[category.slug] ?? 0,
                matchCount,
                searchState: resolveFolderSearchState(category, matchCount),
            };
        })
    );

    const currentFolder = computed<IMediaCategory | null>(() => {
        const filterValue = options.categoryFilter();

        return filterValue === ALL_MEDIA_CATEGORIES_FILTER
            ? null
            : (categoryActions.categories.value.find((category) => category.slug === filterValue) ??
                  null);
    });

    const visibleFolders = computed<IMediaFolderEntry[]>(() =>
        options.categoryFilter() === ALL_MEDIA_CATEGORIES_FILTER
            ? sortMediaFolders(folders.value, sort.value)
            : []
    );

    /**
     * Whether the list of folders is settled: read, or refused. A refusal settles it as
     * well — the views stop waiting for a list that is not coming.
     */
    const isFolderListSettled = computed<boolean>(
        () => categoriesStore.hasLoadedCategoriesSnapshot || categoriesStore.hasCategoriesLoadFailed
    );

    /**
     * The folders of the files as the views know them. A file whose category is not
     * among the known folders lies at the root: otherwise a file under a slug the list
     * no longer has would sit in no view at all and be found by a search only. After a
     * refused read that is every file of a folder — the root shows the whole library,
     * the way the old "All" tab did, rather than hiding the files of folders it cannot
     * show. Before the list is settled the category of a file is trusted as is — the
     * root would otherwise flash every file of every folder on the first frame.
     */
    const knownFolderSlugs = computed<Set<string> | null>(() =>
        isFolderListSettled.value
            ? new Set(categoryActions.categories.value.map((category) => category.slug))
            : null
    );

    /**
     * The folder a file lies in, as the views show it.
     *
     * @param item - The file.
     * @returns The slug of its folder; null — the root.
     */
    function resolveItemFolder(item: IMediaItem): string | null {
        if (!item.category) {
            return null;
        }

        return !knownFolderSlugs.value || knownFolderSlugs.value.has(item.category)
            ? item.category
            : null;
    }

    /**
     * The files of the open view: the files on offer in the open folder that match the
     * search string, in the picked order.
     */
    const filteredMediaItems = computed<IMediaItem[]>(() => {
        const filterValue = options.categoryFilter();
        const openFolder = filterValue === ALL_MEDIA_CATEGORIES_FILTER ? null : filterValue;

        const matched = offeredItems.value.filter(
            (item) => resolveItemFolder(item) === openFolder && matchesSearch(item)
        );

        return sortMediaItems(matched, sort.value);
    });

    /**
     * Whether the open folder holds any file of the library — not only one on offer.
     * A picker narrowed to one kind of files can find nothing in a folder that is not
     * empty, and "there are no files in the folder yet" would be untrue there.
     */
    const currentFolderHoldsFiles = computed<boolean>(() => {
        const slug = currentFolder.value?.slug;

        return Boolean(slug) && mediaItems.value.some((item) => resolveItemFolder(item) === slug);
    });

    const hasFilteredItems = computed<boolean>(() => filteredMediaItems.value.length > 0);
    /**
     * A muted folder is not content of a search: a view of nothing but muted folders is
     * "nothing found", and showing it would hide that behind the cards.
     */
    const hasBrowserContent = computed<boolean>(
        () =>
            hasFilteredItems.value ||
            visibleFolders.value.some((folder) => folder.searchState !== 'muted')
    );

    const searchFound = computed<IMediaSearchFound>(() => ({
        here: filteredMediaItems.value.length,
        inFolders: visibleFolders.value.reduce((sum, folder) => sum + folder.matchCount, 0),
    }));

    /**
     * Under a search, an empty view gives way to the "nothing found" state rather than
     * showing the upload tile: the tile alone would hide the reason the view looks empty.
     * The same goes for a folder that holds files but none on offer: a lone tile in a
     * picker hid "there is nothing to pick here", and the person went on looking for the
     * files they had put there.
     */
    const showBrowser = computed<boolean>(
        () =>
            hasBrowserContent.value ||
            isUploading.value ||
            isFolderCreateOpen.value ||
            (view.value === 'grid' &&
                currentFolder.value !== null &&
                canEdit.value &&
                !isSearching.value &&
                !currentFolderHoldsFiles.value)
    );
    // #endregion

    // #region Methods
    /**
     * Whether a file matches the search string: by its name or its alt, regardless of
     * case. Without a search every file matches.
     *
     * @param item - The file.
     */
    function matchesSearch(item: IMediaItem): boolean {
        const query = normalizedQuery.value;

        return (
            !query ||
            item.filename.toLowerCase().includes(query) ||
            item.alt.toLowerCase().includes(query)
        );
    }

    /**
     * How a folder answers the search string. A folder whose caption or description
     * matches is lit even with no matching file inside: the person typed the name of the
     * folder, and stepping it back would hide exactly what was asked for.
     *
     * @param category - The folder.
     * @param matchCount - How many files in it match.
     */
    function resolveFolderSearchState(
        category: IMediaCategory,
        matchCount: number
    ): TMediaFolderSearchState {
        const query = normalizedQuery.value;

        if (!query) {
            return 'none';
        }

        const matchesFolder =
            category.label.toLowerCase().includes(query) ||
            (category.description ?? '').toLowerCase().includes(query);

        return matchCount > 0 || matchesFolder ? 'match' : 'muted';
    }

    /**
     * Leaves a deleted folder for the root: otherwise the view would point at something
     * that is gone, and the grid would be left demonstratively empty. The outcome goes to
     * the surface, which words it in its own toast.
     *
     * Only the open folder is left, and only when it is the one that was deleted: the
     * search string is a filter of its own, and taking it down along the way would
     * throw away a query the deletion has nothing to do with.
     *
     * @param slug - The deleted folder.
     * @param notice - The outcome of the deletion.
     */
    function handleCategoryDeleted(slug: string, notice: IMediaFolderDeletionNotice): void {
        if (options.categoryFilter() === slug) {
            options.onOpenFolder(ALL_MEDIA_CATEGORIES_FILTER);
        }

        options.onFolderDeleted(notice);
    }

    /**
     * Opens a folder.
     *
     * @param slug - The folder.
     */
    function handleOpenFolder(slug: string): void {
        options.onOpenFolder(slug);
    }

    /** Goes back to the root of the library */
    function handleOpenRoot(): void {
        options.onOpenFolder(ALL_MEDIA_CATEGORIES_FILTER);
    }

    /**
     * Opens the field of a new folder. One name field at a time: two of them checked
     * their duplicates against the same list, and confirmed together before the first
     * answer they gave two folders of one caption.
     */
    function handleRequestFolderCreate(): void {
        categoryActions.handleCancelCategoryRename();
        isFolderCreateOpen.value = true;
    }

    /**
     * Opens the name field over a folder, closing the field of a new one.
     *
     * @param slug - The folder to rename.
     */
    function handleRequestCategoryRename(slug: string): void {
        isFolderCreateOpen.value = false;
        categoryActions.handleRequestCategoryRename(slug);
    }

    /** Closes the field of a new folder */
    function handleCancelFolderCreate(): void {
        isFolderCreateOpen.value = false;
    }

    /**
     * Creates a folder. The field closes without waiting for the answer: holding it
     * open for the duration of the request would hang the view, and on a success the
     * card shows up by itself anyway.
     *
     * @param label - The typed caption.
     */
    function handleCreateFolder(label: string): void {
        isFolderCreateOpen.value = false;
        categoryActions.handleCreateCategory(label);
    }
    // #endregion

    // #region Lifecycle
    // Coming back to the root must not find a field open with a stale caption. A change of
    // the look closes the fields too: it draws the view anew, and a field kept open came
    // back with the caption typed into it gone
    watch([() => options.categoryFilter(), isSearching, view], () => {
        isFolderCreateOpen.value = false;
        categoryActions.handleCancelCategoryRename();
    });

    // An open folder the settled list does not know leaves for the root. The deletion
    // made here is handled by `handleCategoryDeleted`; this one covers the folder gone
    // another way — deleted in another tab, or by a DELETE whose answer was lost to the
    // waiting ceiling — and found out by a reread. Without it the crumbs showed the
    // root, the folder cards stayed hidden as inside a folder, and an upload still went
    // to the slug that is gone.
    watch(
        () =>
            isFolderListSettled.value &&
            options.categoryFilter() !== ALL_MEDIA_CATEGORIES_FILTER &&
            currentFolder.value === null,
        (isOrphaned) => {
            if (isOrphaned) {
                options.onOpenFolder(ALL_MEDIA_CATEGORIES_FILTER);
            }
        },
        { immediate: true }
    );
    // #endregion

    return {
        ...categoryActions,
        mediaItems,
        offeredItems,
        isUploading,
        hasLibrarySnapshot,
        hasItems,
        folders,
        visibleFolders,
        currentFolder,
        currentFolderHoldsFiles,
        isSearching,
        totalSize,
        filteredMediaItems,
        hasFilteredItems,
        hasBrowserContent,
        searchFound,
        showBrowser,
        view,
        setView,
        sort,
        setSort,
        isFolderCreateOpen,
        handleOpenFolder,
        handleOpenRoot,
        handleRequestFolderCreate,
        handleCancelFolderCreate,
        handleCreateFolder,
        handleRequestCategoryRename,
        handleMoveItem: moveItemToFolder,
    };
}
