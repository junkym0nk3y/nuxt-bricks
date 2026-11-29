/**
 * Contracts of the components of the media gallery.
 * The trash and the deletions that fill it live in `trash.d.ts`; the contracts of the
 * composables of the domain in `composables.d.ts`; the
 * contract data types (`IMediaItem`, the API responses, `TMediaGalleryContext`) in
 * `common/types/media.d.ts`; the server-side processing types in
 * `persistence/types/media.d.ts`.
 */

import type {
    IBricksMediaOptimization,
    IMediaCategory,
    IMediaGalleryPickFilter,
    IMediaItem,
    IMediaUpdateMetaRequest,
    TMediaGalleryContext,
} from '../../../common/types/media';
import type {
    IExtractedImageUrl,
    IImageResolverState,
    TImageResolveAction,
} from './schemaImageResolver';

/**
 * The tone of a message a media surface hands to its host: the outcome of an action
 * over a file is either done or refused, and the domain has no neutral notices.
 */
export type TMediaNotifyVariant = 'success' | 'error';

export interface IMediaGalleryProps {
    visible: boolean;
    context?: TMediaGalleryContext;
    /**
     * Which files a picker offers. Unset — a picture or a video for a picking context
     * (the surfaces that picked before documents existed put the file into an `<img>`
     * or a `<video>`) and every file for the manager.
     */
    pickFilter?: IMediaGalleryPickFilter | null;
}

/**
 * The field of an item a write owns. The number of a write is kept per field rather
 * than per item: edits of different fields of one file travel as different PATCHes
 * and do not contradict one another — a shared counter would mute the answer of a
 * neighboring edit.
 */
export type TMediaItemWriteField = 'filename' | 'alt' | 'category';

export interface IMediaGalleryEmits {
    close: [];
    select: [item: IMediaItem];
    error: [message: string];
}

/**
 * Progress of uploading a set of files. Counted in files rather than in bytes: the
 * sending is one `$fetch` per file, and that one has no byte progress.
 */
export interface IMediaUploadProgress {
    /** The number of the file being uploaded right now (1-based) */
    current: number;
    total: number;
    filename: string;
}

/** The view of the media library: the grid of tiles or the table */
export type TMediaGalleryView = 'grid' | 'list';

/**
 * The order of the files in the view: the newest upload first, by name, or by type —
 * grouped by kind (images, video, documents), then by format.
 */
export type TMediaGallerySort = 'recent' | 'name' | 'type';

/**
 * How a folder answers a search string:
 * - `none` — there is no search;
 * - `match` — files inside match, or its caption or description does: the folder is lit;
 * - `muted` — nothing in it matches: the folder steps back but stays in place.
 */
export type TMediaFolderSearchState = 'none' | 'match' | 'muted';

/** A folder as the views draw it: a category of the library with its file count */
export interface IMediaFolderEntry {
    slug: string;
    label: string;
    /** A short note on the folder; an empty string — none */
    description: string;
    /** How many files on offer lie in the folder */
    count: number;
    /** How many files in it match the search string; 0 without a search */
    matchCount: number;
    searchState: TMediaFolderSearchState;
}

/**
 * The row over the view: the crumbs on the left, the order, the view toggle and the
 * actions on the right.
 */
export interface IMediaGalleryToolbarProps {
    /** The open folder; null — the root */
    currentFolder: IMediaCategory | null;
    /** A search string is typed — a new folder is not offered among the results */
    isSearching: boolean;
    view: TMediaGalleryView;
    sort: TMediaGallerySort;
    /**
     * How many files lie in the trash, for its entry; null — the surface has no trash
     * view (the gallery modal) and the entry is not drawn
     */
    trashCount?: number | null;
}

export interface IMediaGalleryToolbarEmits {
    'open-root': [];
    'move-item': [itemId: number, folder: string];
    'update:view': [value: string];
    'update:sort': [value: string];
    'request-folder-create': [];
    'open-trash': [];
}

