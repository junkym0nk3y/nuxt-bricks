<script setup lang="ts">
/**
 * @description The name field of a folder: of a new one, or of one being renamed. A new
 * folder's field takes the place of the first folder card in the grid, of the same size,
 * and is a row of its own over the table; a renamed folder's field takes the place of
 * its own card or row. Either way it stands where the folder will be, so the person sees
 * the result land where they typed it.
 *
 * Enter saves, Escape cancels, and the field closes at once without waiting for the
 * answer: a refusal arrives as a toast, and holding the field open for the duration of
 * the request would hang the view — on a success the card shows the caption by itself.
 * A rename that leaves the caption as it was sends nothing. Escape is caught on the whole
 * field rather than on the input alone: from the confirm button it closed nothing on the
 * dashboard and, in the modal, reached the dialog and closed the media library.
 * The look, the focus, the error and the clear cross of the input are drawn by
 * `BricksInput`; the duplicate error arrives through its own `errorMessage` prop.
 *
 * In the card the input and the confirm button share the bottom line, under the glyph,
 * and the cancel cross stands in the top right corner — where a folder card keeps its
 * own actions; in the row the three stand in one line.
 */

// #region Imports
// Types
import type {
    IMediaGalleryFolderNameFieldProps,
    IMediaGalleryFolderNameFieldEmits,
} from '../types/media';

// Utils
import {
    MEDIA_CATEGORY_LABEL_MAX_LENGTH,
    mediaCategoryLabelToSlug,
} from '../../../common/constants/mediaCategories';

// Vue
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';

// Components
import BricksButton from '../../../ui/base/button/BricksButton.vue';
import BricksInput from '../../../ui/inputs/BricksInput.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IMediaGalleryFolderNameFieldProps>(), {
    folder: null,
});
// #endregion

// #region Emits
const emit = defineEmits<IMediaGalleryFolderNameFieldEmits>();
// #endregion

// #region Data
const { t } = useI18n();
const label = ref(props.folder?.label ?? '');
const inputRef = ref<InstanceType<typeof BricksInput> | null>(null);
// #endregion

// #region Computed
/**
 * A duplicate is looked for by two signs at once, and neither of them is spare.
 *
 * By the slug — because that is exactly what the server counts uniqueness by: two
 * captions differing only by a diacritic, or only by a trailing "!", give one and the
 * same slug, and such a POST used to return the existing folder as a success — the
 * field closed, no new folder appeared, and there was no error. The expanding
 * transliteration belongs here too: a single Cyrillic letter can take three characters
 * of a slug, so 17 and 20 such letters run into the ceiling of the slug and are cut
 * down to one and the same value, although the captions themselves are shorter than
 * their own ceiling of 50 characters and the server takes them.
 *
 * By the caption — because a match of the slugs does not cover the opposite case: a
 * caption and a slug are tied only at the moment of creation, and on a folder created
 * some other way once they have drifted apart (in the live database one caption lies
 * under the hand-written slug `icons`, while a transliteration of that same caption
 * computes to `ikonki`). The server will take such a pair, and the grid will end up
 * with two cards there is no telling apart.
 *
 * The message names the caption of the folder that was FOUND rather than the one that
 * was typed: otherwise, having typed a caption that differs by one letter, one would
 * read that very caption back as "already exists", fail to find it among the cards and
 * take it for an error of the field.
 *
 * A rename is checked by the caption alone: it keeps the slug the folder has, so a slug
 * the new caption would compute to collides with nothing — checking it refused to name
 * a folder after the former caption of another one. A renamed folder is not its own
 * duplicate either: a change of the case of its caption alone is a rename like any
 * other.
 */
const duplicateError = computed<string | null>(() => {
    const normalized = label.value.trim().toLowerCase();
    const slug = mediaCategoryLabelToSlug(label.value);

    if (!normalized) {
        return null;
    }

    const duplicate = props.categories.find(
        (category) =>
            category.slug !== props.folder?.slug &&
            (category.label.toLowerCase() === normalized ||
                (!props.folder && Boolean(slug) && category.slug === slug))
    );

    return duplicate ? t('bricks.media.categoryDuplicate', { name: duplicate.label }) : null;
});

