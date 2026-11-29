<script setup lang="ts">
/**
 * @description "Who can edit" a closed page, read-only: the author, the listed editors and
 * a line about the admins. Shown to the editor the page is closed to, so that they know
 * whom to ask — the controls of the list live in the access section of the dashboard.
 */

// #region Imports
// Types
import type { IPublishPageAccessListProps } from '../types/pageAccess';

// Vue
import { useI18n } from 'vue-i18n';

// Components
import BuilderPublishPageEditorRow from './BuilderPublishPageEditorRow.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IPublishPageAccessListProps>(), {});
// #endregion

// #region Data
const { t } = useI18n();
// #endregion
</script>

<template>
    <div :class="$style.BuilderPublishPageAccessList">
        <p :class="$style.title">{{ t('bricks.publish.access.bar.whoCanEdit') }}</p>

        <p v-if="props.isLoading && !props.access" :class="$style.hint" role="status">
            {{ t('bricks.publish.access.section.loading') }}
        </p>

        <div v-else-if="props.access" :class="$style.people">
            <BuilderPublishPageEditorRow
                v-if="props.access.author"
                :user="props.access.author"
                :caption="`@${props.access.author.username}`"
                trailing="badge"
                :badge-label="t('bricks.publish.access.section.authorBadge')"
            />
            <BuilderPublishPageEditorRow
                v-for="user in props.access.editors"
                :key="user.id"
                :user="user"
                :caption="`@${user.username}`"
            />
        </div>

        <p :class="$style.hint">{{ t('bricks.publish.access.bar.andAdmins') }}</p>
    </div>
</template>

<style module lang="scss">
.BuilderPublishPageAccessList {
    display: flex;
    flex-direction: column;
    width: 28rem;
    padding: 1.2rem;
    gap: 0.8rem;
}

.title {
    margin: 0;
    font-size: 1.2rem;
    font-weight: 600;
    color: var(--bricks-base-700);
}

.people {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
}

.hint {
    margin: 0;
    font-size: 1.2rem;
    line-height: 1.6rem;
    color: var(--bricks-text-muted);
}
</style>
