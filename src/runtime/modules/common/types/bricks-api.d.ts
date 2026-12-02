import type { IBricksSchema } from './brick';
import type { TBricksPageDeviceSet } from './devices';
import type { IPageAccessFields } from './pageAccess';

/**
 * Common shape of an API/fetch/database error: covers createError (h3), FetchError
 * (ofetch, `data`) and driver errors carrying a `code` (pg). Every field is
 * optional — a real error can be anything.
 */
export interface IApiError {
    statusCode?: number;
    statusMessage?: string;
    message?: string;
    code?: string;
    data?: { message?: string };
}

/**
 * The part a page carries wherever it travels: an editorial row, a published
 * response, a saved version.
 *
 * Only the fields whose type AND optionality coincide in all three live here. The
 * identity fields stay apart on purpose — `id` of a version is the id of the
 * snapshot rather than of the page, and `createdAt` is the moment of the snapshot
 * rather than of the page.
 */
export interface IBricksPageMetadata {
    pagename: string;
    title: string | null;
    description: string | null;
    keywords: string | null;
    backgroundColor: string | null;
    layout: string | null;
    socialImage: string | null;
    urlPrefix: string | null;
    subdomain: string | null;
    thumbnailUrl: string | null;
    /**
     * The page's own device set; `null` — the page inherits the project set.
     *
     * A device width serves both as the canvas sheet and as the `min-width` of its
     * media-query range, so the set is the single source of the page layout. The
     * `null` semantics matter for the history: a restored version of an inheriting
     * page will show the CURRENT project set rather than the one in effect at the
     * moment of the snapshot.
     */
    viewportConfig: TBricksPageDeviceSet | null;
    schema: IBricksSchema;
    published: boolean;
}

/**
 * Third-party code, the indexing switch and the tracking parameters of a page.
 *
 * Apart from `IBricksPageMetadata` because a version does not carry them: restoring a
 * version brings back the content of the page, while its counters, its indexing and its
 * tracking stay as they are now — the same way a restore leaves the SEO fields alone.
 */
export interface IBricksPageCode {
    /**
     * Raw HTML put at the end of `<head>` of the published page, as written: nothing
     * sanitizes it, and it runs on the live address and in the preview, never on the
     * canvas.
     */
    headCode: string | null;
    /** Raw HTML put at the end of `<body>`, under the same rules as `headCode` */
    bodyEndCode: string | null;
    /** Asks search engines not to index the page: `<meta name="robots" content="noindex">` */
    noindex: boolean;
    /**
     * The published page appends the tracking parameters of its address (utm_*, yclid,
     * gclid and the like) to a link a visitor follows, if the link leads to the host of the
     * page itself or to a tracked domain. On unless the page turns it off.
     */
    passTrackingParams: boolean;
    /**
     * Tracked domains of the page on top of the ones the installation sets
     * (`bricks.trackingParams.domains`), joined by a comma. A domain covers its subdomains.
     */
    trackingDomains: string;
}

/**
 * Data shape for the frontend.
 * The database returns snake_case; the keys are camelized on the way out by
 * `toCamelCase` (common/utils/case-transform.ts).
 */
export interface IBricksPageRow extends IBricksPageMetadata, IBricksPageCode, IPageAccessFields {
    id: number;
    /** Monotonic counter of row changes — the precondition of optimistic locking */
    revision: number;
    createdAt: string;
    updatedAt: string;
}

/**
 * Summary of a page row for the editorial list (`GET /api/bricks`) — without the
 * JSONB `schema`. The full row is only returned by the point lookup
 * `GET /api/bricks/:id`.
 */
export type TBricksPageSummaryRow = Omit<IBricksPageRow, 'schema'>;

/**
 * Data shape for the frontend (a flat structure without settings).
 *
 * The access fields are optional here, unlike in the server row: the public projection
 * does not carry them, and an external backend that does not know of authors sends
 * none — the page is then read as one with no author and an open access. They are read
 * through `readPageAccessFields` alone, so that the default lives in one place.
 */
export interface IPublishedPage
    extends IBricksPageMetadata, IBricksPageCode, Partial<IPageAccessFields> {
    id: number;
    /**
     * Revision of the editorial row for optimistic locking. Optional only because
     * the public projection (`/api/bricks/public/**`) does not return the field.
     * Which writes carry it as a precondition and which go last-write-wins is
     * decided by `IUpdatePagePayload.expectedRevision`.
     */
    revision?: number;
    createdAt: string;
    updatedAt: string;
    isPreview?: boolean;
}

