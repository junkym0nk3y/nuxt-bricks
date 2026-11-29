// #region Imports
// Types
import type {
    IMediaFolderDropListeners,
    IMediaFolderDropTargets,
    IMediaFolderDropTargetsOptions,
} from '../types/composables';

// Utils
import { isMediaItemDrag, readDraggedMediaItemId } from '../utils/mediaItemDrag';

// Vue
import { onMounted, onUnmounted, ref } from 'vue';
// #endregion

/**
 * Folders as targets of a moved file: a card, a row of the table, a crumb, an item of
 * the rail.
 *
 * One instance serves every target of a surface, and the highlighted one is held as a
 * single value rather than as a flag per target: the cursor stands over one folder at a
 * time, and two flags would both stay lit when the browser delivers the `dragenter` of
 * the next folder before the `dragleave` of the previous one — it does, always.
 *
 * Only an internal move is taken. Files of the OS go past the targets to the upload
 * target of the surface, and text or a link dragged across the page is none of a
 * folder's business — a target that lit up under it would promise a move that has
 * nothing to move.
 *
 * @param options - Who takes the dropped file and whether the targets are open at all.
 * @returns The highlighted target and the listeners to bind on every target.
 */
export function useMediaFolderDropTargets(
    options: IMediaFolderDropTargetsOptions
): IMediaFolderDropTargets {
    // #region Data
    const activeTarget = ref<string | null>(null);
    /**
     * Depth of dragenter/dragleave inside the highlighted target: crossing a child
     * element of a card fires a leave on the card itself, and without the depth the
     * highlight would blink on every caption the cursor passes.
     */
    let depth = 0;
    // #endregion

    // #region Methods
    /**
     * Whether a drag is one the targets take right now. The right is asked on every
     * event: it arrives with the context of the request.
     *
     * @param event - The drag event.
     * @returns Whether the drag is an internal move the role may make.
     */
    function accepts(event: DragEvent): boolean {
        return (options.isEnabled?.() ?? true) && isMediaItemDrag(event.dataTransfer);
    }

    /** Drops the highlight */
    function resetDropTargets(): void {
        activeTarget.value = null;
        depth = 0;
    }

    /**
     * The listeners of one target, bound in the markup through `v-on`.
     *
     * @param folder - The folder of the target: a slug, or the root value.
     * @returns The drag listeners.
     */
    function bindTarget(folder: string): IMediaFolderDropListeners {
        return {
            dragenter(event: DragEvent): void {
                if (!accepts(event)) {
                    return;
                }

                event.preventDefault();

                if (activeTarget.value !== folder) {
                    activeTarget.value = folder;
                    depth = 0;
                }

                depth += 1;
            },
            dragover(event: DragEvent): void {
                if (!accepts(event)) {
                    return;
                }

                // Without `preventDefault` on `dragover` the browser does not deliver
                // `drop` to the target at all
                event.preventDefault();

                if (event.dataTransfer) {
                    event.dataTransfer.dropEffect = 'move';
                }

                // The enter may have been lost under a repaint — the move restores it
                activeTarget.value = folder;
            },
            dragleave(): void {
                if (activeTarget.value !== folder) {
                    return;
                }

                depth = Math.max(0, depth - 1);

                if (depth === 0) {
                    activeTarget.value = null;
                }
            },
            drop(event: DragEvent): void {
                if (!accepts(event)) {
                    return;
                }

                // Not stopped: the upload target below has to see the drop to reset its
                // depth counter — `dragleave` does not follow a drop, and a stopped one
                // left the counter above zero, so the next drag of files from the disk
                // kept the "let go — and it uploads" overlay past leaving the surface.
                // That target takes no upload from a move: it recognizes the type.
                event.preventDefault();
                resetDropTargets();

                const itemId = readDraggedMediaItemId(event.dataTransfer);

                if (itemId !== null) {
                    options.onDropItem(itemId, folder);
                }
            },
        };
    }

    /**
     * Whether a target is the highlighted one.
     *
     * @param folder - The folder of the target.
     * @returns Whether the file would land there if let go now.
     */
    function isDropTarget(folder: string): boolean {
        return activeTarget.value === folder;
    }
    // #endregion

    // #region Lifecycle
    // A drag called off with Escape or let go outside every target fires no leave on
    // the target it last stood over; `dragend` arises on the source tile and reaches
    // the document always
    onMounted(() => {
        document.addEventListener('dragend', resetDropTargets);
    });

    onUnmounted(() => {
        document.removeEventListener('dragend', resetDropTargets);
    });
    // #endregion

    return { bindTarget, isDropTarget, resetDropTargets };
}
