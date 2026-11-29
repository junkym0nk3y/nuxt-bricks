<script setup lang="ts">
/**
 * @description The media library as a table: the name, the type, the size, the
 * dimensions and the upload date, folders on top. The table is for comparing — which
 * file is heavier, which one is a vector — where the grid is for recognizing a picture
 * by eye.
 *
 * A folder row opens the folder; its size column carries the count of its files, and
 * the columns a folder has no value for carry a dash rather than an empty cell, so the
 * row does not read as data that failed to load. A folder has no date either: it is a
 * category of the library, and a category is not stamped. The description of a folder
 * follows its name in a quieter tone and is cut by the column.
 *
 * Under a search a folder row answers it the way the card does: lit with the count of the
 * matching files in the size column, or stepped back when nothing in it matches.
 *
 * While an upload runs, a skeleton row stands on top of the files — the same promise of
 * a file to come the grid gives with its skeleton tile.
 *
 * The file rows repeat the keyboard model of the grid: one tab stop for the whole
 * table, the arrows walk the rows, Enter and Space pick a file, and the preview button
 * of an inactive row leaves the tab order along with its row. The folder rows stand
 * apart from that group — each is a button of its own, a folder being opened rather
 * than picked — and there are few of them.
 *
 * Both kinds of rows take part in the move: a file row is its source, a folder row its
 * target.
 *
 * The header is drawn twice. The visible one sits over the folders too and is hidden
 * from the accessibility tree: the folders are buttons rather than rows of the grid,
 * and a header over them would mislead. The grid of the files carries a header row of
 * its own, clipped from the eye, so that a screen reader names the column of a cell —
 * without it a size or a pair of dimensions was read as a bare number.
 */

// #region Imports
// Types
import type { IMediaItem } from '../../../common/types/media';
import type {
    IMediaFolderEntry,
    IMediaGalleryListProps,
    IMediaGalleryListEmits,
} from '../types/media';

// Utils
import { formatFileSize } from '../utils/formatFileSize';
import {
    formatMediaDimensions,
    formatMediaFormatName,
    isDocumentMedia,
    isVideoMedia,
    resolveMediaDocumentIcon,
} from '../utils/mediaSummary';
import { startMediaItemDrag } from '../utils/mediaItemDrag';
import { formatPageDate } from '../../../common/utils/bricks/dates';

// Vue
import { useI18n } from 'vue-i18n';

// Composables
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';
import { useMediaFolderDropTargets } from '../composables/useMediaFolderDropTargets';
import { useMediaGalleryRovingFocus } from '../composables/useMediaGalleryRovingFocus';

// Reka UI
import { RovingFocusGroup, RovingFocusItem } from 'reka-ui';

// Components
import BricksIconButton from '../../../ui/base/icon-button/BricksIconButton.vue';
import BricksSkeleton from '../../../ui/feedback/BricksSkeleton.vue';
import BuilderMediaGalleryFolderNameField from './BuilderMediaGalleryFolderNameField.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IMediaGalleryListProps>(), {});
// #endregion

// #region Emits
const emit = defineEmits<IMediaGalleryListEmits>();
// #endregion

// #region Data
const { t } = useI18n();
const { canEdit } = useBuilderPermissions();

const { activeItemId, isActiveItem } = useMediaGalleryRovingFocus({
    items: () => props.items,
    selectedItemId: () => props.selectedItemId,
});

const { bindTarget, isDropTarget } = useMediaFolderDropTargets({
    onDropItem: (itemId: number, folder: string) => emit('move-item', itemId, folder),
    isEnabled: () => canEdit.value,
});
// #endregion

// #region Methods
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
 * Asks for the name field in place of a folder row.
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

/** Emits the choice of a file */
function handleSelectItem(item: IMediaItem): void {
    emit('select', item);
}

/** Emits the opening of the full-screen preview */
function handleOpenPreview(item: IMediaItem): void {
    emit('preview', item);
}

/**
 * Downloads a document in a new tab — see the same action of the grid for why not in
 * the current one.
 *
 * @param item - The document.
 */
function onDownloadDocument(item: IMediaItem): void {
    window.open(item.url, '_blank', 'noopener,noreferrer');
}

/**
 * Starts the move of a file onto a folder.
 *
 * @param event - The `dragstart` event.
 * @param item - The dragged file.
 */
function onItemDragStart(event: DragEvent, item: IMediaItem): void {
    startMediaItemDrag(event, item.id);
}

/**
 * The size column of a folder row: what a search found in it, or the count of its files.
 *
 * @param folder - The folder.
 * @returns The text of the cell.
 */
function resolveFolderCountText(folder: IMediaFolderEntry): string {
    if (folder.searchState === 'match' && folder.matchCount > 0) {
        return t('bricks.media.folderFoundCount', { count: folder.matchCount });
    }

    return t('bricks.media.folderFileCount', { count: folder.count });
}

