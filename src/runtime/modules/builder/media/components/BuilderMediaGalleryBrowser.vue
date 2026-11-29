<script setup lang="ts">
/**
 * @description The open view of the media library in either of its looks: the grid of
 * tiles with the folder cards ahead of the files, or the table with the folder rows on
 * top.
 *
 * One component for both surfaces — the modal and the dashboard section draw the same
 * view and differ only in what stands around it: the header, the empty states, the
 * footer. The look itself is theirs to keep (`useMediaGalleryViewMode`) — the toggle
 * stands in their toolbar, not here.
 *
 * The field of a new folder lives here rather than in the toolbar that asks for it: it
 * stands where the folder will appear — the first card of the grid, the first row over
 * the table. The field of a renamed folder takes the place of its own card. The folder
 * cards of the grid are targets of a moved file; the table keeps the targets and the
 * name fields of its folder rows itself.
 */

// #region Imports
// Types
import type { IMediaItem } from '../../../common/types/media';
import type { IMediaGalleryBrowserProps, IMediaGalleryBrowserEmits } from '../types/media';

// Vue
import { computed } from 'vue';

// Composables
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';
import { useMediaFolderDropTargets } from '../composables/useMediaFolderDropTargets';

// Components
import BuilderMediaGalleryFolderCard from './BuilderMediaGalleryFolderCard.vue';
import BuilderMediaGalleryFolderNameField from './BuilderMediaGalleryFolderNameField.vue';
import BuilderMediaGalleryGrid from './BuilderMediaGalleryGrid.vue';
import BuilderMediaGalleryList from './BuilderMediaGalleryList.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IMediaGalleryBrowserProps>(), {});
// #endregion

// #region Emits
const emit = defineEmits<IMediaGalleryBrowserEmits>();
// #endregion

// #region Data
const { canEdit } = useBuilderPermissions();
const { bindTarget, isDropTarget } = useMediaFolderDropTargets({
    onDropItem: handleMoveItem,
    isEnabled: () => canEdit.value,
});
// #endregion

// #region Computed
/**
 * Any write of a folder holds both name fields: a caption checked against a list a
 * creation or a rename is about to change could repeat the one that write brings.
 */
const isSavingFolder = computed<boolean>(() => props.isCreatingFolder || props.isRenamingFolder);
// #endregion

// #region Methods
/** Emits the choice of a file */
function handleSelectItem(item: IMediaItem): void {
    emit('select', item);
}

/** Emits the opening of the full-screen preview */
function handlePreviewItem(item: IMediaItem): void {
    emit('preview', item);
}

/** The upload tile asks for the system file picker */
function handleUploadRequest(): void {
    emit('upload');
}

/**
 * Opens a folder.
 *
 * @param slug - The folder.
 */
function handleOpenFolder(slug: string): void {
    emit('open-folder', slug);
}

/**
 * Asks for the deletion of a folder.
 *
 * @param slug - The folder.
 */
function handleDeleteFolder(slug: string): void {
    emit('delete-folder', slug);
}

/**
 * Passes a moved file upward.
 *
 * @param itemId - The id of the moved file.
 * @param folder - The target folder.
 */
function handleMoveItem(itemId: number, folder: string): void {
    emit('move-item', itemId, folder);
}

/**
 * Passes the caption of a new folder upward.
 *
 * @param label - The typed caption.
 */
function handleCreateFolder(label: string): void {
    emit('create-folder', label);
}

/** Closes the field of a new folder */
function handleCancelFolderCreate(): void {
    emit('cancel-folder-create');
}

/**
 * Asks for the name field over a folder.
 *
 * @param slug - The folder.
 */
function handleRenameFolder(slug: string): void {
    emit('rename-folder', slug);
}

/**
 * Passes the new caption of the renamed folder upward.
 *
 * @param label - The typed caption.
 */
function handleSubmitFolderRename(label: string): void {
    emit('submit-folder-rename', label);
}

/** Closes the name field of the renamed folder */
function handleCancelFolderRename(): void {
    emit('cancel-folder-rename');
}
// #endregion
</script>

<template>
    <BuilderMediaGalleryGrid
        v-if="props.view === 'grid'"
        :items="props.items"
        :selected-item-id="props.selectedItemId"
        :show-skeleton="props.showSkeleton"
        show-upload-tile
        :upload-folder-label="props.uploadFolderLabel"
        @select="handleSelectItem"
        @preview="handlePreviewItem"
        @upload="handleUploadRequest"
    >
        <template #folders>
            <BuilderMediaGalleryFolderNameField
                v-if="props.isFolderCreateOpen"
                :categories="props.categories"
                :is-saving="isSavingFolder"
                layout="card"
                @submit="handleCreateFolder"
                @cancel="handleCancelFolderCreate"
            />

            <template v-for="folder in props.folders" :key="folder.slug">
                <BuilderMediaGalleryFolderNameField
                    v-if="folder.slug === props.renamingFolderSlug"
                    :categories="props.categories"
                    :is-saving="isSavingFolder"
                    :folder="folder"
                    layout="card"
                    @submit="handleSubmitFolderRename"
                    @cancel="handleCancelFolderRename"
                />

                <BuilderMediaGalleryFolderCard
                    v-else
                    :folder="folder"
                    :is-drop-target="isDropTarget(folder.slug)"
                    v-on="bindTarget(folder.slug)"
                    @open="handleOpenFolder(folder.slug)"
                    @rename="handleRenameFolder(folder.slug)"
                    @delete="handleDeleteFolder(folder.slug)"
                />
            </template>
        </template>
    </BuilderMediaGalleryGrid>

    <div v-else :class="$style.listView">
        <BuilderMediaGalleryFolderNameField
            v-if="props.isFolderCreateOpen"
            :categories="props.categories"
            :is-saving="isSavingFolder"
            layout="row"
            @submit="handleCreateFolder"
            @cancel="handleCancelFolderCreate"
        />

        <BuilderMediaGalleryList
            :items="props.items"
            :folders="props.folders"
            :categories="props.categories"
            :renaming-folder-slug="props.renamingFolderSlug"
            :is-renaming-folder="isSavingFolder"
            :selected-item-id="props.selectedItemId"
            :show-skeleton="props.showSkeleton"
            @select="handleSelectItem"
            @preview="handlePreviewItem"
            @open-folder="handleOpenFolder"
            @delete-folder="handleDeleteFolder"
            @move-item="handleMoveItem"
            @rename-folder="handleRenameFolder"
            @submit-folder-rename="handleSubmitFolderRename"
            @cancel-folder-rename="handleCancelFolderRename"
        />
    </div>
</template>

<style module lang="scss">
.listView {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
}
</style>
