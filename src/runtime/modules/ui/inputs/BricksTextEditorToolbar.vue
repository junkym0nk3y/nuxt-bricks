<script setup lang="ts">
/**
 * @description Text editor toolbar: groups of buttons, selects, an editable
 * select and a color picker.
 *
 * The groups wrap in the order the configuration gives them, and that order is the layout:
 * in the 35rem properties panel the font (family, size, color), the marks with the
 * metrics and the paragraph with the inserts take three rows, and a wide modal keeps one.
 * The font-family group wraps at its 10rem basis and then takes the rest of its row, so
 * the toolbar spans its host: shrunk to its content, it left the font select at those
 * 10rem in the modal, where the row has room to spare. A basis by content would follow the
 * longest font name of the project and decide the rows of the panel on its own. At the
 * 17rem of the former design it no longer fit beside the marks once the link joined them,
 * and the toolbar fell apart into four ragged rows.
 *
 * The narrowest host is the card of an accordion item, about 27rem, less a scrollbar where
 * the system keeps one. A row there holds at most about 25.4rem: the font group at its
 * basis, the longest size the select shows before the ellipsis and the color. That is why
 * the groups stand 0.4rem off their separators, half the gap between the rows: at the
 * former 0.8rem a long size or a classic scrollbar brought the fourth row back. A wider
 * control in these rows does the same. The compact toolbar over the canvas keeps its 0.6rem:
 * it floats above the text and no host width holds its rows.
 *
 * A separator stands before a group rather than after it, and the toolbar clips the one
 * before the group that opens a row: a border after the group hung at the end of every
 * row the wrap broke. The image button joins the last group (the inserts) instead of a
 * group of its own; a separator less keeps the third row inside the panel.
 *
 * With `stretchRows` the rows without the font group stretch to the full width: their
 * buttons and fields widen by the same share. Square at their size, the buttons left the
 * second and third rows of the panel about 5rem short of the first, and the font select is
 * not what makes that gap: narrowing it moved the same gap into the first row, because the
 * box around the toolbar spans the panel. A group grows by its number of items, so every
 * control gets the same share; the font group grows by `--toolbar-expandable-weight` and
 * takes the free space of its own row almost alone.
 *
 * Only the properties panel stretches. Its width is fixed and its rows are close to full,
 * so the buttons widen by a few pixels. The modal follows the window: in a window narrower
 * than about 87rem the inserts wrap into a row of their own, and stretched, two buttons
 * would turn into bars half the toolbar wide. The compact toolbar over the canvas shrinks to
 * its content.
 */

// #region Imports
// Types
import type { IToolbarGroup } from './textEditorToolbar.d.ts';

// Vue
import { useCssModule } from 'vue';
import { useI18n } from 'vue-i18n';

// Components
import BricksTooltip from '../base/tooltip/BricksTooltip.vue';
import BricksTooltipHint from '../base/tooltip/BricksTooltipHint.vue';
import BricksToolbarEditableSelect from './BricksToolbarEditableSelect.vue';
import BricksToolbarColorPicker from './BricksToolbarColorPicker.vue';
// #endregion

// #region Props
const props = withDefaults(
    defineProps<{
        groups: IToolbarGroup[];
        useTooltips?: boolean;
        compact?: boolean;
        showImageInsert?: boolean;
        stretchRows?: boolean;
    }>(),
    {
        useTooltips: false,
        compact: false,
        showImageInsert: false,
        stretchRows: false,
    }
);
// #endregion

// #region Emits
const emit = defineEmits<{
    requestImage: [];
}>();
// #endregion

// #region Data
const $style = useCssModule();
const { t } = useI18n();