/**
 * The glyph of a file row: the row has no room for a preview, so the kind of the file
 * is told by its icon.
 *
 * @param item - The file.
 * @returns The icon name.
 */
function resolveRowIcon(item: IMediaItem): string {
    if (isDocumentMedia(item)) {
        return resolveMediaDocumentIcon(item);
    }

    return isVideoMedia(item) ? 'ta:outline-video' : 'ta:outline-photo';
}
// #endregion
</script>

<template>
    <div :class="$style.BuilderMediaGalleryList">
        <div :class="[$style.row, $style._header]" aria-hidden="true">
            <span>{{ t('bricks.media.nameLabel') }}</span>
            <span>{{ t('bricks.media.columns.type') }}</span>
            <span>{{ t('bricks.media.details.size') }}</span>
            <span>{{ t('bricks.media.details.dimensions') }}</span>
            <span>{{ t('bricks.media.details.uploadedAt') }}</span>
            <span />
        </div>

        <template v-for="folder in props.folders" :key="folder.slug">
            <BuilderMediaGalleryFolderNameField
                v-if="folder.slug === props.renamingFolderSlug"
                :categories="props.categories"
                :is-saving="props.isRenamingFolder"
                :folder="folder"
                layout="row"
                @submit="handleSubmitFolderRename"
                @cancel="handleCancelFolderRename"
            />

            <div
                v-else
                :class="[
                    $style.row,
                    $style._folder,
                    {
                        [$style._dropTarget]: isDropTarget(folder.slug),
                        [$style._match]: folder.searchState === 'match',
                        [$style._muted]: folder.searchState === 'muted',
                    },
                ]"
                :title="folder.description || undefined"
                v-on="bindTarget(folder.slug)"
                @click="handleOpenFolder(folder.slug)"
            >
                <span :class="$style.nameCell">
                    <BricksIcon
                        :class="[$style.rowIcon, $style._folderIcon]"
                        :icon="
                            isDropTarget(folder.slug)
                                ? 'ta:outline-folder-open'
                                : 'ta:outline-folder'
                        "
                    />
                    <button
                        type="button"
                        :class="$style.folderButton"
                        @click.stop="handleOpenFolder(folder.slug)"
                    >
                        {{ folder.label }}
                    </button>
                    <span v-if="folder.description" :class="$style.folderDescription">
                        {{ folder.description }}
                    </span>
                </span>
                <span>{{ t('bricks.media.folderType') }}</span>
                <span :class="$style.folderCount">{{ resolveFolderCountText(folder) }}</span>
                <span>—</span>
                <span>—</span>
                <span :class="$style.actionsCell">
                    <BricksIconButton
                        v-if="canEdit"
                        :class="$style.rowAction"
                        icon="ta:outline-pencil"
                        :label="t('bricks.media.categoryRename', { name: folder.label })"
                        variant="ghost"
                        size="md"
                        tooltip-side="left"
                        @click.stop="handleRenameFolder(folder.slug)"
                    />
                    <BricksIconButton
                        v-if="canEdit"
                        :class="$style.rowAction"
                        icon="ta:outline-trash"
                        :label="t('bricks.media.categoryDelete', { name: folder.label })"
                        variant="ghost"
                        size="md"
                        danger
                        tooltip-side="left"
                        @click.stop="handleDeleteFolder(folder.slug)"
                    />
                </span>
            </div>
        </template>

        <div v-if="props.showSkeleton" aria-hidden="true" :class="$style.row">
            <span :class="$style.nameCell">
                <BricksIcon :class="$style.rowIcon" icon="ta:outline-photo" />
                <BricksSkeleton :class="$style.skeletonBar" />
            </span>
        </div>

        <RovingFocusGroup
            v-model:current-tab-stop-id="activeItemId"
            as="div"
            role="grid"
            orientation="vertical"
            :aria-label="t('bricks.media.galleryTitle')"
        >
            <div role="row" :class="$style.srHeader">
                <span role="columnheader">{{ t('bricks.media.nameLabel') }}</span>
                <span role="columnheader">{{ t('bricks.media.columns.type') }}</span>
                <span role="columnheader">{{ t('bricks.media.details.size') }}</span>
                <span role="columnheader">{{ t('bricks.media.details.dimensions') }}</span>
                <span role="columnheader">{{ t('bricks.media.details.uploadedAt') }}</span>
                <span role="columnheader">{{ t('bricks.media.columns.actions') }}</span>
            </div>

            <RovingFocusItem
                v-for="item in props.items"
                :key="item.id"
                as="div"
                role="row"
                :tab-stop-id="String(item.id)"
                :aria-selected="props.selectedItemId === item.id"
                :draggable="canEdit"
                :class="[
                    $style.row,
                    $style._file,
                    { [$style._selected]: props.selectedItemId === item.id },
                ]"
                @click="handleSelectItem(item)"
                @keydown.enter.self.prevent="handleSelectItem(item)"
                @keydown.space.self.prevent="handleSelectItem(item)"
                @dragstart="onItemDragStart($event, item)"
            >
                <span role="gridcell" :class="$style.nameCell">
                    <BricksIcon :class="$style.rowIcon" :icon="resolveRowIcon(item)" />
                    <span :class="$style.name">{{ item.filename }}</span>
                </span>
                <span role="gridcell">{{ formatMediaFormatName(item.mimeType) }}</span>
                <span role="gridcell">{{ formatFileSize(item.size) }}</span>
                <span role="gridcell">{{ formatMediaDimensions(item, t) }}</span>
                <span role="gridcell">{{ formatPageDate(item.uploadedAt) }}</span>
                <span role="gridcell" :class="$style.actionsCell">
                    <BricksIconButton
                        v-if="isDocumentMedia(item)"
                        :class="$style.rowAction"
                        icon="ta:outline-download"
                        :label="t('bricks.media.downloadFor', { filename: item.filename })"
                        variant="ghost"
                        size="md"
                        tooltip-side="left"
                        :tab-index="isActiveItem(item.id) ? 0 : -1"
                        @click.stop="onDownloadDocument(item)"
                    />
                    <BricksIconButton
                        v-else
                        :class="$style.rowAction"
                        icon="ta:outline-search"
                        :label="t('bricks.media.fullscreenFor', { filename: item.filename })"
                        variant="ghost"
                        size="md"
                        tooltip-side="left"
                        :tab-index="isActiveItem(item.id) ? 0 : -1"
                        @click.stop="handleOpenPreview(item)"
                    />
                </span>
            </RovingFocusItem>
        </RovingFocusGroup>
    </div>
