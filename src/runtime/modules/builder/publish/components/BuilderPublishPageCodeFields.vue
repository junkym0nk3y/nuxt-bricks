<script setup lang="ts">
/**
 * @description The page code section of the page settings: third-party HTML put at the end
 * of `<head>` and of `<body>` of the published page. The two hosts — the sidebar of the
 * builder and the details panel of the dashboard — own the form differently, so the values
 * and the errors arrive as props, as they do for the SEO fields.
 *
 * A section of its own rather than the tail of the SEO fields: both hosts put it at the
 * bottom of the settings, under the social image (and the background in the builder), next
 * to the schema transfer — it is the part a developer looks for, not the one an editor
 * fills in.
 *
 * The warning about the code runs in a tooltip on the label rather than in a paragraph
 * under it, the way a block property explains itself: a paragraph of four lines stood
 * between the label and the fields on every opening of the settings.
 */

// #region Imports
// Types
import type { IPublishPageCodeFieldsProps, IPublishPageCodeFieldsEmits } from '../types/seoFields';

// Constants
import { PAGE_CODE_MAX_LENGTH, PAGE_CODE_PLACEHOLDER } from '../../../common/constants/publish';

// Vue
import { useI18n } from 'vue-i18n';

// Components
import BricksTextarea from '../../../ui/inputs/BricksTextarea.vue';
import BricksTooltip from '../../../ui/base/tooltip/BricksTooltip.vue';
import BricksTooltipHint from '../../../ui/base/tooltip/BricksTooltipHint.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IPublishPageCodeFieldsProps>(), {
    disabled: false,
});
// #endregion

// #region Emits
const emit = defineEmits<IPublishPageCodeFieldsEmits>();
// #endregion

// #region Data
const { t } = useI18n();
// #endregion
</script>

<template>
    <div :class="$style.BuilderPublishPageCodeFields">
        <div :class="$style.sectionHeader">
            <span :class="$style.sectionLabel">{{ t('bricks.publish.code.sectionLabel') }}</span>

            <BricksTooltip>
                <template #activator>
                    <span
                        :class="$style.infoIcon"
                        role="img"
                        tabindex="0"
                        :aria-label="t('bricks.publish.code.hint')"
                    >
                        <BricksIcon icon="ta:outline-info-circle" />
                    </span>
                </template>

                <template #default>
                    <BricksTooltipHint :text="t('bricks.publish.code.hint')" />
                </template>
            </BricksTooltip>
        </div>

        <BricksTextarea
            :class="$style.code"
            spellcheck="false"
            :label="t('bricks.publish.code.headLabel')"
            :value="props.headCode"
            :max-length="PAGE_CODE_MAX_LENGTH"
            :rows="4"
            :placeholder="PAGE_CODE_PLACEHOLDER"
            :disabled="props.disabled"
            :error-message="props.errors.headCode"
            @update:value="(val: string) => emit('update:headCode', val)"
        />

        <BricksTextarea
            :class="$style.code"
            spellcheck="false"
            :label="t('bricks.publish.code.bodyEndLabel')"
            :value="props.bodyEndCode"
            :max-length="PAGE_CODE_MAX_LENGTH"
            :rows="4"
            :placeholder="PAGE_CODE_PLACEHOLDER"
            :disabled="props.disabled"
            :error-message="props.errors.bodyEndCode"
            @update:value="(val: string) => emit('update:bodyEndCode', val)"
        />
    </div>
</template>

<style module lang="scss">
.BuilderPublishPageCodeFields {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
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

.code {
    textarea {
        font-family: var(--bricks-font-family-mono);
        font-size: 1.2rem;
    }
}
</style>
