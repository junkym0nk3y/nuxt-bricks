// #region Imports
// Types
import type { IMediaItemTrash, IMediaItemTrashOptions } from '../types/composables';

// Utils
import { getBricksErrorMessage } from '../../../common/utils/main';

// Vue
import { useI18n } from 'vue-i18n';

// Pinia
import { useMediaStore } from '../stores/media';
import { useMediaTrashStore } from '../stores/mediaTrash';

// Composables
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';
// #endregion

/**
 * How long the "Undo" of a deletion stays on offer, in milliseconds. Longer than an
 * ordinary toast: the person has to notice the deletion, read the line and reach the
 * button, and after that the trash is the only way back.
 */
const UNDO_OFFER_DURATION = 6000;

/**
 * Moving a file of the library to the trash, with the offer to take it back — the deletion
 * of both surfaces that delete a file: the gallery modal and the details panel of the
 * dashboard.
 *
 * The deletion asks no confirmation: the file goes to the trash, and the toast that reports
 * it carries "Undo". A confirmation in front of an action that undoes itself would ask the
 * person twice about the same thing, and the trash stays as the way back once the toast is
 * gone. The toast itself is drawn by the surface — the modal keeps one of its own above
 * its layer, the dashboard uses the shared one.
 *
 * @param options - Where a refusal, the offer to undo and the restore are reported.
 * @returns The deletion of a file.
 */
export function useMediaItemTrash(options: IMediaItemTrashOptions): IMediaItemTrash {
    const { t } = useI18n();
    const mediaStore = useMediaStore();
    const trashStore = useMediaTrashStore();
    const { canEdit } = useBuilderPermissions();

    /**
     * Takes a file back out of the trash. One answer per offer: a second press of the same
     * button would answer 404 about a file that is already back.
     *
     * @param id - The file.
     * @returns The handler of the "Undo" button.
     */
    function createUndo(id: number): () => void {
        let isUsed = false;

        return () => {
            if (isUsed) {
                return;
            }

            isUsed = true;
            restore(id);
        };
    }

    /**
     * Restores a file; the outcome goes to the surface as a toast.
     *
     * @param id - The file.
     */
    async function restore(id: number): Promise<void> {
        try {
            await trashStore.restoreItem(id);
            options.onRestored(t('bricks.media.trash.restored'));
        } catch (error: unknown) {
            options.onError(getBricksErrorMessage(error, t('bricks.media.trash.restoreFailed')));
        }
    }

    /**
     * Moves a file to the trash and offers to take it back.
     *
     * A break by the waiting ceiling is a refusal here as well: the outcome is unknown, the
     * store rereads the list, and the file either leaves it by that reread or stays where
     * it was.
     *
     * @param id - The file.
     * @returns Whether the file went to the trash.
     */
    async function moveToTrash(id: number): Promise<boolean> {
        if (!canEdit.value) {
            return false;
        }

        try {
            await mediaStore.removeItem(id);
        } catch (error: unknown) {
            options.onError(getBricksErrorMessage(error, t('bricks.media.deleteFailed')));

            return false;
        }

        trashStore.reloadTrashIfSeen();
        options.onTrashed({
            message: t('bricks.media.trash.moved'),
            actionLabel: t('bricks.media.trash.undo'),
            duration: UNDO_OFFER_DURATION,
            undo: createUndo(id),
        });

        return true;
    }

    return { moveToTrash };
}
