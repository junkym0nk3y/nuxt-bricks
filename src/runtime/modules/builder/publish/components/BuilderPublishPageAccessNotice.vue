<script setup lang="ts">
/**
 * @description The notice of a page closed to this editor. One component for its two
 * places: a box at the top of the details panel and a strip under the builder toolbar,
 * where the actions of the builder (the list of the people who may edit, the copy) stand
 * at its end in the `actions` slot.
 *
 * In the builder it is a strip rather than a toast or a modal: the state is a standing
 * one, it has to be in sight all the while the page is open, and there is nothing to
 * close it with — an edit would not be saved anyway.
 */

// #region Imports
// Types
import type { IPublishPageAccessNoticeProps } from '../types/pageAccess';

// Vue
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
// #endregion

// #region Props
const props = withDefaults(defineProps<IPublishPageAccessNoticeProps>(), {});
// #endregion

// #region Data
const { t } = useI18n();
// #endregion

// #region Computed
/**
 * The explanation: who keeps the page and what to do about it. The panel says who may
 * edit it, the builder says that an edit here goes nowhere — each where the person is
 * about to act. A closed page whose author account was deleted has no name to give.
 */
const message = computed<string>(() => {
    const key = props.placement === 'builder' ? 'builderText' : 'panelText';

    return props.authorName
        ? t(`bricks.publish.access.notice.${key}`, { author: props.authorName })
        : t(`bricks.publish.access.notice.${key}NoAuthor`);
});
// #endregion
</script>

<template>
    <div
        :class="[
            $style.BuilderPublishPageAccessNotice,
            props.placement === 'builder' ? $style._builder : $style._panel,
        ]"
        role="status"
    >
        <div :class="$style.body">
            <span :class="$style.title">
                <BricksIcon icon="ta:outline-lock" :class="$style.icon" />
                {{ t('bricks.publish.access.notice.title') }}
            </span>
            <span v-if="props.placement === 'builder'" :class="$style.separator">·</span>
            <span :class="$style.text">{{ message }}</span>
        </div>

        <div v-if="$slots.actions" :class="$style.actions">
            <slot name="actions" />
        </div>
    </div>
</template>

<style module lang="scss">
.BuilderPublishPageAccessNotice {
    display: flex;
    background: var(--bricks-primary-50);

    &._panel {
        padding: 1.2rem;
        border-radius: var(--bricks-border-radius-md);
        border: 1px solid var(--bricks-primary-200);
        flex-direction: column;
        gap: 0.8rem;

        .body {
            flex-direction: column;
            align-items: flex-start;
            gap: 0.4rem;
        }
    }

    &._builder {
        align-items: center;
        justify-content: space-between;
        min-height: 4.4rem;
        padding: 0.6rem 1.6rem;
        border-bottom: 1px solid var(--bricks-primary-200);
        gap: 1.6rem;

        .body {
            overflow: hidden;
            align-items: center;
            gap: 0.8rem;
            min-width: 0;
        }

        .text {
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
    }
}

.body {
    display: flex;
}

.title {
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
    gap: 0.6rem;
    font-size: 1.4rem;
    font-weight: 600;
    color: var(--bricks-base-900);
}

.icon {
    font-size: 1.6rem;
    color: var(--bricks-primary);
}

.separator {
    flex-shrink: 0;
    color: var(--bricks-base-400);
}

.text {
    font-size: 1.2rem;
    line-height: 1.8rem;
    color: var(--bricks-base-700);
}

.actions {
    display: flex;
    align-items: center;
    flex-shrink: 0;
    gap: 0.8rem;
}
</style>
