/**
 * The trash of the media library and the deletions that fill it: the deletion of a folder
 * with the choice of what becomes of its files, the trash view and its rows. One topic
 * whole, component contracts included — the way the rest of the domain keeps its topics
 * (`storageImport.d.ts`, `schemaImageResolver.d.ts`).
 */

import type {
    IMediaCategoryDeleteResponse,
    IMediaTrashItem,
    IMediaTrashPurgeResponse,
    TMediaCategoryFilesMode,
} from '../../../common/types/media';
import type { TMediaNotifyVariant } from './media';

/** How many files a deleted folder sent to the root and how many to the trash */
export type TMediaFolderDeleteCounts = Pick<
    IMediaCategoryDeleteResponse,
    'clearedCount' | 'trashedCount'
>;

/** How many files emptying the trash deleted for good and how many stayed in it */
export type TMediaTrashPurgeCounts = Pick<IMediaTrashPurgeResponse, 'purgedCount' | 'failedCount'>;

/**
 * The choice of what becomes of the files of a deleted folder. An empty folder is asked
 * no question — there is nothing to choose for.
 */
export interface IMediaGalleryFolderDeleteModalProps {
    isOpen: boolean;
    /** The caption of the folder being deleted */
    folderLabel: string;
    /** How many files of the library lie in it, on offer or not */
    fileCount: number;
    isDeleting: boolean;
}

export interface IMediaGalleryFolderDeleteModalEmits {
    confirm: [files: TMediaCategoryFilesMode];
    close: [];
}

/** The trash as a view of the dashboard section: its crumbs, its table and its footer */
export interface IMediaGalleryTrashEmits {
    'open-root': [];
    notify: [message: string, variant: TMediaNotifyVariant];
}

/** What a confirmed purge erases: one file of the trash, or the whole of it */
export type TMediaTrashPurgeTarget = IMediaTrashItem | 'all';

/** One file of the trash as a row of its table */
export interface IMediaGalleryTrashRowProps {
    item: IMediaTrashItem;
    /**
     * The folder the file was deleted from, as it reads now: the live caption of the
     * folder, its caption at the moment of the deletion when the folder is gone, or null
     * — the file lay at the root
     */
    folderLabel: string | null;
    /** An action over the file is in flight — its buttons wait */
    isBusy: boolean;
}

export interface IMediaGalleryTrashRowEmits {
    restore: [];
    purge: [];
}
