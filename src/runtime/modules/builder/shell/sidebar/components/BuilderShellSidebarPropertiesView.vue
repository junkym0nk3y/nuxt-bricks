<script setup lang="ts">
// #region Imports
// Types
import type { TBricksDeviceKey } from '../../../../common/types/brick';
import type { IBricksTabItem } from '../../../../ui/base/tabs/types.d.ts';
import type { IMediaGalleryPickFilter } from '../../../../common/types/media';
import type { ISidebarPropertiesViewEmits } from '../types/components';

// Vue
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

// Pinia
import { useCanvasStore } from '../../../core/stores/canvas';

// Components
import BricksButton from '../../../../ui/base/button/BricksButton.vue';
import BricksCheckbox from '../../../../ui/base/checkbox/BricksCheckbox.vue';
import BricksCloseButton from '../../../../ui/base/modal/BricksCloseButton.vue';
import BricksIconButton from '../../../../ui/base/icon-button/BricksIconButton.vue';
import BricksTabBar from '../../../../ui/base/tabs/BricksTabBar.vue';
import BuilderShellSidebarPropertyEditors from './BuilderShellSidebarPropertyEditors.vue';
import BricksTooltip from '../../../../ui/base/tooltip/BricksTooltip.vue';
import BricksTooltipHint from '../../../../ui/base/tooltip/BricksTooltipHint.vue';

// Composables
import { useSidebarPropertiesPanel } from '../composables/useSidebarPropertiesPanel';

// Constants
import { BASE_DEVICE_KEY } from '../../../../common/constants/devices';

// Utils
import { resolveDeviceIcon } from '../../../../common/utils/bricks/devices';
// #endregion

// #region Emits
const emit = defineEmits<ISidebarPropertiesViewEmits>();
// #endregion

// #region Data
const { t } = useI18n();
const canvasStore = useCanvasStore();

/**
 * Tabs of the "Device" row: the base scope first, the overrides after it. The base
 * device writes into the ordinary props of the component while the others write
 * responsive overrides on top of them, so the reverse order would read as "edits on
 * top of nothing". The order deliberately differs from the bottom bar of the canvas,
 * where the row runs from the narrowest device to the widest.
 *
 * Icons only: with four devices the captions do not fit into the strip of the panel,
 * so the name of the device moves into the tooltip.
 */
const deviceScopeItems = computed<IBricksTabItem[]>(() => {
    const devices = canvasStore.devices;
    const base = devices.filter((device) => device.key === BASE_DEVICE_KEY);
    const rest = [...devices].reverse().filter((device) => device.key !== BASE_DEVICE_KEY);

    return [...base, ...rest].map((device) => ({
        value: device.key,
        // The caption is not drawn (iconOnly) but stays the accessible name of the tab
        label: device.label,
        icon: resolveDeviceIcon(device.icon),
        tooltip: `${device.label} · ${device.width}px`,
    }));
});

const {
    componentEditors,
    componentVariants,
    selectedComponentName,
    selectedComponentDescription,
    orderedPropertyNames,
    hasPropertiesSection,
    showFullWidthControl,
    fullWidthValue,
    isHiddenValue,
    deviceVisibilityValue,
    canSetPerDevice,
    isPerDeviceEnabled,
    layoutDeviceScope,
    isScopeDifferentFromBase,
    htmlIdValue,
    handleChangeValues,
    handleToggleFullWidth,
    handleToggleHidden,
    handleToggleDeviceVisibility,
    handleSetHtmlId,
    handleOpenMediaGallery,
    handleMediaSelect,
    handleSetLayoutDeviceScope,
    handleTogglePerDevice,
    handleResetLayoutDeviceScopeOverrides,
    handleDeleteSelectedComponent,
    selectedComponentId,
} = useSidebarPropertiesPanel({
    onOpenMediaGallery: (pickFilter: IMediaGalleryPickFilter) =>
        emit('openMediaGallery', pickFilter),
});
// #endregion

// #region Methods
/**
 * Closes the properties panel.
 */
function handleClose(): void {
    emit('close');
}

/**
 * Switches the device the responsive properties are edited for.
 *
 * @param value - Value of the picked tab.
 */
function handleSelectDeviceScope(value: string): void {
    const device = canvasStore.devices.find((item) => item.key === value);
    if (!device) {
        return;
    }

    handleSetLayoutDeviceScope(device.key);
}

// #region Expose
/**
 * Exposed for the parent component to call when media is picked in the gallery.
 */
defineExpose({
    handleMediaSelect,
});
// #endregion
</script>

