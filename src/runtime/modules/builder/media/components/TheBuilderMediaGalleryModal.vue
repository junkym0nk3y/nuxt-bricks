<script setup lang="ts">
/**
 * @description The media library as a modal: the header with the search and the upload,
 * the toolbar with the crumbs of the folders, the grid, the footer with the meta panel of
 * the selected file, and the full-screen preview over all of it.
 *
 * The modal is where picking a file is a step inside some other work — the sidebar of the
 * builder, the OG image of a page. The manager of the dashboard is a section of its own,
 * `TheBuilderMediaSection`; the two share the composables and the children, not the
 * surface.
 *
 * The summary of the library and the drag hint share one line of the subtitle: the hint
 * has to be visible at all times, the permanent upload zone that used to announce itself
 * being gone. Uploading is a write, so its controls go to a role that has one. The
 * folders, the filtered list and the actions over the folders come out of
 * `useMediaGallerySurface` — the model shared with `TheBuilderMediaSection`; as there,
 * folders are entered through the cards and left through the crumbs.
 *
 * A picker offers only the files its caller can put to use (`pickFilter`): a picture or a
 * video for an image property, a document for a file property, anything for a link in
 * text.
 *
 * The content of the view is swapped with a dissolve: switching a folder used to
 * replace the grid instantly, and against a layout that did not move (six tiles before,
 * six after) there was no seeing that the list had been refreshed at all. The key is the
 * folder and the look, without the search query: on the query the grid would be rebuilt
 * letter by letter and would blink at every keystroke. Nor is the order in it: the tiles
 * are reordered in place, and a rebuild of the view took down the field of a new folder
 * with the caption typed into it. The drop target covers
 * the view alone: the crumbs have to stay visible, they being what tells which folder
 * the files will go into.
 *
 * Decisions held by the style section: the area of the grid is the positioning container
 * of the drop target, so it stretches over the grid's place rather than over the whole
 * content of the modal; and the band at the bottom is one of metadata rather than one of
 * actions — the properties panel of the selected file lives inside it, which is why
 * `BricksModalFooter`, being about buttons, does not fit. Its height comes from its
 * content: one hint row with nothing selected, two with a file.
 */

// #region Imports

// Types
import type {
    IBricksMediaOptimization,
    IMediaGalleryPickFilter,
    IMediaItem,
    IMediaUpdateMetaRequest,
} from '../../../common/types/media';
import type { IMediaGalleryProps, IMediaGalleryEmits, TMediaNotifyVariant } from '../types/media';

// Utils
import { ALL_MEDIA_CATEGORIES_FILTER } from '../../../common/constants/mediaCategories';
import { DEFAULT_MEDIA_OPTIMIZATION } from '../../../common/constants/mediaOptimization';
import { MEDIA_PICK_FILTER_VISUAL } from '../../../common/constants/mediaDocuments';
import { getBricksErrorMessage } from '../../../common/utils/main';
import { formatFileSize } from '../utils/formatFileSize';

