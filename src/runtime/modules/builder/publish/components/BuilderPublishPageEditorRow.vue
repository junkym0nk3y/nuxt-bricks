<script setup lang="ts">
/**
 * @description A person in the access of a page: the avatar, the name, the login with
 * what the person is to the page, and an end that depends on where the row stands — the
 * "Author" badge, the cross of a listed editor, the check of a picked candidate, or
 * nothing.
 *
 * In a picker the whole row is a button (`interactive`): a person is picked by a click
 * on the name, and a separate small check box would be a target nobody hits.
 */

// #region Imports
// Types
import type { IPublishPageEditorRowEmits, IPublishPageEditorRowProps } from '../types/pageAccess';

// Vue
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

// Components
import BricksAvatar from '../../../ui/base/avatar/BricksAvatar.vue';
import BricksBadge from '../../../ui/base/badge/BricksBadge.vue';
import BricksIconButton from '../../../ui/base/icon-button/BricksIconButton.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IPublishPageEditorRowProps>(), {
    trailing: 'none',
    badgeLabel: '',
    interactive: false,
    disabled: false,
});
// #endregion

// #region Emits
const emit = defineEmits<IPublishPageEditorRowEmits>();
// #endregion

// #region Data
const { t } = useI18n();
// #endregion

// #region Computed
const displayName = computed<string>(() => props.user.displayName || props.user.username);
// #endregion

// #region Methods
/** Picks the person in a picker */
function handleSelect(): void {
    if (props.interactive && !props.disabled) {
        emit('select', props.user);
    }
}

/** Takes the person off the list */
function handleRemove(): void {
    emit('remove', props.user);
}
// #endregion
</script>

<template>
    <component
        :is="props.interactive ? 'button' : 'div'"
        :type="props.interactive ? 'button' : undefined"
        :disabled="props.interactive ? props.disabled : undefined"
        :aria-pressed="props.interactive ? props.trailing === 'check' : undefined"
        :class="[$style.BuilderPublishPageEditorRow, { [$style._interactive]: props.interactive }]"
        @click="handleSelect"
    >
        <BricksAvatar :name="displayName" size="sm" />

        <span :class="$style.text">
            <span :class="$style.name">{{ displayName }}</span>
            <span :class="$style.caption">{{ props.caption }}</span>
        </span>

        <BricksBadge v-if="props.trailing === 'badge'" tone="muted" shape="pill">
            {{ props.badgeLabel }}
        </BricksBadge>

        <BricksIconButton
            v-else-if="props.trailing === 'remove'"
            icon="ta:outline-x"
            :label="t('bricks.publish.access.removeEditor', { name: displayName })"
            variant="ghost"
            :disabled="props.disabled"
            @click="handleRemove"
        />

        <BricksIcon
            v-else-if="props.trailing === 'check'"
            icon="ta:outline-check"
            :class="$style.check"
        />
    </component>
</template>

<style module lang="scss">
.BuilderPublishPageEditorRow {
    display: flex;
    align-items: center;
    width: 100%;
    min-height: 4.8rem;
    padding: 0.4rem 0;
    border: none;
    background: transparent;
    text-align: left;
    gap: 1rem;

    &._interactive {
        padding: 0.4rem 0.8rem;
        border-radius: var(--bricks-border-radius-sm);
        transition: background-color var(--bricks-default-transition);
        cursor: pointer;

        &:hover:not(:disabled) {
            background: var(--bricks-base-100);
        }

        &:focus-visible {
            outline: none;
            box-shadow: var(--bricks-shadow-focus);
        }

        &:disabled {
            opacity: 0.6;
            cursor: default;
        }
    }
}

.text {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.2rem;
    min-width: 0;
}

.name,
.caption {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.name {
    font-size: 1.4rem;
    color: var(--bricks-base-900);
}

.caption {
    font-size: 1.2rem;
    color: var(--bricks-base-500);
}

.check {
    flex-shrink: 0;
    font-size: 1.6rem;
    color: var(--bricks-primary);
}
</style>