const TOOLBAR_TOOLTIP_KEYS: Record<string, string> = {
    Bold: 'bricks.textEditor.toolbar.bold',
    Italic: 'bricks.textEditor.toolbar.italic',
    Underline: 'bricks.textEditor.toolbar.underline',
    Link: 'bricks.textEditor.toolbar.link',
    'Font Family': 'bricks.textEditor.toolbar.fontFamily',
    'Font Size': 'bricks.textEditor.toolbar.fontSize',
    'Font Weight': 'bricks.textEditor.toolbar.fontWeight',
    'Line Height': 'bricks.textEditor.toolbar.lineHeight',
    'Letter Spacing': 'bricks.textEditor.toolbar.letterSpacing',
    'Text Color': 'bricks.textEditor.toolbar.textColor',
    'Align Left': 'bricks.textEditor.toolbar.alignLeft',
    'Align Center': 'bricks.textEditor.toolbar.alignCenter',
    'Align Right': 'bricks.textEditor.toolbar.alignRight',
    'Align Justify': 'bricks.textEditor.toolbar.alignJustify',
    'Bullet List': 'bricks.textEditor.toolbar.bulletList',
    'Numbered List': 'bricks.textEditor.toolbar.numberedList',
    'Insert Image': 'bricks.textEditor.toolbar.insertImage',
    Divider: 'bricks.textEditor.toolbar.divider',
};
// #endregion

// #region Methods
/**
 * Returns the localized tooltip text for an element's English title.
 *
 * @param title - English title of the toolbar item.
 * @returns Localized text, or the title itself if there is no key for it.
 */
function getTooltipText(title: string): string {
    const key = TOOLBAR_TOOLTIP_KEYS[title];
    return key ? t(key) : title;
}

/**
 * Tells whether the group receives the image button: the last one, when the button is on.
 *
 * @param index - Position of the group in the toolbar.
 * @returns `true` for the group that renders the image button.
 */
function hasImageInsert(index: number): boolean {
    return props.showImageInsert && index === props.groups.length - 1;
}

/**
 * Returns how many controls a group holds, the share of free space it takes in its row.
 *
 * @param group - Toolbar group.
 * @param index - Position of the group in the toolbar.
 * @returns Number of items, counting the image button the last group receives.
 */
function getGroupWeight(group: IToolbarGroup, index: number): number {
    return group.items.length + (hasImageInsert(index) ? 1 : 0);
}
// #endregion
</script>

