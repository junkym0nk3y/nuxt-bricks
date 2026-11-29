// #region Imports
// Types
import type {
    IMediaFolderDeletionNotice,
    IMediaSectionTrash,
    IMediaSectionTrashOptions,
} from '../types/composables';

// Utils
import { formatFileSize } from '../utils/formatFileSize';

// Vue
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';

// Pinia
import { useMediaTrashStore } from '../stores/mediaTrash';

// Composables
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';
import { useBuilderToast } from '../../core/composables/useBuilderToast';
// #endregion

/**
 * How long the offer to open the trash stays after a folder was deleted with its files —
 * as long as the "Undo" of a deleted file: both point at the same way back.
 */
const TRASH_OFFER_DURATION = 6000;

/**
 * The trash as the dashboard section sees it from the outside: the count of its entry, the
 * line of the footer under it and the offer to open it after a folder was deleted with its
 * files. The trash view itself is `BuilderMediaGalleryTrash`; this is what the section
 * needs around it, taken out so the section stays a controller of the library.
 *
 * The trash is read on the first showing of the section for a role that can open it: the
 * entry carries the count, and a deletion made later rereads it only once it was seen. A
 * watch rather than the mount — the role may still be unknown at the mount, and the entry
 * would then stay without a count.
 *
 * The offer uses the shared toast of the dashboard: the section is drawn there and nowhere
 * else, and its own toast would stand next to the one of the host.
 *
 * @param options - How the trash is opened and where a message goes.
 * @returns The count, the footer line and the report of a deleted folder.
 */
export function useMediaSectionTrash(options: IMediaSectionTrashOptions): IMediaSectionTrash {
    const { t } = useI18n();
    const trashStore = useMediaTrashStore();
    const { canEdit } = useBuilderPermissions();
    const { showActionToast, hideToast } = useBuilderToast();

    const hasTrashSnapshot = computed<boolean>(() => trashStore.hasLoadedTrashSnapshot);

    const trashCount = computed<number>(() =>
        trashStore.hasLoadedTrashSnapshot ? trashStore.items.length : 0
    );

    const trashSummary = computed<string>(() =>
        t('bricks.media.trash.summary', {
            count: trashStore.items.length,
            size: formatFileSize(trashStore.totalSize),
        })
    );

    /**
     * Reports a deleted folder. When its files went to the trash the toast offers to open
     * it: the files left the view, and this is the shortest way to where they are.
     *
     * @param notice - The outcome of the deletion.
     */
    function reportFolderDeleted(notice: IMediaFolderDeletionNotice): void {
        if (!notice.hasTrashedFiles) {
            options.onNotify(notice.message, 'success');

            return;
        }

        const token = showActionToast({
            message: notice.message,
            actionLabel: t('bricks.media.trash.openAction'),
            variant: 'success',
            duration: TRASH_OFFER_DURATION,
            onAction: () => {
                hideToast(token);
                options.onOpenTrash();
            },
        });
    }

    watch(
        canEdit,
        (value) => {
            if (value && !trashStore.hasLoadedTrashSnapshot) {
                trashStore.reloadTrashDetached();
            }
        },
        { immediate: true }
    );

    return { hasTrashSnapshot, trashCount, trashSummary, reportFolderDeleted };
}
