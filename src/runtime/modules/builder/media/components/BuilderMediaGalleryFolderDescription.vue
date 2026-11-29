<script setup lang="ts">
/**
 * @description The description of the open folder, under the crumbs, and its editing in
 * place: what lies in the folder and by which rules.
 *
 * Three looks: the text with the pencil, the "Add a description" button of an empty folder
 * and the field itself. An empty description is drawn for nobody but an editor — a viewer
 * cannot fill it, and an empty line would read as a description that failed to load.
 *
 * The field writes through the category store itself rather than through the surface: the
 * edit is a request of its own that touches no file, and the surface has nothing to add to
 * it. A refusal keeps the field open with the typed text — retyping 500 characters after a
 * dropped connection is the loss this guards against — and its message goes up as a toast.
 * Escape cancels and Ctrl/⌘+Enter saves, as in the name field of a folder.
 */

// #region Imports
// Types
import type {
    IMediaGalleryFolderDescriptionProps,
    IMediaGalleryFolderDescriptionEmits,
} from '../types/media';

// Utils
import { MEDIA_CATEGORY_DESCRIPTION_MAX_LENGTH } from '../../../common/constants/mediaCategories';
import { getBricksErrorMessage } from '../../../common/utils/main';

// Vue
import { nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

// Pinia
import { useMediaCategoriesStore } from '../stores/mediaCategories';

// Composables
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';

// Components
import BricksButton from '../../../ui/base/button/BricksButton.vue';
import BricksIconButton from '../../../ui/base/icon-button/BricksIconButton.vue';
import BricksTextarea from '../../../ui/inputs/BricksTextarea.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IMediaGalleryFolderDescriptionProps>(), {});
// #endregion

// #region Emits
const emit = defineEmits<IMediaGalleryFolderDescriptionEmits>();
// #endregion

// #region Data
const { t } = useI18n();
const { canEdit } = useBuilderPermissions();
const categoriesStore = useMediaCategoriesStore();
const isEditing = ref(false);
const isSaving = ref(false);
const draft = ref('');
const fieldRef = ref<HTMLElement | null>(null);
// #endregion

// #region Methods
/** Opens the field with the current description and puts the caret into it */
async function handleStartEdit(): Promise<void> {
    if (!canEdit.value) {
        return;
    }

    draft.value = props.folder.description;
    isEditing.value = true;

    await nextTick();
    fieldRef.value?.querySelector('textarea')?.focus();
}

/** Closes the field, keeping the description as it was */
function handleCancel(): void {
    if (!isSaving.value) {
        isEditing.value = false;
    }
}

/**
 * Saves the typed description. An unchanged text sends nothing: the field just closes.
 */
async function handleSave(): Promise<void> {
    if (isSaving.value || !canEdit.value) {
        return;
    }

    const description = draft.value.trim();

    if (description === props.folder.description) {
        isEditing.value = false;

        return;
    }

    isSaving.value = true;

    try {
        await categoriesStore.updateCategory(
            props.folder.slug,
            { description },
            t('bricks.media.folderDescription.saveFailed')
        );
        isEditing.value = false;
    } catch (error: unknown) {
        emit('error', getBricksErrorMessage(error, t('bricks.media.folderDescription.saveFailed')));
    } finally {
        isSaving.value = false;
    }
}

/**
 * Escape cancels the edit without letting the key reach a dialog around it — closing the
 * whole gallery over a field is not what Escape meant here; Ctrl/⌘+Enter saves.
 *
 * @param event - The keydown inside the field.
 */
function onFieldKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        handleCancel();

        return;
    }

    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        handleSave();
    }
}
// #endregion

// #region Lifecycle
// Another folder opened in the same place must not inherit a field typed for the previous one
watch(
    () => props.folder.slug,
    () => {
        isEditing.value = false;
    }
);
// #endregion
</script>

<template>
    <div
        v-if="isEditing"
        ref="fieldRef"
        :class="[$style.BuilderMediaGalleryFolderDescription, $style._editing]"
        @keydown="onFieldKeydown"
    >
        <BricksTextarea
            :value="draft"
            :label="t('bricks.media.folderDescription.label')"
            :placeholder="t('bricks.media.folderDescription.placeholder')"
            :max-length="MEDIA_CATEGORY_DESCRIPTION_MAX_LENGTH"
            :rows="2"
            :disabled="isSaving"
            @update:value="draft = $event"
        />

        <div :class="$style.actions">
            <BricksButton size="sm" :disabled="isSaving" @click="handleSave">
                {{ t('bricks.common.save') }}
            </BricksButton>
            <BricksButton size="sm" variant="secondary" :disabled="isSaving" @click="handleCancel">
                {{ t('bricks.common.cancel') }}
            </BricksButton>
        </div>
    </div>

    <div v-else-if="props.folder.description" :class="$style.BuilderMediaGalleryFolderDescription">
        <p :class="$style.text">{{ props.folder.description }}</p>

        <BricksIconButton
            v-if="canEdit"
            icon="ta:outline-pencil"
            :label="t('bricks.media.folderDescription.edit')"
            variant="ghost"
            size="md"
            tooltip-side="left"
            @click="handleStartEdit"
        />
    </div>

    <div v-else-if="canEdit" :class="$style.BuilderMediaGalleryFolderDescription">
        <BricksButton size="sm" variant="ghost" @click="handleStartEdit">
            <BricksIcon icon="ta:outline-plus" />
            {{ t('bricks.media.folderDescription.add') }}
        </BricksButton>
    </div>
</template>

<style module lang="scss">
.BuilderMediaGalleryFolderDescription {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1.2rem;

    &._editing {
        align-items: stretch;
        flex-direction: column;
        max-width: 72rem;
        gap: 0.8rem;
    }
}

.text {
    margin: 0;
    white-space: pre-line;
    font-size: 1.4rem;
    line-height: 1.5;
    color: var(--bricks-base-600);
}

.actions {
    display: flex;
    gap: 0.8rem;
}
</style>