<template>
    <div
        :class="[
            $style.BricksTextEditorToolbar,
            { [$style._compact]: props.compact, [$style._stretchRows]: props.stretchRows },
        ]"
    >
        <div
            v-for="(group, index) in props.groups"
            :key="group.name"
            :class="[
                $style.toolbarGroup,
                {
                    [$style._expandable]: group.items.some(
                        (item) => 'type' in item && item.type === 'select'
                    ),
                },
            ]"
            :style="{ '--toolbar-group-weight': getGroupWeight(group, index) }"
        >
            <template v-for="item in group.items" :key="item.title">
                <template v-if="!('type' in item)">
                    <BricksTooltip v-if="props.useTooltips" :class="$style.toolbarItem">
                        <template #activator>
                            <button
                                type="button"
                                :class="[
                                    $style.toolbarButton,
                                    { [$style._active]: item.isActive() },
                                ]"
                                @mousedown.prevent
                                @click.prevent="item.run()"
                            >
                                <template v-if="item.icon">
                                    <transition name="bricks-fade-fast">
                                        <span :key="`icon_${item.icon}`">
                                            <BricksIcon :icon="item.icon" />
                                        </span>
                                    </transition>
                                </template>
                                <strong v-else-if="item.label === 'B'">B</strong>
                                <em v-else-if="item.label === 'I'">I</em>
                                <u v-else-if="item.label === 'U'">U</u>
                                <span v-else>{{ item.label }}</span>
                            </button>
                        </template>
                        <BricksTooltipHint :text="getTooltipText(item.title)" />
                    </BricksTooltip>
                    <button
                        v-else
                        type="button"
                        :title="getTooltipText(item.title)"
                        :class="[$style.toolbarButton, { [$style._active]: item.isActive() }]"
                        @mousedown.prevent
                        @click.prevent="item.run()"
                    >
                        <BricksIcon v-if="item.icon" :icon="item.icon" />
                        <strong v-else-if="item.label === 'B'">B</strong>
                        <em v-else-if="item.label === 'I'">I</em>
                        <u v-else-if="item.label === 'U'">U</u>
                        <span v-else>{{ item.label }}</span>
                    </button>
                </template>

                <template v-else-if="'type' in item && item.type === 'select'">
                    <BricksTooltip v-if="props.useTooltips" :class="$style.toolbarSelectWrapper">
                        <template #activator>
                            <div :class="$style.toolbarSelectInner">
                                <span v-if="item.icon" :class="$style.toolbarSelectIcon">
                                    <BricksIcon :icon="item.icon" />
                                </span>
                                <span v-else-if="item.label" :class="$style.toolbarSelectLabel">
                                    {{ item.label }}
                                </span>
                                <select
                                    :class="$style.toolbarSelect"
                                    :value="item.value"
                                    @mousedown.stop
                                    @change="
                                        item.onChange(($event.target as HTMLSelectElement).value)
                                    "
                                >
                                    <option
                                        v-for="option in item.options"
                                        :key="option.value"
                                        :value="option.value"
                                    >
                                        {{ option.label }}
                                    </option>
                                </select>
                            </div>
                        </template>
                        <BricksTooltipHint :text="getTooltipText(item.title)" />
                    </BricksTooltip>
                    <div v-else :class="$style.toolbarSelectWrapper">
                        <span v-if="item.icon" :class="$style.toolbarSelectIcon">
                            <BricksIcon :icon="item.icon" />
                        </span>
                        <span v-else-if="item.label" :class="$style.toolbarSelectLabel">
                            {{ item.label }}
                        </span>
                        <select
                            :class="$style.toolbarSelect"
                            :value="item.value"
                            @mousedown.stop
                            @change="item.onChange(($event.target as HTMLSelectElement).value)"
                        >
                            <option
                                v-for="option in item.options"
                                :key="option.value"
                                :value="option.value"
                            >
                                {{ option.label }}
                            </option>
                        </select>
                    </div>
                </template>

                <template v-else-if="'type' in item && item.type === 'editable-select'">
                    <BricksTooltip v-if="props.useTooltips" :class="$style.toolbarItem">
                        <template #activator>
                            <BricksToolbarEditableSelect :class="$style.toolbarItem" :item="item" />
                        </template>
                        <BricksTooltipHint :text="getTooltipText(item.title)" />
                    </BricksTooltip>
                    <BricksToolbarEditableSelect v-else :class="$style.toolbarItem" :item="item" />
                </template>

                <template v-else-if="'type' in item && item.type === 'color'">
                    <BricksTooltip v-if="props.useTooltips" :class="$style.toolbarItem">
                        <template #activator>
                            <BricksToolbarColorPicker :class="$style.toolbarItem" :item="item" />
                        </template>
                        <BricksTooltipHint :text="getTooltipText(item.title)" />
                    </BricksTooltip>
                    <BricksToolbarColorPicker v-else :class="$style.toolbarItem" :item="item" />
                </template>
            </template>

            <template v-if="hasImageInsert(index)">
                <BricksTooltip v-if="props.useTooltips" :class="$style.toolbarItem">
                    <template #activator>
                        <button
                            type="button"
                            :class="$style.toolbarButton"
                            @mousedown.prevent
                            @click="emit('requestImage')"
                        >
                            <BricksIcon icon="ta:outline-photo" />
                        </button>
                    </template>
                    <BricksTooltipHint :text="getTooltipText('Insert Image')" />
                </BricksTooltip>
                <button
                    v-else
                    type="button"
                    :title="getTooltipText('Insert Image')"
                    :class="$style.toolbarButton"
                    @mousedown.prevent
                    @click="emit('requestImage')"
                >
                    <BricksIcon icon="ta:outline-photo" />
                </button>
            </template>
        </div>
    </div>
