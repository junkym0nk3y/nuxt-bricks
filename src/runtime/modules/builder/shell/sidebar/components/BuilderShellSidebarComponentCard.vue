<script setup lang="ts">
/**
 * @description Card of one library component: the source of the drag, with a live
 * preview for a brick and a schematic icon for a layout block.
 *
 * The preview renders inside a wrapper as wide as the sheet of the base device
 * (`previewHostStyle`). A fixed width stood here before, and the canvas never drew a
 * sheet of that size — nor did the width follow a device set the consumer redefined. The
 * width never reaches the CSS media queries — they react to the browser viewport — but
 * it does set the context for grid and flex layouts and for CSS container queries, so
 * the block looks the way it will on the sheet. The hidden instance next to it is there
 * for measuring (`useComponentCardPreview`), and its default slot is deliberately
 * empty: that reproduces the render of an empty container on the canvas
 * (`isEmpty=false`), while otherwise Flex shows "Drop components here" and the
 * measured height comes out too large.
 *
 * The thumbnail is a `.bricks-canvas` as well, so `base-900` here is the light canvas
 * token in both themes: the text of the component stays dark on the white preview.
 *
 * A brick that declares `thumbnail` shows that picture instead of the live preview
 * (`hasBrickThumbnail`). The live instance is still rendered, only out of sight: it is
 * what the drag placeholder takes its size from, and a picture says nothing about the
 * height the block will have on the sheet.
 * The (i) glyph is 1.6rem and its hit area is widened by padding to about 2.8rem — it
 * is a hard target to hit with the cursor otherwise.
 */

// #region Imports
// Types
import type { ISidebarComponentCardEmits, ISidebarComponentCardProps } from '../types/components';

// Vue
import { computed, ref, type CSSProperties } from 'vue';
import { useI18n } from 'vue-i18n';

// Pinia
import { useCanvasStore } from '../../../core/stores/canvas';
import { useComponentsStore } from '../../../core/stores/components';

// Components
import BricksIconButton from '../../../../ui/base/icon-button/BricksIconButton.vue';
import BricksTooltip from '../../../../ui/base/tooltip/BricksTooltip.vue';
import BricksTooltipHint from '../../../../ui/base/tooltip/BricksTooltipHint.vue';

// Composables
import { useBricksAssetUrl } from '../../../../common/composables/useBricksAssetUrl';
import { useComponentCardPreview } from '../composables/useComponentCardPreview';
import { useComponentCardDrag } from '../composables/useComponentCardDrag';

// Utils
import {
    CANVAS_CONTAINER_NAME,
    deviceStepContainerNames,
} from '../../../../common/utils/bricks/containerCss';
import { resolveBricksLabel } from '../../../../common/utils/i18nLabels';
import { convertPxToRem } from '../../../../common/utils/main';

// Constants
import { BASE_DEVICE_KEY } from '../../../../common/constants/devices';

// #endregion

// #region Props
const props = withDefaults(defineProps<ISidebarComponentCardProps>(), {
    isLayout: false,
});
// #endregion

// #region Emits
const emit = defineEmits<ISidebarComponentCardEmits>();
// #endregion

// #region Data
const { t, te } = useI18n();
const canvasStore = useCanvasStore();
const componentsStore = useComponentsStore();
const {
    ComponentPreview,
    previewWrapperRef,
    componentWrapperRef,
    measureWrapperRef,
    previewScale,
    componentProps,
    measureComponent,
    measureBindProps,
    getDragPreviewSize,
} = useComponentCardPreview(props);
const { handleDragStart, handleDragEnd } = useComponentCardDrag(props, getDragPreviewSize);
const { resolveAssetUrl, resolvePublicUrl } = useBricksAssetUrl();
/**
 * The brick picture failed to load: the card falls back to the live preview rather
 * than showing a broken image, and the address goes to the console for the developer
 */
const isBrickThumbnailBroken = ref(false);
const loadedThumbnailUrl = ref('');
// #endregion

// #region Computed
/**
 * Description of the component, shown by the (i) glyph on hover: `bricks.*` keys are
 * translated, custom strings are kept as they are.
 */
const resolvedDescription = computed<string>(
    () => resolveBricksLabel(t, te, props.component.description) || ''
);

/**
 * Whether the component has a static preview icon — layout blocks do
 */
const hasThumbnail = computed(() => props.isLayout && Boolean(props.component.thumbnail));

/**
 * Whether a brick shows its static picture instead of the live preview
 */
const hasBrickThumbnail = computed<boolean>(
    () => !props.isLayout && Boolean(props.component.thumbnail) && !isBrickThumbnailBroken.value
);

