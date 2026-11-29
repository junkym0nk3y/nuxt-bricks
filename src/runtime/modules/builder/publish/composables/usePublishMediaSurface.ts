// #region Imports
// Types
import type {
    IBricksMediaOptimization,
    IMediaItem,
    IMediaUpdateMetaRequest,
} from '../../../common/types/media';
import type {
    IUsePublishMediaSurfaceOptions,
    IUsePublishMediaSurfaceReturn,
} from '../types/composables';

// Utils
import { ALL_MEDIA_CATEGORIES_FILTER } from '../../../common/constants/mediaCategories';
import { DEFAULT_MEDIA_OPTIMIZATION } from '../../../common/constants/mediaOptimization';
import { getBricksErrorMessage } from '../../../common/utils/main';

// Vue
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';

// Pinia
import { useMediaStore } from '../../media/stores/media';

// Composables
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';
import { useBuilderToast } from '../../core/composables/useBuilderToast';
import { useMediaItemMove } from '../../media/composables/useMediaItemMove';
import { useMediaItemTrash } from '../../media/composables/useMediaItemTrash';
import { useMediaUpload } from '../../media/composables/useMediaUpload';
// #endregion

/**
 * The media library surface on the dashboard: the upload, the selected file and
 * the edits made to it.
 *
 * Lives in the dashboard host rather than in the section itself because the state
 * of the media library is torn between four places in the markup. The upload
 * button with the parameters popover stands in the header of the dashboard (where
 * "Create a page" stands for the pages), the folder list in its rail, the body of the
 * section draws the crumbs and the open folder, and the properties of the selected
 * file travel into the details panel — the same slot of the shell the page panel uses.
 * A section keeping this to itself would be able to hand the header neither the
 * progress nor the optimization parameters, and the rail no open folder.
 *
 * There is deliberately no store for it: the optimization parameters and the open
 * folder belong to the session of working with the media library rather than to the
 * library itself — leaving the section is obliged to return them to the defaults of
 * the config (`resetSurface`).
 *
 * @param options - Showing the toasts about refusals.
 * @returns The state of the media library and the actions on a file.
 */