// Vue
import { ref, computed, watch, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';

// Pinia
import { useMediaStore } from '../stores/media';
import { useMediaCategoriesStore } from '../stores/mediaCategories';

// Composables
import { useMediaUpload } from '../composables/useMediaUpload';
import { useMediaGalleryFileDrop } from '../composables/useMediaGalleryFileDrop';
import { useMediaGallerySurface } from '../composables/useMediaGallerySurface';
import { useMediaItemTrash } from '../composables/useMediaItemTrash';
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';

// Components
import BricksButton from '../../../ui/base/button/BricksButton.vue';
import BricksModal from '../../../ui/base/modal/BricksModal.vue';
import BricksModalHeader from '../../../ui/base/modal/BricksModalHeader.vue';
import BricksToast from '../../../ui/feedback/BricksToast.vue';
import BricksSearchInput from '../../../ui/inputs/BricksSearchInput.vue';
import BricksEmptyState from '../../../ui/feedback/BricksEmptyState.vue';
import BuilderMediaGalleryBrowser from './BuilderMediaGalleryBrowser.vue';
import BuilderMediaGalleryUploadControls from './BuilderMediaGalleryUploadControls.vue';
import BuilderMediaGalleryDropOverlay from './BuilderMediaGalleryDropOverlay.vue';
import BuilderMediaGalleryFolderDeleteModal from './BuilderMediaGalleryFolderDeleteModal.vue';
import BuilderMediaGalleryFolderDescription from './BuilderMediaGalleryFolderDescription.vue';
import BuilderMediaGalleryToolbar from './BuilderMediaGalleryToolbar.vue';
import BuilderMediaGalleryMetaPanel from './BuilderMediaGalleryMetaPanel.vue';
import BuilderMediaGalleryPreviewLightbox from './BuilderMediaGalleryPreviewLightbox.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IMediaGalleryProps>(), {
    context: 'manager',
    pickFilter: null,
});
// #endregion

// #region Emits
const emit = defineEmits<IMediaGalleryEmits>();
// #endregion

// #region Data
const { t } = useI18n();
const mediaStore = useMediaStore();
const categoriesStore = useMediaCategoriesStore();
const { canEdit } = useBuilderPermissions();
const selectedItemId = ref<number | null>(null);
const categoryFilter = ref<string>(ALL_MEDIA_CATEGORIES_FILTER);
const searchQuery = ref('');
const previewItem = ref<IMediaItem | null>(null);
const toastVisible = ref(false);
const toastMessage = ref('');
const toastVariant = ref<TMediaNotifyVariant>('error');
/** The "Undo" of a deleted file: the caption and the handler; empty — a plain toast */
const toastActionLabel = ref('');
const toastAction = ref<(() => void) | null>(null);
const toastDuration = ref<number | undefined>(undefined);
/**
 * Remounts the toast for every new message: reka restarts the timer only when the visibility
 * or the duration changes, so a second deletion made while the first toast was up got the
 * remaining seconds of the first one to take its file back
 */
const toastKey = ref(0);
const uploadControlsRef = ref<InstanceType<typeof BuilderMediaGalleryUploadControls> | null>(null);

/**
 * The upload parameters live in the modal rather than in the store: they belong to a
 * session of work with the gallery and not to the library itself, and on a new opening
 * they are obliged to go back to the defaults of the config. They start out as the shared
 * defaults and are covered with the config's right after `useMediaUpload` — there is
 * nowhere to take the config from any earlier, and the ref cannot be declared any later:
 * the composable reads it inside a callback.
 */
const uploadOptimization = ref<IBricksMediaOptimization>({ ...DEFAULT_MEDIA_OPTIMIZATION });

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
    resolvePickFilter,
    onError: showToast,
});

uploadOptimization.value = { ...defaultOptimization };

const {
    draggedFileCount,
    isDraggingFiles,
    handleDragOver,
    handleDragEnter,
    handleDragLeave,
    handleDrop,
    resetFileDrop,
} = useMediaGalleryFileDrop({ onFiles: handleUpload });

const { moveToTrash } = useMediaItemTrash({
    onError: showToast,
    onRestored: (message: string) => showToast(message, 'success'),
    onTrashed: (offer) => {
        showToast(offer.message, 'success');
        toastActionLabel.value = offer.actionLabel;
        toastAction.value = offer.undo;
        toastDuration.value = offer.duration;
    },
});

/**
 * The model shared with the "Media" section of the dashboard: the folders, the filtered
 * list and the actions over the folders. The open folder and the search string stay
 * local to the modal — it drops them on every opening, and the section must not feel
 * that.
 */
