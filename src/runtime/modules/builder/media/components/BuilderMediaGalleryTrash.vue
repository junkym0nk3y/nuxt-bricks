<script setup lang="ts">
/**
 * @description The trash of the media library as a view of the dashboard section: the
 * crumbs "Media library › Trash", the table of the deleted files and, for an
 * administrator, the emptying of the trash.
 *
 * A controller of its own rather than a part of the section: the trash shares nothing with
 * the view of the library — no folders, no order, no upload, no drop target — and the
 * section would carry two unrelated sets of handlers. The section only switches to it and
 * draws the footer under it.
 *
 * A restore needs no confirmation: it undoes a deletion and is undone by another one. The
 * purge of a file and the emptying of the trash are confirmed both — they erase the record
 * and the object in the storage, and the pages that still show the file lose it.
 *
 * The folder of a file is read live first: a folder renamed since the deletion is named
 * the way the person knows it now. Only a folder that is gone falls back to the caption
 * kept at the moment of the deletion.
 */

// #region Imports
// Types
import type { IMediaTrashItem } from '../../../common/types/media';
import type { IMediaGalleryTrashEmits, TMediaTrashPurgeTarget } from '../types/trash';

// Utils
import { formatFileSize } from '../utils/formatFileSize';
import { getBricksErrorMessage } from '../../../common/utils/main';

// Vue
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';

// Pinia
import { useMediaCategoriesStore } from '../stores/mediaCategories';
import { useMediaTrashStore } from '../stores/mediaTrash';

// Composables
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';

// Components
import BricksButton from '../../../ui/base/button/BricksButton.vue';
import BricksConfirmModal from '../../../ui/feedback/BricksConfirmModal.vue';
import BricksEmptyState from '../../../ui/feedback/BricksEmptyState.vue';
import BuilderMediaGalleryBreadcrumbs from './BuilderMediaGalleryBreadcrumbs.vue';
import BuilderMediaGalleryTrashRow from './BuilderMediaGalleryTrashRow.vue';
// #endregion

// #region Emits
const emit = defineEmits<IMediaGalleryTrashEmits>();
// #endregion

// #region Data
const { t } = useI18n();
const trashStore = useMediaTrashStore();
const categoriesStore = useMediaCategoriesStore();
const { canPurgeMediaTrash } = useBuilderPermissions();
/** The file a restore or a purge is running for — its row waits */
const busyItemId = ref<number | null>(null);
/** What the open confirmation is about to erase; null — no confirmation is open */
const pendingPurge = ref<TMediaTrashPurgeTarget | null>(null);
const isPurging = ref(false);
// #endregion

// #region Computed
const items = computed<IMediaTrashItem[]>(() => trashStore.items);

const confirmTitle = computed<string>(() => {
    const target = pendingPurge.value;

    if (target === null) {
        return '';
    }

    return target === 'all'
        ? t('bricks.media.trash.emptyConfirmTitle')
        : t('bricks.media.trash.purgeConfirmTitle', { name: target.filename });
});

const confirmDescription = computed<string>(() =>
    pendingPurge.value === 'all'
        ? t('bricks.media.trash.emptyConfirmDescription', {
              count: items.value.length,
              size: formatFileSize(trashStore.totalSize),
          })
        : t('bricks.media.trash.purgeConfirmDescription')
);

const confirmText = computed<string>(() =>
    pendingPurge.value === 'all'
        ? t('bricks.media.trash.emptyConfirm')
        : t('bricks.media.trash.purgeConfirm')
);
// #endregion

// #region Methods
/**
 * The folder a file was deleted from, as it reads now.
 *
 * @param item - The file of the trash.
 * @returns The live caption of the folder, the kept one when the folder is gone, or null
 *   for a file of the root.
 */
function resolveFolderLabel(item: IMediaTrashItem): string | null {
    const folder = item.category
        ? categoriesStore.categories.find((category) => category.slug === item.category)
        : undefined;

    return folder?.label ?? item.trashedCategoryLabel;
}

/** Leaves the trash for the root of the library */
function handleOpenRoot(): void {
    emit('open-root');
}

/**
 * Takes a file back into the library.
 *
 * @param item - The file of the trash.
 */
async function handleRestore(item: IMediaTrashItem): Promise<void> {
    busyItemId.value = item.id;

    try {
        await trashStore.restoreItem(item.id);
        emit('notify', t('bricks.media.trash.restoredNamed', { name: item.filename }), 'success');
    } catch (error: unknown) {
        emit(
            'notify',
            getBricksErrorMessage(error, t('bricks.media.trash.restoreFailed')),
            'error'
        );
    } finally {
        busyItemId.value = null;
    }
}

/**
 * Asks to confirm the purge of a file.
 *
 * @param item - The file of the trash.
 */
function handleRequestPurge(item: IMediaTrashItem): void {
    pendingPurge.value = item;
}

/** Asks to confirm the emptying of the whole trash */
function handleRequestEmpty(): void {
    pendingPurge.value = 'all';
}

/** Closes the confirmation unless the purge is running */
function handleClosePurge(): void {
    if (!isPurging.value) {
        pendingPurge.value = null;
    }
}

