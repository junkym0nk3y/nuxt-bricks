<script setup lang="ts">
/**
 * @description The details panel of the selected page: the publication switch with
 * the live URL, the meta form, the OG image, the routing (an optional section of the
 * module, `usePublishPageSections`), the page code, the schema, the versions and the
 * actions on the page. The page code and the schema come after the part an editor fills,
 * as in the builder settings, and the versions close the list: the history is opened
 * rarely, and its grid of cards, once expanded, would push everything below it away. The
 * save buttons of the form stand above the versions for the same reason: under an
 * expanded grid an edit of the page code left them off screen.
 *
 * Decisions held by the markup: with no right to edit, the publication switch stays
 * on screen but blocked — it is also the only place the published state of a page is
 * shown; the meta and routing fields are shown blocked rather than hidden for the
 * same reason, because the address and the description of a page are facts about it
 * and a viewer needs them just the same. Saving the meta is blocked while a schema
 * import runs too: both operations are a PATCH carrying the same
 * `expectedRevision`, and the second one would get a 409, forcing a person to pick
 * the JSON file all over again — the precondition allows no loss of data, but the
 * conflict here would be man-made. The copy is a creation of a page (an editor's
 * right), the deletion the author's or an admin's. The side of the delete button is `xl`,
 * that is 40, to line up with "Duplicate" next to it: the `md` kit button is 39 tall,
 * and a smaller side read as a button sagging in the pair.
 *
 * A page closed to this editor reads like a page of a viewer: the notice at the top
 * says who keeps it, the fields are blocked, and the footer swaps its pair — the copy
 * becomes the main action, because it is the way to work with the page, and the
 * builder opens for viewing only. The "Access" section stands right after the
 * publication: closing a page is as much a fact about it as being published. It is
 * not drawn without accounts (the basic mode), where nobody can be an author.
 */

// #region Imports
// Types
import type { IPageVersionSummary, TPublishedPageSummary } from '../../../common/types/bricks-api';
import type { IMediaItem } from '../../../common/types/media';
import type { IParsedSchemaFile } from '../types/composables';
import type { IPublishDetailsPanelProps, IPublishDetailsPanelEmits } from '../types/dashboard';

// Utils
import { formatPageDate } from '../../../common/utils/bricks/dates';
import { toPageAddress } from '../../../common/utils/bricks/pageAddress';
import { getPublishedPagePath } from '../../../common/utils/bricks/routePaths';
import { isPageClosedToEditor } from '../utils/pageAccessView';
import { canDeletePage, readPageAccessFields } from '../../../common/utils/pageAccess';

// Vue
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

// Composables
import { usePublishPageForm } from '../composables/usePublishPageForm';
import { usePublishDetailsUrl } from '../composables/usePublishDetailsUrl';
import { usePublishPageSections } from '../composables/usePublishPageSections';
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';

// Components
import BricksButton from '../../../ui/base/button/BricksButton.vue';
import BricksCloseButton from '../../../ui/base/modal/BricksCloseButton.vue';
import BricksIconButton from '../../../ui/base/icon-button/BricksIconButton.vue';
import BuilderPublishSeoFields from './BuilderPublishSeoFields.vue';
import BuilderPublishPageCodeFields from './BuilderPublishPageCodeFields.vue';
import BuilderPublishTrackingFields from './BuilderPublishTrackingFields.vue';
import BuilderPublishPublicationCard from './BuilderPublishPublicationCard.vue';
import BuilderPublishDetailsPanelOgImage from './BuilderPublishDetailsPanelOgImage.vue';
import BuilderPublishDetailsPanelRouting from './BuilderPublishDetailsPanelRouting.vue';
import BuilderPublishDetailsPanelVersions from './BuilderPublishDetailsPanelVersions.vue';
import BuilderPublishDetailsPanelSchema from './BuilderPublishDetailsPanelSchema.vue';
import BuilderPublishPageAccessNotice from './BuilderPublishPageAccessNotice.vue';
import BuilderPublishPageAccessSection from './BuilderPublishPageAccessSection.vue';
// #endregion

// #region Props
const props = withDefaults(defineProps<IPublishDetailsPanelProps>(), {
    isDuplicating: false,
    isImporting: false,
    isTogglingPublished: false,
});
// #endregion

// #region Emits
const emit = defineEmits<IPublishDetailsPanelEmits>();
// #endregion

// #region Data
const { t } = useI18n();
const { canEdit: canEditByRole, viewer } = useBuilderPermissions();
const { isRoutingEnabled } = usePublishPageSections();

const {
    title,
    pagename,
    description,
    keywords,
    socialImage,
    urlPrefix,
    subdomain,
    headCode,
    bodyEndCode,
    noindex,
    passTrackingParams,
    trackingDomains,
    errors,
    isDirty,
    isSaving,
    submitForm,
    resetToPage,
    setSocialImage,
} = usePublishPageForm(
    computed(() => props.page),
    {
        onSaveSuccess: () =>
            emit('notify', t('bricks.publish.dashboard.details.toasts.saved'), 'success'),
        onSaveError: (message) =>
            emit(
                'notify',
                message || t('bricks.publish.dashboard.details.toasts.saveFailed'),
                'error'
            ),
    }
);

