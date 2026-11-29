/**
 * Contracts of the composables of the media library domain: what each of them takes
 * from its caller and what it hands back.
 *
 * Apart from the contracts of the components (`media.d.ts`) because the two grew
 * past the ceiling of one file, and the seam between them is the natural one: a
 * component contract is read from the markup, a composable contract from the code
 * that wires it.
 */

import type { ComputedRef, Ref } from 'vue';
import type { TBrickDemoValues } from '../../../common/types/index';
import type {
    IBricksMediaOptimization,
    IMediaCategory,
    IMediaGalleryPickFilter,
    IMediaItem,
    IMediaUpdateMetaRequest,
    TMediaCategoryFilesMode,
} from '../../../common/types/media';
import type { IBrickUiCommonProp } from '../../../ui/types/common';
import type {
    IMediaFolderEntry,
    TMediaGallerySort,
    TMediaGalleryView,
    TMediaNotifyVariant,
} from './media';

/**
 * Dependencies of the file drop target of the gallery.
 */
export interface IMediaGalleryFileDropOptions {
    /** Takes the dropped files */
    onFiles: (files: File[]) => void;
    /**
     * Whether the target accepts files right now; unset — it always does. Needed
     * where the right to upload depends on the role: the overlay of the target is
     * just as much an invitation to upload a file as the button is.
     */
    isEnabled?: () => boolean;
}

/**
 * State and handlers of the file drop target of the gallery.
 */
export interface IMediaGalleryFileDrop {
    /** How many files are being dragged over the modal; 0 — there is no drag */
    draggedFileCount: Ref<number>;
    isDraggingFiles: ComputedRef<boolean>;
    handleDragOver: (event: DragEvent) => void;
    handleDragEnter: (event: DragEvent) => void;
    handleDragLeave: () => void;
    handleDrop: (event: DragEvent) => void;
    /** Collapses the target (the gallery is closing) */
    resetFileDrop: () => void;
}

export interface IMediaUploadOptions {
    /** Returns the category for the files being uploaded; null — no category */
    resolveCategory: () => string | null;
    /** Returns the optimization parameters of the upload */
    resolveOptimization: () => IBricksMediaOptimization;
    /**
     * What the surface asking for the upload offers; null or absent — the whole library.
     * A file outside it is refused rather than stored out of sight of the picker.
     */
    resolvePickFilter?: () => IMediaGalleryPickFilter | null;
    /** Callback for the validation errors (the size limit is exceeded) */
    onError: (message: string) => void;
}

/**
 * What the roving focus of the grid needs from its caller: the items it walks and
 * the file already chosen.
 *
 * Both arrive as getters rather than as refs: the grid holds them in props, and a
 * prop unwrapped once would freeze the composable on the first list it saw.
 */
export interface IMediaGalleryRovingFocusOptions {
    items: () => IMediaItem[];
    selectedItemId: () => number | null;
}

export interface IMediaGalleryRovingFocusReturn {
    /** The id of the cell holding the tab stop; null on an empty grid */
    activeItemId: Ref<string | null>;
    isActiveItem: (itemId: number) => boolean;
}

/**
 * What the drafts composable needs from its caller: the selected file and someone
 * to take the finished edit.
 *
 * The file comes as a getter rather than as a `Ref`: the meta panel gets it in a
 * prop that can be `null`, the details panel in a prop that cannot, and a shared
 * `Ref<IMediaItem | null>` would not accept the second one (a Ref is invariant).
 */
export interface IMediaMetaDraftsOptions {
    item: () => IMediaItem | null;
    onCommit: (meta: IMediaUpdateMetaRequest) => void;
}

/** Drafts of the fields of a file, and the commit of an edit when focus leaves */
export interface IMediaMetaDrafts {
    filename: Ref<string>;
    alt: Ref<string>;
    commit: () => void;
}

