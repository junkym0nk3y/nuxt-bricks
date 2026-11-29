/**
 * Contract data types of media — part of the data schema of the whole system.
 * The UI types of the gallery and the server-side processing types stay in
 * media/types/media.d.ts.
 */

import type { TBricksMediaImageFormat } from './config';

/**
 * Parameters of raster optimization on upload.
 *
 * One type for the client and the server: the client puts these three fields into
 * the multipart form and the server reads them from there — that is, this is the
 * shape of a request rather than a detail of either side. The type used to be
 * declared twice (and the format three times), and the copies drifted apart
 * silently.
 */
export interface IBricksMediaOptimization {
    format: TBricksMediaImageFormat;
    quality: number;
    maxWidth: number;
}

/**
 * The effective bounds of the "maximum width" — shared by the input field and by
 * the upload endpoint. Computed from the value in the config, hence not constants.
 */
/**
 * The media settings of `runtimeConfig.public.bricksMedia` (the `bricks.media` option of
 * the module). Every field is optional: an installation that says nothing keeps the
 * defaults of the runtime.
 */
export interface IBricksPublicMediaConfig {
    imageHosts?: string[];
}

export interface IMediaMaxWidthBounds {
    min: number;
    max: number;
}

/**
 * Extension of a document the media library accepts. The format and the extension of
 * the stored file are one value: the stored name is built from the format the content
 * was recognized as, not from the name the browser sent.
 */
export type TMediaDocumentExtension = 'pdf' | 'docx' | 'xlsx';

/** Kind of a media library file, decided by its MIME type */
export type TMediaKind = 'image' | 'video' | 'document';

/**
 * What a gallery opened for picking shows and lets pick. `null` instead of a filter —
 * the whole library (the manager mode).
 */
export interface IMediaGalleryPickFilter {
    /** Kinds of files on offer */
    kinds: TMediaKind[];
    /**
     * Narrows the files further by the extension of their address (`['pdf']`); compared
     * in lower case, without the dot. Absent — every file of the listed kinds.
     */
    extensions?: string[];
}

export interface IMediaItem {
    id: number;
    url: string;
    filename: string;
    alt: string;
    size: number;
    uploadedAt: string;
    mimeType: string;
    /** null — a file with no category: it is visible under the "All" filter only */
    category: string | null;
    thumbnailUrl?: string;
    svgContent: string | null;
    /**
     * Pixel dimensions of the raster; null — unknown (an svg, a video, an external
     * URL or a file uploaded before the dimensions started being stored).
     */
    width: number | null;
    height: number | null;
    /**
     * Downscaled variants for progressive loading: preview (~480px) and mock
     * (~32px). null — there is no such variant (an svg, a video, an external URL, a
     * file uploaded before the variants appeared); in that case the consumer has to
     * show the full file right away rather than nothing.
     */
    previewUrl: string | null;
    mockUrl: string | null;
}

/**
 * A file in the trash: a media record deleted from the library but not yet for good. The
 * object in storage is still there, so pages that use the file keep showing it until the
 * trash is emptied.
 */
export interface IMediaTrashItem extends IMediaItem {
    /** When the file was moved to the trash (ISO 8601) */
    deletedAt: string;
    /**
     * The name of the account that deleted it, as it was at that moment; null — no
     * accounts (the basic mode).
     */
    deletedByName: string | null;
    /**
     * The label of the folder the file was deleted from, as it was at that moment; null —
     * it lay in the root. Shown when the folder is gone: `category` then is null, and the
     * file is restored to the root.
     */
    trashedCategoryLabel: string | null;
}

export interface IMediaTrashListResponse {
    success: boolean;
    items: IMediaTrashItem[];
}

/**
 * Response of emptying the trash. A file whose object storage refused to delete stays in
 * the trash and is counted as failed: its record must not outlive nothing, nor the other
 * way round.
 */
export interface IMediaTrashPurgeResponse {
    success: boolean;
    purgedCount: number;
    failedCount: number;
}

export interface IMediaUpdateMetaRequest {
    filename?: string;
    alt?: string;
}

export interface IMediaListResponse {
    success: boolean;
    items: IMediaItem[];
    error?: string;
}

export interface IMediaUpdateCategoryRequest {
    /** null clears the category off the file */
    category: string | null;
}

export type TMediaGalleryContext = 'manager' | 'publish' | 'properties';

/**
 * A category of the media library. The `slug` travels into
 * `bricks_media.category` and into the gallery filter, while the `label` is the
 * caption entered by the user (there is nothing to translate it into).
 *
 * There are no preset categories: the whole set is created by the user, and any of
 * them can be deleted — the files of a deleted one stay in the media library
 * without a category.
 */
export interface IMediaCategory {
    id: number;
    slug: string;
    label: string;
    /** A short note on the folder, plain text; an empty string — no description */
    description: string;
    sortOrder: number;
}

export interface IMediaCategoryListResponse {
    success: boolean;
    items: IMediaCategory[];
    error?: string;
}

export interface IMediaCategoryCreateRequest {
    /** Caption entered by the user; the slug is generated by the server */
    label: string;
    /** A description of the folder; absent — none */
    description?: string;
}

/**
 * Body of a category update: the caption, the description or both; the slug stays as it
 * was. An absent key leaves its field as it is.
 */
export interface IMediaCategoryUpdateRequest {
    label?: string;
    description?: string;
}

/**
 * What a category deletion does with the files in it: `root` leaves them in the library
 * with no folder, `trash` moves them to the trash together with the folder.
 */
export type TMediaCategoryFilesMode = 'root' | 'trash';

/**
 * Response of a category deletion: how many files it was cleared off and how many it
 * moved to the trash (one of the two is always 0, by the mode). The numbers have to be
 * shown — "the category was deleted" and "12 files went to the trash" are different
 * events.
 */
export interface IMediaCategoryDeleteResponse {
    success: boolean;
    clearedCount: number;
    trashedCount: number;
}
