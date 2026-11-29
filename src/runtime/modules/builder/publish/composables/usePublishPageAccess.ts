// #region Imports
// Types
import type {
    IPageAccess,
    IPageAccessFields,
    IPageAccessUpdatePayload,
    IPageAccessUser,
} from '../../../common/types/pageAccess';
import type {
    IPageAccessRefusal,
    IPublishPageAccess,
    IPublishPageAccessOptions,
} from '../types/pageAccess';

// Utils
import {
    canChangePageAuthor,
    canEditPage,
    canManagePageAccess,
    isSamePageAccess,
    readPageAccessFields,
    toPageAccessFields,
} from '../../../common/utils/pageAccess';
import { getBricksErrorMessage } from '../../../common/utils/main';
import {
    fetchPageAccessCandidatesRequest,
    fetchPageAccessRequest,
    updatePageAccessRequest,
} from '../utils/publishApi';
import { writePageAccessInList } from '../utils/pagesListWrite';
import { isPageAccessDeniedError } from '../utils/requestErrors';

// Vue
import { computed, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

// Pinia
import { usePublishStore } from '../stores/publish';

// Composables
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';
import { useBuilderToast } from '../../core/composables/useBuilderToast';
// #endregion

/** The access fields while no page is open: nobody is its author, nothing is closed */
const NO_FIELDS: IPageAccessFields = {
    authorId: null,
    authorName: null,
    accessRestricted: false,
    editorIds: [],
};

// The queue of the writes lives beside the module rather than in the section: the undo of a
// removal runs from a toast that outlives the details panel, and kept per section it went
// out beside the change of the panel opened since, the answer arriving last putting back the
// list without the editor it had returned. Only a click starts a write, so the server never
// fills it.
//
// The pages whose access is being written. Per page: one flag for all of them turned the
// undo down quietly while a change of the page selected since was in flight
const savingPageIds = ref(new Set<number>());
// The last change queued for each page; the next one waits for it rather than being
// dropped as second — the undo of a removal, clicked while another change of the same
// page flew, closed its toast and sent nothing
const pendingChanges = new Map<number, Promise<boolean>>();
// The refused writes per page: the author the row named when the refusal came, and how many
// came. The refusal speaks of who manages the access, which the author alone decides, so a
// row naming that author is out of date until a write of the access answers: a publication
// toggle puts a new row with the same author, and a list read that left before the refusal
// brings it back whatever else changed meanwhile. Every section of the page reads its access
// anew on a refusal (the undo runs from a toast that outlives the details panel), and so does
// a section opened on such a row later. The list is neither read nor devalued: a read in the
// background moved the revision under the form open in the details panel, and a devalued one
// left the reload after a revision conflict without the fresh revision
const refusals = reactive(new Map<number, IPageAccessRefusal>());

/**
 * The access of one page: who its author is, whether it is closed, who is on its list,
 * and the writes of all three.
 *
 * What the screen decides by — may I edit it, may I change who edits it — is read out
 * of the access fields of the list row, so it is known at once, before the full access
 * (the people behind the ids) has been read; once it has, the full access decides. The
 * full access is read on demand: the section of the details panel is collapsed by
 * default, and a request per selected page for a list nobody opened would be spent for
 * nothing.
 *
 * Every write answers with the access after it, and that answer goes both into the
 * section and into the row of the list — the row carries the lock and the "Mine"
 * filter, and the endpoint answers with the access alone. A refused write has every
 * section of the page read the access anew instead, and so does a section opened on a row
 * naming the refused author later.
 *
 * @param options - The page whose access is shown.
 * @returns The access, the rights over it and its writes.
 */
export function usePublishPageAccess(options: IPublishPageAccessOptions): IPublishPageAccess {
    // #region Data
    const { t } = useI18n();
    const publishStore = usePublishStore();
    const { viewer } = useBuilderPermissions();
    const { showToast, showActionToast } = useBuilderToast();

    const access = ref<IPageAccess | null>(null);
    const isLoading = ref(false);
    const candidates = ref<IPageAccessUser[]>([]);
    const isCandidatesLoading = ref(false);
    // The number of the last access read: a selection switched while a read flies would
    // otherwise show the people of the previous page under the next one
    let accessRequestId = 0;
    // The rights are being read anew after a refusal: the controls stay busy until the last
    // read lands. Let go with the end of the refused write, or with a read cut off by a later
    // one, they offered the former author one more refusal
    const isRecheckingRights = ref(false);
    // #endregion

    // #region Computed
    // The full access, once read, is the fresher word: the row is as old as the list. Decided
    // by the row alone, a former author kept the switch and the buttons after the page had
    // changed hands, while the section already named the new author and every step of
    // theirs was refused
    const fields = computed<IPageAccessFields>(() => {
        const page = options.page();

        if (!page) {
            return NO_FIELDS;
        }

        return access.value ? toPageAccessFields(access.value) : readPageAccessFields(page);
    });

    const isAvailable = computed<boolean>(() => viewer.value.userId !== null);
    const canEdit = computed<boolean>(() => canEditPage(viewer.value, fields.value));
    const canManage = computed<boolean>(
        () => isAvailable.value && canManagePageAccess(viewer.value, fields.value)
    );
    const canChangeAuthor = computed<boolean>(() => canChangePageAuthor(viewer.value));
    const isSaving = computed<boolean>(() => {
        const page = options.page();

        return page ? savingPageIds.value.has(page.id) || isRecheckingRights.value : false;
    });
    // #endregion

    // #region Methods
    /**
     * Reads the full access of the page.
     */
    async function loadAccess(): Promise<void> {
        const page = options.page();

        if (!page || !isAvailable.value) {
            return;
        }

        const requestId = ++accessRequestId;
        isLoading.value = true;

        try {
            const loaded = await fetchPageAccessRequest(page.id);

            if (requestId === accessRequestId) {
                access.value = loaded;
            }
        } catch (error: unknown) {
            console.error('[Publish] Failed to load page access:', error);

            if (requestId === accessRequestId) {
                showToast(t('bricks.publish.access.toasts.loadFailed'), 'error');
            }
        } finally {
            if (requestId === accessRequestId) {
                isLoading.value = false;
            }
        }
    }

    /**
     * Reads the accounts that may be let in or named the author. Read once: the list
     * of editors of a project changes far more rarely than a picker opens.
     */
    async function loadCandidates(): Promise<void> {
        if (candidates.value.length > 0 || isCandidatesLoading.value) {
            return;
        }

        isCandidatesLoading.value = true;

        try {
            candidates.value = await fetchPageAccessCandidatesRequest();
        } catch (error: unknown) {
            console.error('[Publish] Failed to load access candidates:', error);
            showToast(t('bricks.publish.access.toasts.loadFailed'), 'error');
        } finally {
            isCandidatesLoading.value = false;
        }
    }

    /**
     * Queues a change of the access: the changes of one page go out one after another (see
     * `pendingChanges`), those of different pages side by side.
     *
     * The page is named by the caller rather than read out of the selection here: the
     * undo of a removal runs from a toast that outlives the selection, and reading the
     * page at that moment let the editor back into whatever page was selected by then —
     * on a closed one, a right to write it.
     *
     * @param pageId - The page the change is for.
     * @param payload - The change.
     * @returns Whether the server took it.
     */
    function applyChange(pageId: number, payload: IPageAccessUpdatePayload): Promise<boolean> {
        const previous = pendingChanges.get(pageId) ?? Promise.resolve(true);
        const change = previous.then(() => sendChange(pageId, payload));

        pendingChanges.set(pageId, change);
        savingPageIds.value.add(pageId);

        return change.finally(() => {
            if (pendingChanges.get(pageId) === change) {
                pendingChanges.delete(pageId);
                savingPageIds.value.delete(pageId);
            }
        });
    }

    /**
     * Sends one change of the access and takes its answer into the section and the list.
     * It never throws: a refusal is told in a toast and comes back as `false`.
     *
     * @param pageId - The page the change is for.
     * @param payload - The change.
     * @returns Whether the server took it.
     */
    async function sendChange(pageId: number, payload: IPageAccessUpdatePayload): Promise<boolean> {
        try {
            const updated = await updatePageAccessRequest(pageId, payload);

            // A read of this page that left before the change must not overwrite the
            // answer. A read of another page selected meanwhile is left alone: it is
            // the one the section is waiting for
            if (options.page()?.id === pageId) {
                accessRequestId += 1;
                isLoading.value = false;
                access.value = updated;
            }

            writePageAccessInList(publishStore, pageId, updated);
            refusals.delete(pageId);

            return true;
        } catch (error: unknown) {
            console.error('[Publish] Failed to update page access:', error);

            const isDenied = isPageAccessDeniedError(error);

            // The common text of the refusal speaks of a save of the page; here it was
            // the access, and only its author or an admin changes that
            showToast(
                isDenied
                    ? t('bricks.publish.access.toasts.manageDenied')
                    : getBricksErrorMessage(error, t('bricks.publish.access.toasts.saveFailed')),
                'error'
            );

            // A refusal says the row is out of date (see `refusals`): the access is read anew,
            // and the controls follow it rather than inviting the same refusal
            const row = isDenied ? publishStore.getPageById(pageId) : undefined;

            if (row) {
                refusals.set(pageId, {
                    authorId: readPageAccessFields(row).authorId,
                    count: (refusals.get(pageId)?.count ?? 0) + 1,
                });
            }

            return false;
        }
    }

    /** Tells whether the row shown here names the author a write was refused under */
    function isRowRefused(): boolean {
        const page = options.page();
        const refusal = page ? refusals.get(page.id) : undefined;

        return page && refusal ? readPageAccessFields(page).authorId === refusal.authorId : false;
    }

    /**
     * Reads the access anew with the controls busy until the last read of the section
     * lands (see `isRecheckingRights`).
     */
    function recheckRights(): void {
        loadAccess().catch((error: unknown) => {
            console.error('[Publish] Failed to reload page access:', error);
        });
        // The read sets its flag before its request: no flag — no read has started
        isRecheckingRights.value = isLoading.value;
    }

    /**
     * Closes or opens the access of the page.
     *
     * @param value - Whether only the author, the list and the admins may edit it.
     */
    async function setRestricted(value: boolean): Promise<void> {
        const page = options.page();

        if (page) {
            await applyChange(page.id, { accessRestricted: value });
        }
    }

    /**
     * Lets an editor into the page.
     *
     * @param user - The editor.
     */
    async function addEditor(user: IPageAccessUser): Promise<void> {
        const page = options.page();

        if (page) {
            await applyChange(page.id, { addEditorIds: [user.id] });
        }
    }

    /**
     * Takes an editor off the list, offering the way back with a toast: the step is
     * reversible, so it asks for no confirmation — a dialog on every cross would only
     * be in the way.
     *
     * @param user - The editor.
     */
    async function removeEditor(user: IPageAccessUser): Promise<void> {
        const page = options.page();

        if (!page) {
            return;
        }

        const pageId = page.id;
        const isRemoved = await applyChange(pageId, { removeEditorIds: [user.id] });

        if (!isRemoved) {
            return;
        }

        showActionToast({
            message: t('bricks.publish.access.toasts.editorRemoved', {
                name: user.displayName || user.username,
            }),
            actionLabel: t('bricks.publish.access.toasts.undo'),
            variant: 'success',
            onAction: () => {
                applyChange(pageId, { addEditorIds: [user.id] }).catch((error: unknown) => {
                    console.error('[Publish] Failed to undo editor removal:', error);
                });
            },
        });
    }

    /**
     * Names the author of the page; the former one stays on the list (the server
     * keeps them there).
     *
     * @param user - The new author.
     */
    async function changeAuthor(user: IPageAccessUser): Promise<void> {
        const page = options.page();

        if (!page) {
            return;
        }

        const isChanged = await applyChange(page.id, { authorId: user.id });

        if (isChanged) {
            showToast(
                t('bricks.publish.access.toasts.authorChanged', {
                    name: user.displayName || user.username,
                }),
                'success'
            );
        }
    }
    // #endregion

    // #region Lifecycle
    // Another page selected — the people of the previous one go away at once rather
    // than standing under the next one until a read. Synchronously: the rights of the
    // section are read out of `access` too, and for a moment they would otherwise be the
    // rights of the previous page. A row naming the refused author is read at once
    watch(
        () => options.page()?.id,
        () => {
            accessRequestId += 1;
            access.value = null;
            isLoading.value = false;
            isRecheckingRights.value = false;

            if (isRowRefused()) {
                recheckRights();
            }
        },
        { flush: 'sync' }
    );

    // A row fresher than the access read (the list read anew after somebody else's change)
    // has the read repeated: deciding by the access read before, the section locked its own
    // controls, and no refusal was left to bring it up to date. A change made here writes the
    // same into both, and nothing is re-read. A read still in flight is repeated whatever the
    // row says: its late answer laid an older author over the fresh row, also over a row that
    // came back to the access read before the read. An unchanged row proves nothing either: a
    // list read after the access is fresher even so (the page handed over and back). Another
    // page selected is left to the watcher above
    watch(
        () => {
            const page = options.page();

            return page ? { id: page.id, fields: readPageAccessFields(page) } : null;
        },
        (row, previousRow) => {
            if (!row || !previousRow || row.id !== previousRow.id) {
                return;
            }

            const isStale =
                isLoading.value ||
                (access.value !== null &&
                    !isSamePageAccess(row.fields, toPageAccessFields(access.value)));

            if (!isStale) {
                return;
            }

            loadAccess().catch((error: unknown) => {
                console.error('[Publish] Failed to reload page access:', error);
            });
        }
    );

    // A refusal on the page shown here, from any section: the access is read anew by the number
    // of this section, so a later read wins. Synchronously, so the controls are busy before the
    // refused write lets them go. The raw count, whatever the row: a row come back to the
    // refused author is read by the watcher of the row, and two reads let a failed second one
    // drop the answer of the first. Another page is left to the watcher of the id
    watch(
        () => {
            const id = options.page()?.id;

            return [id, id === undefined ? 0 : (refusals.get(id)?.count ?? 0)] as const;
        },
        ([id, refusals], [previousId, previousRefusals]) => {
            if (id !== undefined && id === previousId && refusals > previousRefusals) {
                recheckRights();
            }
        },
        { flush: 'sync' }
    );

    // The last read of the section has landed, or a write answered: the rights are known again
    watch(
        isLoading,
        (loading) => {
            if (!loading) {
                isRecheckingRights.value = false;
            }
        },
        { flush: 'sync' }
    );

    // Opened on a row naming the refused author: the row is known to be out of date
    if (isRowRefused()) {
        recheckRights();
    }
    // #endregion

    return {
        fields,
        access,
        isLoading,
        candidates,
        isCandidatesLoading,
        isSaving,
        isAvailable,
        canEdit,
        canManage,
        canChangeAuthor,
        loadAccess,
        loadCandidates,
        setRestricted,
        addEditor,
        removeEditor,
        changeAuthor,
    };
}
