<script setup lang="ts">
/**
 * @description Split action button: a primary action plus a menu of related ones
 * behind a chevron. The look is segmented — a vertical divider between the
 * caption and the chevron splits the button in two without splitting the node.
 *
 * The divider and the chevron are drawn by a spacer at the end of the button content, and
 * the room for them is that spacer rather than a wider right padding. A padding set from
 * here weighs as much as the size padding of `BricksButton`, and the two sit in different
 * stylesheets: once the stylesheet of the kit came later, the button got its own narrow
 * padding back and the chevron lay over the last letter of the caption. The spacer keeps
 * the room in any order: the gap of the content (0.8rem), the spacer itself and the right
 * padding of the md size (1.6rem) make the 4rem that holds the divider and the chevron.
 * Offsets taken from the spacer miss the 1px border of the button, hence the extra pixel in
 * the offset of the chevron: it keeps the chevron 1.4rem from the outer edge. The glow under the
 * button had the same tie with the shadows of the kit; it hangs on
 * `:not(:disabled, :focus-visible)` now, a weight above them, and leaves the disabled
 * state and the focus ring to the kit.
 *
 * Inside the button the divider and the chevron fade together with the caption when the
 * kit dims a disabled button. Drawn by the wrapper over the button, they needed a dimming
 * of their own: dimming the whole wrapper faded the button twice (to 0.36); an opacity on
 * the two marks alone matched the caption in neither theme; and the divider sank under the
 * translucent button.
 *
 * The menu content is composed through `as-child`: the surface node and the reka
 * node are one and the same, otherwise the appearance animation (it hangs on
 * `data-state`) and the look would end up on different elements.
 */

// #region Imports
// Types
import type { IBrickUiCommonProp } from '../../types/common';

// Vue
import { computed, ref, useCssModule } from 'vue';

// Reka UI
import {
    DropdownMenuRoot,
    DropdownMenuTrigger,
    DropdownMenuPortal,
    DropdownMenuContent,
    DropdownMenuItem,
} from 'reka-ui';

// Components
import BricksButton from '../button/BricksButton.vue';
import BricksPopoverSurface from '../popover/BricksPopoverSurface.vue';
import BricksSelectOption from '../../inputs/BricksSelectOption.vue';
// #endregion

// #region Props
const props = withDefaults(
    defineProps<{
        label?: string;
        disabled?: boolean;
        isSubmitting?: boolean;
        options: IBrickUiCommonProp[];
    }>(),
    {
        label: '',
        disabled: false,
        isSubmitting: false,
    }
);
// #endregion

// #region Emits
const emit = defineEmits<{
    saveAsCopy: [];
    saveAsTemplate: [];
    publish: [];
    saveDraft: [];
}>();
// #endregion

// #region Data
const $style = useCssModule();
const isOpened = ref(false);

/** Maps a menu option value onto a component event */
const ACTION_EMITTERS: Record<string, () => void> = {
    copy: () => emit('saveAsCopy'),
    template: () => emit('saveAsTemplate'),
    publish: () => emit('publish'),
    draft: () => emit('saveDraft'),
};
// #endregion

// #region Computed
const isDisabled = computed(() => props.disabled || props.isSubmitting);

const menuClasses = computed(() => ({
    [$style._opened]: isOpened.value,
    [$style._disabled]: isDisabled.value,
}));

const resolvedOptions = computed(() => props.options ?? []);
// #endregion

// #region Methods
/**
 * Handles option select, emits matching action. Reka closes the menu itself.
 *
 * @param option - Selected option metadata.
 */
function handleOptionSelect(option: IBrickUiCommonProp): void {
    ACTION_EMITTERS[String(option.value)]?.();
}
// #endregion
</script>

<template>
    <DropdownMenuRoot v-model:open="isOpened">
        <div :class="[$style.BricksActionButton, menuClasses]">
            <DropdownMenuTrigger as-child :disabled="isDisabled">
                <BricksButton
                    :class="$style.actionButton"
                    size="md"
                    variant="primary"
                    :disabled="isDisabled"
                >
                    <slot />
                    <span v-if="props.label" :class="$style.label">{{ props.label }}</span>
                    <span aria-hidden="true" :class="$style.caretRoom" />
                </BricksButton>
            </DropdownMenuTrigger>

            <DropdownMenuPortal>
                <DropdownMenuContent as-child align="end" :side-offset="4" position="popper">
                    <BricksPopoverSurface density="roomy" :class="$style.dropdown">
                        <div :class="$style.optionsWrapper">
                            <DropdownMenuItem
                                v-for="option in resolvedOptions"
                                :key="String(option.value)"
                                as-child
                                @select="handleOptionSelect(option)"
                            >
                                <BricksSelectOption
                                    :spec="option"
                                    value=""
                                    :class="$style.option"
                                />
                            </DropdownMenuItem>
                        </div>
                    </BricksPopoverSurface>
                </DropdownMenuContent>
            </DropdownMenuPortal>
        </div>
    </DropdownMenuRoot>
</template>

<style module lang="scss">
.BricksActionButton {
    display: inline-flex;
    align-items: stretch;

    .actionButton {
        transition:
            background-color var(--bricks-default-transition),
            box-shadow var(--bricks-default-transition);

        &:not(:disabled, :focus-visible) {
            box-shadow: 0 0.2rem 0.8rem rgb(var(--bricks-rgb-primary) / 35%);
        }

        &:not(:disabled):hover {
            box-shadow: 0 0.4rem 1.4rem rgb(var(--bricks-rgb-primary) / 45%);
        }
    }

    .label {
        white-space: nowrap;
    }

    .caretRoom {
        position: relative;
        flex-shrink: 0;
        width: 1.6rem;

        &:before {
            content: '';
            position: absolute;
            top: 50%;
            left: 0;
            width: 1px;
            height: 1.8rem;
            background-color: rgb(from var(--bricks-static-white) r g b / 24%);
            transform: translateY(-50%);
            pointer-events: none;
        }

        &:after {
            content: '';
            position: absolute;
            top: 50%;
            right: calc(-0.2rem - 1px);
            width: 0;
            height: 0;
            border: 0.4rem solid transparent;
            border-top-color: var(--bricks-static-white);
            transform: translateY(-25%);
            transition: transform 150ms ease;
            pointer-events: none;
        }
    }

    &._opened .caretRoom:after {
        transform: translateY(-75%) rotate(180deg);
    }

    &._disabled {
        pointer-events: none;
    }
}

.dropdown {
    min-width: 22rem;

    &[data-state='open'] {
        animation: dropdown-in 0.2s ease;
    }
}

.optionsWrapper {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
}

.option {
    width: 100%;
    outline: none;

    &[data-highlighted] {
        border-radius: var(--bricks-border-radius-sm);
        background-color: var(--bricks-base-300);
    }
}

@keyframes dropdown-in {
    from {
        opacity: 0;
        transform: translateY(-0.4rem);
    }

    to {
        opacity: 1;
        transform: translateY(0);
    }
}
</style>