export function usePublishMediaSurface(
    options: IUsePublishMediaSurfaceOptions
): IUsePublishMediaSurfaceReturn {
    // #region Data
    const { t } = useI18n();
    const mediaStore = useMediaStore();
    const { canEdit } = useBuilderPermissions();
    const { showActionToast } = useBuilderToast();
    const { moveItemToFolder } = useMediaItemMove({
        onError: (message: string) => options.onNotify(message, 'error'),
    });
    const { moveToTrash } = useMediaItemTrash({
        onError: (message: string) => options.onNotify(message, 'error'),
        onRestored: (message: string) => options.onNotify(message, 'success'),
        onTrashed: (offer) =>
            showActionToast({
                message: offer.message,
                actionLabel: offer.actionLabel,
                variant: 'success',
                duration: offer.duration,
                onAction: offer.undo,
            }),
    });

    const categoryFilter = ref<string>(ALL_MEDIA_CATEGORIES_FILTER);
    const selectedItemId = ref<number | null>(null);
    const previewItem = ref<IMediaItem | null>(null);
    /** The trash is open in place of the library; see `setTrashOpen` */
    const isTrashOpen = ref(false);

    /**
     * The upload parameters. Initialized with the shared defaults and covered with
     * the defaults of the config right after `useMediaUpload` — there is nowhere to
     * take the config from any earlier, and the ref cannot be declared any later:
     * the composable reads it inside a callback.
     */
    const uploadOptimization = ref<IBricksMediaOptimization>({ ...DEFAULT_MEDIA_OPTIMIZATION });

    /** The list read in flight; `null` — no read is running. See `ensureMedia` */
    let pendingLoad: Promise<void> | null = null;

    const {
        maxImageSizeMb,
        maxVideoSizeMb,
        maxDocumentSizeMb,
        defaultOptimization,
        uploadProgress,
        uploadFiles,
    } = useMediaUpload({
        resolveCategory: resolveUploadCategory,
        resolveOptimization: () => uploadOptimization.value,
        onError: (message: string) => options.onNotify(message, 'error'),
    });

    uploadOptimization.value = { ...defaultOptimization };
    // #endregion

    // #region Computed
    /**
     * The selected file comes from the store rather than as a snapshot taken at the
     * moment of the click: the details panel is obliged to see the result of a PATCH
     * and the disappearance of the file after a deletion.
     */
    const selectedItem = computed<IMediaItem | null>(
        () => mediaStore.items.find((item) => item.id === selectedItemId.value) ?? null
    );

    /**
     * The counter of the rail. `null` until the first successful answer: the length
     * of the list says nothing about the contents of the media library on its own —
     * a file just uploaded lies in it before any GET at all.
     */
    const mediaCount = computed<number | null>(() =>
        mediaStore.hasLoadedItemsSnapshot ? mediaStore.items.length : null
    );

    // #endregion

    // #region Methods
    /**
     * The category of the files being uploaded — the open folder. At the root a file
     * is saved with no category and lies at the root.
     *
     * @returns The slug of the category, or null.
     */
    function resolveUploadCategory(): string | null {
        return categoryFilter.value !== ALL_MEDIA_CATEGORIES_FILTER ? categoryFilter.value : null;
    }

    /**
     * Reads the file list unless a trustworthy snapshot is in already.
     *
     * A refusal stays a toast and does not carry the section away: the media library
     * is not the section worth bringing the dashboard down for, and the retry
     * arrives with the next opening.
     */
    async function ensureMedia(): Promise<void> {
        if (mediaStore.hasLoadedItemsSnapshot) {
            return;
        }

        // A second entry into the section waits for the read already in flight
        // instead of starting one of its own. The store deliberately does not do
        // that: the list is latest-wins by the request number — the modal is obliged
        // to read anew on every opening. Here two parallel reads would give both an
        // extra GET and something worse: a late refusal would devalue a success
        // that had already arrived, and no snapshot would be left at all
        if (pendingLoad) {
            return pendingLoad;
        }

        pendingLoad = mediaStore
            .loadItems()
            .catch((error: unknown) => {
                options.onNotify(
                    getBricksErrorMessage(error, t('bricks.media.loadFailedCheckDb')),
                    'error'
                );
            })
            .finally(() => {
                pendingLoad = null;
            });

        return pendingLoad;
    }

    /**
     * Uploads a batch of files.
     *
     * The rights check is not a duplicate of the hidden button: the drop target
     * catches a drag over the whole grid of the section and would stay a working
     * entrance into the upload for a role the button has already been taken away
     * from.
     *
     * @param files - The files picked or dropped.
     */
    async function handleUploadFiles(files: File[]): Promise<void> {
        if (!canEdit.value) {
            return;
        }

        await uploadFiles(files);
    }

    /**
     * Takes the optimization parameters from the popover in the header.
     *
     * @param value - The new parameters.
     */
    function setOptimization(value: IBricksMediaOptimization): void {
        uploadOptimization.value = value;
    }

    /**
     * Opens the details panel of a file.
     *
     * @param item - The selected file.
     */
    function selectItem(item: IMediaItem): void {
        selectedItemId.value = item.id;
    }

    /**
     * Closes the details panel.
     */
    function closeDetails(): void {
        selectedItemId.value = null;
    }

    /**
     * Opens a file full screen.
     *
     * @param item - The file.
     */
    function openPreview(item: IMediaItem): void {
        previewItem.value = item;
    }

    /**
     * Opens the selected file full screen.
     */
    function previewSelected(): void {
        if (selectedItem.value) {
            previewItem.value = selectedItem.value;
        }
    }

    /**
     * Closes the full-screen view.
     */
    function closePreview(): void {
        previewItem.value = null;
    }

    /**
     * Opens a folder of the library: the cards and the crumbs of the section and the
     * folder list of the rail all lead here. It leads out of the trash as well — the rail
     * item of the section is the way back from either.
     *
     * @param folder - A slug, or the root value.
     */
    function openFolder(folder: string): void {
        categoryFilter.value = folder;
        isTrashOpen.value = false;
    }

    /**
     * Opens or closes the trash. Opening it closes the details panel: the panel edits a
     * file of the library, and none of the trash rows is one.
     *
     * @param value - Whether the trash is open.
     */
    function setTrashOpen(value: boolean): void {
        isTrashOpen.value = value;

        if (value) {
            selectedItemId.value = null;
        }
    }

    /**
     * Saves the edit of the name and the alt of the selected file; a refusal becomes
     * a toast.
     *
     * @param meta - The changed fields.
     */
    async function updateMeta(meta: IMediaUpdateMetaRequest): Promise<void> {
        const item = selectedItem.value;

        if (!item || !canEdit.value) {
            return;
        }

        try {
            await mediaStore.updateItemMeta(item.id, meta);
        } catch (error: unknown) {
            options.onNotify(
                getBricksErrorMessage(error, t('bricks.media.updateMetaFailed')),
                'error'
            );
        }
    }

    /**
     * Moves the selected file into another folder; `null` takes it to the root. Goes
     * through the same queue as a drag of the file: sent next to a drag still in flight,
     * the PATCH of the select could land first and be overwritten by the older drag.
     *
     * @param category - The new category, or null.
     */
    async function updateCategory(category: string | null): Promise<void> {
        const item = selectedItem.value;

        if (!item) {
            return;
        }

        await moveItemToFolder(item.id, category ?? ALL_MEDIA_CATEGORIES_FILTER);
    }

    /**
     * Moves the selected file to the trash, with no confirmation: the toast that reports it
     * offers to take it back, and the trash keeps it after that. The details panel closes —
     * its file has left the library.
     */
    async function trashSelected(): Promise<void> {
        const id = selectedItemId.value;

        if (id !== null && (await moveToTrash(id))) {
            selectedItemId.value = null;
        }
    }

    /**
     * Resets the session of working with the media library: leaving the section is
     * obliged to return the folder, the selection and the upload parameters to their
     * initial values — otherwise the next opening would show the wrong folder and
     * would upload files with the wrong settings.
     *
     * The trash closes along with them: coming back to the section starts at the root
     * of the library, as it does after a folder.
     */
    function resetSurface(): void {
        categoryFilter.value = ALL_MEDIA_CATEGORIES_FILTER;
        isTrashOpen.value = false;
        selectedItemId.value = null;
        previewItem.value = null;
        uploadOptimization.value = { ...defaultOptimization };
    }
    // #endregion

    return {
        categoryFilter,
        maxImageSizeMb,
        maxVideoSizeMb,
        maxDocumentSizeMb,
        defaultOptimization,
        uploadOptimization,
        uploadProgress,
        selectedItemId,
        selectedItem,
        previewItem,
        mediaCount,
        isTrashOpen,
        ensureMedia,
        uploadFiles: handleUploadFiles,
        setOptimization,
        selectItem,
        closeDetails,
        openPreview,
        previewSelected,
        closePreview,
        openFolder,
        setTrashOpen,
        updateMeta,
        updateCategory,
        trashSelected,
        resetSurface,
    };
}
