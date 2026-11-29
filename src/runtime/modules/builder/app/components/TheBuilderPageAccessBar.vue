<script setup lang="ts">
/**
 * @description The strip under the toolbar while a page closed to this editor is open: who
 * keeps the page, that an edit here is not saved, the list of the people who may edit it
 * and the way out — a copy of the page, opened in the builder at once.
 *
 * The copy is made of the SAVED page, the way "Duplicate" of the dashboard makes it: the
 * builder of a closed page holds nothing of this person's own to carry over. Work done
 * before the page got closed under them is kept by "Save as copy" of the refused save.
 *
 * The people are read when the list opens: most of the time the strip is only read, and
 * a request per opened page for a list nobody looks at would be spent for nothing.
 */

// #region Imports
// Types
import type { IBuilderPageAccessBarEmits, IBuilderPageAccessBarProps } from '../types/builder';

// Vue
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

// Pinia
import { usePublishStore } from '../../publish/stores/publish';

// Composables
import { useBuilderToast } from '../../core/composables/useBuilderToast';
import { usePublishPageAccess } from '../../publish/composables/usePublishPageAccess';

// Components
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui';
import BricksButton from '../../../ui/base/button/BricksButton.vue';
import BricksPopoverSurface from '../../../ui/base/popover/BricksPopoverSurface.vue';
import BuilderPublishPageAccessList from '../../publish/components/BuilderPublishPageAccessList.vue';
import BuilderPublishPageAccessNotice from '../../publish/components/BuilderPublishPageAccessNotice.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IBuilderPageAccessBarProps>(), {});
// #endregion

// #region Emits
const emit = defineEmits<IBuilderPageAccessBarEmits>();
// #endregion

// #region Data
const { t } = useI18n();
const publishStore = usePublishStore();
const { showToast } = useBuilderToast();
const { access, isLoading, loadAccess } = usePublishPageAccess({ page: () => props.page });

const isListOpen = ref(false);
const isCopying = ref(false);
// #endregion

// #region Methods
/**
 * Makes a copy of the saved page and hands it to the page to open — while the builder still
 * stands on the page copied. Moved meanwhile onto another closed page (the strip stays in
 * place for it), the copy used to carry the person off the page they had moved to; then the
 * copy is only reported.
 */
async function handleMakeCopy(): Promise<void> {
    if (isCopying.value) {
        return;
    }

    isCopying.value = true;
    const sourceId = props.page.id;

    try {
        const copyId = await publishStore.duplicatePage(sourceId);
        const copy = publishStore.getPageById(copyId);

        if (props.page.id !== sourceId) {
            showToast(t('bricks.publish.dashboard.toasts.duplicated'), 'success');
            return;
        }

        if (copy) {
            emit('open-page', copy);
        }
    } catch (error: unknown) {
        showToast(
            error instanceof Error
                ? error.message
                : t('bricks.publish.dashboard.toasts.duplicateFailed'),
            'error'
        );
    } finally {
        isCopying.value = false;
    }
}
// #endregion

// #region Lifecycle
watch(isListOpen, (open) => {
    if (open && !access.value && !isLoading.value) {
        loadAccess().catch((error: unknown) => {
            console.error('[Builder] Failed to load page access:', error);
        });
    }
});
// #endregion
</script>

<template>
    <BuilderPublishPageAccessNotice
        placement="builder"
        :author-name="props.page.authorName ?? null"
    >
        <template #actions>
            <PopoverRoot v-model:open="isListOpen">
                <PopoverTrigger as-child>
                    <BricksButton size="sm" variant="ghost">
                        <BricksIcon icon="ta:outline-users" />
                        {{ t('bricks.publish.access.bar.whoCanEdit') }}
                    </BricksButton>
                </PopoverTrigger>
                <PopoverPortal>
                    <PopoverContent as-child align="end" :side-offset="8">
                        <BricksPopoverSurface density="flush" elevation="lg">
                            <BuilderPublishPageAccessList
                                :access="access"
                                :is-loading="isLoading"
                            />
                        </BricksPopoverSurface>
                    </PopoverContent>
                </PopoverPortal>
            </PopoverRoot>

            <BricksButton size="sm" variant="primary" :disabled="isCopying" @click="handleMakeCopy">
                <BricksIcon icon="ta:outline-copy" />
                {{ t('bricks.publish.dashboard.details.makeCopy') }}
            </BricksButton>
        </template>
    </BuilderPublishPageAccessNotice>
</template>
