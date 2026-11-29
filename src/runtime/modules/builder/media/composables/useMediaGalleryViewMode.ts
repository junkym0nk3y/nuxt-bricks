// #region Imports
// Types
import type { TBrickDemoValues } from '../../../common/types/index';
import type { IMediaGalleryViewMode } from '../types/composables';
import type { TMediaGallerySort, TMediaGalleryView } from '../types/media';

// Vue
import { onMounted, ref } from 'vue';
// #endregion

// #region Constants
const VIEW_STORAGE_KEY = 'bricks-media-view';
const SORT_STORAGE_KEY = 'bricks-media-sort';

/**
 * The view itself, one for every surface of the page. A ref per call kept the modal on
 * the view it had read at its own mount: the dashboard keeps the modal mounted after
 * the first opening, so a switch to the table in the section left the next picker in
 * the grid. Only a click writes it, and a click happens in the browser — the server
 * never moves it off the grid, so one request cannot leak a view into another.
 */
const sharedView = ref<TMediaGalleryView>('grid');

/**
 * The order, shared the same way and for the same reason. The default is the order the
 * server lists the files in, so the first frame does not reshuffle them.
 */
const sharedSort = ref<TMediaGallerySort>('recent');
// #endregion

/**
 * Whether a stored value is a view the gallery knows.
 *
 * @param value - The value read from the storage.
 * @returns Whether it is a view.
 */
function isMediaGalleryView(value: unknown): value is TMediaGalleryView {
    return value === 'grid' || value === 'list';
}

/**
 * Whether a value is an order the gallery knows.
 *
 * @param value - The value read from the storage or reported by the select.
 * @returns Whether it is an order.
 */
function isMediaGallerySort(value: unknown): value is TMediaGallerySort {
    return value === 'recent' || value === 'name' || value === 'type';
}

/**
 * Writes a preference to the storage of the browser.
 *
 * @param key - The key of the preference.
 * @param value - Its value.
 */
function storePreference(key: string, value: string): void {
    try {
        window.localStorage.setItem(key, value);
    } catch {
        // The storage is closed — the preference lives until the page is left
    }
}

/**
 * Reads a preference from the storage of the browser.
 *
 * @param key - The key of the preference.
 * @returns The stored value; null — none, or the storage is closed.
 */
function readPreference(key: string): string | null {
    try {
        return window.localStorage.getItem(key);
    } catch {
        return null;
    }
}

/**
 * The view of the media library — the grid of tiles or the table — and the order of
 * the files in it.
 *
 * Remembered by the browser for the whole library rather than per folder: the person
 * picks the view and the order by the task (looking for a picture, comparing sizes,
 * finding the last upload), not by the folder. The storage is a convenience and nothing
 * more — a private window or blocked site data leaves the defaults, which is why every
 * access is wrapped. It is read on mount rather than in setup: a value read during
 * setup would differ from the markup the server rendered.
 *
 * @returns The current view and order with their setters.
 */
export function useMediaGalleryViewMode(): IMediaGalleryViewMode {
    // #region Methods
    /**
     * Switches the view and remembers it.
     *
     * @param value - The picked view.
     */
    function setView(value: string): void {
        if (!isMediaGalleryView(value)) {
            return;
        }

        sharedView.value = value;
        storePreference(VIEW_STORAGE_KEY, value);
    }

    /**
     * Switches the order and remembers it.
     *
     * @param value - The value of the order select.
     */
    function setSort(value: TBrickDemoValues | null): void {
        if (!isMediaGallerySort(value)) {
            return;
        }

        sharedSort.value = value;
        storePreference(SORT_STORAGE_KEY, value);
    }
    // #endregion

    // #region Lifecycle
    onMounted(() => {
        const storedView = readPreference(VIEW_STORAGE_KEY);
        const storedSort = readPreference(SORT_STORAGE_KEY);

        if (isMediaGalleryView(storedView)) {
            sharedView.value = storedView;
        }

        if (isMediaGallerySort(storedSort)) {
            sharedSort.value = storedSort;
        }
    });
    // #endregion

    return { view: sharedView, setView, sort: sharedSort, setSort };
}
