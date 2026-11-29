<script setup lang="ts">
/**
 * @description The deletion of a folder, with the choice of what becomes of its files: to
 * the root (the default) or to the trash together with the folder.
 *
 * The root is the default because it loses nothing: the files stay in the library and the
 * pages keep showing them. Deleting with the files is a deliberate choice, and an undoable
 * one too — they lie in the trash until it is emptied. An empty folder is asked no
 * question: there is nothing to choose for, and a choice between two equal outcomes would
 * only make the person read it.
 *
 * The choice goes back to the default on every opening: a "with the files" left over from
 * the previous folder would apply to the next one unnoticed.
 */

// #region Imports
// Types
import type { TMediaCategoryFilesMode } from '../../../common/types/media';
import type {
    IMediaGalleryFolderDeleteModalProps,
    IMediaGalleryFolderDeleteModalEmits,
} from '../types/trash';

// Vue
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

// Reka UI
import { RadioGroupIndicator, RadioGroupItem, RadioGroupRoot } from 'reka-ui';

// Components
import BricksButton from '../../../ui/base/button/BricksButton.vue';
import BricksModal from '../../../ui/base/modal/BricksModal.vue';
import BricksModalFooter from '../../../ui/base/modal/BricksModalFooter.vue';
import BricksModalHeader from '../../../ui/base/modal/BricksModalHeader.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IMediaGalleryFolderDeleteModalProps>(), {});
// #endregion

// #region Emits
const emit = defineEmits<IMediaGalleryFolderDeleteModalEmits>();
// #endregion

// #region Data
const { t } = useI18n();
const filesMode = ref<TMediaCategoryFilesMode>('root');
// #endregion

// #region Computed
const title = computed<string>(() =>
    t('bricks.media.folderDelete.title', { name: props.folderLabel })
);

const hasFiles = computed<boolean>(() => props.fileCount > 0);

/** The question over the options; it also names the radio group */
const question = computed<string>(() =>
    t('bricks.media.folderDelete.question', { count: props.fileCount })
);
// #endregion

// #region Methods
/**
 * Takes the picked option. The value of the radio group arrives untyped (reka admits any
 * primitive), so it is checked against the two modes the server knows.
 *
 * @param value - The value of the picked option.
 */
function handleModeChange(value: unknown): void {
    if (value === 'root' || value === 'trash') {
        filesMode.value = value;
    }
}

/** Closes the modal unless the deletion is running */
function handleClose(): void {
    if (!props.isDeleting) {
        emit('close');
    }
}

/** Confirms the deletion with the picked mode; an empty folder has nothing to move */
function handleConfirm(): void {
    if (!props.isDeleting) {
        emit('confirm', hasFiles.value ? filesMode.value : 'root');
    }
}
// #endregion

// #region Lifecycle
watch(
    () => props.isOpen,
    (isOpen) => {
        if (isOpen) {
            filesMode.value = 'root';
        }
    }
);
// #endregion
</script>

<template>
    <BricksModal
        :is-open="props.isOpen"
        :title="title"
        variant="gradient"
        padded
        layer="confirm"
        :duration="200"
        @close="handleClose"
    >
        <div :class="$style.BuilderMediaGalleryFolderDeleteModal">
            <BricksModalHeader :close-disabled="props.isDeleting" @close="handleClose" />

            <div :class="$style.content">
                <template v-if="hasFiles">
                    <p :class="$style.lead">{{ question }}</p>

                    <RadioGroupRoot
                        :class="$style.options"
                        :model-value="filesMode"
                        :disabled="props.isDeleting"
                        :aria-label="question"
                        @update:model-value="handleModeChange"
                    >
                        <RadioGroupItem :class="$style.option" value="root">
                            <span :class="$style.radio">
                                <RadioGroupIndicator :class="$style.dot" />
                            </span>
                            <span :class="$style.text">
                                <span :class="$style.optionTitle">
                                    {{ t('bricks.media.folderDelete.toRoot') }}
                                </span>
                                <span :class="$style.optionHint">
                                    {{ t('bricks.media.folderDelete.toRootHint') }}
                                </span>
                            </span>
                        </RadioGroupItem>

                        <RadioGroupItem :class="$style.option" value="trash">
                            <span :class="$style.radio">
                                <RadioGroupIndicator :class="$style.dot" />
                            </span>
                            <span :class="$style.text">
                                <span :class="$style.optionTitle">
                                    {{ t('bricks.media.folderDelete.withFiles') }}
                                </span>
                                <span :class="$style.optionHint">
                                    {{ t('bricks.media.folderDelete.withFilesHint') }}
                                </span>
                            </span>
                        </RadioGroupItem>
                    </RadioGroupRoot>
                </template>

                <p v-else :class="$style.lead">{{ t('bricks.media.folderDelete.empty') }}</p>
            </div>

            <BricksModalFooter>
                <BricksButton
                    size="sm"
                    variant="secondary"
                    :disabled="props.isDeleting"
                    @click="handleClose"
                >
                    {{ t('bricks.common.cancel') }}
                </BricksButton>

                <BricksButton
                    size="sm"
                    variant="danger"
                    :disabled="props.isDeleting"
                    @click="handleConfirm"
                >
                    {{ t('bricks.media.folderDelete.confirm') }}
                </BricksButton>
            </BricksModalFooter>
        </div>
    </BricksModal>
</template>

<style module lang="scss">
.BuilderMediaGalleryFolderDeleteModal {
    overflow: hidden;
    display: flex;
    width: 100%;
    max-width: 52rem;
    border-radius: var(--bricks-border-radius-md);
    background: var(--bricks-base-0);
    box-shadow: var(--bricks-shadow-xl);
    flex-direction: column;
}

.content {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
    padding: 1.6rem 2rem;
}

.lead {
    margin: 0;
    font-size: 1.4rem;
    line-height: 1.5;
    color: var(--bricks-base-700);
}

.options {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
}

.option {
    display: flex;
    align-items: flex-start;
    width: 100%;
    padding: 1.2rem;
    border-radius: var(--bricks-border-radius-sm);
    border: 1px solid var(--bricks-base-200);
    background: var(--bricks-base-0);
    text-align: left;
    gap: 1rem;
    transition:
        border-color var(--bricks-default-transition),
        background-color var(--bricks-default-transition);
    cursor: pointer;

    &:hover {
        border-color: var(--bricks-primary-300);
    }

    &:focus-visible {
        outline: none;
        box-shadow: var(--bricks-shadow-focus);
    }

    &[data-state='checked'] {
        border-color: var(--bricks-primary);
        background: var(--bricks-primary-50);

        .radio {
            border-color: var(--bricks-primary);
        }
    }

    &[data-disabled] {
        opacity: 0.6;
        cursor: default;
    }
}

.radio {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 1.6rem;
    height: 1.6rem;
    margin-top: 0.2rem;
    border-radius: 50%;
    border: 1px solid var(--bricks-base-300);
    background: var(--bricks-base-0);
}

.dot {
    width: 0.8rem;
    height: 0.8rem;
    border-radius: 50%;
    background: var(--bricks-primary);
}

.text {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
}

.optionTitle {
    font-size: 1.4rem;
    font-weight: 500;
    color: var(--bricks-base-900);
}

.optionHint {
    font-size: 1.2rem;
    line-height: 1.4;
    color: var(--bricks-base-500);
}
</style>