/**
 * Empties the trash and reports how it went: a file whose storage refused the deletion
 * stays in the trash, and the person is told so rather than shown a success.
 */
async function emptyTrash(): Promise<void> {
    const { purgedCount, failedCount } = await trashStore.emptyTrash();

    if (failedCount > 0) {
        emit(
            'notify',
            t('bricks.media.trash.emptiedPartly', { purged: purgedCount, failed: failedCount }),
            'error'
        );

        return;
    }

    emit('notify', t('bricks.media.trash.emptied', { count: purgedCount }), 'success');
}

/**
 * Purges one file for good.
 *
 * @param item - The file of the trash.
 */
async function purgeItem(item: IMediaTrashItem): Promise<void> {
    busyItemId.value = item.id;

    try {
        await trashStore.purgeItem(item.id);
        emit('notify', t('bricks.media.trash.purged', { name: item.filename }), 'success');
    } finally {
        busyItemId.value = null;
    }
}

/** Runs the confirmed purge; a refusal arrives as a toast and closes the confirmation */
async function handleConfirmPurge(): Promise<void> {
    const target = pendingPurge.value;

    if (target === null || !canPurgeMediaTrash.value) {
        return;
    }

    isPurging.value = true;

    try {
        await (target === 'all' ? emptyTrash() : purgeItem(target));
    } catch (error: unknown) {
        emit('notify', getBricksErrorMessage(error, t('bricks.media.trash.purgeFailed')), 'error');
    } finally {
        isPurging.value = false;
        pendingPurge.value = null;
    }
}

/**
 * Reads the trash on every opening: a deletion made in another tab or by another person
 * would not reach it otherwise.
 */
async function loadTrash(): Promise<void> {
    try {
        await trashStore.loadTrash();
    } catch (error: unknown) {
        emit('notify', getBricksErrorMessage(error, t('bricks.media.trash.loadFailed')), 'error');
    }
}
// #endregion

// #region Lifecycle
onMounted(() => {
    loadTrash();
});
// #endregion
</script>

<template>
    <div :class="$style.BuilderMediaGalleryTrash">
        <div :class="$style.header">
            <BuilderMediaGalleryBreadcrumbs
                :current-folder="null"
                is-trash-open
                @open-root="handleOpenRoot"
            />

            <BricksButton
                v-if="canPurgeMediaTrash && items.length > 0"
                size="sm"
                variant="danger"
                :disabled="isPurging"
                @click="handleRequestEmpty"
            >
                <BricksIcon icon="ta:outline-trash" />
                {{ t('bricks.media.trash.empty') }}
            </BricksButton>
        </div>

        <div
            v-if="items.length > 0"
            role="grid"
            :class="$style.table"
            :aria-label="t('bricks.media.trash.title')"
        >
            <div role="row" :class="$style.headerRow">
                <span role="columnheader">{{ t('bricks.media.nameLabel') }}</span>
                <span role="columnheader">{{ t('bricks.media.trash.columns.folder') }}</span>
                <span role="columnheader">{{ t('bricks.media.details.size') }}</span>
                <span role="columnheader">{{ t('bricks.media.trash.columns.deletedAt') }}</span>
                <span role="columnheader">{{ t('bricks.media.trash.columns.deletedBy') }}</span>
                <span role="columnheader" :class="$style.srOnly">
                    {{ t('bricks.media.columns.actions') }}
                </span>
            </div>

            <BuilderMediaGalleryTrashRow
                v-for="item in items"
                :key="item.id"
                :item="item"
                :folder-label="resolveFolderLabel(item)"
                :is-busy="busyItemId === item.id"
                @restore="handleRestore(item)"
                @purge="handleRequestPurge(item)"
            />
        </div>

        <BricksEmptyState
            v-else-if="trashStore.hasLoadedTrashSnapshot"
            :class="$style.emptyState"
            icon="ta:outline-trash"
            :title="t('bricks.media.trash.emptyTitle')"
            :description="t('bricks.media.trash.emptyHint')"
        />

        <BricksConfirmModal
            :is-open="pendingPurge !== null"
            :title="confirmTitle"
            :description="confirmDescription"
            :confirm-text="confirmText"
            confirm-variant="danger"
            :is-loading="isPurging"
            @confirm="handleConfirmPurge"
            @close="handleClosePurge"
        />
    </div>
</template>

<style module lang="scss">
.BuilderMediaGalleryTrash {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 1.6rem;
}

.header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 3.6rem;
    gap: 1.6rem;
}

.table {
    --media-trash-columns: minmax(0, 1fr) 16rem 9rem 10rem 16rem 17.2rem;

    display: flex;
    flex-direction: column;
}

.headerRow {
    display: grid;
    grid-template-columns: var(--media-trash-columns);
    align-items: center;
    min-height: 3.6rem;
    padding: 0 1.2rem;
    border-bottom: 1px solid var(--bricks-base-200);
    font-size: 1.2rem;
    font-weight: 500;
    color: var(--bricks-base-500);
    gap: 1.2rem;
}

.srOnly {
    overflow: hidden;
    white-space: nowrap;
    clip-path: inset(50%);
}

.emptyState {
    padding: 4rem 2rem;
}
</style>
