<script setup lang="ts">
/**
 * @description The body of the "Media" section of the dashboard: the crumbs, the open
 * folder in the grid or the table, the empty states and the drop target.
 *
 * A section and not a modal: the file manager is a part of the dashboard just as
 * "Pages", "Templates" and "Users" are. The modal stayed where picking a file is a step
 * inside some other work (the sidebar of the builder, the OG image of a page).
 *
 * A controller component as far as its own part goes: managing the folders and the
 * choice of what becomes of the files of a deleted one live here. The open folder, the
 * trash, the upload and the selected file do not: the "Media" item of the rail leads back
 * to the root (out of the trash too), the upload button stands in the header, the details
 * panel in a slot of the shell, and these states are held by `usePublishMediaSurface` in
 * the host. The trash itself is a view of its own (`BuilderMediaGalleryTrash`) that takes
 * the place of the library; the section keeps the footer under it, and the count, the
 * footer line and the offer to open the trash come out of `useMediaSectionTrash`.
 *
 * The upload parameters stand in the toolbar rather than in the header: they are about
 * what the file will look like when it goes, and their place is next to the crumbs — the
 * thing that names WHERE it goes. The gate of the role is at the toolbar itself: its
 * actions are drawn only with the right to edit.
 *
 * The dissolve of the view, the key of the transition and the bounds of the drop target
 * are the same here as in `TheBuilderMediaGalleryModal`, where the reasons are written
 * down. The folders, the filtered list and the actions over the
 * folders come out of `useMediaGallerySurface` — the model shared with that modal.
 *
 * Decisions held by the style section: the section stretches to the full height of the
 * list area, otherwise the footer with the summary would stand right under the grid,
 * that is, in the middle of the screen while there are few files; the area of the grid
 * is the positioning container of the drop target, so it stretches over the grid's place
 * rather than over the whole body of the section; and the summary band sticks to the
 * bottom of the list area with negative margins that stretch it across the full width
 * of the area along with its padding — without them the line would break off before
 * reaching the edges. The footer stays put rather than traveling with the grid: the
 * summary and the drag hint are about the whole media library.
 */

// #region Imports
// Types
import type { IBricksMediaOptimization, IMediaItem } from '../../../common/types/media';
import type { IMediaSectionProps, IMediaSectionEmits, TMediaNotifyVariant } from '../types/media';

// Utils
import { ALL_MEDIA_CATEGORIES_FILTER } from '../../../common/constants/mediaCategories';
import { formatFileSize } from '../utils/formatFileSize';
import { getBricksErrorMessage } from '../../../common/utils/main';