<template>
    <div :class="$style.BuilderShellSidebarPropertiesView">
        <div :class="$style.header">
            <div :class="$style.headerInfo">
                <h2 :class="$style.title">
                    {{ selectedComponentName }}
                </h2>

                <BricksTooltip v-if="selectedComponentDescription">
                    <template #activator>
                        <div :class="$style.descriptionIcon">
                            <BricksIcon icon="ta:outline-info-circle" />
                        </div>
                    </template>

                    <template #default>
                        <BricksTooltipHint :text="selectedComponentDescription" />
                    </template>
                </BricksTooltip>
            </div>
            <BricksCloseButton @click="handleClose" />
        </div>

        <div v-if="canSetPerDevice" :class="$style.deviceScope">
            <div :class="$style.deviceScopeHeader">
                <div :class="$style.perDevice">
                    <BricksCheckbox
                        :value="isPerDeviceEnabled"
                        :label="t('bricks.properties.perDevice')"
                        @update:value="handleTogglePerDevice"
                    />

                    <BricksTooltip>
                        <template #activator>
                            <span
                                :class="$style.infoIcon"
                                role="img"
                                tabindex="0"
                                :aria-label="t('bricks.properties.perDeviceHint')"
                            >
                                <BricksIcon icon="ta:outline-info-circle" />
                            </span>
                        </template>

                        <template #default>
                            <BricksTooltipHint :text="t('bricks.properties.perDeviceHint')" />
                        </template>
                    </BricksTooltip>
                </div>

                <BricksIconButton
                    v-if="isScopeDifferentFromBase"
                    icon="ta:outline-restore"
                    :label="t('bricks.properties.resetDevice')"
                    variant="ghost"
                    size="md"
                    @click="handleResetLayoutDeviceScopeOverrides"
                />
            </div>

            <BricksTabBar
                v-if="isPerDeviceEnabled"
                :model-value="layoutDeviceScope"
                :items="deviceScopeItems"
                variant="outline"
                icon-only
                block
                :group-label="t('bricks.properties.device')"
                @update:model-value="handleSelectDeviceScope"
            />
        </div>

        <div :class="[$style.content, 'bricks-scrollbox']">
            <div v-if="hasPropertiesSection" :class="$style.section">
                <BuilderShellSidebarPropertyEditors
                    :key="selectedComponentId"
                    :device-scope="layoutDeviceScope"
                    :component-editors="componentEditors"
                    :component-variants="componentVariants"
                    :ordered-property-names="orderedPropertyNames"
                    :full-width-value="fullWidthValue"
                    :show-full-width-control="showFullWidthControl"
                    :is-hidden-value="isHiddenValue"
                    :device-visibility-value="deviceVisibilityValue"
                    :html-id-value="htmlIdValue"
                    :handle-change-values="handleChangeValues"
                    :handle-open-media-gallery="handleOpenMediaGallery"
                    :handle-toggle-full-width="handleToggleFullWidth"
                    :handle-toggle-hidden="handleToggleHidden"
                    :handle-toggle-device-visibility="handleToggleDeviceVisibility"
                    :handle-set-html-id="handleSetHtmlId"
                />
            </div>

            <div :class="$style.actions">
                <BricksButton
                    variant="danger"
                    size="md"
                    block
                    @click="handleDeleteSelectedComponent"
                >
                    <BricksIcon :class="$style.buttonIcon" icon="ta:outline-circle-x" />
                    <span>{{ t('bricks.common.delete') }}</span>
                </BricksButton>
            </div>
        </div>
    </div>
</template>

<style module lang="scss">
.BuilderShellSidebarPropertiesView {
    overflow-y: auto;
    display: flex;
    flex: 1;
    flex-direction: column;
}

.header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    padding: 1.6rem 2rem;
    border-bottom: 1px solid var(--bricks-base-200);
}

.headerInfo {
    display: flex;
    align-items: center;
    min-width: 0;
    flex-direction: row;
    gap: 0.6rem;
}

.descriptionIcon,
.title {
    margin: 0;
    font-size: 1.6rem;
    font-weight: 600;
    color: var(--bricks-base-900);
}

.content {
    overflow-y: auto;
    flex: 1;
    padding: 1.4rem 2rem;
}

.section {
    margin-bottom: 2.4rem;
    padding-bottom: 2.4rem;

    &:last-child {
        border-bottom: none;
    }
}

.deviceScope {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    padding: 1.2rem 2rem;
    border-bottom: 1px solid var(--bricks-base-200);
}

.deviceScopeHeader {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 2.8rem;
    gap: 0.8rem;
}

.perDevice {
    display: flex;
    align-items: center;
    min-width: 0;
    gap: 0.4rem;
}

.infoIcon {
    display: flex;
    align-items: center;
    font-size: 1.6rem;
    color: var(--bricks-base-400);
    transition: color var(--bricks-default-transition);
    cursor: help;

    &:hover,
    &:focus-visible {
        color: var(--bricks-base-700);
    }
}

.actions {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    margin-top: 2.4rem;
    padding-top: 2.4rem;
}

.buttonIcon {
    width: 1.8rem;
    height: 1.8rem;
}
</style>
