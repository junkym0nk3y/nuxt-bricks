<script setup lang="ts">
/**
 * @description Slider for a continuous value. The kit had none: where a value is
 * typed as a number there is `BricksInput`, and a track is what photo cropping
 * needs — the scale is chosen by eye, not by typing a figure.
 *
 * A native `<input type="range">`: the keyboard, the step, dragging and the
 * accessible role come from the browser. The kit otherwise builds its fields on
 * reka-ui, but its `SliderRoot` cost about 3.4 KB gzip of the builder bundle for the
 * one track of the photo crop, while the native control does the same for a single
 * thumb — and no consumer has two thumbs.
 */

// #region Imports
// Types
import type { IBricksSliderProps, IBricksSliderEmits } from './types.d.ts';

// Vue
import { computed } from 'vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IBricksSliderProps>(), {
    min: 0,
    max: 100,
    step: 1,
    disabled: false,
});
// #endregion

// #region Emits
const emit = defineEmits<IBricksSliderEmits>();
// #endregion

// #region Computed
/**
 * The filled share of the track for the gradient of the native track: a native range
 * has no element of its own for the filled part.
 *
 * The edge of the fill always stays under the thumb: the thumb runs within the track
 * by its own width, so at the share `p` it covers `[p * (W - T), p * (W - T) + T]`, and
 * `p * W` falls inside that span.
 */
const fillStyle = computed<Record<string, string>>(() => {
    const span = props.max - props.min;
    const share = span > 0 ? (props.value - props.min) / span : 0;
    const clamped = Math.min(1, Math.max(0, share));

    return { '--slider-fill': `${clamped * 100}%` };
});
// #endregion

// #region Methods
/**
 * Sends the new value out as a number.
 *
 * @param event - The input event of the native range.
 */
function onInput(event: Event): void {
    const next = (event.target as HTMLInputElement).valueAsNumber;

    if (Number.isNaN(next) || next === props.value) {
        return;
    }

    emit('update:value', next);
}
// #endregion
</script>

<template>
    <input
        type="range"
        :value="props.value"
        :min="props.min"
        :max="props.max"
        :step="props.step"
        :disabled="props.disabled"
        :aria-label="props.label"
        :class="$style.BricksSlider"
        :style="fillStyle"
        @input="onInput"
    />
</template>

<style module lang="scss">
.BricksSlider {
    --slider-track: linear-gradient(
        to right,
        var(--bricks-primary-500) var(--slider-fill),
        var(--bricks-base-200) var(--slider-fill)
    );

    display: block;
    width: 100%;
    height: 2rem;
    margin: 0;
    background: transparent;
    appearance: none;
    cursor: pointer;

    &:dir(rtl) {
        --slider-track: linear-gradient(
            to left,
            var(--bricks-primary-500) var(--slider-fill),
            var(--bricks-base-200) var(--slider-fill)
        );
    }

    &:disabled {
        opacity: 0.5;
        cursor: not-allowed;
    }

    &:focus-visible {
        outline: none;
    }

    &::-webkit-slider-runnable-track {
        height: 0.4rem;
        border-radius: var(--bricks-border-radius-pill);
        background: var(--slider-track);
    }

    &::-moz-range-track {
        height: 0.4rem;
        border-radius: var(--bricks-border-radius-pill);
        background: var(--slider-track);
    }

    &::-webkit-slider-thumb {
        box-sizing: border-box;
        width: 1.6rem;
        height: 1.6rem;
        margin-top: -0.6rem;
        border-radius: var(--bricks-border-radius-pill);
        border: 1px solid var(--bricks-primary-500);
        background: var(--bricks-base-0);
        transition: box-shadow var(--bricks-default-transition);
        cursor: grab;
        box-shadow: var(--bricks-shadow-sm);
        appearance: none;
    }

    &::-moz-range-thumb {
        box-sizing: border-box;
        width: 1.6rem;
        height: 1.6rem;
        border-radius: var(--bricks-border-radius-pill);
        border: 1px solid var(--bricks-primary-500);
        background: var(--bricks-base-0);
        transition: box-shadow var(--bricks-default-transition);
        cursor: grab;
        box-shadow: var(--bricks-shadow-sm);
    }

    &:focus-visible::-webkit-slider-thumb {
        box-shadow: var(--bricks-shadow-focus);
    }

    &:focus-visible::-moz-range-thumb {
        box-shadow: var(--bricks-shadow-focus);
    }

    &:active::-webkit-slider-thumb {
        cursor: grabbing;
    }

    &:active::-moz-range-thumb {
        cursor: grabbing;
    }

    &:disabled::-webkit-slider-thumb {
        cursor: not-allowed;
    }

    &:disabled::-moz-range-thumb {
        cursor: not-allowed;
    }
}
</style>
