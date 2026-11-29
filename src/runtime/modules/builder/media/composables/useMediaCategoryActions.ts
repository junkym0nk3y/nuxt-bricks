/**
 * Creating, renaming and deleting the categories of the media library, along with the
 * state of their fields and of the deletion choice.
 *
 * Taken out of the gallery modal: that one was a controller over five surfaces even
 * without this, and with the categories it was outgrowing the ceiling of an SFC.
 * Collected here is everything only this scenario needs — the "a write is running"
 * flags, the folder picked for deletion and the text of the outcome; the modal itself
 * gets finished handlers. The description of a folder is edited by its own field
 * (`BuilderMediaGalleryFolderDescription`), which writes through the store directly.
 */

// #region Imports
// Types
import type { IMediaCategory, TMediaCategoryFilesMode } from '../../../common/types/media';
import type { IMediaCategoryActionsOptions, IMediaCategoryActions } from '../types/composables';

// Utils
import { resolveMediaCategoryLabelBySlug } from '../utils/categoryLabels';
import { getBricksErrorMessage } from '../../../common/utils/main';
import { isRequestTimeoutError } from '../../../common/utils/apiRequestPolicy';

// Vue
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';

// Pinia
import { useMediaCategoriesStore } from '../stores/mediaCategories';

// Composables
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';
// #endregion

/**
 * Assembles the actions over the categories of the media library.
 *
 * @param options - Access to the file counts, the filter reset and the error toast.
 * @returns State and handlers for the folders and for the delete confirmation.
 */
export function useMediaCategoryActions(
    options: IMediaCategoryActionsOptions
): IMediaCategoryActions {
    const { t } = useI18n();
    const categoriesStore = useMediaCategoriesStore();
    // The rights are checked here too, not by hiding the buttons alone: creating,
    // renaming and deleting a folder are all editor writes, and in time the gallery
    // will be entered from more than the toolbar
    const { canEdit } = useBuilderPermissions();
    const isCreatingCategory = ref(false);
    const categoryPendingDeletion = ref<string | null>(null);
    const isDeletingCategory = ref(false);
    const categoryPendingRename = ref<string | null>(null);
    const isRenamingCategory = ref(false);

    const categories = computed<IMediaCategory[]>(() => categoriesStore.categories);

    const categoryPendingDeletionLabel = computed<string>(() =>
        categoryPendingDeletion.value
            ? resolveMediaCategoryLabelBySlug(categoryPendingDeletion.value, categories.value)
            : ''
    );

    const categoryPendingDeletionCount = computed<number>(() =>
        categoryPendingDeletion.value
            ? options.resolveCategoryCount(categoryPendingDeletion.value)
            : 0
    );

    /**
     * Creates a category; a refusal reaches the user as a toast.
     *
     * @param label - The caption the user typed; the slug is the server's to compute.
     */
    async function handleCreateCategory(label: string): Promise<void> {
        if (!canEdit.value) {
            return;
        }

        isCreatingCategory.value = true;

        try {
            await categoriesStore.createCategory(label);
        } catch (error: unknown) {
            options.onError(getBricksErrorMessage(error, t('bricks.media.categoryCreateFailed')));
        } finally {
            isCreatingCategory.value = false;
        }
    }

    /**
     * Opens the confirmation of a category deletion.
     *
     * @param slug - The category picked for deletion.
     */
    function handleRequestCategoryDelete(slug: string): void {
        categoryPendingDeletion.value = slug;
    }

    /** Closes the confirmation of a category deletion */
    function handleCloseCategoryDelete(): void {
        categoryPendingDeletion.value = null;
    }

    /**
     * Words the outcome of a deletion: the folder is gone, and where its files went.
     *
     * @param label - The caption the folder had.
     * @param files - The mode the deletion ran in.
     * @param count - How many files went that way.
     * @returns The text for the toast.
     */
    function describeFolderDeletion(
        label: string,
        files: TMediaCategoryFilesMode,
        count: number
    ): string {
        if (count === 0) {
            return t('bricks.media.folderDeleted.empty', { name: label });
        }

        return files === 'trash'
            ? t('bricks.media.folderDeleted.toTrash', { name: label, count })
            : t('bricks.media.folderDeleted.toRoot', { name: label, count });
    }

    /**
     * Confirms the deletion of a category.
     *
     * The active filter is dropped by the caller: it would point at a category that
     * is gone, and the grid would be left demonstratively empty. A break by the
     * waiting ceiling closes the choice — the outcome is unknown, and a repeat of a
     * deletion that did go through answers 404.
     *
     * @param files - What becomes of the files: the root or the trash.
     */
    async function handleConfirmCategoryDelete(files: TMediaCategoryFilesMode): Promise<void> {
        const slug = categoryPendingDeletion.value;

        if (!slug || !canEdit.value) {
            return;
        }

        const label = categoryPendingDeletionLabel.value;

        isDeletingCategory.value = true;

        try {
            const counts = await categoriesStore.deleteCategory(slug, files);
            const count = files === 'trash' ? counts.trashedCount : counts.clearedCount;

            options.onCategoryDeleted(slug, {
                message: describeFolderDeletion(label, files, count),
                hasTrashedFiles: counts.trashedCount > 0,
            });
            categoryPendingDeletion.value = null;
        } catch (error: unknown) {
            options.onError(getBricksErrorMessage(error, t('bricks.media.categoryDeleteFailed')));

            if (isRequestTimeoutError(error)) {
                categoryPendingDeletion.value = null;
            }
        } finally {
            isDeletingCategory.value = false;
        }
    }

    /**
     * Opens the name field over a folder.
     *
     * @param slug - The folder to rename.
     */
    function handleRequestCategoryRename(slug: string): void {
        if (canEdit.value) {
            categoryPendingRename.value = slug;
        }
    }

    /** Closes the name field, keeping the caption as it was */
    function handleCancelCategoryRename(): void {
        categoryPendingRename.value = null;
    }

    /**
     * Renames the folder the field stands over. The field closes at once, the way the
     * field of a new folder does: a refusal arrives as a toast, and the card shows the
     * old caption by itself, since the store keeps it until the answer.
     *
     * @param label - The new caption.
     */
    async function handleRenameCategory(label: string): Promise<void> {
        const slug = categoryPendingRename.value;

        categoryPendingRename.value = null;

        if (!slug || !canEdit.value) {
            return;
        }

        isRenamingCategory.value = true;

        try {
            await categoriesStore.updateCategory(
                slug,
                { label },
                t('bricks.media.categoryRenameFailed')
            );
        } catch (error: unknown) {
            options.onError(getBricksErrorMessage(error, t('bricks.media.categoryRenameFailed')));
        } finally {
            isRenamingCategory.value = false;
        }
    }

    /** Drops the confirmation and the name field when the gallery closes */
    function resetCategoryActions(): void {
        categoryPendingDeletion.value = null;
        categoryPendingRename.value = null;
    }

    return {
        categories,
        isCreatingCategory,
        categoryPendingDeletion,
        isDeletingCategory,
        categoryPendingDeletionLabel,
        categoryPendingDeletionCount,
        handleCreateCategory,
        handleRequestCategoryDelete,
        handleCloseCategoryDelete,
        handleConfirmCategoryDelete,
        categoryPendingRename,
        isRenamingCategory,
        handleRequestCategoryRename,
        handleCancelCategoryRename,
        handleRenameCategory,
        resetCategoryActions,
    };
}
