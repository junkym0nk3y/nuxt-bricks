// #region Imports
// Types
import type { IMediaItemMove, IMediaItemMoveOptions } from '../types/composables';

// Utils
import { ALL_MEDIA_CATEGORIES_FILTER } from '../../../common/constants/mediaCategories';
import { getBricksErrorMessage } from '../../../common/utils/main';

// Vue
import { useI18n } from 'vue-i18n';

// Pinia
import { useMediaStore } from '../stores/media';
import { useMediaWriteOrderStore } from '../stores/mediaWriteOrder';

// Composables
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';
// #endregion

/**
 * The last move of each file still on its way to the server, by the media store it
 * writes through.
 *
 * Every change of the folder of a file goes through here — a drag and the "Folder"
 * select of the details panel alike — and a change made while the previous one over the
 * same file is in flight is sent after it rather than next to it. Two parallel PATCHes
 * reach the server in no promised order: a quick move to B and back to A could be
 * written as A then B, while the client, applying the answer of the later start, showed
 * A. A check against the server after the pair settled it only partly — a write of any
 * other file in the meantime threw the answer of that check away, and a third drop onto
 * A during the check was taken for "already there". In a queue the server sees the
 * changes in the order they were made — as long as each one is answered. A request the
 * waiting ceiling broke may still be inside the server when the next one leaves, and
 * that pair lands in either order: only a version of the record on the server could
 * rule it out, and a move outliving the ceiling is left to the check that follows a
 * refusal.
 *
 * Keyed by the store, the way the category reads are, so that the SSR requests of
 * different users never share a queue.
 */
const pendingMoves = new WeakMap<object, Map<number, Promise<void>>>();

/**
 * Moving a file into a folder — the write behind dragging a tile onto a card, a crumb
 * or an item of the rail.
 *
 * A folder is a category of the library, so a move is the same PATCH of the category
 * the select of the details panel sends; the URL of the file does not change, because
 * the folder is a record in the database rather than a prefix in storage.
 *
 * @param options - Where a refusal goes.
 * @returns The move itself.
 */
export function useMediaItemMove(options: IMediaItemMoveOptions): IMediaItemMove {
    // #region Data
    const { t } = useI18n();
    const mediaStore = useMediaStore();
    const { canEdit } = useBuilderPermissions();
    // #endregion

    // #region Methods
    /**
     * Whether the file is still in the library.
     *
     * @param itemId - The id of the file.
     * @returns Whether it is.
     */
    function hasItem(itemId: number): boolean {
        return mediaStore.items.some((candidate) => candidate.id === itemId);
    }

    /**
     * Sends one move once the previous move of the file is done.
     *
     * "Already there" is not asked again at that moment: after a previous move broken by
     * the waiting ceiling the store does not know where the server put the file, and a
     * move back taken for "already there" left the file in the other folder. A repeat
     * PATCH into the folder the file lies in costs nothing. A folder deleted while the
     * move waited is the one thing that cancels it — one of the same name made since is
     * another folder, and the file was never dropped there.
     *
     * @param previous - The previous move of the file; undefined — none.
     * @param itemId - The id of the moved file.
     * @param category - The target category; null — the root.
     * @param generation - The generation of the target folder when the move was made.
     */
    async function sendMoveAfter(
        previous: Promise<void> | undefined,
        itemId: number,
        category: string | null,
        generation: number | undefined
    ): Promise<void> {
        await previous;

        const isFolderReplaced =
            useMediaWriteOrderStore().readCategoryGeneration(category) !== generation;

        if (!hasItem(itemId) || isFolderReplaced) {
            return;
        }

        try {
            await mediaStore.updateItemCategory(itemId, category);
        } catch (error: unknown) {
            options.onError(getBricksErrorMessage(error, t('bricks.media.updateCategoryFailed')));
        }
    }

    /**
     * Moves a file, after its previous move if one is still in flight. A drop onto the
     * folder the file lies in, with nothing in flight, sends nothing — the person let go
     * where the drag began.
     *
     * @param itemId - The id of the moved file.
     * @param folder - The target folder: a slug, or the root value.
     */
    async function moveItemToFolder(itemId: number, folder: string): Promise<void> {
        const category = folder === ALL_MEDIA_CATEGORIES_FILTER ? null : folder;
        const queue = pendingMoves.get(mediaStore) ?? new Map<number, Promise<void>>();
        const previous = queue.get(itemId);
        const item = mediaStore.items.find((candidate) => candidate.id === itemId);

        if (!canEdit.value || !item || (!previous && item.category === category)) {
            return;
        }

        const generation = useMediaWriteOrderStore().readCategoryGeneration(category);
        const move = sendMoveAfter(previous, itemId, category, generation);

        pendingMoves.set(mediaStore, queue);
        queue.set(itemId, move);

        try {
            await move;
        } finally {
            // Only one's own entry is taken down: a later move may stand in it already
            if (queue.get(itemId) === move) {
                queue.delete(itemId);
            }
        }
    }
    // #endregion

    return { moveItemToFolder };
}
