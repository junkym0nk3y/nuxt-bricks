// #region Imports
// Types
import type { TPublishedPageSummary } from '../../../common/types/bricks-api';
import type { IUseBuilderPageLockOptions, IUseBuilderPageLockReturn } from '../types/composables';

// Utils
import { isPageClosedToEditor } from '../../publish/utils/pageAccessView';

// Vue
import { computed, onScopeDispose, ref, watch } from 'vue';

// Pinia
import { usePublishStore } from '../../publish/stores/publish';

// Composables
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';
// #endregion

/**
 * The lock of the builder over a page closed to this editor: while such a page is open,
 * the editing right of the builder is off and the builder behaves exactly as for a viewer
 * — the same switch every surface already reads, rather than a second check in each.
 *
 * While a session opens, the lock follows the row of the open page both ways: it is taken
 * as the page is taken (`startEditingPage`) by the row of the cached list, and let go
 * again if the point lookup of the opening says the page has been reopened. Once the
 * session is ready, it is only ever taken: a refused save or a re-read list that says the
 * author has closed the page locks the builder in the middle of the work, but a page
 * reopened meanwhile stays locked until it is opened anew. An editing right coming back
 * in the middle of a session came with a draft nobody had read — a session opened locked
 * reads none — and every path that removes a draft (the autosave of an unchanged canvas,
 * a save, a save as a copy) then took away the unfinished work of an earlier visit.
 *
 * The held lock outlives a moment without a page: a save as a copy empties
 * `editingPageId` for the time of its POST and puts it back on a refusal. Let go there, it
 * handed the editing right back for that time — the autosave of a move to another page
 * wrote the form of the copy over the draft of the original, and a refused copy came back
 * onto a page no longer locked.
 *
 * The watchers are synchronous: the opening reads the draft of the page right after it
 * has written the fresh access of the page into its row, by the editing right, and a
 * locked builder must read none — the draft of a closed page cannot be saved, and offering
 * it would only promise a save. The lock is let go with the scope: the dashboard never
 * takes it, and a lock left behind would keep it read-only.
 *
 * @param options - The readiness of the builder session.
 * @returns The page the builder is locked over.
 */
export function useBuilderPageLock(options: IUseBuilderPageLockOptions): IUseBuilderPageLockReturn {
    // #region Stores & Composables
    const publishStore = usePublishStore();
    const { viewer, setPageLocked } = useBuilderPermissions();
    // #endregion

    // #region Data
    // The page a ready session has found closed: it stays locked for the rest of that
    // session whatever its row says later
    const heldPageId = ref<string | number | null>(null);
    // #endregion

    // #region Computed
    const closedPage = computed<TPublishedPageSummary | null>(() => {
        const id = publishStore.editingPageId;

        if (id === null) {
            return null;
        }

        const page = publishStore.getPageById(id);

        return page && isPageClosedToEditor(viewer.value, page) ? page : null;
    });

    const lockedPage = computed<TPublishedPageSummary | null>(() => {
        if (closedPage.value) {
            return closedPage.value;
        }

        const heldId = heldPageId.value;
        const id = publishStore.editingPageId;

        if (heldId === null || (id !== null && String(heldId) !== String(id))) {
            return null;
        }

        return publishStore.getPageById(heldId) ?? null;
    });
    // #endregion

    // #region Lifecycle
    watch(
        [() => closedPage.value !== null, options.isSessionReady, () => publishStore.editingPageId],
        ([isClosed, isReady, editingId]) => {
            // An opening (or a session put out) starts from the row again
            if (!isReady) {
                heldPageId.value = null;
                return;
            }

            if (isClosed) {
                heldPageId.value = editingId;
                return;
            }

            // So does a move onto another page within the session — onto a saved copy,
            // for one. No page at all is not a move: see the held lock above
            if (
                heldPageId.value !== null &&
                editingId !== null &&
                String(heldPageId.value) !== String(editingId)
            ) {
                heldPageId.value = null;
            }
        },
        { immediate: true, flush: 'sync' }
    );

    watch(
        () => lockedPage.value !== null,
        (isLocked) => {
            setPageLocked(isLocked);
        },
        { immediate: true, flush: 'sync' }
    );

    onScopeDispose(() => {
        setPageLocked(false);
    });
    // #endregion

    return { lockedPage };
}
