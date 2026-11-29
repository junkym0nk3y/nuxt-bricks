/**
 * Server-first validation of the media handlers' DTOs (/api/bricks/media/**).
 *
 * Every validator rejects unknown keys (400), checks types and bounds and returns a
 * NEW object built only from the known normalized fields. The shared primitives are
 * in payloadPrimitives.ts, the pages' validators in payloadValidation.ts.
 */
import type {
    ICreateMediaCategoryPayload,
    TUpdateMediaCategoryPayload,
    TUpdateMediaPayload,
} from '../../types/adapters';
import type { TMediaCategoryFilesMode } from '../../../common/types/media';
import { assertKnownKeys, invalid, requireString } from './payloadPrimitives';
import {
    ALL_MEDIA_CATEGORIES_FILTER,
    MEDIA_CATEGORY_DESCRIPTION_MAX_LENGTH,
    MEDIA_CATEGORY_LABEL_MAX_LENGTH,
    MEDIA_CATEGORY_SLUG_MAX_LENGTH,
    mediaCategoryLabelToSlug,
} from '../../../common/constants/mediaCategories';
import {
    MEDIA_ALT_MAX_LENGTH,
    MEDIA_FILENAME_MAX_LENGTH,
} from '../../../common/constants/mediaFields';

// #region Constants
const UPDATE_MEDIA_KEYS = new Set(['filename', 'alt', 'category']);
const MEDIA_CATEGORY_KEYS = new Set(['label', 'description']);
const MEDIA_CATEGORY_FILES_MODES: ReadonlySet<string> = new Set<TMediaCategoryFilesMode>([
    'root',
    'trash',
]);
// #endregion

/**
 * Validates the payload of PATCH /api/bricks/media/:id.
 * Every field is optional; requires at least one.
 *
 * @param body - The normalized request body.
 * @returns A clean media update payload.
 */
export function validateUpdateMediaPayload(body: Record<string, unknown>): TUpdateMediaPayload {
    assertKnownKeys(body, UPDATE_MEDIA_KEYS);

    const result: TUpdateMediaPayload = {};

    if (body.filename !== undefined) {
        result.filename = requireString(body.filename, 'filename', {
            min: 1,
            max: MEDIA_FILENAME_MAX_LENGTH,
        });
    }

    if (body.alt !== undefined) {
        result.alt = requireString(body.alt, 'alt', { max: MEDIA_ALT_MAX_LENGTH });
    }

    // null is a deliberate clearing of the category off the file, which is why it
    // differs from the key's absence: undefined means "leave alone", null — "remove"
    if (body.category !== undefined) {
        result.category = body.category === null ? null : validateMediaCategory(body.category);
    }

    if (Object.keys(result).length === 0) {
        invalid('No fields to update');
    }

    return result;
}

/**
 * Validates a media category's slug syntactically (used by the multipart upload
 * handler too). The length ceiling is exactly the `VARCHAR(50)` column: the former 100
 * characters passed validation and failed at the insert.
 *
 * The category's existence is NOT checked here — that is done by
 * `assertKnownMediaCategory` at the handler, which has storage available.
 *
 * @param value - The raw value of the category field.
 * @returns The category after a trim.
 */
export function validateMediaCategory(value: unknown): string {
    return requireString(value, 'category', { min: 1, max: MEDIA_CATEGORY_SLUG_MAX_LENGTH });
}

/**
 * Validates the payload of POST /api/bricks/media/categories and derives the slug out
 * of the label. The slug is computed by the server rather than by the client: it goes
 * into a column and into the filter, and trusting its computation to the input would
 * mean accepting any string.
 *
 * @param body - The normalized request body.
 * @returns The new category's slug and label.
 */
export function validateCreateMediaCategoryPayload(
    body: Record<string, unknown>
): ICreateMediaCategoryPayload {
    assertKnownKeys(body, MEDIA_CATEGORY_KEYS);

    const label = requireCategoryLabel(body.label);
    const description =
        body.description === undefined ? '' : requireCategoryDescription(body.description);
    const slug = mediaCategoryLabelToSlug(label);

    if (!slug) {
        invalid('Category label must contain at least one letter or digit');
    }

    // The service value of the "all categories" filter cannot be a category: the
    // label "All" yields exactly this slug, and the row of chips would end up with two
    // elements carrying one value — while the category itself would become
    // unfilterable and unreachable for uploads (a new file's category is taken from
    // the active filter, and under "All" a file is stored with no category at all)
    if (slug === ALL_MEDIA_CATEGORIES_FILTER) {
        invalid(`Category slug "${ALL_MEDIA_CATEGORIES_FILTER}" is reserved for the "all" filter`);
    }

    return { slug, label, description };
}

/**
 * Validates a category caption.
 *
 * @param value - The raw value of the field.
 * @returns The caption after a trim.
 */
function requireCategoryLabel(value: unknown): string {
    return requireString(value, 'label', { min: 1, max: MEDIA_CATEGORY_LABEL_MAX_LENGTH });
}

/**
 * Validates a folder description: plain text, empty allowed (that is how it is cleared).
 *
 * @param value - The raw value of the field.
 * @returns The description after a trim.
 */
function requireCategoryDescription(value: unknown): string {
    return requireString(value, 'description', { max: MEDIA_CATEGORY_DESCRIPTION_MAX_LENGTH });
}

/**
 * Validates the payload of PATCH /api/bricks/media/categories/:slug: the caption, the
 * description or both. The slug never changes — it is what the files and the filter refer
 * to, and a rename that moved it would have to rewrite every file of the folder.
 *
 * @param body - The normalized request body.
 * @returns The fields to write; at least one.
 */
export function validateUpdateMediaCategoryPayload(
    body: Record<string, unknown>
): TUpdateMediaCategoryPayload {
    assertKnownKeys(body, MEDIA_CATEGORY_KEYS);

    const result: TUpdateMediaCategoryPayload = {};

    if (body.label !== undefined) {
        result.label = requireCategoryLabel(body.label);
    }

    if (body.description !== undefined) {
        result.description = requireCategoryDescription(body.description);
    }

    if (Object.keys(result).length === 0) {
        invalid('No fields to update');
    }

    return result;
}

/**
 * Validates the `files` query parameter of DELETE /api/bricks/media/categories/:slug.
 * Absent means `root`: a deletion that says nothing keeps every file in the library, the
 * way the endpoint worked before the trash existed.
 *
 * @param value - The raw value of the parameter.
 * @returns What to do with the files of the folder.
 */
export function validateMediaCategoryFilesMode(value: unknown): TMediaCategoryFilesMode {
    if (value === undefined) {
        return 'root';
    }

    if (!isMediaCategoryFilesMode(value)) {
        invalid('Query parameter "files" must be "root" or "trash"');
    }

    return value;
}

/**
 * Checks that a value is one of the modes of a category deletion.
 *
 * @param value - The raw value.
 */
function isMediaCategoryFilesMode(value: unknown): value is TMediaCategoryFilesMode {
    return typeof value === 'string' && MEDIA_CATEGORY_FILES_MODES.has(value);
}