export interface IMediaGalleryBreadcrumbsProps {
    currentFolder: IMediaCategory | null;
    /** The trash is open: the crumbs read "Media library › Trash" */
    isTrashOpen?: boolean;
}

export interface IMediaGalleryBreadcrumbsEmits {
    'open-root': [];
    /** A file let go over the root crumb: out of its folder */
    'move-item': [itemId: number, folder: string];
}

export interface IMediaGalleryFolderCardProps {
    folder: IMediaFolderEntry;
    /** A moved file stands over the card — it would land here if let go */
    isDropTarget: boolean;
}

export interface IMediaGalleryFolderCardEmits {
    open: [];
    rename: [];
    delete: [];
}

/** The description of the open folder, under the crumbs, with its editing in place */
export interface IMediaGalleryFolderDescriptionProps {
    folder: IMediaCategory;
}

export interface IMediaGalleryFolderDescriptionEmits {
    /** A refused save: the field stays open with the typed text, the message goes up */
    error: [message: string];
}

/** The name field of a folder: a card in the grid, a row of the table */
export type TMediaGalleryFolderNameFieldLayout = 'card' | 'row';

export interface IMediaGalleryFolderNameFieldProps {
    /** The folders there are — a duplicate is looked for among them */
    categories: IMediaCategory[];
    /** The folder is being written — the field waits */
    isSaving: boolean;
    layout: TMediaGalleryFolderNameFieldLayout;
    /** The folder being renamed; null — the field names a new one */
    folder?: Pick<IMediaCategory, 'slug' | 'label'> | null;
}

export interface IMediaGalleryFolderNameFieldEmits {
    submit: [label: string];
    cancel: [];
}

/**
 * The open view of the library in either of its looks. The surfaces hand it what to
 * draw and take back what the person did; which look is on is theirs to keep.
 */
export interface IMediaGalleryBrowserProps {
    view: TMediaGalleryView;
    items: IMediaItem[];
    folders: IMediaFolderEntry[];
    categories: IMediaCategory[];
    selectedItemId: number | null;
    showSkeleton: boolean;
    /**
     * The caption of the open folder for the upload tile; null — the root. The tile
     * stays under a search as well: the crumbs then name the scope of the search, and
     * the tile is what still tells where an upload lands
     */
    uploadFolderLabel: string | null;
    isFolderCreateOpen: boolean;
    isCreatingFolder: boolean;
    /** The folder whose name field is open; null — none */
    renamingFolderSlug: string | null;
    isRenamingFolder: boolean;
}

export interface IMediaGalleryBrowserEmits {
    select: [item: IMediaItem];
    preview: [item: IMediaItem];
    upload: [];
    'open-folder': [slug: string];
    'delete-folder': [slug: string];
    'move-item': [itemId: number, folder: string];
    'create-folder': [label: string];
    'cancel-folder-create': [];
    'rename-folder': [slug: string];
    'submit-folder-rename': [label: string];
    'cancel-folder-rename': [];
}

export interface IMediaGalleryListProps {
    items: IMediaItem[];
    folders: IMediaFolderEntry[];
    /** The folders there are — the name field looks for a duplicate among them */
    categories: IMediaCategory[];
    /** The folder whose name field stands in place of its row; null — none */
    renamingFolderSlug: string | null;
    isRenamingFolder: boolean;
    selectedItemId: number | null;
    /** Show a skeleton row on top of the files (an upload is running) */
    showSkeleton: boolean;
}

export interface IMediaGalleryListEmits {
    select: [item: IMediaItem];
    preview: [item: IMediaItem];
    'open-folder': [slug: string];
    'delete-folder': [slug: string];
    'move-item': [itemId: number, folder: string];
    'rename-folder': [slug: string];
    'submit-folder-rename': [label: string];
    'cancel-folder-rename': [];
}