/**
 * What the category selector of a file needs from its caller.
 *
 * The file and the list of categories arrive as getters rather than as refs: the
 * meta panel holds them in props that can be `null`, the details panel in props
 * that cannot, and a value passed once would freeze the selector on the list it
 * first saw.
 *
 * A controller of its own rather than a field of `useMediaMetaDrafts`: the name and
 * the alt are drafts with a deferred commit, while the category is a controlled
 * select that sends the change at once.
 */
export interface IMediaCategorySelectOptions {
    item: () => IMediaItem | null;
    categories: () => IMediaCategory[];
    /** Takes the picked category; `null` — the category is taken off the file */
    onChange: (category: string | null) => void;
}

/** The options of the category selector of a file and the handler of its change */
export interface IMediaCategorySelect {
    categoryOptions: ComputedRef<IBrickUiCommonProp[]>;
    categoryFacets: ComputedRef<TBrickDemoValues[]>;
    /** The category of the file; an empty string — the file has none */
    selectedCategory: ComputedRef<string>;
    handleCategoryChange: (value: TBrickDemoValues | null) => void;
}

/**
 * What copying the URL of a file needs from its caller. The file arrives as a getter
 * for the same reason as at the category selector: the meta panel holds a nullable
 * file, the details panel a required one.
 */
export interface IMediaUrlCopyOptions {
    item: () => IMediaItem | null;
    /** Takes the message of the outcome; where the toast is drawn is the caller's call */
    onNotify: (message: string, variant: TMediaNotifyVariant) => void;
}

/** The handler of the "Copy URL" button */
export interface IMediaUrlCopy {
    copyUrl: () => Promise<void>;
}

/**
 * A file in the upload queue together with the parameters of its own set: the
 * category and the optimization parameters are frozen at the moment of queuing,
 * otherwise a change of the filter or of the settings midway would rewrite a job
 * that had already been taken.
 */
export interface IMediaUploadQueueEntry {
    file: File;
    /** null — the file is uploaded with no category */
    category: string | null;
    optimization: IBricksMediaOptimization;
}

/**
 * The outcome of a folder deletion as a surface reports it: the worded text, and whether
 * files went to the trash — a surface with a trash view offers to open it.
 */
export interface IMediaFolderDeletionNotice {
    message: string;
    hasTrashedFiles: boolean;
}

/**
 * What the category actions composable needs from its caller: the file counter for
 * the deletion choice, the reaction to a deletion (dropping a filter that points at a
 * category that is gone, reporting the outcome) and the showing of an error.
 */
export interface IMediaCategoryActionsOptions {
    resolveCategoryCount: (slug: string) => number;
    onCategoryDeleted: (slug: string, notice: IMediaFolderDeletionNotice) => void;
    onError: (message: string) => void;
}

/**
 * State and handlers of the folders (the categories of the library), along with the
 * deletion choice.
 */
export interface IMediaCategoryActions {
    categories: ComputedRef<IMediaCategory[]>;
    isCreatingCategory: Ref<boolean>;
    categoryPendingDeletion: Ref<string | null>;
    isDeletingCategory: Ref<boolean>;
    /** The caption of the folder picked for deletion; empty — none is picked */
    categoryPendingDeletionLabel: ComputedRef<string>;
    /** How many files of the library lie in the folder picked for deletion */
    categoryPendingDeletionCount: ComputedRef<number>;
    handleCreateCategory: (label: string) => Promise<void>;
    handleRequestCategoryDelete: (slug: string) => void;
    handleCloseCategoryDelete: () => void;
    handleConfirmCategoryDelete: (files: TMediaCategoryFilesMode) => Promise<void>;
    /** The folder whose name field is open; null — none */
    categoryPendingRename: Ref<string | null>;
    isRenamingCategory: Ref<boolean>;
    handleRequestCategoryRename: (slug: string) => void;
    handleCancelCategoryRename: () => void;
    handleRenameCategory: (label: string) => Promise<void>;
    resetCategoryActions: () => void;
}

