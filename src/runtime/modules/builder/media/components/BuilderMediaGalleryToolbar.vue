<script setup lang="ts">
/**
 * @description The row over the view of the media library: the crumbs on the left; the
 * order of the files, the view toggle, "New folder" and the actions of the caller on the
 * right.
 *
 * It took the place of the track of category tabs. A category of the library is now a
 * folder: it is opened rather than filtered by, and a track of tabs had no room for the
 * one thing a folder adds — the place a file lives in, which the crumbs name.
 *
 * "New folder" is drawn at the root only and not under a search: there is one level of
 * folders, so a folder is created where the folder cards are, and the field of the new
 * folder opens among them. The button does not hold the field itself — the field
 * belongs to the view, both looks of which draw it — and so it only asks for it. The
 * whole block is an edit of the library: without the right to edit it is not drawn.
 *
 * The entry of the trash leads the tail on a surface that has a trash view (the dashboard
 * section; the modal passes no count). It is drawn for an editor only: what lies in the
 * trash can only be restored or purged, and a viewer can do neither.
 *
 * The order and the view are reading, so unlike the rest of the tail they are drawn for a
 * role with no right to edit as well; the actions of the caller (the upload parameters
 * of the dashboard) are not. The order took the place of a kind filter: with the files
 * laid out in folders, narrowing by kind hid more than it found, while "by type" groups
 * the kinds without hiding any.
 */

// #region Imports
// Types
import type { TBrickDemoValues } from '../../../common/types/index';
import type { IBricksTabItem } from '../../../ui/base/tabs/types.d.ts';
import type { IBrickUiCommonProp } from '../../../ui/types/common';
import type { IMediaGalleryToolbarProps, IMediaGalleryToolbarEmits } from '../types/media';

// Vue
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

// Composables
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';

// Components
import BricksButton from '../../../ui/base/button/BricksButton.vue';
import BricksIconButton from '../../../ui/base/icon-button/BricksIconButton.vue';
import BricksTabBar from '../../../ui/base/tabs/BricksTabBar.vue';
import BricksSelect from '../../../ui/inputs/BricksSelect.vue';
import BuilderMediaGalleryBreadcrumbs from './BuilderMediaGalleryBreadcrumbs.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IMediaGalleryToolbarProps>(), {
    trashCount: null,
});
// #endregion

// #region Emits
const emit = defineEmits<IMediaGalleryToolbarEmits>();
// #endregion

// #region Data
const { t } = useI18n();
const { canEdit } = useBuilderPermissions();
// #endregion

// #region Computed
const viewItems = computed<IBricksTabItem[]>(() => [
    {
        value: 'grid',
        label: t('bricks.media.viewGrid'),
        icon: 'ta:outline-layout-grid',
        tooltip: t('bricks.media.viewGrid'),
    },
    {
        value: 'list',
        label: t('bricks.media.viewList'),
        icon: 'ta:outline-list',
        tooltip: t('bricks.media.viewList'),
    },
]);

const sortOptions = computed<IBrickUiCommonProp[]>(() => [
    { label: t('bricks.media.sort.recent'), value: 'recent' },
    { label: t('bricks.media.sort.name'), value: 'name' },
    { label: t('bricks.media.sort.type'), value: 'type' },
]);

const sortFacets = computed<TBrickDemoValues[]>(() =>
    sortOptions.value.map((option) => option.value)
);

const canCreateFolder = computed<boolean>(
    () => canEdit.value && !props.currentFolder && !props.isSearching
);

/** The caption of the trash entry: the count when there is something in it */
const trashLabel = computed<string>(() =>
    props.trashCount
        ? t('bricks.media.trash.entryCount', { count: props.trashCount })
        : t('bricks.media.trash.title')
);
// #endregion

// #region Methods
/** Goes back to the root of the library */
function handleOpenRoot(): void {
    emit('open-root');
}

/**
 * Passes a file let go over the root crumb upward.
 *
 * @param itemId - The id of the moved file.
 * @param folder - The root value.
 */
function handleMoveItem(itemId: number, folder: string): void {
    emit('move-item', itemId, folder);
}

/**
 * Passes the picked view upward.
 *
 * @param value - The value of the toggle.
 */
function handleViewChange(value: string): void {
    emit('update:view', value);
}

/**
 * Passes the picked order upward.
 *
 * @param value - The value of the select.
 */
function handleSortChange(value: TBrickDemoValues | null): void {
    emit('update:sort', String(value));
}

/** Asks the view for the field of a new folder */
function handleRequestFolderCreate(): void {
    emit('request-folder-create');
}

/** Asks the surface for the trash */
function handleOpenTrash(): void {
    emit('open-trash');
}
// #endregion
</script>

<template>
    <div :class="$style.BuilderMediaGalleryToolbar">
        <BuilderMediaGalleryBreadcrumbs
            :current-folder="props.currentFolder"
            @open-root="handleOpenRoot"
            @move-item="handleMoveItem"
        />

        <div :class="$style.tail">
            <BricksButton
                v-if="canEdit && props.trashCount !== null"
                :class="$style.trash"
                size="sm"
                variant="secondary"
                @click="handleOpenTrash"
            >
                <BricksIcon icon="ta:outline-trash" />
                {{ trashLabel }}
            </BricksButton>

            <div :class="$style.sort">
                <BricksSelect
                    :value="props.sort"
                    :specs="sortOptions"
                    :facets="sortFacets"
                    :aria-label="t('bricks.media.sort.label')"
                    @update:value="handleSortChange"
                />
            </div>

            <BricksTabBar
                :model-value="props.view"
                :items="viewItems"
                :group-label="t('bricks.media.viewLabel')"
                variant="segmented"
                size="sm"
                icon-only
                @update:model-value="handleViewChange"
            />

            <BricksIconButton
                v-if="canCreateFolder"
                icon="ta:outline-folder-plus"
                :label="t('bricks.media.categoryCreate')"
                variant="ghost"
                size="lg"
                tooltip-side="top"
                @click="handleRequestFolderCreate"
            />

            <slot v-if="canEdit" name="actions" />
        </div>
    </div>
</template>

<style module lang="scss">
.BuilderMediaGalleryToolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 3.6rem;
    gap: 1.6rem;
}

.tail {
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
    gap: 0.4rem;
}

.trash {
    margin-right: 0.4rem;
}

.sort {
    width: 16rem;
    margin-right: 0.4rem;
}
</style>