const {
    mediaItems,
    isUploading,
    hasItems,
    hasLibrarySnapshot,
    visibleFolders,
    currentFolder,
    currentFolderHoldsFiles,
    isSearching,
    totalSize,
    filteredMediaItems,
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
    handleMoveItem,
    categories,
    isCreatingCategory,
    categoryPendingDeletion,
    isDeletingCategory,
    categoryPendingDeletionLabel,
    categoryPendingDeletionCount,
    handleRequestCategoryDelete,
    handleCloseCategoryDelete,
    handleConfirmCategoryDelete,
    categoryPendingRename,
    isRenamingCategory,
    handleRequestCategoryRename,
    handleCancelCategoryRename,
    handleRenameCategory,
    resetCategoryActions,
} = useMediaGallerySurface({
    categoryFilter: () => categoryFilter.value,
    pickFilter: resolvePickFilter,
    searchQuery: () => searchQuery.value,
    onOpenFolder: (folder: string) => {
        categoryFilter.value = folder;
    },
    onError: showToast,
    // No trash view here: the outcome is a plain toast, without the offer to open it
    onFolderDeleted: (notice) => showToast(notice.message, 'success'),
});
// #endregion

// #region Computed
const shouldShowPickerActions = computed<boolean>(() => props.context === 'properties');
const selectedItem = computed(
    () => mediaItems.value.find((item) => item.id === selectedItemId.value) ?? null
);
/**
 * The summary of the media library in the header: it is about the whole library, so it
 * stands next to the upload button — the one thing that changes it — rather than in the
 * footer, which is taken by the selected file.
 */
const librarySummary = computed<string>(() =>
    t('bricks.media.librarySummaryShort', {
        count: mediaItems.value.length,
        size: formatFileSize(totalSize.value),
    })
);
// #endregion

// #region Methods
/**
 * The files this opening offers: the caller's filter, or a picture and a video for a
 * picking context that names none — every caller that picked before documents existed
 * puts the file into an `<img>` or a `<video>`.
 *
 * @returns The pick filter; null — every file (the manager).
 */
function resolvePickFilter(): IMediaGalleryPickFilter | null {
    if (props.pickFilter) {
        return props.pickFilter;
    }

    return props.context === 'manager' ? null : MEDIA_PICK_FILTER_VISUAL;
}

/**
 * Loads the media and the categories, taking care of the errors.
 *
 * In parallel: the lists are independent, and starting them one after the other would
 * double the delay of opening the gallery.
 */
async function loadGalleryData(): Promise<void> {
    const [itemsResult, categoriesResult] = await Promise.allSettled([
        mediaStore.loadItems(),
        categoriesStore.loadCategories(),
    ]);

    if (itemsResult.status === 'rejected') {
        emit(
            'error',
            getBricksErrorMessage(itemsResult.reason, t('bricks.media.loadFailedCheckDb'))
        );
    }

    // A refusal of the folders does not cancel the gallery: the root then shows every
    // file, so this is a toast and not an error of the whole modal
    if (categoriesResult.status === 'rejected') {
        showToast(
            getBricksErrorMessage(categoriesResult.reason, t('bricks.media.categoryLoadFailed'))
        );
    }
}

/** Closes the modal. */
function handleClose(): void {
    emit('close');
    selectedItemId.value = null;
}

/**
 * Shows a toast; a refusal unless told otherwise. Copying the URL of a file is the one
 * success the modal reports, and a "copied" in the error tone would read as a failure.
 */
function showToast(message: string, variant: TMediaNotifyVariant = 'error'): void {
    toastMessage.value = message;
    toastVariant.value = variant;
    toastActionLabel.value = '';
    toastAction.value = null;
    toastDuration.value = undefined;
    toastKey.value += 1;
    toastVisible.value = true;
}

/** Runs the action of the toast — the "Undo" of a deleted file */
function handleToastAction(): void {
    toastAction.value?.();
}

/** Returns the folder of an upload — the open one; at the root, no category (null) */
function resolveUploadCategory(): string | null {
    return categoryFilter.value !== ALL_MEDIA_CATEGORIES_FILTER ? categoryFilter.value : null;
}