/**
 * Client-side page summary (the editorial list without `schema`): meta, routing,
 * `thumbnailUrl`, `revision` and the access fields — everything the dashboard, the
 * preconditions and the lock of a closed page need. The editor and the duplication get
 * the schema with the point lookup `GET /api/bricks/:id`.
 */
export type TPublishedPageSummary = Omit<IPublishedPage, 'schema' | 'isPreview'>;

/**
 * Page snapshot for the preview in localStorage (`bricks-preview-page`).
 * `storedAt` is the moment of the write; the preview compares it with the
 * `updatedAt` from the database so that a stale snapshot does not overwrite fresh
 * saved data.
 *
 * Stores the state of the CANVAS only (the database does not hold it). The preview
 * of a saved version does not use this slot: the version goes into the `?version=`
 * of the preview route and arrives from the server — otherwise a builder open
 * alongside would overwrite the version snapshot with the live schema, and a
 * second preview would overwrite it with a snapshot of another version.
 */
export interface IPreviewStoredPage extends IPublishedPage {
    storedAt?: string;
}

/**
 * Summary of a saved page version (a light list without the schema).
 *
 * `thumbnailUrl` is the canvas snapshot of the state the version carried away;
 * `null` for the versions created before the history got snapshots (and for those
 * whose snapshot never arrived: taking a preview is fire-and-forget).
 *
 * The two dates are not a duplicate: `createdAt` is the moment of the snapshot,
 * that is, the moment the state was **displaced**; `pageUpdatedAt` (the updated_at
 * of the source row at the moment of the snapshot) is the moment it was **saved**.
 * The user is shown the second one: it describes what is on the snapshot.
 */
export interface IPageVersionSummary {
    id: number;
    pageId: number;
    thumbnailUrl: string | null;
    pageUpdatedAt: string | null;
    createdAt: string;
}

/**
 * Full snapshot of a page version: meta + schema as of the moment it was saved.
 */
export interface IPageVersion extends IPageVersionSummary, IBricksPageMetadata {}

export interface ICreatePagePayload {
    pagename: string;
    title?: string | null;
    description?: string | null;
    keywords?: string | null;
    socialImage?: string | null;
    layout?: string | null;
    backgroundColor?: string | null;
    urlPrefix?: string | null;
    subdomain?: string | null;
    viewportConfig?: TBricksPageDeviceSet | null;
    schema: IBricksSchema;
    published?: boolean;
    headCode?: string | null;
    bodyEndCode?: string | null;
    noindex?: boolean;
    passTrackingParams?: boolean;
    trackingDomains?: string;
}

export interface IUpdatePagePayload {
    pagename?: string;
    title?: string;
    description?: string;
    keywords?: string;
    socialImage?: string | null;
    layout?: string | null;
    backgroundColor?: string | null;
    urlPrefix?: string | null;
    subdomain?: string | null;
    viewportConfig?: TBricksPageDeviceSet | null;
    thumbnailUrl?: string | null;
    schema?: IBricksSchema;
    published?: boolean;
    headCode?: string | null;
    bodyEndCode?: string | null;
    noindex?: boolean;
    passTrackingParams?: boolean;
    trackingDomains?: string;
    /**
     * Precondition of optimistic locking (NOT a writable field): the row revision
     * the client expects. On a mismatch with the current one the adapter has to
     * throw BricksRevisionConflictError (409) changing nothing. Without the field
     * — a write with no precondition (last-write-wins).
     */
    expectedRevision?: number;
}

/**
 * Data of the publish form (without the schema).
 * `thumbnailUrl` is excluded: the field is machine-written (only by a PATCH after
 * a canvas snapshot), the form and the duplication never touch it — that way a PUT
 * of the full page does not wipe the preview.
 */
export type TPublishFormState = Omit<
    IPublishedPage,
    'id' | 'schema' | 'isPreview' | 'thumbnailUrl'
>;

export type TRequestErrorLike = {
    data?: {
        message?: string;
        code?: string | number;
        statusCode?: number;
    };
    message?: string;
    code?: string | number;
    statusCode?: number;
};
