<script setup lang="ts">
// #region Imports
// Types
import {
    PROPERTY_TEXT_MAX_LENGTH,
    type IPropertyRepeaterEditorProps,
    type IPropertyRepeaterEditorEmits,
    type TRepeaterItem,
} from './types';

// Vue
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';

// Utils
import { toPlainFieldText } from '../../utils/itemFields';

// Composables
import { useEditableItemsList } from '../../composables/useEditableItemsList';

// Components
import BricksButton from '../../../../../ui/base/button/BricksButton.vue';
import BricksDisclosure from '../../../../../ui/base/disclosure/BricksDisclosure.vue';
import BricksInput from '../../../../../ui/inputs/BricksInput.vue';
import TextEditorArea from '../../../../../text-editor/components/TextEditorArea.vue';
import MediaPicker from './BuilderShellSidebarPropertyMediaPicker.vue';
// #endregion

// #region Props
const props = defineProps<IPropertyRepeaterEditorProps>();
// #endregion

// #region Emits
const emit = defineEmits<IPropertyRepeaterEditorEmits>();
// #endregion

// #region Data
const { t } = useI18n();
const expandedId = ref<string | null>(null);
// #endregion

// #region Computed
const items = computed<TRepeaterItem[]>(() => props.modelValue);
const summaryField = computed<string>(
    () => Object.keys(props.fields).find((key) => props.fields[key].type !== 'image') ?? ''
);
// #endregion

// #region Methods
const { updateItems, removeItem, moveItem, updateField } = useEditableItemsList<TRepeaterItem>({
    items,
    onUpdate: (value) => emit('update:modelValue', value),
});

/** A new item starts from the field defaults. Only an explicit copy inherits the source values. */
function addItem(source?: TRepeaterItem): void {
    const values =
        source ??
        Object.fromEntries(
            Object.entries(props.fields).map(([key, field]) => [key, field.default ?? ''])
        );
    const id = `item_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    updateItems([...items.value, { ...values, id }]);
    expandedId.value = id;
}

/** Keep rich markup out of the collapsed heading. */
function itemLabel(item: TRepeaterItem, index: number): string {
    const label = toPlainFieldText(String(item[summaryField.value] ?? ''), false).trim();
    return `${index + 1}. ${label || props.label}`;
}
// #endregion
</script>

<template>
    <div :class="$style.BuilderShellSidebarPropertyRepeaterEditor">
        <div :class="$style.header">
            <span>{{ props.label }}</span>
            <BricksButton size="sm" variant="primary" :disabled="props.disabled" @click="addItem()">
                <BricksIcon icon="ta:outline-plus" />
                {{ t('bricks.properties.add') }}
            </BricksButton>
        </div>

        <BricksDisclosure
            v-for="(item, index) in items"
            :key="item.id"
            :label="itemLabel(item, index)"
            :class="$style.card"
            :value="expandedId === item.id"
            @update:value="expandedId = $event ? item.id : null"
        >
            <template #actions>
                <div :class="$style.actions">
                    <BricksButton
                        size="sm"
                        variant="ghost"
                        :aria-label="t('bricks.canvas.moveUp')"
                        :disabled="props.disabled || index === 0"
                        @click="moveItem(index, -1)"
                    >
                        <BricksIcon icon="ta:outline-arrow-up" />
                    </BricksButton>
                    <BricksButton
                        size="sm"
                        variant="ghost"
                        :aria-label="t('bricks.canvas.moveDown')"
                        :disabled="props.disabled || index === items.length - 1"
                        @click="moveItem(index, 1)"
                    >
                        <BricksIcon icon="ta:outline-arrow-down" />
                    </BricksButton>
                    <BricksButton
                        size="sm"
                        variant="ghost"
                        :aria-label="t('bricks.canvas.duplicate')"
                        :disabled="props.disabled"
                        @click="addItem(item)"
                    >
                        <BricksIcon icon="ta:outline-copy" />
                    </BricksButton>
                    <BricksButton
                        size="sm"
                        variant="ghost"
                        :aria-label="t('bricks.common.delete')"
                        :disabled="props.disabled"
                        @click="removeItem(index)"
                    >
                        <BricksIcon icon="ta:outline-trash" />
                    </BricksButton>
                </div>
            </template>
            <div :class="$style.fields">
                <div v-for="(field, key) in props.fields" :key="key" :class="$style.field">
                    <MediaPicker
                        v-if="field.type === 'image'"
                        :label="field.desc"
                        :model-value="item[key] ?? ''"
                        :disabled="props.disabled"
                        @open-gallery="
                            emit('openGallery', { action: 'field', itemId: item.id, field: key })
                        "
                        @update:model-value="updateField(index, key, $event)"
                    />
                    <template v-else>
                        <span>{{ field.desc }}</span>
                        <TextEditorArea
                            :aria-label="field.desc"
                            v-if="field.type === 'textarea'"
                            :value="String(item[key] ?? '')"
                            :min-height="60"
                            :disabled="props.disabled"
                            @update:value="updateField(index, key, $event)"
                        />
                        <BricksInput
                            v-else
                            :value="String(item[key] ?? '')"
                            :aria-label="field.desc"
                            :max-length="PROPERTY_TEXT_MAX_LENGTH"
                            :disabled="props.disabled"
                            @update:value="updateField(index, key, String($event))"
                        />
                    </template>
                </div>
            </div>
        </BricksDisclosure>
    </div>
</template>

<style module lang="scss">
.BuilderShellSidebarPropertyRepeaterEditor,
.fields,
.field {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
    min-width: 0;
}

.header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 1.4rem;
    font-weight: 600;
    gap: 0.8rem;
}

.card {
    padding: 1rem 0.8rem;
    border-radius: var(--bricks-border-radius-xs);
    border: 1px solid var(--bricks-base-200);
    overflow-wrap: anywhere;
}

.actions {
    display: flex;
    flex-shrink: 0;

    button {
        width: 2.8rem;
        height: 2.8rem;
        padding: 0.4rem;
    }
}

.field {
    gap: 0.6rem;
    font-size: 1.4rem;
    color: var(--bricks-base-600);
}
</style>
