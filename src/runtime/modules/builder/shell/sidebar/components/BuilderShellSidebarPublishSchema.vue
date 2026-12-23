<script setup lang="ts">
/**
 * @description The schema transfer section of the publish settings of a page: the canvas
 * into a JSON file and a JSON file onto the canvas.
 *
 * The export takes the canvas as it stands, unsaved edits included, together with the
 * device set of the form — the same envelope the dashboard writes, so a file travels
 * between the two either way. The import is a write of the canvas, so it is offered to an
 * editor alone; the file is read here, while the image resolver and the application belong
 * to the page (`useBuilderSchemaImport`). Nothing reaches the server before "Save", and the
 * replaced canvas stays one undo step behind — which is why, unlike the dashboard, there is
 * no replacement confirmation.
 *
 * The explanation runs in a tooltip on the label, as in the page code section next to it:
 * the line under the buttons speaks only when there is something to say — a refused file or
 * an import under way.
 */

// #region Imports
// Types
import type { ISidebarPublishSchemaProps, ISidebarPublishSchemaEmits } from '../types/components';

// Vue
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';

// Pinia
import { useComponentsStore } from '../../../core/stores/components';
import { usePublishStore } from '../../../publish/stores/publish';

// Composables
import { useSchemaFileTransfer } from '../../../publish/composables/useSchemaFileTransfer';
import { useBuilderPermissions } from '../../../core/composables/useBuilderPermissions';

// Components
import BricksButton from '../../../../ui/base/button/BricksButton.vue';
import BricksTooltip from '../../../../ui/base/tooltip/BricksTooltip.vue';
import BricksTooltipHint from '../../../../ui/base/tooltip/BricksTooltipHint.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<ISidebarPublishSchemaProps>(), {
    isImporting: false,
    disabled: false,
});
// #endregion

// #region Emits
const emit = defineEmits<ISidebarPublishSchemaEmits>();
// #endregion

// #region Data
const { t } = useI18n();
const componentsStore = useComponentsStore();
const publishStore = usePublishStore();
const { canEdit } = useBuilderPermissions();
const { fileInputRef, openFilePicker, readSelectedFile, downloadSchema } = useSchemaFileTransfer();

const errorMessage = ref('');
// #endregion

// #region Computed
const isImportDisabled = computed<boolean>(() => props.disabled || props.isImporting);

/** The line under the buttons: waiting outranks a refused file, and silence is the norm */
const statusText = computed<string>(() =>
    props.isImporting ? t('bricks.publish.dashboard.details.schema.importing') : errorMessage.value
);
// #endregion

// #region Methods
/**
 * Downloads the canvas as `<pagename>.json`; a page with no name yet goes out as
 * `page.json`.
 */
function handleExport(): void {
    errorMessage.value = '';

    downloadSchema(
        componentsStore.exportSchema(),
        `${props.pagename.trim() || 'page'}.json`,
        publishStore.currentFormState.viewportConfig ?? null
    );
}

/**
 * Opens the dialog for picking a JSON file.
 */
function handleImportClick(): void {
    if (isImportDisabled.value) {
        return;
    }

    errorMessage.value = '';
    openFilePicker();
}

/**
 * Parses the picked file and hands it to the page; a refused file stays a line here.
 */
async function handleFileSelect(): Promise<void> {
    const result = await readSelectedFile(fileInputRef.value);

    if (!result) {
        return;
    }

    if (result.status === 'error') {
        errorMessage.value = result.message;
        return;
    }

    errorMessage.value = '';
    emit('importFile', result.file);
}
// #endregion
</script>

<template>
    <div :class="$style.BuilderShellSidebarPublishSchema">
        <div :class="$style.sectionHeader">
            <span :class="$style.sectionLabel">{{ t('bricks.publish.schemaTransfer.label') }}</span>

            <BricksTooltip>
                <template #activator>
                    <span
                        :class="$style.infoIcon"
                        role="img"
                        tabindex="0"
                        :aria-label="t('bricks.publish.schemaTransfer.hint')"
                    >
                        <BricksIcon icon="ta:outline-info-circle" />
                    </span>
                </template>

                <template #default>
                    <BricksTooltipHint :text="t('bricks.publish.schemaTransfer.hint')" />
                </template>
            </BricksTooltip>
        </div>

        <div :class="$style.actions">
            <BricksButton
                :class="$style.actionButton"
                size="sm"
                variant="secondary"
                @click="handleExport"
            >
                <BricksIcon icon="ta:outline-download" />
                {{ t('bricks.publish.exportJson') }}
            </BricksButton>
            <BricksButton
                v-if="canEdit"
                :class="$style.actionButton"
                size="sm"
                variant="secondary"
                :disabled="isImportDisabled"
                @click="handleImportClick"
            >
                <BricksIcon icon="ta:outline-upload" />
                {{ t('bricks.publish.importJson') }}
            </BricksButton>
        </div>

        <input
            ref="fileInputRef"
            type="file"
            accept=".json"
            :class="$style.hiddenInput"
            :aria-label="t('bricks.publish.jsonFileInputLabel')"
            @change="handleFileSelect"
        />

        <p
            v-if="statusText"
            :class="[
                $style.status,
                props.isImporting && $style.statusPending,
                !props.isImporting && $style.statusError,
            ]"
        >
            <BricksIcon
                v-if="props.isImporting"
                icon="ta:outline-loader-2"
                :class="$style.statusSpinner"
            />
            {{ statusText }}
        </p>
    </div>
</template>

<style module lang="scss">
.BuilderShellSidebarPublishSchema {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
}

.sectionHeader {
    display: flex;
    align-items: center;
    gap: 0.4rem;
}

.sectionLabel {
    text-transform: uppercase;
    font-size: 1.2rem;
    font-weight: 600;
    letter-spacing: 0.06rem;
    color: var(--bricks-base-500);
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
    gap: 0.8rem;
}

.actionButton {
    flex: 1;
    min-width: 0;
}

.hiddenInput {
    position: absolute;
    overflow: hidden;
    width: 0;
    height: 0;
    opacity: 0;
    pointer-events: none;
}

.status {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    margin: 0;
    font-size: 1.2rem;
    color: var(--bricks-text-muted);
}

.statusPending {
    color: var(--bricks-base-600);
}

.statusError {
    color: var(--bricks-danger-500);
}

.statusSpinner {
    flex-shrink: 0;
    width: 1.4rem;
    height: 1.4rem;
    animation: spin 1s linear infinite;
}

@keyframes spin {
    0% {
        transform: rotate(0deg);
    }

    100% {
        transform: rotate(360deg);
    }
}
</style>
