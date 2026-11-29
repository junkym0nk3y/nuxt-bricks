/**
 * The trash part of the storage contract: moving a media record to the trash, listing,
 * restoring and deleting it for good — and the deletion of a folder, which can send its
 * files there.
 *
 * A file of its own rather than more lines in `adapters.d.ts`, for the line ceiling of the
 * contract file — the way the page access lives in `pageAccessAdapters.d.ts`. Each adapter
 * assembles these methods in a file of its own as well and spreads them into its media
 * methods.
 *
 * A trashed record keeps its object in storage: the media proxy keeps serving the pages
 * that use it until the trash is emptied, so the lookup by URL finds it while the listing
 * of the library does not.
 */
import type {
    IMediaItem,
    IMediaTrashItem,
    TMediaCategoryFilesMode,
} from '../../common/types/media';

/** What a category deletion does with its files, and on whose behalf. */
export interface IDeleteMediaCategoryOptions {
    files: TMediaCategoryFilesMode;
    /** The name the trash shows as the one who deleted; null — no accounts. */
    deletedByName: string | null;
}

/**
 * Outcome of deleting a category. `null` — no category with that slug exists
 * (the handler answers 404); otherwise — how many live files lost the category and how
 * many went to the trash.
 */
export type TDeleteMediaCategoryResult = { clearedCount: number; trashedCount: number } | null;

/**
 * Removes the files of a trashed media record from storage. Called by
 * `purgeTrashedMedia` between finding the record and deleting it; a throw keeps the
 * record.
 */
export type TRemoveMediaFiles = (item: IMediaTrashItem) => Promise<void>;

/** The trash methods every storage adapter implements */
export interface IStorageMediaTrashMethods {
    /**
     * Moves a live media record to the trash, noting when, by whom and from which
     * folder; false — no live record with that id. The object in storage stays.
     */
    trashMedia(id: number, deletedByName: string | null): Promise<boolean>;
    /** The trashed media records, the latest deletion first. */
    listTrashedMedia(): Promise<IMediaTrashItem[]>;
    /**
     * Takes a record out of the trash; null — it is not in the trash. The record keeps
     * its folder, and a file whose folder is gone comes back to the root.
     */
    restoreMedia(id: number): Promise<IMediaItem | null>;
    /**
     * Deletes a trashed record for good: finds it, has `removeFiles` delete its objects
     * from storage, then deletes the row; false — it is not in the trash.
     *
     * The files go first, and a throw from `removeFiles` keeps the record: the object of
     * a row deleted first would stay public by its URL with nothing left to purge it
     * through. A restore must not slip in between the two halves either — it would bring
     * back a record whose object is gone; an implementation that can hold the record
     * through both halves (a row lock) must.
     */
    purgeTrashedMedia(id: number, removeFiles: TRemoveMediaFiles): Promise<boolean>;
}