/**
 * What the surface of the gallery needs from its caller: where the filter and the
 * search string are read from, how the filter is dropped, and where an error goes.
 *
 * Both of them arrive as getters rather than as values: the modal holds them in
 * refs of its own, the dashboard section in props, and a value passed once would
 * freeze the section on the filter it first saw.
 *
 * The lifecycle stays outside on purpose. The modal drops its filters, its
 * confirmations and its drop target when it closes, and handing that over here
 * would make closing the modal reach into the section of the dashboard.
 */
export interface IMediaGallerySurfaceOptions {
    /** The open folder: a slug of a category, or the root value of the filter */
    categoryFilter: () => string;
    searchQuery: () => string;
    /**
     * What the surface offers at all: a gallery opened to pick a picture does not show
     * documents, one opened for a file property shows documents only. It is not the
     * person's to drop — it is set by what the pick is for, and the category counters
     * follow it. Null — the whole library.
     */
    pickFilter: () => IMediaGalleryPickFilter | null;
    /**
     * Opens a folder (a slug) or the root (the root value): a card, a row or a crumb
     * was pressed, or the open folder was deleted. The search string is not the
     * business of this command: leaving a folder and dropping the whole filter set are
     * two different actions of the surface.
     */
    onOpenFolder: (folder: string) => void;
    onError: (message: string) => void;
    /** Reports a deleted folder; whether to offer the trash is the surface's call */
    onFolderDeleted: (notice: IMediaFolderDeletionNotice) => void;
}

/** What a search found in the open view: files of this level and files inside its folders */
export interface IMediaSearchFound {
    here: number;
    inFolders: number;
}

/**
 * The model shared by the two surfaces of the media library: the folders, the
 * filtered list and the actions over the folders.
 *
 * What is left to a surface of its own is what differs: the summary line, the
 * empty states and the lifecycle.
 */
export interface IMediaGallerySurface extends IMediaCategoryActions {
    mediaItems: ComputedRef<IMediaItem[]>;
    /** The files the surface offers under its pick filter */
    offeredItems: ComputedRef<IMediaItem[]>;
    isUploading: ComputedRef<boolean>;
    /**
     * Whether the contents of the media library have been read: until the first
     * successful answer an empty list means "the read never got through" just as
     * much as it means "there are no files".
     */
    hasLibrarySnapshot: ComputedRef<boolean>;
    hasItems: ComputedRef<boolean>;
    /** Every folder of the library with the count of the files on offer in it */
    folders: ComputedRef<IMediaFolderEntry[]>;
    /**
     * The folder cards of the open view: all the folders at the root, a search included
     * (lit or stepped back by `searchState`), and none inside a folder — there is one level
     */
    visibleFolders: ComputedRef<IMediaFolderEntry[]>;
    /** The open folder; null — the root of the library */
    currentFolder: ComputedRef<IMediaCategory | null>;
    /**
     * The open folder holds a file of the library, on offer or not — tells an empty
     * folder from one that only has nothing for this picker
     */
    currentFolderHoldsFiles: ComputedRef<boolean>;
    /**
     * A search string is typed: the files of the open level are narrowed to it, and the
     * folder cards at the root light up or step back by what they hold
     */
    isSearching: ComputedRef<boolean>;
    /**
     * The weight of the whole library rather than of what the filter left: the
     * summary lines of both surfaces are about the library.
     */
    totalSize: ComputedRef<number>;
    filteredMediaItems: ComputedRef<IMediaItem[]>;
    hasFilteredItems: ComputedRef<boolean>;
    /** The open view has something to draw: a file, or a folder card not stepped back */
    hasBrowserContent: ComputedRef<boolean>;
    /** What the search found, for the summary of a surface; zeros without a search */
    searchFound: ComputedRef<IMediaSearchFound>;
    /**
     * Whether the view is drawn rather than an empty state: something to show, an
     * upload or the field of a new folder — or an empty folder in the grid for a role
     * that can fill it, its upload tile being the invitation
     */
    showBrowser: ComputedRef<boolean>;
    /** The look of the view, remembered by the browser */
    view: IMediaGalleryViewMode['view'];
    setView: IMediaGalleryViewMode['setView'];
    /** The order of the files, remembered by the browser along with the look */
    sort: IMediaGalleryViewMode['sort'];
    setSort: IMediaGalleryViewMode['setSort'];
    /** The field of a new folder is open — asked for by the toolbar, drawn by the view */
    isFolderCreateOpen: Ref<boolean>;
    handleOpenFolder: (slug: string) => void;
    handleOpenRoot: () => void;
    handleRequestFolderCreate: () => void;
    handleCancelFolderCreate: () => void;
    /** Creates a folder; the field closes at once, a refusal arrives as a toast */
    handleCreateFolder: (label: string) => void;
    handleMoveItem: IMediaItemMove['moveItemToFolder'];
}