/**
 * Uploads the files coming out of the upload zone.
 *
 * The check of the right is no duplicate of the hidden controls: the drop target catches
 * a drag over the whole grid, and it would stay a working way into an upload for a role
 * whose buttons have been taken away already.
 */
async function handleUpload(files: File[]): Promise<void> {
    if (!canEdit.value) {
        return;
    }

    await uploadFiles(files);
}

/**
 * Opens the system file picker from the upload tile: the input itself lives in the
 * controls of the header, and a second one just like it in the grid would mean two
 * points of truth about which file types are accepted.
 */
function handleUploadRequest(): void {
    if (!canEdit.value) {
        return;
    }

    uploadControlsRef.value?.openFilePicker();
}

/** Takes the changed optimization parameters out of the popover */
function handleOptimizationChange(value: IBricksMediaOptimization): void {
    uploadOptimization.value = value;
}

/** Handles item selection. */
function handleSelectItem(item: IMediaItem): void {
    if (props.context === 'publish') {
        emit('select', item);
        handleClose();
        return;
    }
    selectedItemId.value = item.id;
}

/** Inserts selected image and closes modal. */
function handleInsert(): void {
    if (!selectedItem.value) {
        return;
    }

    emit('select', selectedItem.value);
    handleClose();
}

/** Drops the search of an empty result; the folder is a place, it stays */
function handleResetFilter(): void {
    searchQuery.value = '';
}

/** Saves the changed metadata of the selected item; a refusal becomes a toast */
async function handleUpdateMeta(meta: IMediaUpdateMetaRequest): Promise<void> {
    const item = selectedItem.value;

    if (!item || !canEdit.value) {
        return;
    }

    try {
        await mediaStore.updateItemMeta(item.id, meta);
    } catch (error: unknown) {
        showToast(getBricksErrorMessage(error, t('bricks.media.updateMetaFailed')));
    }
}

/**
 * Moves the selected item into another folder; null takes it to the root. The same
 * queue as a drag of the file, and a refusal becomes a toast there.
 *
 * @param category - The new category of the file, or null.
 */
async function handleUpdateCategory(category: string | null): Promise<void> {
    const item = selectedItem.value;

    if (!item) {
        return;
    }

    await handleMoveItem(item.id, category ?? ALL_MEDIA_CATEGORIES_FILTER);
}

/**
 * Moves the selected file to the trash, with no confirmation: the toast offers to take it
 * back. The meta panel closes — its file has left the library.
 */
async function handleRemoveItem(): Promise<void> {
    const id = selectedItemId.value;

    if (id !== null && (await moveToTrash(id))) {
        selectedItemId.value = null;
    }
}

/** Opens the full-screen preview of an image */
function handleOpenPreview(item: IMediaItem): void {
    previewItem.value = item;
}

/** Closes the full-screen preview */
function handleClosePreview(): void {
    previewItem.value = null;
}

/**
 * Handles Escape inside the modal: while the preview is open it closes that alone,
 * keeping Reka from closing the gallery itself.
 *
 * @param event - The keyboard event coming from the Reka dialog.
 */
function handleEscapeKeyDown(event: KeyboardEvent): void {
    if (previewItem.value) {
        event.preventDefault();
        handleClosePreview();
    }
}
// #endregion

// #region Lifecycle
// Mounting coincides with the first opening: the callers hold a latch and do not create
// the component before it. So the first showing loads the data from here — `visible` is
// already `true` by the time of the mount, and the watch below does not fire on it; what
// is left to that watch is the repeated openings.
onMounted(() => {
    loadGalleryData();
});

