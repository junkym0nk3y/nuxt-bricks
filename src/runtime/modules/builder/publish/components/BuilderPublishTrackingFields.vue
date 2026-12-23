<script setup lang="ts">
/**
 * @description The tracking parameters section of the page settings: whether the published
 * page passes the parameters of its address (utm_*, yclid, gclid and the like) into its
 * links, and the extra domains it passes them to. The two hosts — the sidebar of the
 * builder and the details panel of the dashboard — own the form differently, so the values
 * and the errors arrive as props, as they do for the SEO fields and the page code.
 *
 * The domains the installation sets (`bricks.trackingParams.domains`) are shown as locked
 * tags ahead of the page's own: they apply to every page and are not stored with it. The
 * domains field stays visible, blocked, while the switch is off — the page keeps the list,
 * and a format error of a hidden field would block the save with nothing to point at.
 */

// #region Imports
// Types
import type { IPublishTrackingFieldsProps, IPublishTrackingFieldsEmits } from '../types/seoFields';

// Utils
import {
    normalizeTrackingDomain,
    parseTrackingDomains,
} from '../../../common/utils/trackingParams';
import { TAGS_SEPARATOR, getTagsSerializedLength } from '../../../ui/inputs/utils/tags';

// Constants
import { TRACKING_DOMAINS_MAX_LENGTH } from '../../../common/constants/publish';

// Vue
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

// Composables
import { useBricksTrackingParams } from '../../../common/composables/useBricksTrackingParams';

// Components
import BricksTagsEditor from '../../../ui/inputs/BricksTagsEditor.vue';
import BricksCheckbox from '../../../ui/base/checkbox/BricksCheckbox.vue';
import BricksTooltip from '../../../ui/base/tooltip/BricksTooltip.vue';
import BricksTooltipHint from '../../../ui/base/tooltip/BricksTooltipHint.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IPublishTrackingFieldsProps>(), {
    disabled: false,
});
// #endregion

// #region Emits
const emit = defineEmits<IPublishTrackingFieldsEmits>();
// #endregion

// #region Data
const { t } = useI18n();
const { domains: lockedDomains } = useBricksTrackingParams();
// #endregion

// #region Computed
/** The page's own domains, as stored */
const storedDomains = computed<string[]>(() => parseTrackingDomains(props.trackingDomains));

/**
 * The page's domains the editor shows: one the installation sets as well is shown once,
 * as its locked tag, rather than twice — locked and removable.
 */
const domainTags = computed<string[]>(() =>
    storedDomains.value.filter((domain) => !lockedDomains.includes(domain))
);

/**
 * The page's domains the installation has taken up since the page stored them. They stay
 * stored: dropped on the next save, they would stop working for the page once the option
 * let them go again.
 */
const hiddenStoredDomains = computed<string[]>(() =>
    storedDomains.value.filter((domain) => lockedDomains.includes(domain))
);

/**
 * The limit left to the shown tags: the stored value holds the hidden domains too, and a
 * tag the editor let in against the whole limit would fail the save.
 */
const shownMaxLength = computed<number>(() =>
    hiddenStoredDomains.value.length === 0
        ? TRACKING_DOMAINS_MAX_LENGTH
        : Math.max(
              0,
              TRACKING_DOMAINS_MAX_LENGTH -
                  getTagsSerializedLength(hiddenStoredDomains.value) -
                  TAGS_SEPARATOR.length
          )
);
// #endregion

// #region Methods
/**
 * Sends the tag list outwards in the shape it is stored in, the hidden stored domains
 * kept. The editor has already brought a typed tag to a bare domain
 * (`normalizeTrackingDomain`: a pasted link loses its scheme and path, the case goes down)
 * and skipped a repeated one and one the installation sets.
 *
 * @param tags - The current tag list.
 */
function handleDomainsChange(tags: string[]): void {
    emit('update:trackingDomains', [...hiddenStoredDomains.value, ...tags].join(TAGS_SEPARATOR));
}
// #endregion
</script>

<template>
    <div :class="$style.BuilderPublishTrackingFields">
        <div :class="$style.sectionHeader">
            <span :class="$style.sectionLabel">{{
                t('bricks.publish.tracking.sectionLabel')
            }}</span>

            <BricksTooltip>
                <template #activator>
                    <span
                        :class="$style.infoIcon"
                        role="img"
                        tabindex="0"
                        :aria-label="t('bricks.publish.tracking.hint')"
                    >
                        <BricksIcon icon="ta:outline-info-circle" />
                    </span>
                </template>

                <template #default>
                    <BricksTooltipHint :text="t('bricks.publish.tracking.hint')" />
                </template>
            </BricksTooltip>
        </div>

        <BricksCheckbox
            :value="props.passTrackingParams"
            :label="t('bricks.publish.tracking.passLabel')"
            name="passTrackingParams"
            :disabled="props.disabled"
            @update:value="(val: boolean) => emit('update:passTrackingParams', val)"
        />

        <div :class="$style.field">
            <span :class="$style.fieldLabel">{{ t('bricks.publish.tracking.domainsLabel') }}</span>
            <BricksTagsEditor
                :model-value="domainTags"
                :locked-tags="lockedDomains"
                :normalize-tag="normalizeTrackingDomain"
                :aria-label="t('bricks.publish.tracking.domainsLabel')"
                :placeholder="t('bricks.publish.tracking.domainsPlaceholder')"
                :max-length="shownMaxLength"
                :disabled="props.disabled || !props.passTrackingParams"
                :error-message="props.errors.trackingDomains"
                @update:model-value="handleDomainsChange"
            />
        </div>
    </div>
</template>

<style module lang="scss">
.BuilderPublishTrackingFields {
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

.field {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
}

.fieldLabel {
    margin-bottom: 0.2rem;
    font-size: 1.4rem;
    font-weight: 500;
    color: var(--bricks-base-600);

    @media (width <= 768px) {
        font-size: 1.6rem;
    }
}
</style>