// The address of the SAVED page rather than of the form: the card links to the live page,
// and an address typed in but not saved yet has no page behind it — the link and the copy
// would lead to nothing, or to another page that holds that address
const { liveUrl, liveHref, copyLiveUrl } = usePublishDetailsUrl({
    pagename: computed(() => props.page.pagename),
    urlPrefix: computed(() => props.page.urlPrefix ?? ''),
    subdomain: computed(() => props.page.subdomain ?? ''),
});
// #endregion

// #region Computed
const isClosedToMe = computed<boolean>(() => isPageClosedToEditor(viewer.value, props.page));

/** An admin deletes any page, an editor the one they are the author of */
const canDelete = computed<boolean>(() =>
    canDeletePage(viewer.value, readPageAccessFields(props.page))
);

const canEdit = computed<boolean>(() => canEditByRole.value && !isClosedToMe.value);

const panelSubtitle = computed<string>(() => {
    const created = t('bricks.publish.dashboard.details.created', {
        date: formatPageDate(props.page.createdAt),
    });
    // The whole address: the subtitle is obliged to name the same page that is
    // open, and `/post` is indistinguishable between `/blog/post` and `/news/post`
    const path = getPublishedPagePath(toPageAddress(props.page.pagename, props.page.urlPrefix));

    return `${path} · ${created}`;
});
// #endregion

// #region Methods
/**
 * Closes the details panel.
 */
function handleClose(): void {
    emit('close');
}

/**
 * Toggles the publication status (the optimistic patch lives in the controller).
 *
 * The switch is closed off while the write runs (`isTogglingPublished`): the
 * controller refuses a second call anyway, and a switch latching back and forth
 * with nothing going out would read as a broken control.
 *
 * @param value - The new publication flag.
 */
function handleTogglePublished(value: boolean): void {
    emit('toggle-published', props.page, value);
}

/**
 * Copies the live URL of the page to the clipboard and shows a toast with the
 * result.
 */
async function handleCopyUrl(): Promise<void> {
    const copied = await copyLiveUrl();
    if (copied) {
        emit('notify', t('bricks.publish.dashboard.details.toasts.urlCopied'), 'success');
    } else {
        emit('notify', t('bricks.publish.dashboard.details.toasts.copyFailed'), 'error');
    }
}

/**
 * Asks for an OG image to be picked from the media gallery.
 */
function handleOpenMediaGallery(): void {
    emit('open-media');
}

/**
 * Takes the item picked in the media gallery (called by the controller through a
 * ref).
 *
 * @param item - The picked media object.
 */
function handleMediaSelect(item: IMediaItem): void {
    setSocialImage(item.url);
}

/**
 * Drops the picked OG image.
 */
function handleClearSocialImage(): void {
    setSocialImage('');
}

/**
 * Opens the page in the builder editor.
 */
function handleEdit(): void {
    emit('edit', props.page);
}

/**
 * Duplicates the page.
 */
function handleDuplicate(): void {
    emit('duplicate', props.page);
}

/**
 * Passes the rollback request through to the controller (the confirmation and the
 * toasts live there).
 *
 * @param version - Version summary.
 */
function handleRestoreVersion(version: IPageVersionSummary): void {
    emit('restore-version', props.page, version);
}

/**
 * Passes a notification of the versions section through to the controller.
 *
 * @param message - The text of the notification.
 * @param variant - The kind of the notification.
 */
function handleVersionsNotify(message: string, variant: 'success' | 'error'): void {
    emit('notify', message, variant);
}

/**
 * Passes the parsed schema file through to the controller: the replacement
 * confirmation, the resolving of the images and the write belong to it.
 *
 * The page is taken out of the event rather than out of the prop: the section takes
 * it before the file is read, and by the time of the emit the prop may already point
 * at another page.
 *
 * @param page - The page as of the moment the file was picked.
 * @param file - The parsed JSON schema file.
 */
function handleImportFile(page: TPublishedPageSummary, file: IParsedSchemaFile): void {
    emit('import-schema-file', page, file);
}

/**
 * Asks for the page to be deleted.
 */
function handleDelete(): void {
    emit('delete', props.page);
}

defineExpose({
    handleMediaSelect,
});
// #endregion
</script>