/** What the outside of the trash needs from the dashboard section */
export interface IMediaSectionTrashOptions {
    onOpenTrash: () => void;
    onNotify: (message: string, variant: TMediaNotifyVariant) => void;
}

/** The trash as the section sees it from the outside */
export interface IMediaSectionTrash {
    /** The trash has been read — its footer line is trustworthy */
    hasTrashSnapshot: ComputedRef<boolean>;
    /** The count on the entry of the trash; 0 until it is read */
    trashCount: ComputedRef<number>;
    /** The footer line under the trash: how many files, their weight, the link hint */
    trashSummary: ComputedRef<string>;
    /** Reports a deleted folder, offering the trash when files went there */
    reportFolderDeleted: (notice: IMediaFolderDeletionNotice) => void;
}

/** The offer to take a deleted file back, as the surface draws it in a toast */
export interface IMediaUndoOffer {
    message: string;
    actionLabel: string;
    /** How long the offer stands, in milliseconds */
    duration: number;
    undo: () => void;
}

/** Where the deletion of a file reports its outcomes */
export interface IMediaItemTrashOptions {
    onError: (message: string) => void;
    /** The file went to the trash: show the offer to take it back */
    onTrashed: (offer: IMediaUndoOffer) => void;
    /** The file came back from the trash */
    onRestored: (message: string) => void;
}

export interface IMediaItemTrash {
    /** Moves a file to the trash; resolves to whether it went */
    moveToTrash: (id: number) => Promise<boolean>;
}

/** Where a refused move of a file goes */
export interface IMediaItemMoveOptions {
    onError: (message: string) => void;
}

export interface IMediaItemMove {
    /**
     * Moves a file into a folder; the root value of the filter moves it out of every
     * folder
     */
    moveItemToFolder: (itemId: number, folder: string) => Promise<void>;
}

/**
 * What the folder targets of a moved file need: who takes the file and whether the
 * targets are open.
 */
export interface IMediaFolderDropTargetsOptions {
    /** Takes a file let go over a target: its id and the folder of the target */
    onDropItem: (itemId: number, folder: string) => void;
    /** Closed targets do not light up and let the drop pass through */
    isEnabled?: () => boolean;
}

/** The drag listeners of one folder target, bound through `v-on` */
export interface IMediaFolderDropListeners {
    dragenter: (event: DragEvent) => void;
    dragover: (event: DragEvent) => void;
    dragleave: (event: DragEvent) => void;
    drop: (event: DragEvent) => void;
}

export interface IMediaFolderDropTargets {
    bindTarget: (folder: string) => IMediaFolderDropListeners;
    isDropTarget: (folder: string) => boolean;
    resetDropTargets: () => void;
}

export interface IMediaGalleryViewMode {
    view: Ref<TMediaGalleryView>;
    /** Takes the value of the view toggle; an unknown value is ignored */
    setView: (value: string) => void;
    sort: Ref<TMediaGallerySort>;
    /** Takes the value of the order select; an unknown value is ignored */
    setSort: (value: TBrickDemoValues | null) => void;
}
