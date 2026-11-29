/**
 * Dragging a file of the media library onto a folder.
 *
 * The drag carries the id of the file under a type of its own rather than under
 * `text/plain`: a folder has to tell "a file of this library" from any other text the
 * person drags across the page, and the upload target has to tell it from files of
 * the OS. The second matters more than it looks — a tile holds an `<img>`, and Chrome
 * puts the picture itself into the drag as a file, so without the type of its own an
 * internal move unfolded the "let go — and it uploads" overlay and uploaded a copy.
 */

/** The data type a dragged file of the library travels under */
const MEDIA_ITEM_DRAG_TYPE = 'application/x-bricks-media-item';

/**
 * Puts a file of the library into a drag that starts on its tile or row.
 *
 * @param event - The `dragstart` event.
 * @param itemId - The id of the dragged file.
 */
export function startMediaItemDrag(event: DragEvent, itemId: number): void {
    if (!event.dataTransfer) {
        return;
    }

    event.dataTransfer.setData(MEDIA_ITEM_DRAG_TYPE, String(itemId));
    event.dataTransfer.effectAllowed = 'move';
}

/**
 * Whether a drag carries a file of the library. Answers on `dragenter` and `dragover`
 * as well: the data itself is closed until `drop`, while the list of types is open.
 *
 * @param dataTransfer - Data of the drag event.
 * @returns Whether the drag is an internal move of a file.
 */
export function isMediaItemDrag(dataTransfer: DataTransfer | null): boolean {
    return Boolean(dataTransfer && Array.from(dataTransfer.types).includes(MEDIA_ITEM_DRAG_TYPE));
}

/**
 * Reads the id of the dragged file on `drop`.
 *
 * @param dataTransfer - Data of the drop event.
 * @returns The id of the file; null — the drag carries no file of the library.
 */
export function readDraggedMediaItemId(dataTransfer: DataTransfer | null): number | null {
    const raw = dataTransfer?.getData(MEDIA_ITEM_DRAG_TYPE) ?? '';
    const id = Number.parseInt(raw, 10);

    return Number.isInteger(id) && id > 0 ? id : null;
}
