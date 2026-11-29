<script setup lang="ts">
// #region Imports
// Types
import type { IAccordionItem } from '../../../../../layouts-blocks/types/blockProps';
import type {
    IBrickAccordionFieldsConfig,
    TBrickAccordionFieldEditor,
} from '../../../../../common/types/index';
import {
    PROPERTY_TEXT_MAX_LENGTH,
    type IAccordionItemFieldRow,
    type IPropertyAccordionItemsEditorProps,
    type IPropertyAccordionItemsEditorEmits,
} from './types';

// Utils
import { readAccordionFields, toPlainFieldText } from '../../utils/itemFields';

// Vue
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

// Composables
import { useEditableItemsList } from '../../composables/useEditableItemsList';

// Components
import BricksButton from '../../../../../ui/base/button/BricksButton.vue';
import BricksInput from '../../../../../ui/inputs/BricksInput.vue';
import BricksTextarea from '../../../../../ui/inputs/BricksTextarea.vue';
import TextEditorArea from '../../../../../text-editor/components/TextEditorArea.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IPropertyAccordionItemsEditorProps>(), {
    modelValue: () => [],
    label: '',
    fields: () => ({}),
    disabled: false,
});
// #endregion

// #region Emits
const emit = defineEmits<IPropertyAccordionItemsEditorEmits>();
// #endregion

// #region Data
const { t } = useI18n();

/** Height of the multi-line plain field, in lines */
const TEXTAREA_ROWS = 4;
// #endregion

// #region Computed
const items = computed<IAccordionItem[]>(() => props.modelValue || []);
const hasItems = computed<boolean>(() => items.value.length > 0);
const displayLabel = computed<string>(() => props.label || t('bricks.properties.accordion.label'));
const fieldEditors = computed<Required<IBrickAccordionFieldsConfig>>(() =>
    readAccordionFields(props.fields)
);

/** The text fields of an item card in their order, each with the editor the brick chose */
const fieldRows = computed<IAccordionItemFieldRow[]>(() => [
    {
        key: 'title',
        editor: fieldEditors.value.title,
        label: t('bricks.properties.accordion.itemTitle'),
        placeholder: t('bricks.properties.accordion.titlePlaceholder'),
        minHeight: 60,
    },
    {
        key: 'content',
        editor: fieldEditors.value.content,
        label: t('bricks.properties.accordion.itemContent'),
        placeholder: t('bricks.properties.accordion.contentPlaceholder'),
        minHeight: 100,
    },
]);
// #endregion

// #region Methods
const { updateItems, removeItem, moveItem, updateField } = useEditableItemsList<IAccordionItem>({
    items,
    onUpdate: (value) => emit('update:modelValue', value),
});

/**
 * Shows a value in a plain field: the text of what the rich editor wrote, the rest as it is.
 *
 * @param value - Stored value of the field.
 * @param editor - Editor of the field.
 * @returns The text for the field.
 */
function toFieldText(value: string, editor: TBrickAccordionFieldEditor): string {
    return toPlainFieldText(value, editor === 'textarea');
}

/**
 * Builds the first item of an empty list. A rich field gets its paragraph wrapper here,
 * since HTML is banned in the dictionaries (unplugin-vue-i18n); a plain field gets the text
 * alone, or the wrapper would end up in the value as characters.
 *
 * @returns The new item.
 */
function createItem(): IAccordionItem {
    const content = t('bricks.properties.accordion.defaultContent');

    return {
        title: t('bricks.properties.accordion.defaultTitle', { n: items.value.length + 1 }),
        content: fieldEditors.value.content === 'rich' ? `<p>${content}</p>` : content,
    };
}

/**
 * Copies an item with the copy suffix on its title. A plain title is turned into text
 * first: the suffix glued past the closing tag of an old HTML value would leave it outside
 * the paragraph.
 *
 * @param item - The item to copy.
 * @returns The copy.
 */
function copyItem(item: IAccordionItem): IAccordionItem {
    const editor = fieldEditors.value.title;
    const title = editor === 'rich' ? item.title : toFieldText(item.title, editor);

    return { ...item, title: `${title} ${t('bricks.properties.accordion.copySuffix')}` };
}

/**
 * Adds a new item to the end of the list, copying the data of the last one when the
 * list is not empty.
 */
function handleAddItem(): void {
    const lastItem = items.value[items.value.length - 1];
    updateItems([...items.value, lastItem ? copyItem(lastItem) : createItem()]);
}
// #endregion
</script>

