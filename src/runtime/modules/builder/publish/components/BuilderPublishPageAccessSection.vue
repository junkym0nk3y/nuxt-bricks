<script setup lang="ts">
/**
 * @description The "Access" section of the details panel: whether the page is closed, who
 * its author is, who is on its list of editors, and the ways to change all three.
 *
 * Closing is opt-in. A page is open by default — any editor edits it, as before there were
 * authors — and the author is only recorded; the switch closes it to the author, the list
 * and the admins. A page without an author cannot be closed: there would be nobody to
 * keep it, and an admin names the author first.
 *
 * The list stays in sight while the page is open, with a line saying it takes effect once
 * the page is closed: the author may gather the people first and close the page after,
 * rather than close it and leave the colleagues locked out in between.
 *
 * The section is collapsed by default and reads the people behind the ids on the first
 * expansion; the count in the header comes from the list row and needs no request.
 */

// #region Imports
// Types
import type { IPageAccessUser } from '../../../common/types/pageAccess';
import type { IPublishPageAccessSectionProps } from '../types/pageAccess';

// Vue
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

// Composables
import { usePublishPageAccess } from '../composables/usePublishPageAccess';

// Components
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui';
import BricksButton from '../../../ui/base/button/BricksButton.vue';
import BricksDisclosure from '../../../ui/base/disclosure/BricksDisclosure.vue';
import BricksPopoverSurface from '../../../ui/base/popover/BricksPopoverSurface.vue';
import BricksSwitch from '../../../ui/inputs/BricksSwitch.vue';
import BuilderPublishPageAccessPicker from './BuilderPublishPageAccessPicker.vue';
import BuilderPublishPageEditorRow from './BuilderPublishPageEditorRow.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IPublishPageAccessSectionProps>(), {});
// #endregion

// #region Data
const { t } = useI18n();
const {
    fields,
    access,
    isLoading,
    candidates,
    isCandidatesLoading,
    isSaving,
    canManage,
    canChangeAuthor,
    loadAccess,
    loadCandidates,
    setRestricted,
    addEditor,
    removeEditor,
    changeAuthor,
} = usePublishPageAccess({ page: () => props.page });

const isOpen = ref(false);
const isEditorsPickerOpen = ref(false);
const isAuthorPickerOpen = ref(false);
// #endregion

// #region Computed
/** The header names the number of the people who keep a closed page */
const title = computed<string>(() => {
    if (!fields.value.accessRestricted) {
        return t('bricks.publish.access.section.title');
    }

    const count = (fields.value.authorId === null ? 0 : 1) + fields.value.editorIds.length;

    return t('bricks.publish.access.section.titleCount', { count });
});

const hasAuthor = computed<boolean>(() => fields.value.authorId !== null);

/**
 * Closing needs an author; opening does not — a closed page whose author account was
 * deleted must still be possible to open.
 */
const isSwitchDisabled = computed<boolean>(
    () => !canManage.value || isSaving.value || (!fields.value.accessRestricted && !hasAuthor.value)
);

/** The line under the switch: why it is locked, or what the state means */
const switchHint = computed<string>(() => {
    if (!fields.value.accessRestricted && !hasAuthor.value) {
        return t('bricks.publish.access.section.noAuthorHint');
    }

    if (!canManage.value) {
        return t('bricks.publish.access.section.manageHint');
    }

    return fields.value.accessRestricted
        ? t('bricks.publish.access.section.closedHint')
        : t('bricks.publish.access.section.openHint');
});

/**
 * The list takes editors only: an admin edits every page without an entry, and the
 * candidates carry admins for the author picker alone. The author needs no entry either.
 */
const editorCandidates = computed<IPageAccessUser[]>(() =>
    candidates.value.filter((user) => user.role === 'editor' && user.id !== fields.value.authorId)
);

const editorIds = computed<number[]>(() => access.value?.editors.map((user) => user.id) ?? []);

const authorIds = computed<number[]>(() => (access.value?.author ? [access.value.author.id] : []));
// #endregion

// #region Methods
/**
 * Lets the person in or takes them off, by whether they are on the list.
 *
 * @param user - The person clicked in the picker.
 */
async function handleToggleEditor(user: IPageAccessUser): Promise<void> {
    await (editorIds.value.includes(user.id) ? removeEditor(user) : addEditor(user));
}

/**
 * Names the picked person the author and closes the picker.
 *
 * @param user - The new author.
 */
async function handleChangeAuthor(user: IPageAccessUser): Promise<void> {
    await changeAuthor(user);
    isAuthorPickerOpen.value = false;
}

/**
 * Opens the switch of the access.
 *
 * @param value - The new state of the switch.
 */
function onRestrictedUpdate(value: boolean | string): void {
    setRestricted(value === true).catch((error: unknown) => {
        console.error('[Publish] Failed to switch page access:', error);
    });
}

/**
 * Reads the candidates when a picker opens.
 *
 * @param value - Whether the picker is open.
 */
function onPickerOpenUpdate(value: boolean): void {
    if (value) {
        loadCandidates().catch((error: unknown) => {
            console.error('[Publish] Failed to load access candidates:', error);
        });
    }
}
// #endregion

