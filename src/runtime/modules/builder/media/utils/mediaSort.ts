/**
 * The order of the files and the folders in a view of the media library.
 *
 * The sorting is done on the client, over the list already loaded: the library is read
 * whole anyway, and a request per change of the order would only add a delay to a
 * click.
 */

// Types
import type { IMediaItem, TMediaKind } from '../../../common/types/media';
import type { IMediaFolderEntry, TMediaGallerySort } from '../types/media';

// Utils
import { resolveMediaKind } from '../../../common/utils/mediaKind';
import { formatMediaFormatName } from './mediaSummary';

/**
 * The order of the kinds under "by type": the order the upload accepts them in and the
 * one the person thinks of the library in — pictures first, documents last.
 */
const KIND_ORDER: Readonly<Record<TMediaKind, number>> = {
    image: 0,
    video: 1,
    document: 2,
};

/**
 * Compares names the way a person reads them: "file-2" before "file-10", and the case
 * of a letter does not split the list in two.
 */
const NAME_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/**
 * The moment of an upload. A record with no date (the column allows a null) reads as the
 * oldest of all: falling back to the id for such a pair alone made the comparison
 * circular, and two dated files could swap places by the order of the answer.
 *
 * @param item - The file.
 * @returns Milliseconds since the epoch; minus infinity — no date.
 */
function readUploadTime(item: IMediaItem): number {
    const time = Date.parse(item.uploadedAt);

    return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time;
}

/**
 * Compares the time of two uploads, the newer first. The id settles a tie: files of one
 * batch can share a second, and an unstable order would reshuffle them on every reread.
 *
 * @param left - The first file.
 * @param right - The second file.
 * @returns The comparison result.
 */
function compareByRecent(left: IMediaItem, right: IMediaItem): number {
    const leftTime = readUploadTime(left);
    const rightTime = readUploadTime(right);

    if (leftTime === rightTime) {
        return right.id - left.id;
    }

    return rightTime > leftTime ? 1 : -1;
}

/**
 * Compares two files by name; equal names fall back to the newer upload.
 *
 * @param left - The first file.
 * @param right - The second file.
 * @returns The comparison result.
 */
function compareByName(left: IMediaItem, right: IMediaItem): number {
    return NAME_COLLATOR.compare(left.filename, right.filename) || compareByRecent(left, right);
}

/**
 * Compares two files by type: the kind, then the format as the table names it, then
 * the name.
 *
 * @param left - The first file.
 * @param right - The second file.
 * @returns The comparison result.
 */
function compareByType(left: IMediaItem, right: IMediaItem): number {
    const byKind =
        KIND_ORDER[resolveMediaKind(left.mimeType)] - KIND_ORDER[resolveMediaKind(right.mimeType)];

    return (
        byKind ||
        NAME_COLLATOR.compare(
            formatMediaFormatName(left.mimeType),
            formatMediaFormatName(right.mimeType)
        ) ||
        compareByName(left, right)
    );
}

/** The comparator of each order */
const ITEM_COMPARATORS: Readonly<
    Record<TMediaGallerySort, (left: IMediaItem, right: IMediaItem) => number>
> = {
    recent: compareByRecent,
    name: compareByName,
    type: compareByType,
};

/**
 * Sorts the files of a view.
 *
 * @param items - The files.
 * @param sort - The order.
 * @returns A new sorted array; the input is left as it was.
 */
export function sortMediaItems(items: IMediaItem[], sort: TMediaGallerySort): IMediaItem[] {
    return [...items].sort(ITEM_COMPARATORS[sort]);
}

/**
 * Sorts the folder cards of a view. Only "by name" reorders them: a folder has no type
 * of its own to group by, and no date the client knows, so the other orders leave the
 * folders in the order the server lists them.
 *
 * @param folders - The folders.
 * @param sort - The order.
 * @returns The folders in that order; the input is left as it was.
 */
export function sortMediaFolders(
    folders: IMediaFolderEntry[],
    sort: TMediaGallerySort
): IMediaFolderEntry[] {
    return sort === 'name'
        ? [...folders].sort((left, right) => NAME_COLLATOR.compare(left.label, right.label))
        : folders;
}
