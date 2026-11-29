<script setup lang="ts">
/**
 * @description The crumbs of the media library: "Media library › Folder", or "Media
 * library › Trash" over the trash. There is one level of folders, so there are two crumbs
 * at most, and the root is the only way back.
 *
 * The root crumb is a button only away from the root — at the root it would lead to where
 * the person already stands. Inside a folder it is also the target of a moved file: a
 * file let go over it leaves its folder for the root, which is the one move the folder
 * cards cannot offer (there are no cards inside a folder). A search keeps the crumbs as
 * they are: it narrows the open level rather than leaving it.
 */

// #region Imports
// Types
import type { IMediaGalleryBreadcrumbsProps, IMediaGalleryBreadcrumbsEmits } from '../types/media';

// Utils
import { ALL_MEDIA_CATEGORIES_FILTER } from '../../../common/constants/mediaCategories';

// Vue
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

// Composables
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';
import { useMediaFolderDropTargets } from '../composables/useMediaFolderDropTargets';
// #endregion

// #region Props
const props = withDefaults(defineProps<IMediaGalleryBreadcrumbsProps>(), {
    isTrashOpen: false,
});
// #endregion

// #region Emits
const emit = defineEmits<IMediaGalleryBreadcrumbsEmits>();
// #endregion

// #region Data
const { t } = useI18n();
const { canEdit } = useBuilderPermissions();
const { bindTarget, isDropTarget } = useMediaFolderDropTargets({
    onDropItem: (itemId: number, folder: string) => emit('move-item', itemId, folder),
    isEnabled: () => canEdit.value,
});
const ROOT = ALL_MEDIA_CATEGORIES_FILTER;
// #endregion

// #region Computed
/** The caption of the crumb after the root; null — the root is where the person stands */
const currentLabel = computed<string | null>(() =>
    props.isTrashOpen ? t('bricks.media.trash.title') : (props.currentFolder?.label ?? null)
);
// #endregion

// #region Methods
/** Goes back to the root of the library */
function handleOpenRoot(): void {
    emit('open-root');
}
// #endregion
</script>

<template>
    <nav :class="$style.BuilderMediaGalleryBreadcrumbs" :aria-label="t('bricks.media.breadcrumbs')">
        <ol :class="$style.list">
            <template v-if="currentLabel">
                <li :class="$style.crumb">
                    <button
                        type="button"
                        :class="[$style.link, { [$style._dropTarget]: isDropTarget(ROOT) }]"
                        v-on="bindTarget(ROOT)"
                        @click="handleOpenRoot"
                    >
                        {{ t('bricks.media.libraryRoot') }}
                    </button>
                </li>

                <li :class="$style.crumb">
                    <BricksIcon :class="$style.separator" icon="ta:outline-chevron-right" />
                    <span :class="$style.current" aria-current="page">
                        {{ currentLabel }}
                    </span>
                </li>
            </template>

            <li v-else :class="$style.crumb">
                <span :class="$style.current" aria-current="page">
                    {{ t('bricks.media.libraryRoot') }}
                </span>
            </li>
        </ol>
    </nav>
</template>

<style module lang="scss">
.BuilderMediaGalleryBreadcrumbs {
    overflow: hidden;
    min-width: 0;
}

.list {
    display: flex;
    align-items: center;
    margin: 0;
    padding: 0;
    list-style: none;
    gap: 0.4rem;
}

.crumb {
    display: inline-flex;
    align-items: center;
    min-width: 0;
    gap: 0.4rem;
}

.link {
    height: 2.8rem;
    padding: 0 0.6rem;
    border-radius: var(--bricks-border-radius-xs);
    border: 1px dashed transparent;
    background: transparent;
    font-size: 1.4rem;
    color: var(--bricks-base-500);
    transition:
        background-color var(--bricks-default-transition),
        border-color var(--bricks-default-transition),
        color var(--bricks-default-transition);
    cursor: pointer;

    &:hover {
        background: var(--bricks-base-50);
        color: var(--bricks-base-900);
    }

    &:focus-visible {
        outline: none;
        box-shadow: var(--bricks-shadow-focus);
    }

    &._dropTarget {
        border-color: var(--bricks-primary);
        background: var(--bricks-primary-50);
        color: var(--bricks-primary-600);
    }
}

.separator {
    flex-shrink: 0;
    font-size: 1.4rem;
    color: var(--bricks-base-400);
}

.current {
    overflow: hidden;
    padding: 0 0.6rem;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 1.4rem;
    font-weight: 600;
    color: var(--bricks-base-900);
}
</style>