const canSubmit = computed<boolean>(
    () => Boolean(label.value.trim()) && !duplicateError.value && !props.isSaving
);

/** The field renames a folder rather than naming a new one */
const isRename = computed<boolean>(() => props.folder !== null);
// #endregion

// #region Methods
/** Takes the typed caption */
function handleLabelChange(value: string): void {
    label.value = value;
}

/** Hands the caption upward; a rename to the same caption only closes the field */
function handleSubmit(): void {
    if (!canSubmit.value) {
        return;
    }

    const trimmed = label.value.trim();

    if (trimmed === props.folder?.label) {
        emit('cancel');

        return;
    }

    emit('submit', trimmed);
}

/** Closes the field, dropping what was typed */
function handleCancel(): void {
    emit('cancel');
}
// #endregion

// #region Lifecycle
// The focus is looked up in the DOM of the input: the contract of `BricksInput` holds no
// `focus()` method of its own, and the native `<input>` lies inside it. A rename selects
// the old caption, so typing replaces it while an arrow key keeps it
onMounted(() => {
    const input: HTMLInputElement | null | undefined = inputRef.value?.$el?.querySelector('input');

    input?.focus();

    if (isRename.value) {
        input?.select();
    }
});
// #endregion
</script>

<template>
    <div
        :class="[
            $style.BuilderMediaGalleryFolderNameField,
            props.layout === 'card' ? $style._card : $style._row,
        ]"
        @keydown.esc.prevent.stop="handleCancel"
    >
        <BricksIcon
            v-if="props.layout === 'card'"
            :class="$style.folderIcon"
            :icon="isRename ? 'ta:outline-folder' : 'ta:outline-folder-plus'"
        />

        <div :class="$style.fieldLine">
            <BricksInput
                ref="inputRef"
                :class="$style.input"
                :value="label"
                type="text"
                :placeholder="t('bricks.media.categoryNamePlaceholder')"
                :max-length="MEDIA_CATEGORY_LABEL_MAX_LENGTH"
                :disabled="props.isSaving"
                :error-message="duplicateError"
                @update:value="handleLabelChange"
                @keydown.enter.prevent="handleSubmit"
            />

            <BricksButton
                size="sm"
                variant="primary"
                equal
                :disabled="!canSubmit"
                :aria-label="
                    t(
                        isRename
                            ? 'bricks.media.categoryRenameConfirm'
                            : 'bricks.media.categoryCreateConfirm'
                    )
                "
                @click="handleSubmit"
            >
                <BricksIcon icon="ta:outline-check" />
            </BricksButton>
        </div>

        <BricksButton
            :class="$style.cancel"
            size="sm"
            :variant="props.layout === 'card' ? 'ghost' : 'secondary'"
            equal
            :aria-label="t('bricks.common.cancel')"
            @click="handleCancel"
        >
            <BricksIcon icon="ta:outline-x" />
        </BricksButton>
    </div>
</template>

<style module lang="scss">
.BuilderMediaGalleryFolderNameField {
    position: relative;
    display: flex;
    border-radius: var(--bricks-border-radius-md);
    border: 1px dashed var(--bricks-primary);
    background: var(--bricks-primary-50);
    gap: 0.4rem;

    &._card {
        height: 17.2rem;
        padding: 1.2rem;
        flex-direction: column;

        .cancel {
            position: absolute;
            top: 0.4rem;
            right: 0.4rem;
        }
    }

    &._row {
        align-items: flex-start;
        padding: 0.8rem 1.2rem;

        .input {
            flex: none;
            width: 28rem;
        }
    }
}

.folderIcon {
    align-self: center;
    margin: auto 0;
    font-size: 3.2rem;
    color: var(--bricks-primary-500);
}

.fieldLine {
    display: flex;
    align-items: flex-start;
    gap: 0.4rem;
}

.input {
    flex: 1;
    min-width: 0;
}
</style>