<template>
    <div :class="$style.BuilderPublishDetailsPanel">
        <div :class="$style.header">
            <div :class="$style.titleRow">
                <h2 :class="$style.title">{{ props.page.title || props.page.pagename }}</h2>
                <BricksCloseButton @click="handleClose" />
            </div>
            <p :class="$style.subtitle">{{ panelSubtitle }}</p>
        </div>

        <div :class="[$style.content, 'bricks-scrollbox']">
            <BuilderPublishPageAccessNotice
                v-if="isClosedToMe"
                placement="panel"
                :author-name="props.page.authorName ?? null"
            />

            <BuilderPublishPublicationCard
                :published="props.page.published"
                :live-url="liveUrl"
                :live-href="liveHref"
                :disabled="!canEdit || props.isTogglingPublished"
                @toggle-published="handleTogglePublished"
                @copy-url="handleCopyUrl"
            />

            <BuilderPublishPageAccessSection v-if="viewer.userId !== null" :page="props.page" />

            <BuilderPublishSeoFields
                v-model:title="title"
                v-model:pagename="pagename"
                v-model:description="description"
                v-model:keywords="keywords"
                v-model:noindex="noindex"
                :errors="errors"
                :disabled="isSaving || !canEdit"
            />

            <BuilderPublishDetailsPanelOgImage
                :social-image="String(socialImage ?? '')"
                :error="errors.socialImage"
                :is-disabled="isSaving || !canEdit"
                @open-media="handleOpenMediaGallery"
                @clear="handleClearSocialImage"
            />

            <BuilderPublishDetailsPanelRouting
                v-if="isRoutingEnabled"
                v-model:url-prefix="urlPrefix"
                v-model:subdomain="subdomain"
                :page="props.page"
                :errors="errors"
                :is-disabled="isSaving || !canEdit"
            />

            <BuilderPublishTrackingFields
                v-model:pass-tracking-params="passTrackingParams"
                v-model:tracking-domains="trackingDomains"
                :errors="errors"
                :disabled="isSaving || !canEdit"
            />

            <BuilderPublishPageCodeFields
                v-model:head-code="headCode"
                v-model:body-end-code="bodyEndCode"
                :errors="errors"
                :disabled="isSaving || !canEdit"
            />

            <BuilderPublishDetailsPanelSchema
                :page="props.page"
                :is-importing="props.isImporting"
                :is-saving="isSaving"
                :is-read-only="isClosedToMe"
                @import-file="handleImportFile"
            />

            <div v-if="canEdit && (isDirty || isSaving)" :class="$style.saveBar">
                <BricksButton
                    size="md"
                    variant="primary"
                    block
                    :disabled="isSaving || props.isImporting"
                    @click="submitForm"
                >
                    {{ t('bricks.publish.dashboard.details.save') }}
                </BricksButton>
                <BricksButton
                    size="md"
                    variant="ghost"
                    :disabled="isSaving || props.isImporting"
                    @click="resetToPage"
                >
                    {{ t('bricks.publish.dashboard.details.cancel') }}
                </BricksButton>
            </div>

            <BuilderPublishDetailsPanelVersions
                :page="props.page"
                :is-read-only="isClosedToMe"
                @restore="handleRestoreVersion"
                @notify="handleVersionsNotify"
            />
        </div>

        <div v-if="isClosedToMe" :class="$style.footer">
            <BricksButton
                size="md"
                variant="primary"
                block
                :disabled="props.isDuplicating"
                @click="handleDuplicate"
            >
                {{ t('bricks.publish.dashboard.details.makeCopy') }}
            </BricksButton>
            <BricksButton size="md" variant="secondary" block @click="handleEdit">
                {{ t('bricks.publish.dashboard.details.openForView') }}
            </BricksButton>
        </div>

        <div v-else :class="$style.footer">
            <BricksButton
                size="md"
                variant="primary"
                block
                :disabled="isSaving"
                @click="handleEdit"
            >
                {{ t('bricks.publish.dashboard.details.openInEditor') }}
            </BricksButton>
            <div :class="$style.footerRow">
                <BricksButton
                    v-if="canEdit"
                    :class="$style.duplicateButton"
                    size="md"
                    variant="secondary"
                    :disabled="props.isDuplicating || isSaving"
                    @click="handleDuplicate"
                >
                    {{ t('bricks.publish.dashboard.row.duplicate') }}
                </BricksButton>
                <BricksIconButton
                    v-if="canDelete"
                    icon="ta:outline-trash"
                    :label="t('bricks.publish.dashboard.row.delete')"
                    size="xl"
                    danger
                    @click="handleDelete"
                />
            </div>
        </div>
    </div>
</template>

<style module lang="scss">
.BuilderPublishDetailsPanel {
    display: flex;
    flex-direction: column;
    height: 100%;
}

.header {
    display: flex;
    flex-shrink: 0;
    flex-direction: column;
    gap: 0.2rem;
    padding: 1.8rem 2rem 1.6rem;
    border-bottom: 1px solid var(--bricks-base-200);
}

.titleRow {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.8rem;
}

.title {
    overflow: hidden;
    margin: 0;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 1.6rem;
    font-weight: 600;
    color: var(--bricks-base-900);
}

.subtitle {
    overflow: hidden;
    margin: 0;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 1.2rem;
    color: var(--bricks-base-500);
}

.content {
    overflow-y: auto;
    display: flex;
    flex: 1;
    padding: 1.6rem 2rem;
    flex-direction: column;
    gap: 1.6rem;
}

.saveBar {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
}

.footer {
    display: flex;
    flex-shrink: 0;
    flex-direction: column;
    gap: 0.8rem;
    padding: 1.6rem 2rem 2rem;
    border-top: 1px solid var(--bricks-base-200);
}

.footerRow {
    display: flex;
    gap: 0.8rem;
}

.duplicateButton {
    flex: 1;
}
</style>
