<script setup lang="ts">
/**
 * @description The picker of people for the access of a page — the content of a popover of
 * the access section. Two modes over one list with a search:
 * - `editors` — a click lets a person in or takes them off at once, the check marks who
 *   is on the list already. The change is reversible and cheap, so there is no confirm;
 * - `author` — a click only picks, the button of the footer confirms: a change of the
 *   author hands the page (and the right to close it) to another person, and a stray
 *   click must not do that.
 */

// #region Imports
// Types
import type { IPageAccessUser } from '../../../common/types/pageAccess';
import type {
    IPublishPageAccessPickerEmits,
    IPublishPageAccessPickerProps,
} from '../types/pageAccess';

// Vue
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

// Components
import BricksButton from '../../../ui/base/button/BricksButton.vue';
import BricksSearchInput from '../../../ui/inputs/BricksSearchInput.vue';
import BuilderPublishPageEditorRow from './BuilderPublishPageEditorRow.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IPublishPageAccessPickerProps>(), {
    confirmLabel: '',
    isBusy: false,
});
// #endregion

// #region Emits
const emit = defineEmits<IPublishPageAccessPickerEmits>();
// #endregion

// #region Data
const { t } = useI18n();

const query = ref('');
/** The person picked in the author mode; starts at the current author */
const pickedId = ref<number | null>(null);
// #endregion

// #region Computed
/** The candidates matching the search by the name or the login */
const visibleCandidates = computed<IPageAccessUser[]>(() => {
    const needle = query.value.trim().toLowerCase();

    if (!needle) {
        return props.candidates;
    }

    return props.candidates.filter((user) =>
        [user.displayName ?? '', user.username].some((value) =>
            value.toLowerCase().includes(needle)
        )
    );
});

const emptyText = computed<string>(() =>
    props.candidates.length > 0
        ? t('bricks.publish.access.picker.notFound')
        : t('bricks.publish.access.picker.empty')
);

/** The author mode confirms a person other than the current author only */
const canConfirm = computed<boolean>(
    () => !props.isBusy && pickedId.value !== null && !props.chosenIds.includes(pickedId.value)
);
// #endregion

// #region Methods
/**
 * The second line of a candidate: the login, and the role for an admin — the author picker
 * offers admins next to editors, and only the role tells them apart.
 *
 * @param user - The candidate.
 */
function captionOf(user: IPageAccessUser): string {
    const login = `@${user.username}`;

    return user.role === 'admin' ? `${login} · ${t('bricks.auth.roles.admin')}` : login;
}

/**
 * Whether the row of the person carries the check.
 *
 * @param user - The person.
 * @returns Whether it does.
 */
function isChecked(user: IPageAccessUser): boolean {
    return props.mode === 'author' ? pickedId.value === user.id : props.chosenIds.includes(user.id);
}

/**
 * Takes a click on a row: toggles the person in the editors mode, picks them in the
 * author mode.
 *
 * @param user - The person.
 */
function onSelect(user: IPageAccessUser): void {
    if (props.mode === 'editors') {
        emit('toggle', user);

        return;
    }

    pickedId.value = user.id;
}

/** Confirms the picked author */
function onConfirm(): void {
    const user = props.candidates.find((candidate) => candidate.id === pickedId.value);

    if (user && canConfirm.value) {
        emit('confirm', user);
    }
}
// #endregion

// #region Lifecycle
watch(
    () => props.chosenIds,
    (ids) => {
        pickedId.value = props.mode === 'author' ? (ids[0] ?? null) : null;
    },
    { immediate: true }
);
// #endregion
</script>

<template>
    <div :class="$style.BuilderPublishPageAccessPicker">
        <BricksSearchInput
            v-model:value="query"
            :placeholder="t('bricks.publish.access.picker.search')"
        />

        <p v-if="props.isLoading" :class="$style.status" role="status">
            {{ t('bricks.publish.access.picker.loading') }}
        </p>

        <p v-else-if="visibleCandidates.length === 0" :class="$style.status">
            {{ emptyText }}
        </p>

        <div v-else :class="$style.list">
            <BuilderPublishPageEditorRow
                v-for="user in visibleCandidates"
                :key="user.id"
                :user="user"
                :caption="captionOf(user)"
                :trailing="isChecked(user) ? 'check' : 'none'"
                :disabled="props.isBusy"
                interactive
                @select="onSelect"
            />
        </div>

        <p v-if="props.mode === 'editors'" :class="$style.hint">
            {{ t('bricks.publish.access.picker.editorsHint') }}
        </p>

        <div v-else :class="$style.footer">
            <BricksButton size="sm" variant="secondary" @click="emit('cancel')">
                {{ t('bricks.publish.access.picker.cancel') }}
            </BricksButton>
            <BricksButton size="sm" variant="primary" :disabled="!canConfirm" @click="onConfirm">
                {{ props.confirmLabel }}
            </BricksButton>
        </div>
    </div>
</template>

<style module lang="scss">
.BuilderPublishPageAccessPicker {
    display: flex;
    flex-direction: column;
    width: 32rem;
    padding: 1.2rem;
    gap: 0.8rem;
}

.list {
    overflow-y: auto;
    display: flex;
    max-height: 28rem;
    flex-direction: column;
    gap: 0.2rem;
}

.status,
.hint {
    margin: 0;
    font-size: 1.2rem;
    line-height: 1.6rem;
    color: var(--bricks-text-muted);
}

.status {
    padding: 0.8rem 0;
    text-align: center;
}

.footer {
    display: flex;
    justify-content: flex-end;
    gap: 0.8rem;
}
</style>