/**
 * URL of the card picture. A layout block keeps the asset path of the module
 * ('images/layouts/...') and gets the module asset prefix; a brick keeps a path from the
 * root of the consumer `public/` and gets `app.baseURL` alone. Both honor `app.baseURL`.
 */
const thumbnailUrl = computed<string>(() => {
    const thumbnail = props.component.thumbnail;

    if (!thumbnail) {
        return '';
    }

    return props.isLayout ? resolveAssetUrl(thumbnail) : resolvePublicUrl(thumbnail);
});

/**
 * Whether the component is a favorite
 */
const isFavorite = computed<boolean>(() =>
    componentsStore.favorites.includes(props.component.name)
);

/**
 * Width of the preview host and of the hidden measure instance: the sheet width of the
 * base device, taken from the set of the page.
 *
 * Read from the store rather than written into the styles, because the set is the
 * consumer's to redefine (`bricks.devices`): a hardcoded width measured the drag
 * placeholder against a sheet the canvas does not draw, and the gap grew with every
 * redefinition.
 */
const previewHostStyle = computed(() => ({
    '--card-preview-width': convertPxToRem(canvasStore.getViewportWidth(BASE_DEVICE_KEY)),
}));

/**
 * Container names of the brick preview and of its measure instance: the canvas name plus
 * the step names of the base device, the same ones its canvas sheet carries.
 *
 * Set inline because the generated CSS names a sheet by `.bricks-canvas` and
 * `data-bricks-viewport` on one node, while in a brick card the two sit on different
 * nodes. Moving the attribute onto the `.bricks-canvas` would add one more match to the
 * document-wide lookups of the base sheet (`useCanvasSnapshot`, `scrollToComponent`).
 * Without the names a brick on the mixins rendered and was measured in its base styles
 * only, and the drag placeholder took a height the block does not have on the sheet.
 */
const previewContainerStyle = computed<CSSProperties>(() => ({
    containerName: [
        CANVAS_CONTAINER_NAME,
        ...deviceStepContainerNames(canvasStore.devices, BASE_DEVICE_KEY),
    ].join(' '),
}));
// #endregion

// #region Methods
/**
 * Mouse down is cancelled so the draggable card cannot pick up a button press.
 * Focus the trigger explicitly for the lightbox to restore focus on close.
 */
function openPreview(event: MouseEvent): void {
    (event.currentTarget as HTMLButtonElement).focus({ preventScroll: true });
    emit('preview', thumbnailUrl.value);
}

/**
 * Falls back to the live preview when the brick picture does not load
 */
function onBrickThumbnailError(): void {
    console.warn(
        `[nuxt-bricks] Library thumbnail of "${props.component.name}" failed to load: ${thumbnailUrl.value}`
    );
    isBrickThumbnailBroken.value = true;
}
// #endregion
</script>

<template>
    <div
        :class="$style.BuilderShellSidebarComponentCard"
        :style="previewHostStyle"
        draggable="true"
        @dragstart="handleDragStart"
        @dragend="handleDragEnd"
    >
        <BricksTooltip v-if="resolvedDescription" :class="$style.infoTooltip">
            <template #activator>
                <span :class="$style.infoIcon">
                    <BricksIcon icon="ta:outline-info-circle" />
                </span>
            </template>

            <template #default>
                <BricksTooltipHint :text="resolvedDescription" />
            </template>
        </BricksTooltip>

        <BricksIcon v-if="isFavorite" :class="$style.favoriteIndicator" icon="ta:filled-star" />

        <div v-if="props.isLayout" :class="$style.layoutBody">
            <img
                v-if="hasThumbnail"
                :src="thumbnailUrl"
                :alt="props.component.name"
                :class="$style.layoutIcon"
                draggable="false"
                loading="lazy"
                decoding="async"
            />
            <BricksIcon v-else :class="$style.layoutIconFallback" icon="ta:outline-puzzle" />
            <span :class="$style.layoutName">{{ props.component.name }}</span>

            <div
                v-if="measureComponent"
                ref="measureWrapperRef"
                :class="[$style.measureProbe, 'bricks-canvas']"
                :data-bricks-viewport="BASE_DEVICE_KEY"
                aria-hidden="true"
            >
                <component :is="measureComponent" v-bind="measureBindProps">
                    <template #default><span v-if="false" /></template>
                </component>
            </div>
        </div>

        <div v-else :class="$style.cardInner">
            <div :class="[$style.thumbnail, 'bricks-canvas']" :style="previewContainerStyle">
                <img
                    v-if="hasBrickThumbnail"
                    :src="thumbnailUrl"
                    :alt="props.component.name"
                    :class="$style.thumbnailImage"
                    draggable="false"
                    loading="lazy"
                    decoding="async"
                    @load="loadedThumbnailUrl = thumbnailUrl"
                    @error="onBrickThumbnailError"
                />
                <div
                    v-else-if="ComponentPreview"
                    ref="previewWrapperRef"
                    :class="$style.previewViewport"
                    inert
                >
                    <div
                        :class="$style.previewInner"
                        :style="{ transform: `scale(${previewScale})` }"
                    >
                        <div
                            ref="componentWrapperRef"
                            :class="$style.componentWrapper"
                            :data-bricks-viewport="BASE_DEVICE_KEY"
                        >
                            <component :is="ComponentPreview" v-bind="componentProps" />
                        </div>
                    </div>
                </div>
                <BricksIcon v-else :class="$style.icon" icon="ta:outline-puzzle" />
            </div>

            <div
                v-if="hasBrickThumbnail && ComponentPreview"
                :class="[$style.measureProbe, 'bricks-canvas']"
                :style="previewContainerStyle"
                aria-hidden="true"
            >
                <div
                    ref="componentWrapperRef"
                    :class="$style.componentWrapper"
                    :data-bricks-viewport="BASE_DEVICE_KEY"
                >
                    <component :is="ComponentPreview" v-bind="componentProps" />
                </div>
            </div>

            <div :class="$style.info">
                <h4 :class="$style.name">{{ props.component.name }}</h4>
                <BricksIconButton
                    v-if="hasBrickThumbnail && loadedThumbnailUrl === thumbnailUrl"
                    :class="$style.previewButton"
                    icon="ta:outline-zoom-in"
                    variant="ghost"
                    :label="t('bricks.library.preview', { name: props.component.name })"
                    @mousedown.prevent
                    @click.stop="openPreview"
                />
            </div>
        </div>
    </div>