export interface IMediaGalleryUploadControlsProps {
    maxImageSizeMb: number;
    maxVideoSizeMb: number;
    maxDocumentSizeMb: number;
    optimization: IBricksMediaOptimization;
    /**
     * The width out of the config — the bounds of the field are counted from it, see
     * the prop of the same name on the popover.
     */
    configuredMaxWidth: number;
    /** Progress of the current upload; null — nothing is being uploaded */
    uploadProgress: IMediaUploadProgress | null;
    /**
     * Whether to show the parameters cog next to the button. In the dashboard
     * section the cog stands in the row of filters — next to the track of
     * categories, that is, next to what the category of the uploaded files depends
     * on — and in the header it would be a second one.
     */
    showOptions?: boolean;
    /**
     * The hint about where a file may be dropped. Unset — "right into the window",
     * as in the modal; the dashboard section passes its own: the target there is
     * bounded by the body of the section, and neither the header nor the rail takes
     * a file.
     */
    dropHint?: string;
}

export interface IMediaGalleryUploadControlsEmits {
    upload: [files: File[]];
    'update:optimization': [value: IBricksMediaOptimization];
}

/**
 * The overlay of the drop target, unfolding over the grid while files are being
 * dragged. There is no permanent upload zone — the entry point lives in the header
 * and as the first cell of the grid, and the target shows up exactly when the files
 * are already over the window.
 */
export interface IMediaGalleryDropOverlayProps {
    /** How many files are being dragged — out of `dataTransfer.items` */
    fileCount: number;
    maxImageSizeMb: number;
    maxVideoSizeMb: number;
    maxDocumentSizeMb: number;
    optimization: IBricksMediaOptimization;
    /** The open folder the files will land in; null — the root of the library */
    folderLabel?: string | null;
}

/**
 * The optimization parameters cog with its popover. The side of the tooltip is a
 * prop: in the header of the modal the tooltip goes down, in the filters row of the
 * section it goes up so as not to cover the grid.
 */
export interface IMediaGalleryUploadOptionsPopoverProps {
    optimization: IBricksMediaOptimization;
    /**
     * The width out of the config — the bounds of the field are counted from it, see
     * the parameters panel.
     */
    configuredMaxWidth: number;
    tooltipSide?: 'top' | 'bottom';
}

export interface IMediaGalleryUploadOptionsPopoverEmits {
    'update:optimization': [value: IBricksMediaOptimization];
}

export interface IMediaGalleryUploadOptionsProps {
    optimization: IBricksMediaOptimization;
    /**
     * The width out of the module's config. A prop of its own rather than a field of
     * `optimization`: the bounds of the field have to be counted from a value that
     * does not move, otherwise the number the user typed would raise its own ceiling.
     */
    configuredMaxWidth: number;
}

export interface IMediaGalleryUploadOptionsEmits {
    'update:optimization': [value: IBricksMediaOptimization];
}

export interface IMediaGalleryGridProps {
    items: IMediaItem[];
    selectedItemId: number | null;
    /** Show a skeleton tile as the first item (an upload is running) */
    showSkeleton: boolean;
    /** Show the upload target tile as the first cell */
    showUploadTile: boolean;
    /** The caption of the open folder for the upload tile; null — the root */
    uploadFolderLabel?: string | null;
}

export interface IMediaGalleryGridEmits {
    select: [item: IMediaItem];
    preview: [item: IMediaItem];
    upload: [];
}

/**
 * The body of the "Media" section of the dashboard: the crumbs, the folders, the view
 * and the drop target.
 *
 * The open folder, the selected file and the upload parameters arrive as props rather
 * than living inside: the upload button stands in the header of the dashboard, the
 * folder list in its rail and the details panel in a slot of the shell, that is, all
 * of them outside the section. What is left to the section is what is entirely its
 * own: managing the folders, filtering the list and the dragging of files.
 */