// #region Lifecycle
// The people are read on the first expansion and again for every next page selected
// while the section stays open
watch(
    () => [isOpen.value, props.page.id] as const,
    ([open]) => {
        if (open && !access.value && !isLoading.value) {
            loadAccess().catch((error: unknown) => {
                console.error('[Publish] Failed to load page access:', error);
            });
        }
    }
);

watch(isEditorsPickerOpen, onPickerOpenUpdate);
watch(isAuthorPickerOpen, onPickerOpenUpdate);
// #endregion
</script>

<template>
    <BricksDisclosure v-model:value="isOpen" :label="title">
        <div :class="$style.BuilderPublishPageAccessSection">
            <div :class="$style.switchRow">
                <span :class="$style.switchText">
                    <span :class="$style.switchLabel">
                        {{ t('bricks.publish.access.section.restrict') }}
                    </span>
                    <span :class="$style.hint">{{ switchHint }}</span>
                </span>
                <BricksSwitch
                    :value="fields.accessRestricted"
                    :disabled="isSwitchDisabled"
                    true-label=""
                    false-label=""
                    :aria-label="t('bricks.publish.access.section.restrict')"
                    @update:value="onRestrictedUpdate"
                />
            </div>

            <p v-if="isLoading && !access" :class="$style.hint" role="status">
                {{ t('bricks.publish.access.section.loading') }}
            </p>

            <div v-else-if="access" :class="$style.people">
                <BuilderPublishPageEditorRow
                    v-if="access.author"
                    :user="access.author"
                    :caption="`@${access.author.username}`"
                    trailing="badge"
                    :badge-label="t('bricks.publish.access.section.authorBadge')"
                />

                <BuilderPublishPageEditorRow
                    v-for="user in access.editors"
                    :key="user.id"
                    :user="user"
                    :caption="`@${user.username}`"
                    :trailing="canManage ? 'remove' : 'none'"
                    :disabled="isSaving"
                    @remove="removeEditor"
                />

                <p v-if="access.editors.length === 0" :class="$style.hint">
                    {{ t('bricks.publish.access.section.noEditors') }}
                </p>
                <p v-else-if="!fields.accessRestricted" :class="$style.hint">
                    {{ t('bricks.publish.access.section.listInactive') }}
                </p>
            </div>

            <div v-if="canManage || canChangeAuthor" :class="$style.actions">
                <PopoverRoot v-if="canManage && hasAuthor" v-model:open="isEditorsPickerOpen">
                    <PopoverTrigger as-child>
                        <BricksButton size="sm" variant="secondary" :disabled="isSaving">
                            <BricksIcon icon="ta:outline-user-plus" />
                            {{ t('bricks.publish.access.section.addEditor') }}
                        </BricksButton>
                    </PopoverTrigger>
                    <PopoverPortal>
                        <PopoverContent as-child align="start" :side-offset="8">
                            <BricksPopoverSurface density="flush" elevation="lg">
                                <BuilderPublishPageAccessPicker
                                    mode="editors"
                                    :candidates="editorCandidates"
                                    :is-loading="isCandidatesLoading"
                                    :chosen-ids="editorIds"
                                    :is-busy="isSaving"
                                    @toggle="handleToggleEditor"
                                />
                            </BricksPopoverSurface>
                        </PopoverContent>
                    </PopoverPortal>
                </PopoverRoot>

                <PopoverRoot v-if="canChangeAuthor" v-model:open="isAuthorPickerOpen">
                    <PopoverTrigger as-child>
                        <BricksButton size="sm" variant="ghost" :disabled="isSaving">
                            {{
                                hasAuthor
                                    ? t('bricks.publish.access.section.changeAuthor')
                                    : t('bricks.publish.access.section.assignAuthor')
                            }}
                        </BricksButton>
                    </PopoverTrigger>
                    <PopoverPortal>
                        <PopoverContent as-child align="start" :side-offset="8">
                            <BricksPopoverSurface density="flush" elevation="lg">
                                <BuilderPublishPageAccessPicker
                                    mode="author"
                                    :candidates="candidates"
                                    :is-loading="isCandidatesLoading"
                                    :chosen-ids="authorIds"
                                    :confirm-label="
                                        hasAuthor
                                            ? t('bricks.publish.access.picker.transfer')
                                            : t('bricks.publish.access.picker.assign')
                                    "
                                    :is-busy="isSaving"
                                    @confirm="handleChangeAuthor"
                                    @cancel="isAuthorPickerOpen = false"
                                />
                            </BricksPopoverSurface>
                        </PopoverContent>
                    </PopoverPortal>
                </PopoverRoot>
            </div>

            <p :class="$style.hint">{{ t('bricks.publish.access.section.adminsHint') }}</p>
        </div>
    </BricksDisclosure>
</template>

<style module lang="scss">
.BuilderPublishPageAccessSection {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
}

.switchRow {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1.2rem;
}

.switchText {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    min-width: 0;
}

.switchLabel {
    font-size: 1.4rem;
    font-weight: 500;
    color: var(--bricks-base-900);
}

.hint {
    margin: 0;
    font-size: 1.2rem;
    line-height: 1.6rem;
    color: var(--bricks-text-muted);
}

.people {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
}

.actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.8rem;
}
</style>