</template>

<style module lang="scss">
.BuilderShellSidebarComponentCard {
    position: relative;
    box-sizing: border-box;
    overflow: hidden;
    width: 100%;
    border-radius: var(--bricks-border-radius-sm);
    border: 1px solid var(--bricks-base-300);
    background-color: transparent;
    transition: all var(--bricks-default-transition);
    cursor: grab;
    user-select: none;

    &:hover {
        border-color: var(--bricks-base-400);
        box-shadow: var(--bricks-shadow-md);
        transform: translateY(-0.2rem);
    }

    &:active {
        cursor: grabbing;
    }
}

.infoTooltip {
    position: absolute;
    top: 0;
    right: 0;
    z-index: 2;
    line-height: 0;
}

.infoIcon {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0.6rem;
    color: var(--bricks-base-400);
    transition: color var(--bricks-default-transition);
    cursor: help;

    svg {
        width: 1.6rem;
        height: 1.6rem;
    }

    &:hover {
        color: var(--bricks-base-600);
    }
}

.favoriteIndicator {
    position: absolute;
    top: 0.6rem;
    left: 0.6rem;
    z-index: 2;
    width: 1.4rem;
    height: 1.4rem;
    color: var(--bricks-primary);
}

.measureProbe {
    position: absolute;
    top: 0;
    left: -99999px;
    visibility: hidden;
    width: var(--card-preview-width);
    min-width: var(--card-preview-width);
    pointer-events: none;
}

.layoutBody {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.8rem;
    padding: 1.8rem 0.8rem 1.4rem;
}

.layoutIcon {
    width: 2.8rem;
    height: 2.8rem;
    object-fit: contain;
    pointer-events: none;
}

.layoutIconFallback {
    font-size: 2.8rem;
    color: var(--bricks-base-400);
}

.layoutName {
    overflow: hidden;
    max-width: 100%;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 1.2rem;
    font-weight: 500;
    color: var(--bricks-base-900);
}

.cardInner {
    display: flex;
    flex-direction: column;
    width: 100%;
}

.thumbnail {
    position: relative;
    overflow: hidden;
    width: 100%;
    height: 18rem;
    border-bottom: 1px solid var(--bricks-base-300);
    background-color: var(--bricks-base-0);
    color: var(--bricks-base-900);
}

.previewViewport {
    position: absolute;
    inset: 0;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    width: var(--card-preview-width);
    height: 100%;
}

.previewInner {
    flex-shrink: 0;
    transform-origin: center left;
    pointer-events: none;
}

.componentWrapper {
    width: var(--card-preview-width);
    min-width: var(--card-preview-width);
}

.thumbnailImage {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
    pointer-events: none;
}

.icon {
    font-size: 4.8rem;
    color: var(--bricks-base-300);
}

.info {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-height: 3.2rem;
    padding: 0.2rem 0.4rem 0.2rem 1rem;
}

.previewButton {
    flex-shrink: 0;
    margin-inline-start: auto;
}

.name {
    overflow: hidden;
    margin: 0;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 1.2rem;
    font-weight: 500;
    color: var(--bricks-base-900);
}
</style>
