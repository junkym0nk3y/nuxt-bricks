<script setup lang="ts">
/**
 * @description One file of the trash as a row of its table: the name, the folder it was
 * deleted from, the size, when and by whom it was deleted, and the actions.
 *
 * "Restore" is for an editor, as the deletion is; the purge is for an administrator only —
 * it erases the record and the object in the storage, and nothing brings them back. The
 * row has no preview: a file in the trash is offered by no picker, and what the person
 * needs here is to recognize it by its name and its folder.
 *
 * The columns come from the table (`--media-trash-columns` of `BuilderMediaGalleryTrash`):
 * its header row and these rows have to line up, and two copies of the template would
 * drift apart one width at a time.
 */

// #region Imports
// Types
import type { IMediaGalleryTrashRowProps, IMediaGalleryTrashRowEmits } from '../types/trash';

// Utils
import { formatFileSize } from '../utils/formatFileSize';
import { formatPageDate } from '../../../common/utils/bricks/dates';
import { isDocumentMedia, isVideoMedia, resolveMediaDocumentIcon } from '../utils/mediaSummary';

// Vue
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

// Composables
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';

// Components
import BricksButton from '../../../ui/base/button/BricksButton.vue';
import BricksIconButton from '../../../ui/base/icon-button/BricksIconButton.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IMediaGalleryTrashRowProps>(), {});
// #endregion

// #region Emits
const emit = defineEmits<IMediaGalleryTrashRowEmits>();
// #endregion

// #region Data
const { t } = useI18n();
const { canPurgeMediaTrash } = useBuilderPermissions();
// #endregion

// #region Computed
/** The glyph of the file: the row has no room for a preview */
const icon = computed<string>(() => {
    if (isDocumentMedia(props.item)) {
        return resolveMediaDocumentIcon(props.item);
    }

    return isVideoMedia(props.item) ? 'ta:outline-video' : 'ta:outline-photo';
});
// #endregion

// #region Methods
/** Asks to take the file back */
function handleRestore(): void {
    emit('restore');
}

/** Asks to delete the file for good */
function handlePurge(): void {
    emit('purge');
}
// #endregion
</script>

<template>
    <div role="row" :class="[$style.BuilderMediaGalleryTrashRow, { [$style._busy]: props.isBusy }]">
        <span role="gridcell" :class="$style.nameCell">
            <BricksIcon :class="$style.icon" :icon="icon" />
            <span :class="$style.name" :title="props.item.filename">
                {{ props.item.filename }}
            </span>
        </span>
        <span role="gridcell">{{ props.folderLabel ?? '—' }}</span>
        <span role="gridcell">{{ formatFileSize(props.item.size) }}</span>
        <span role="gridcell">{{ formatPageDate(props.item.deletedAt) }}</span>
        <span role="gridcell">{{ props.item.deletedByName ?? '—' }}</span>
        <span role="gridcell" :class="$style.actions">
            <BricksButton size="sm" variant="ghost" :disabled="props.isBusy" @click="handleRestore">
                <BricksIcon icon="ta:outline-arrow-back-up" />
                {{ t('bricks.media.trash.restore') }}
            </BricksButton>
            <BricksIconButton
                v-if="canPurgeMediaTrash"
                icon="ta:outline-trash"
                :label="t('bricks.media.trash.purgeFor', { filename: props.item.filename })"
                variant="ghost"
                size="md"
                danger
                :disabled="props.isBusy"
                tooltip-side="left"
                @click="handlePurge"
            />
        </span>
    </div>
</template>

<style module lang="scss">
.BuilderMediaGalleryTrashRow {
    display: grid;
    grid-template-columns: var(--media-trash-columns);
    align-items: center;
    min-height: 4.4rem;
    padding: 0 1.2rem;
    border-bottom: 1px solid var(--bricks-base-100);
    font-size: 1.2rem;
    color: var(--bricks-base-600);
    transition: opacity var(--bricks-default-transition);
    gap: 1.2rem;

    > span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    &._busy {
        opacity: 0.6;
    }
}

.nameCell {
    display: flex;
    align-items: center;
    min-width: 0;
    gap: 1rem;
}

.icon {
    flex-shrink: 0;
    font-size: 1.8rem;
    color: var(--bricks-base-400);
}

.name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 1.4rem;
    color: var(--bricks-base-900);
}

.actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.4rem;
}
</style>