export interface IMediaSectionProps {
    /** The search string out of the dashboard header */
    searchQuery: string;
    /** The open folder: a slug, or the root value */
    categoryFilter: string;
    /** The selected file — a highlighted tile; `null` — nothing is selected */
    selectedItemId: number | null;
    maxImageSizeMb: number;
    maxVideoSizeMb: number;
    maxDocumentSizeMb: number;
    /**
     * The upload parameters: the overlay of the target shows them and the popover of
     * the row edits them.
     */
    uploadOptimization: IBricksMediaOptimization;
    /**
     * The width out of the config — the bounds of the field in the upload parameters
     * are counted from it.
     */
    configuredMaxWidth: number;
    /**
     * The trash is open in place of the library. Held by the host along with the open
     * folder: the "Media" item of the rail leads out of the trash the way it leads out of
     * a folder.
     */
    isTrashOpen: boolean;
}

export interface IMediaSectionEmits {
    'update:categoryFilter': [value: string];
    'update:isTrashOpen': [value: boolean];
    'update:uploadOptimization': [value: IBricksMediaOptimization];
    select: [item: IMediaItem];
    preview: [item: IMediaItem];
    upload: [files: File[]];
    /**
     * The target tile asks for the system file picker: the input itself lives in the
     * controls of the header, and a second one just like it would mean two points of
     * truth about which file types are accepted.
     */
    'request-upload': [];
    /** An empty result: drop the search string and the kind in one go */
    'reset-filters': [];
    notify: [message: string, variant: TMediaNotifyVariant];
}

/**
 * The details panel of a file in the "Media" section.
 *
 * The same container as the details panel of a page has, and the same controls as
 * the meta panel of the modal. The horizontal bar of the modal does not travel into
 * the section: no other part of the dashboard has such a bar, and the section would
 * read as a modal built into the page.
 */
export interface IMediaSectionDetailsPanelProps {
    item: IMediaItem;
    categories: IMediaCategory[];
}

export interface IMediaSectionDetailsPanelEmits {
    close: [];
    'update-meta': [meta: IMediaUpdateMetaRequest];
    'update-category': [category: string | null];
    remove: [];
    /** "Open full screen": the dashboard has one lightbox, and it lives in the host */
    preview: [];
    notify: [message: string, variant: TMediaNotifyVariant];
}

export interface IMediaGalleryMetaPanelProps {
    selectedItem: IMediaItem | null;
    categories: IMediaCategory[];
    /** Whether to show the "Cancel" / "Pick" buttons (the picking context) */
    showPickerActions: boolean;
}

export interface IMediaGalleryMetaPanelEmits {
    'update-meta': [meta: IMediaUpdateMetaRequest];
    'update-category': [category: string | null];
    remove: [];
    close: [];
    insert: [];
    /** The outcome of copying the file's URL: the toast belongs to the modal */
    notify: [message: string, variant: TMediaNotifyVariant];
}

/**
 * The least a full-screen lightbox needs — which lets it be reused outside the
 * gallery (the page preview of the publish dashboard, for one).
 */
export type TMediaLightboxItem = Pick<IMediaItem, 'url' | 'mimeType'> &
    Partial<Pick<IMediaItem, 'alt' | 'filename'>>;

export interface IMediaGalleryPreviewLightboxProps {
    item: TMediaLightboxItem | null;
}

export interface IMediaGalleryPreviewLightboxEmits {
    close: [];
}

/**
 * One row of the image resolver: a preview, where the picture sits in the schema and
 * the choice of what to do with it.
 */
export interface IMediaImageResolverItemProps {
    image: IExtractedImageUrl;
    action: TImageResolveAction;
    disabled?: boolean;
}

export interface IMediaImageResolverItemEmits {
    'update:action': [url: string, action: TImageResolveAction];
}

/**
 * The modal of the image resolver: one action for every picture at the top, a row per
 * picture below.
 */
export interface IMediaImageResolverModalProps {
    isOpen: boolean;
    state: IImageResolverState;
}

export interface IMediaImageResolverModalEmits {
    confirm: [];
    cancel: [];
    skip: [];
    setImageAction: [url: string, action: TImageResolveAction];
    setGlobalAction: [action: TImageResolveAction];
}