</template>

<style module lang="scss">
.BricksTextEditorToolbar {
    --toolbar-btn-size: 2.6rem;
    --toolbar-gap: 0.8rem;
    --toolbar-group-gap: 0.4rem;
    --toolbar-font-size: 1.2rem;
    --toolbar-select-flex: 1 1 auto;
    --toolbar-select-min-width: 0;
    --toolbar-select-max-width: none;
    --toolbar-stretch: 0;
    --toolbar-expandable-weight: 1000;

    overflow-x: clip;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--toolbar-gap) calc(var(--toolbar-group-gap) * 2 + 1px);
    width: 100%;

    &._stretchRows {
        --toolbar-stretch: 1;
    }

    &._compact {
        --toolbar-btn-size: 2.4rem;
        --toolbar-gap: 0.6rem;
        --toolbar-group-gap: 0.6rem;
        --toolbar-select-flex: 0 0 auto;
        --toolbar-select-min-width: auto;
        --toolbar-select-max-width: 12rem;

        align-self: flex-start;
        width: auto;
        max-width: 100%;

        .toolbarGroup._expandable {
            flex: initial;
            min-width: 0;
        }
    }
}

.toolbarGroup {
    position: relative;
    display: flex;
    align-items: center;
    flex-grow: calc(var(--toolbar-group-weight, 0) * var(--toolbar-stretch));
    gap: 0.2rem;

    &:not(:first-child):before {
        content: '';
        position: absolute;
        top: 0;
        bottom: 0;
        left: calc(-1 * var(--toolbar-group-gap) - 1px);
        width: 1px;
        background-color: var(--bricks-base-200);
    }

    &._expandable {
        flex: var(--toolbar-expandable-weight) 1 10rem;
        min-width: 10rem;
    }
}

.toolbarItem {
    display: flex;
    flex: var(--toolbar-stretch) 0 auto;
}

.toolbarButton {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: var(--toolbar-stretch) 0 auto;
    width: var(--toolbar-btn-size);
    height: var(--toolbar-btn-size);
    border-radius: var(--bricks-border-radius-xs);
    border: 1px solid var(--bricks-base-200);
    background: transparent;
    font-size: 1.4rem;
    font-weight: 600;
    color: var(--bricks-base-600);
    transition: all var(--bricks-default-transition);
    cursor: pointer;

    svg {
        width: 1.6rem;
        height: 1.6rem;
    }

    &:hover {
        border-color: var(--bricks-primary);
        color: var(--bricks-primary);
    }

    &._active {
        border-color: var(--bricks-primary);
        background: var(--bricks-primary);
        color: var(--bricks-static-white);
    }
}

.toolbarSelectWrapper {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex: var(--toolbar-select-flex);
    min-width: var(--toolbar-select-min-width);
}

.toolbarSelectInner {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    width: 100%;
}

.toolbarSelectLabel {
    flex-shrink: 0;
    white-space: nowrap;
    font-size: var(--toolbar-font-size);
    color: var(--bricks-base-500);
}

.toolbarSelectIcon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    color: var(--bricks-base-600);

    svg {
        width: 1.6rem;
        height: 1.6rem;
    }
}

.toolbarSelect {
    flex: var(--toolbar-select-flex);
    min-width: var(--toolbar-select-min-width);
    max-width: var(--toolbar-select-max-width);
    height: var(--toolbar-btn-size);
    padding: 0 0.6rem;
    border-radius: var(--bricks-border-radius-xs);
    border: 1px solid var(--bricks-base-200);
    background: var(--bricks-base-50);
    font-size: var(--toolbar-font-size);
    color: var(--bricks-base-800);
    transition: border-color var(--bricks-default-transition);
    cursor: pointer;
    appearance: none;

    option {
        background: var(--bricks-base-0);
        color: var(--bricks-base-800);
    }

    &:hover,
    &:focus {
        border-color: var(--bricks-primary);
        outline: none;
    }
}
</style>