// Vue
import { computed, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';

// Pinia
import { useMediaCategoriesStore } from '../stores/mediaCategories';

// Composables
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';
import { useMediaGalleryFileDrop } from '../composables/useMediaGalleryFileDrop';
import { useMediaGallerySurface } from '../composables/useMediaGallerySurface';
import { useMediaSectionTrash } from '../composables/useMediaSectionTrash';

// Components
import BricksButton from '../../../ui/base/button/BricksButton.vue';
import BricksEmptyState from '../../../ui/feedback/BricksEmptyState.vue';
import BuilderMediaGalleryBrowser from './BuilderMediaGalleryBrowser.vue';
import BuilderMediaGalleryDropOverlay from './BuilderMediaGalleryDropOverlay.vue';
import BuilderMediaGalleryFolderDeleteModal from './BuilderMediaGalleryFolderDeleteModal.vue';
import BuilderMediaGalleryFolderDescription from './BuilderMediaGalleryFolderDescription.vue';
import BuilderMediaGalleryToolbar from './BuilderMediaGalleryToolbar.vue';
import BuilderMediaGalleryTrash from './BuilderMediaGalleryTrash.vue';
import BuilderMediaGalleryUploadOptionsPopover from './BuilderMediaGalleryUploadOptionsPopover.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IMediaSectionProps>(), {});
// #endregion

// #region Emits
const emit = defineEmits<IMediaSectionEmits>();
// #endregion

// #region Data
const { t } = useI18n();
const categoriesStore = useMediaCategoriesStore();
/**
 * The right to write decides more than the fate of the buttons: the drop target is
 * just as much an invitation to upload a file, and under a role without that right it
 * would unfold a "let go — and it uploads" overlay over an action the guard silently
 * cuts off.
 */
const { canEdit } = useBuilderPermissions();

const {
    draggedFileCount,
    isDraggingFiles,
    handleDragOver,
    handleDragEnter,
    handleDragLeave,
    handleDrop,
} = useMediaGalleryFileDrop({
    onFiles: (files: File[]) => emit('upload', files),
    // The trash takes no upload: a file dropped over it would land in a library not on screen
    isEnabled: () => canEdit.value && !props.isTrashOpen,
});

const { hasTrashSnapshot, trashCount, trashSummary, reportFolderDeleted } = useMediaSectionTrash({
    onOpenTrash: handleOpenTrash,
    onNotify: handleNotify,
});

/**
 * The model shared with the gallery modal. The folder and the search string are not
 * held here: the search belongs to the header of the dashboard and the folder to the
 * surface of the host (the rail item leads back to the root), so both arrive as props
 * and travel back as events. The manager offers every file, so there is no pick filter.
 */
const {
    mediaItems,
    isUploading,
    hasItems,
    hasLibrarySnapshot,
    visibleFolders,
    currentFolder,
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
    searchFound,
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
} = useMediaGallerySurface({
    categoryFilter: () => props.categoryFilter,
    pickFilter: () => null,
    searchQuery: () => props.searchQuery,
    onOpenFolder: (folder: string) => emit('update:categoryFilter', folder),
    onError: (message: string) => emit('notify', message, 'error'),
    onFolderDeleted: reportFolderDeleted,
});
// #endregion

// #region Computed
/**
 * What a search found: at the root the files of the root and those inside the folders
 * apart — the lit cards say where the rest lie, and the footer says how many.
 */
const searchSummary = computed<string>(() => {
    const { here, inFolders } = searchFound.value;

    return inFolders > 0
        ? t('bricks.media.searchFoundSplit', { count: here + inFolders, here, inFolders })
        : t('bricks.media.searchFound', { count: here });
});

/**
 * The summary of the media library in the footer of the section: how many files there
 * are, how much they weigh and the hint about dragging. It is about the whole library
 * rather than about what the filter left, so it is counted off the full list —
 * otherwise an open folder would look like "the media library has shrunk".
 *
 * The hint has to be visible at all times: the interface has no permanent upload zone,
 * and the drop target shows up only once the files are already over the window.
 */
const librarySummary = computed<string>(() => {
    if (props.isTrashOpen) {
        return trashSummary.value;
    }

    if (isSearching.value) {
        return searchSummary.value;
    }

    const summary = t('bricks.media.librarySummaryShort', {
        count: mediaItems.value.length,
        size: formatFileSize(totalSize.value),
    });

    if (!canEdit.value) {
        return summary;
    }

    // A hint of its own rather than the modal's: the target hangs on the body of the
    // section and not on the whole window — a file dropped on the rail or on the header
    // is not taken
    return `${summary} · ${t('bricks.media.dropSectionHint')}`;
});

/** The footer stands once there is something trustworthy to sum up */
const showSummary = computed<boolean>(() =>
    props.isTrashOpen ? hasTrashSnapshot.value : hasLibrarySnapshot.value
);

/**
 * The hint of the empty state: how to put the first file in here. A role with no right
 * to write has none of it — both of the ways it names are closed to that role, and the
 * invitation would call it into a dead end. The text is its own rather than the modal's:
 * the target is bounded by the body of the section.
 */
const emptyStateHint = computed<string>(() =>
    canEdit.value ? t('bricks.media.emptyNoUploadsSectionHint') : ''
);

/** The hint of an empty folder — the same invitation, only for a role that can follow it */
const emptyFolderHint = computed<string>(() =>
    canEdit.value ? t('bricks.media.emptyFolderHint') : ''
);
// #endregion

// #region Methods
/**
 * Passes the changed upload parameters upward: they are owned by the surface of the
 * host — the button of the header uploads files by them.
 *
 * @param value - The new optimization parameters.
 */
function handleOptimizationChange(value: IBricksMediaOptimization): void {
    emit('update:uploadOptimization', value);
}

/**
 * Asks the host to open the details panel of a file.
 *
 * @param item - The file that was picked.
 */
function handleSelectItem(item: IMediaItem): void {
    emit('select', item);
}

/**
 * Asks the host to open a file full screen.
 *
 * @param item - The file.
 */
function handlePreviewItem(item: IMediaItem): void {
    emit('preview', item);
}

/**
 * The upload tile asks for the system file picker.
 */
function handleUploadRequest(): void {
    emit('request-upload');
}

/**
 * An empty result of the search: the search string is dropped — it is owned by the
 * header. The open folder stays: it is a place rather than a filter.
 */
function handleResetFilter(): void {
    emit('reset-filters');
}

/** Asks the host for the trash in place of the library */
function handleOpenTrash(): void {
    emit('update:isTrashOpen', true);
}

/** Leaves the trash for the root of the library */
function handleCloseTrash(): void {
    emit('update:isTrashOpen', false);
    emit('update:categoryFilter', ALL_MEDIA_CATEGORIES_FILTER);
}

/**
 * Passes a message of a child view up to the toast of the host.
 *
 * @param message - The text.
 * @param variant - Done or refused; a refusal unless told otherwise.
 */
function handleNotify(message: string, variant: TMediaNotifyVariant = 'error'): void {
    emit('notify', message, variant);
}

/**
 * Reads the categories when there is no trustworthy snapshot yet.
 *
 * The list of files is not read here: the host takes it — the counter of the rail is
 * drawn before the section is ever opened. The categories, on the other hand, are needed
 * by this section alone, and so they are read on its first showing rather than at the
 * start of the dashboard.
 */
async function loadCategories(): Promise<void> {
    if (categoriesStore.hasLoadedCategoriesSnapshot) {
        return;
    }

    try {
        await categoriesStore.loadCategories();
    } catch (error: unknown) {
        // A refusal of the folders does not cancel the section: the files are visible
        // at the root without them
        emit('notify', getBricksErrorMessage(error, t('bricks.media.categoryLoadFailed')), 'error');
    }
}
// #endregion

// #region Lifecycle
onMounted(() => {
    loadCategories();
});
// #endregion
</script>

<template>
    <div
        :class="$style.TheBuilderMediaSection"
        @dragover="handleDragOver"
        @dragenter="handleDragEnter"
        @dragleave="handleDragLeave"
        @drop="handleDrop"
    >
        <BuilderMediaGalleryTrash
            v-if="props.isTrashOpen"
            @open-root="handleCloseTrash"
            @notify="handleNotify"
        />

        <BuilderMediaGalleryToolbar
            v-else
            :current-folder="currentFolder"
            :is-searching="isSearching"
            :view="view"
            :sort="sort"
            :trash-count="trashCount"
            @open-root="handleOpenRoot"
            @move-item="handleMoveItem"
            @update:view="setView"
            @update:sort="setSort"
            @request-folder-create="handleRequestFolderCreate"
            @open-trash="handleOpenTrash"
        >
            <template #actions>
                <BuilderMediaGalleryUploadOptionsPopover
                    :optimization="props.uploadOptimization"
                    :configured-max-width="props.configuredMaxWidth"
                    tooltip-side="top"
                    @update:optimization="handleOptimizationChange"
                />
            </template>
        </BuilderMediaGalleryToolbar>

        <BuilderMediaGalleryFolderDescription
            v-if="!props.isTrashOpen && currentFolder"
            :folder="currentFolder"
            @error="handleNotify"
        />

        <div v-if="!props.isTrashOpen" :class="$style.gridArea">
            <Transition mode="out-in" name="bricks-fade-fast">
                <BuilderMediaGalleryBrowser
                    v-if="showBrowser"
                    :key="`${props.categoryFilter}:${view}:${isSearching}`"
                    :view="view"
                    :items="filteredMediaItems"
                    :folders="visibleFolders"
                    :categories="categories"
                    :selected-item-id="props.selectedItemId"
                    :show-skeleton="isUploading"
                    :upload-folder-label="currentFolder?.label ?? null"
                    :is-folder-create-open="isFolderCreateOpen"
                    :is-creating-folder="isCreatingCategory"
                    :renaming-folder-slug="categoryPendingRename"
                    :is-renaming-folder="isRenamingCategory"
                    @select="handleSelectItem"
                    @preview="handlePreviewItem"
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
                    v-else-if="currentFolder"
                    :class="$style.emptyState"
                    icon="ta:outline-folder"
                    :title="t('bricks.media.emptyFolder')"
                    :description="emptyFolderHint"
                />

                <BricksEmptyState
                    v-else-if="hasLibrarySnapshot"
                    :class="$style.emptyState"
                    icon="ta:outline-photo"
                    :title="t('bricks.media.emptyNoUploads')"
                    :description="emptyStateHint"
                />
            </Transition>

            <Transition name="bricks-fade-fast">
                <BuilderMediaGalleryDropOverlay
                    v-if="isDraggingFiles"
                    :file-count="draggedFileCount"
                    :max-image-size-mb="props.maxImageSizeMb"
                    :max-video-size-mb="props.maxVideoSizeMb"
                    :max-document-size-mb="props.maxDocumentSizeMb"
                    :optimization="props.uploadOptimization"
                    :folder-label="currentFolder?.label ?? null"
                />
            </Transition>
        </div>

        <p v-if="showSummary" :class="$style.summary">{{ librarySummary }}</p>

        <BuilderMediaGalleryFolderDeleteModal
            :is-open="categoryPendingDeletion !== null"
            :folder-label="categoryPendingDeletionLabel"
            :file-count="categoryPendingDeletionCount"
            :is-deleting="isDeletingCategory"
            @confirm="handleConfirmCategoryDelete"
            @close="handleCloseCategoryDelete"
        />
    </div>
</template>

<style module lang="scss">
.TheBuilderMediaSection {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 1.6rem;
    min-height: 100%;
}

.gridArea {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: 1;
}

.emptyState {
    padding: 4rem 2rem;
}

.summary {
    position: sticky;
    bottom: -2rem;
    margin: 0 -2.4rem -2rem;
    padding: 1.2rem 2.4rem;
    border-top: 1px solid var(--bricks-base-200);
    background: var(--bricks-base-50);
    font-size: 1.2rem;
    color: var(--bricks-text-muted);
}
</style>