<template>
    <div :class="$style.BuilderShellSidebarPropertyAccordionItemsEditor">
        <div :class="$style.header">
            <span :class="$style.label">{{ displayLabel }}</span>
            <BricksButton
                size="sm"
                variant="primary"
                :disabled="props.disabled"
                @click="handleAddItem"
            >
                <BricksIcon icon="ta:outline-plus" />
                {{ t('bricks.properties.add') }}
            </BricksButton>
        </div>

        <div v-if="hasItems" :class="$style.list">
            <template v-for="(item, index) in items" :key="index">
                <div :class="$style.card">
                    <div :class="$style.cardBody">
                        <div v-for="field in fieldRows" :key="field.key" :class="$style.fieldGroup">
                            <span :class="$style.fieldLabel"
                                >{{ field.label }}: {{ index + 1 }}</span
                            >
                            <BricksInput
                                v-if="field.editor === 'input'"
                                :value="toFieldText(item[field.key], field.editor)"
                                :placeholder="field.placeholder"
                                :aria-label="`${field.label}: ${index + 1}`"
                                :max-length="PROPERTY_TEXT_MAX_LENGTH"
                                :disabled="props.disabled"
                                @update:value="updateField(index, field.key, $event)"
                            />
                            <BricksTextarea
                                v-else-if="field.editor === 'textarea'"
                                :value="toFieldText(item[field.key], field.editor)"
                                :placeholder="field.placeholder"
                                :aria-label="`${field.label}: ${index + 1}`"
                                :rows="TEXTAREA_ROWS"
                                :disabled="props.disabled"
                                @update:value="updateField(index, field.key, $event)"
                            />
                            <TextEditorArea
                                v-else
                                :value="item[field.key]"
                                :placeholder="field.placeholder"
                                :min-height="field.minHeight"
                                :disabled="props.disabled"
                                @update:value="updateField(index, field.key, $event)"
                            />
                        </div>

                        <div :class="$style.actions">
                            <BricksButton
                                size="sm"
                                variant="ghost"
                                :disabled="props.disabled || index === 0"
                                @click="moveItem(index, -1)"
                            >
                                <BricksIcon icon="ta:outline-arrow-up" />
                            </BricksButton>
                            <BricksButton
                                size="sm"
                                variant="ghost"
                                :disabled="props.disabled || index === items.length - 1"
                                @click="moveItem(index, 1)"
                            >
                                <BricksIcon icon="ta:outline-arrow-down" />
                            </BricksButton>
                            <BricksButton
                                size="sm"
                                variant="ghost"
                                :disabled="props.disabled"
                                @click="removeItem(index)"
                            >
                                <BricksIcon icon="ta:outline-trash" />
                            </BricksButton>
                        </div>
                    </div>
                </div>
                <span v-show="index === items.length - 1" :class="$style.cardSep"> </span>
            </template>
        </div>

        <button
            v-else
            type="button"
            :class="$style.empty"
            :disabled="props.disabled"
            @click="handleAddItem"
        >
            <BricksIcon :class="$style.emptyIcon" icon="ta:outline-playlist-add" />
            <span>{{ t('bricks.properties.accordion.empty') }}</span>
        </button>
    </div>
</template>

<style module lang="scss">
.BuilderShellSidebarPropertyAccordionItemsEditor {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
}

.header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
}

.label {
    font-size: 1.4rem;
    font-weight: 600;
    color: var(--bricks-base-800);
}

.list {
    display: flex;
    flex-direction: column;
    gap: 1.8rem;
}

.card {
    display: flex;
    padding: 1.2rem;
    border-radius: var(--bricks-border-radius-xs);
    border: 1px solid var(--bricks-base-200);
    background: var(--bricks-base-0);
    gap: 1rem;
}

.cardBody {
    display: flex;
    flex-direction: column;
    flex: 1;
    gap: 0.8rem;
    min-width: 0;
}

.cardSep {
    top: 0;
    left: 0;
    width: 100%;
    height: 1px;
    background: var(--bricks-base-200);
}

.fieldGroup {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
}

.fieldLabel {
    font-size: 1.2rem;
    font-weight: 500;
    color: var(--bricks-base-500);
    user-select: none;
}

.actions {
    display: flex;
    gap: 0.4rem;
}

.empty {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2.4rem;
    border-radius: var(--bricks-border-radius-xs);
    border: 0.2rem dashed var(--bricks-base-300);
    background: var(--bricks-base-50);
    font-size: 1.4rem;
    color: var(--bricks-base-500);
    transition:
        border-color 150ms ease,
        background 150ms ease,
        color 150ms ease;
    cursor: pointer;
    flex-direction: column;
    gap: 0.8rem;

    &:hover {
        border-color: var(--bricks-primary-400);
        background: var(--bricks-primary-50);
        color: var(--bricks-primary-600);
    }
}

.emptyIcon {
    font-size: 3.2rem;
}
</style>