</template>

<style module lang="scss">
.BuilderMediaGalleryList {
    display: flex;
    flex-direction: column;
}

.row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 8rem 10rem 14rem 10rem 7.2rem;
    align-items: center;
    min-height: 4.4rem;
    padding: 0 1.2rem;
    border-bottom: 1px solid var(--bricks-base-100);
    font-size: 1.2rem;
    color: var(--bricks-base-600);
    transition:
        background-color var(--bricks-default-transition),
        box-shadow var(--bricks-default-transition);
    gap: 1.2rem;

    > span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    &._header {
        min-height: 3.6rem;
        border-bottom-color: var(--bricks-base-200);
        font-weight: 500;
        color: var(--bricks-base-500);
    }

    &._folder,
    &._file {
        border-radius: var(--bricks-border-radius-xs);
        cursor: pointer;

        &:hover {
            background: var(--bricks-base-50);

            .rowAction {
                opacity: 1;
            }
        }
    }

    &._file:focus-visible,
    &._folder:has(:focus-visible) {
        outline: none;
        box-shadow: inset var(--bricks-shadow-focus);

        .rowAction {
            opacity: 1;
        }
    }

    &._selected {
        background: var(--bricks-primary-50);

        &:hover {
            background: var(--bricks-primary-50);
        }
    }

    &._match {
        background: var(--bricks-primary-50);

        .folderButton,
        .folderCount {
            color: var(--bricks-primary-600);
        }
    }

    &._muted {
        opacity: 0.5;
    }

    &._dropTarget {
        background: var(--bricks-primary-50);
        box-shadow: inset 0 0 0 0.2rem var(--bricks-primary);
    }
}

.skeletonBar {
    width: 16rem;
    height: 1rem;
}

.srHeader {
    position: absolute;
    overflow: hidden;
    white-space: nowrap;
    clip-path: inset(50%);
}

.nameCell {
    display: flex;
    align-items: center;
    min-width: 0;
    gap: 1rem;
}

.rowIcon {
    flex-shrink: 0;
    font-size: 1.8rem;
    color: var(--bricks-base-400);

    &._folderIcon {
        color: var(--bricks-primary-500);
    }
}

.name,
.folderButton {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 1.4rem;
    color: var(--bricks-base-900);
}

.folderDescription {
    overflow: hidden;
    min-width: 0;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 1.2rem;
    color: var(--bricks-base-500);
}

.folderButton {
    flex-shrink: 0;
    max-width: 32rem;
    padding: 0;
    border: none;
    background: transparent;
    font-weight: 500;
    cursor: pointer;

    &:focus-visible {
        outline: none;
    }
}

.actionsCell {
    display: flex;
    justify-content: flex-end;
    gap: 0.4rem;
}

.rowAction {
    opacity: 0;

    &:has(:focus-visible) {
        opacity: 1;
    }
}
</style>
