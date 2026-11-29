<script setup lang="ts">
/**
 * @description A folder of the media library as a card of the grid: the size of a file
 * tile and in the same grid, ahead of the files — in a mixed row a card of another size
 * would break the columns.
 *
 * The card is a wrapper around neighbors rather than one button: the open button covers
 * the whole card, and the rename and delete buttons stand in its corner on top of it. A
 * button inside a button is not allowed, and a card-button with an action inside it is
 * the very `nested-interactive` the file tiles had to get away from.
 *
 * The card is also a target of a moved file. The drag listeners arrive from the caller
 * as fallthrough attributes on the root: one owner keeps the highlighted target for the
 * whole surface (`useMediaFolderDropTargets`), and the card only shows the highlight it
 * is told about. Under a file the closed folder glyph turns into an open one — the same
 * sign a file manager gives.
 *
 * Renaming and deleting a folder are an editor's actions, as creating one is; what
 * becomes of the files of a deleted folder is asked by the surface.
 *
 * Under a search the card stays in place and answers it: a folder with matching files is
 * lit and counts them, one with nothing to match steps back. The description of the
 * folder runs after the count in one line and is read whole from the tooltip of the card.
 */

// #region Imports
// Types
import type { IMediaGalleryFolderCardProps, IMediaGalleryFolderCardEmits } from '../types/media';

// Vue
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

// Composables
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';

// Components
import BricksIconButton from '../../../ui/base/icon-button/BricksIconButton.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IMediaGalleryFolderCardProps>(), {});
// #endregion

// #region Emits
const emit = defineEmits<IMediaGalleryFolderCardEmits>();
// #endregion

// #region Data
const { t } = useI18n();
const { canEdit } = useBuilderPermissions();
// #endregion

// #region Computed
const folderIcon = computed<string>(() =>
    props.isDropTarget ? 'ta:outline-folder-open' : 'ta:outline-folder'
);

/**
 * The line under the caption: what a search found in the folder when it found something,
 * otherwise the count of its files followed by the description.
 */
const metaText = computed<string>(() => {
    const fileCount = t('bricks.media.folderFileCount', { count: props.folder.count });

    if (props.folder.searchState === 'match' && props.folder.matchCount > 0) {
        const found = t('bricks.media.folderFoundCount', { count: props.folder.matchCount });

        return `${found} · ${fileCount}`;
    }

    return props.folder.description ? `${fileCount} · ${props.folder.description}` : fileCount;
});
// #endregion

// #region Methods
/** Opens the folder */
function handleOpen(): void {
    emit('open');
}

/** Asks for the name field over the folder */
function handleRename(): void {
    emit('rename');
}

/** Asks for the deletion of the folder */
function handleDelete(): void {
    emit('delete');
}
// #endregion
</script>

<template>
    <div
        :class="[
            $style.BuilderMediaGalleryFolderCard,
            {
                [$style._dropTarget]: props.isDropTarget,
                [$style._match]: props.folder.searchState === 'match',
                [$style._muted]: props.folder.searchState === 'muted',
            },
        ]"
        :title="props.folder.description || undefined"
    >
        <button type="button" :class="$style.open" @click="handleOpen">
            <span :class="$style.thumb">
                <BricksIcon :class="$style.folderIcon" :icon="folderIcon" />
            </span>
            <span :class="$style.info">
                <span :class="$style.name">{{ props.folder.label }}</span>
                <span :class="$style.meta">{{ metaText }}</span>
            </span>
        </button>

        <div v-if="canEdit" :class="$style.actions">
            <BricksIconButton
                icon="ta:outline-pencil"
                :label="t('bricks.media.categoryRename', { name: props.folder.label })"
                variant="overlay"
                size="lg"
                tooltip-side="top"
                @click="handleRename"
            />

            <BricksIconButton
                icon="ta:outline-trash"
                :label="t('bricks.media.categoryDelete', { name: props.folder.label })"
                variant="overlay"
                size="lg"
                tooltip-side="top"
                @click="handleDelete"
            />
        </div>
    </div>
</template>

<style module lang="scss">
.BuilderMediaGalleryFolderCard {
    position: relative;
    overflow: hidden;
    height: 17.2rem;
    border-radius: var(--bricks-border-radius-md);
    border: 1px solid var(--bricks-base-200);
    background: var(--bricks-base-0);
    transition:
        border-color var(--bricks-default-transition),
        box-shadow var(--bricks-default-transition);

    &:hover {
        border-color: var(--bricks-primary-300);
        box-shadow: var(--bricks-shadow-md);

        .actions {
            opacity: 1;
        }
    }

    &:has(:focus-visible) {
        box-shadow: var(--bricks-shadow-focus);

        .actions {
            opacity: 1;
        }
    }

    &._match {
        border-color: var(--bricks-primary);

        .thumb {
            background: var(--bricks-primary-100);
        }

        .meta {
            color: var(--bricks-primary-600);
        }
    }

    &._muted {
        opacity: 0.5;
    }

    &._dropTarget {
        border-color: var(--bricks-primary);
        border-width: 0.2rem;
        box-shadow: var(--bricks-shadow-md);

        .thumb {
            background: var(--bricks-primary-100);
        }
    }
}

.open {
    display: flex;
    width: 100%;
    height: 100%;
    padding: 0;
    border: none;
    background: transparent;
    text-align: left;
    flex-direction: column;
    cursor: pointer;

    &:focus-visible {
        outline: none;
    }
}

.thumb {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 100%;
    height: 12.6rem;
    background: var(--bricks-primary-50);
    transition: background-color var(--bricks-default-transition);
}

.folderIcon {
    font-size: 3.2rem;
    color: var(--bricks-primary-500);
}

.info {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    width: 100%;
    padding: 0.6rem 1rem;
}

.name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 1.4rem;
    font-weight: 500;
    color: var(--bricks-base-900);
}

.meta {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 1.2rem;
    color: var(--bricks-base-500);
}

.actions {
    position: absolute;
    top: 0.8rem;
    right: 0.8rem;
    display: flex;
    gap: 0.4rem;
    opacity: 0;

    &:has(:focus-visible) {
        opacity: 1;
    }
}
</style>