watch(
    () => props.visible,
    (visible) => {
        if (visible) {
            selectedItemId.value = null;
            categoryFilter.value = ALL_MEDIA_CATEGORIES_FILTER;
            searchQuery.value = '';
            uploadOptimization.value = { ...defaultOptimization };
            loadGalleryData();
            return;
        }

        // The confirmations render outside the gallery's `BricksModal`, so closing it
        // does not take them down: the dialog went on hanging over the application — over
        // an already different session of the builder among other things, when a reset of
        // the session is what puts the gallery out. The lightbox lives inside the modal
        // and unmounts on its own, but its `previewItem` would otherwise surface at the
        // next opening
        resetCategoryActions();
        handleCancelFolderCreate();
        previewItem.value = null;
        resetFileDrop();
    }
);
// #endregion
</script>

<template>
    <BricksModal
        :is-open="props.visible"
        :title="t('bricks.media.galleryTitle')"
        variant="gradient"
        padded
        layer="nested"
        @close="handleClose"
        @escape-key-down="handleEscapeKeyDown"
    >
        <div
            :class="$style.modal"
            @dragover="handleDragOver"
            @dragenter="handleDragEnter"
            @dragleave="handleDragLeave"
            @drop="handleDrop"
        >
            <BricksModalHeader size="lg" @close="handleClose">
                <template #subtitle>
                    {{ librarySummary }} · {{ t('bricks.media.dropAnywhereHint') }}
                </template>

                <template #actions>
                    <BricksSearchInput
                        :class="$style.search"
                        :value="searchQuery"
                        :placeholder="t('bricks.media.searchPlaceholder')"
                        @update:value="searchQuery = $event"
                    />

                    <BuilderMediaGalleryUploadControls
                        v-if="canEdit"
                        ref="uploadControlsRef"
                        :max-image-size-mb="maxImageSizeMb"
                        :max-video-size-mb="maxVideoSizeMb"
                        :max-document-size-mb="maxDocumentSizeMb"
                        :optimization="uploadOptimization"
                        :configured-max-width="defaultOptimization.maxWidth"
                        :upload-progress="uploadProgress"
                        @upload="handleUpload"
                        @update:optimization="handleOptimizationChange"
                    />
                </template>
            </BricksModalHeader>

            <div :class="[$style.content, 'bricks-scrollbox']">
                <BuilderMediaGalleryToolbar
                    :current-folder="currentFolder"
                    :is-searching="isSearching"
                    :view="view"
                    :sort="sort"
                    @open-root="handleOpenRoot"
                    @move-item="handleMoveItem"
                    @update:view="setView"
                    @update:sort="setSort"
                    @request-folder-create="handleRequestFolderCreate"
                />

                <BuilderMediaGalleryFolderDescription
                    v-if="currentFolder"
                    :folder="currentFolder"
                    @error="showToast"
                />

                <div :class="$style.gridArea">
                    <Transition mode="out-in" name="bricks-fade-fast">
                        <BuilderMediaGalleryBrowser
                            v-if="showBrowser"
                            :key="`${categoryFilter}:${view}:${isSearching}`"
                            :view="view"
                            :items="filteredMediaItems"
                            :folders="visibleFolders"
                            :categories="categories"
                            :selected-item-id="selectedItemId"
                            :show-skeleton="isUploading"
                            :upload-folder-label="currentFolder?.label ?? null"
                            :is-folder-create-open="isFolderCreateOpen"
                            :is-creating-folder="isCreatingCategory"
                            :renaming-folder-slug="categoryPendingRename"
                            :is-renaming-folder="isRenamingCategory"
                            @select="handleSelectItem"
                            @preview="handleOpenPreview"
                            @upload="handleUploadRequest"
                            @open-folder="handleOpenFolder"
                            @delete-folder="handleRequestCategoryDelete"
                            @move-item="handleMoveItem"
                            @create-folder="handleCreateFolder"
                            @cancel-folder-create="handleCancelFolderCreate"
                            @rename-folder="handleRequestCategoryRename"
                            @submit-folder-rename="handleRenameCategory"
                            @cancel-folder-rename="handleCancelCategoryRename"
                        />

                        <BricksEmptyState
                            v-else-if="isSearching && hasItems"
                            :class="$style.emptyState"
                            icon="ta:outline-filter"
                            :title="t('bricks.media.emptyFiltered')"
                        >
                            <BricksButton size="sm" variant="ghost" @click="handleResetFilter">
                                {{ t('bricks.media.resetFilter') }}
                            </BricksButton>
                        </BricksEmptyState>

                        <BricksEmptyState
                            v-else-if="currentFolder && currentFolderHoldsFiles"
                            :class="$style.emptyState"
                            icon="ta:outline-folder"
                            :title="t('bricks.media.emptyFolderNothingToPick')"
                            :description="canEdit ? t('bricks.media.emptyFolderHint') : ''"
                        />

                        <BricksEmptyState
                            v-else-if="currentFolder"
                            :class="$style.emptyState"
                            icon="ta:outline-folder"
                            :title="t('bricks.media.emptyFolder')"
                            :description="canEdit ? t('bricks.media.emptyFolderHint') : ''"
                        />

                        <BricksEmptyState
                            v-else
                            :class="$style.emptyState"
                            icon="ta:outline-photo"
                            :title="t('bricks.media.emptyNoUploads')"
                            :description="t('bricks.media.emptyNoUploadsHint')"
                        />
                    </Transition>

                    <Transition name="bricks-fade-fast">
                        <BuilderMediaGalleryDropOverlay
                            v-if="isDraggingFiles"
                            :file-count="draggedFileCount"
                            :max-image-size-mb="maxImageSizeMb"
                            :max-video-size-mb="maxVideoSizeMb"
                            :max-document-size-mb="maxDocumentSizeMb"
                            :optimization="uploadOptimization"
                            :folder-label="currentFolder?.label ?? null"
                        />
                    </Transition>
                </div>
            </div>

            <div :class="$style.footer">
                <BuilderMediaGalleryMetaPanel
                    :selected-item="selectedItem"
                    :categories="categories"
                    :show-picker-actions="shouldShowPickerActions"
                    @update-meta="handleUpdateMeta"
                    @update-category="handleUpdateCategory"
                    @remove="handleRemoveItem"
                    @close="handleClose"
                    @insert="handleInsert"
                    @notify="showToast"
                />
            </div>
        </div>

        <BuilderMediaGalleryPreviewLightbox :item="previewItem" @close="handleClosePreview" />
    </BricksModal>

    <BricksToast
        :key="toastKey"
        v-model:visible="toastVisible"
        :message="toastMessage"
        :variant="toastVariant"
        :duration="toastDuration"
        :action-label="toastActionLabel"
        @action="handleToastAction"
    />

    <BuilderMediaGalleryFolderDeleteModal
        :is-open="categoryPendingDeletion !== null"
        :folder-label="categoryPendingDeletionLabel"
        :file-count="categoryPendingDeletionCount"
        :is-deleting="isDeletingCategory"
        @confirm="handleConfirmCategoryDelete"
        @close="handleCloseCategoryDelete"
    />
</template>

<style module lang="scss">
.modal {
    overflow: hidden;
    display: flex;
    width: 100%;
    max-width: 140rem;
    max-height: 80vh;
    border-radius: var(--bricks-border-radius-md);
    background: var(--bricks-base-0);
    box-shadow: var(--bricks-shadow-xl);
    flex-direction: column;
}

.search {
    width: 28rem;
}

.gridArea {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: 1;
}

.content {
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
    flex: 1;
    padding: 2.4rem;
}

.emptyState {
    padding: 4rem 2rem;
}

.footer {
    display: flex;
    align-items: center;
    padding: 1.6rem 2.4rem;
    border-top: 1px solid var(--bricks-base-200);
    background: var(--bricks-base-50);
}
</style>
