<script setup lang="ts">
// #region Imports
// Types
import type { IToolbarColorPicker } from './textEditorToolbar.d.ts';

// Utils
import { validateHex, normalizeHex } from '../../common/utils/main';

// Vue
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

// Reka UI
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui';

// Components
import BricksPopoverSurface from '../base/popover/BricksPopoverSurface.vue';
// #endregion

// #region Props
const props = withDefaults(
    defineProps<{
        item: IToolbarColorPicker;
    }>(),
    {}
);
// #endregion

// #region Data
const { t } = useI18n();

const isOpen = ref(false);
const hexInput = ref('');
const hasError = ref(false);
// #endregion

// #region Computed
// Browsers serialize inline colors as rgb() when TipTap saves HTML. A native
// color input only accepts a complete hex value, even while the draft is partial.
const selectedHex = computed(() => {
    const color = props.item.value.trim();
    if (validateHex(color)) {
        return normalizeHex(color);
    }

    const rgb = /^rgb\((\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\)$/i.exec(color);
    if (!rgb) {
        return '#000000';
    }

    const channels = rgb.slice(1).map(Number);
    if (channels.some((channel) => channel > 255)) {
        return '#000000';
    }

    return normalizeHex(channels.map((channel) => channel.toString(16).padStart(2, '0')).join(''));
});
// #endregion

// #region Methods
/**
 * Handles a color choice made through the native color picker.
 *
 * @param event - Input event of the native picker.
 */
function handleColorInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    hexInput.value = value;
    hasError.value = false;
    props.item.onChange(value);
}

/**
 * Handles a hex value typed into the text field.
 *
 * @param event - Input event.
 */
function handleHexInput(event: Event): void {
    const raw = (event.target as HTMLInputElement).value.trim();
    hexInput.value = raw;

    if (validateHex(raw)) {
        hasError.value = false;
        const normalized = normalizeHex(raw);
        props.item.onChange(normalized);
    } else {
        hasError.value = raw.length > 0;
    }
}

// #endregion

// #region Lifecycle
watch([isOpen, selectedHex], ([open, color], [wasOpen]) => {
    // Don't expand a three-digit draft while the user is still typing six digits.
    if (
        !open ||
        (wasOpen && validateHex(hexInput.value) && normalizeHex(hexInput.value) === color)
    ) {
        return;
    }
    hexInput.value = color;
    hasError.value = false;
});
// #endregion
</script>

<template>
    <div :class="$style.BricksToolbarColorPicker" @mousedown.prevent>
        <PopoverRoot v-model:open="isOpen">
            <PopoverTrigger :class="$style.triggerButton" :title="props.item.title">
                <span v-if="props.item.icon" :class="$style.triggerIcon">
                    <BricksIcon :icon="props.item.icon" />
                </span>
                <span v-else :class="$style.triggerLetter">A</span>
                <span
                    :class="$style.colorSwatch"
                    :style="{ backgroundColor: props.item.value || '#000000' }"
                />
            </PopoverTrigger>

            <PopoverPortal>
                <PopoverContent
                    as-child
                    align="start"
                    :side-offset="4"
                    :collision-padding="8"
                    :aria-label="props.item.title"
                    @open-auto-focus.prevent
                    @close-auto-focus.prevent
                >
                    <BricksPopoverSurface density="roomy" :class="$style.popup" @mousedown.prevent>
                        <div :class="$style.colorPickerRow">
                            <input
                                type="color"
                                :class="$style.nativeColorPicker"
                                :value="selectedHex"
                                @mousedown.stop
                                @input="handleColorInput"
                            />
                        </div>

                        <div :class="$style.hexInputRow">
                            <span :class="$style.hexLabel">HEX</span>
                            <input
                                type="text"
                                :class="[$style.hexInput, { [$style._error]: hasError }]"
                                :value="hexInput"
                                placeholder="#000000"
                                @input="handleHexInput"
                                @mousedown.stop
                            />
                        </div>
                        <div v-if="hasError" :class="$style.errorText">
                            {{ t('bricks.validation.invalidHex') }}
                        </div>
                    </BricksPopoverSurface>
                </PopoverContent>
            </PopoverPortal>
        </PopoverRoot>
    </div>
</template>

<style module lang="scss">
.BricksToolbarColorPicker {
    display: inline-flex;
}

.triggerButton {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    flex: 1 0 auto;
    height: var(--toolbar-btn-size, 2.6rem);
    padding: 0 0.4rem;
    border-radius: var(--bricks-border-radius-xs);
    border: 1px solid var(--bricks-base-200);
    background: transparent;
    color: var(--bricks-base-600);
    transition: all var(--bricks-default-transition);
    cursor: pointer;

    &:hover {
        border-color: var(--bricks-primary);
        color: var(--bricks-primary);
    }
}

.triggerIcon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;

    svg {
        width: 1.6rem;
        height: 1.6rem;
    }
}

.triggerLetter {
    flex-shrink: 0;
    padding-left: 0.2rem;
    font-size: 1.4rem;
    font-weight: 600;
    line-height: 1;
}

.colorSwatch {
    flex-shrink: 0;
    width: 1.4rem;
    height: 1.4rem;
    border-radius: 0.2rem;
    border: 1px solid var(--bricks-base-300);
}

.popup {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    width: min(18rem, var(--reka-popover-content-available-width));
}

.colorPickerRow {
    display: flex;
    justify-content: center;
}

.nativeColorPicker {
    width: 100%;
    height: 3.2rem;
    padding: 0.2rem;
    border-radius: var(--bricks-border-radius-xs);
    border: 1px solid var(--bricks-base-200);
    background: transparent;
    cursor: pointer;

    &::-webkit-color-swatch-wrapper {
        padding: 0;
    }

    &::-webkit-color-swatch {
        border-radius: calc(var(--bricks-border-radius-xs) - 0.1rem);
        border: none;
    }
}

.hexInputRow {
    display: flex;
    align-items: center;
    gap: 0.6rem;
}

.hexLabel {
    flex-shrink: 0;
    font-size: 1.2rem;
    font-weight: 600;
    color: var(--bricks-base-500);
}

.hexInput {
    flex: 1 1 auto;
    min-width: 0;
    height: 2.4rem;
    padding: 0 0.6rem;
    border-radius: var(--bricks-border-radius-xs);
    border: 1px solid var(--bricks-base-200);
    background: var(--bricks-base-50);
    font-family: monospace;
    font-size: 1.2rem;
    color: var(--bricks-base-800);
    transition: border-color var(--bricks-default-transition);

    &::placeholder {
        color: var(--bricks-text-muted);
    }

    &:focus {
        border-color: var(--bricks-primary);
        outline: none;
    }

    &._error {
        border-color: var(--bricks-danger-600, #dc2626);
    }
}

.errorText {
    font-size: 1.2rem;
    color: var(--bricks-danger-600, #dc2626);
}
</style>
