/**
 * Orchestration of the paired "storage file + database record" operations for
 * media.
 *
 * The server owns both halves of the operation in full (the client makes one
 * request) — the former two-step client flow (the s3 handlers + /api/bricks/media)
 * left orphans behind when the second step failed and reported success on an error.
 *
 * The dependencies are passed as a parameter (narrow Pick contracts) — the logic is
 * unit-tested without a real Postgres or S3.
 */
import { createError } from 'h3';
import type { IMediaItem } from '../../../common/types/media';
import type { ICreateMediaPayload, IPublishAdapter } from '../../types/adapters';
import type {
    IEmptyMediaTrashResult,
    IMediaOrchestrationDeps,
    IRegisterUploadedMediaParams,
    IUploadMediaFilesParams,
    IUploadedMediaFiles,
} from '../../types/mediaOrchestration';
import type { IUploadMediaVariant } from '../../types/media';
import type { IFileDeleteOptions } from '../../types/fileDeletion';
import { BricksStorageWriteRejectedError } from './storageErrors';
import { deleteFileBestEffort } from './bestEffortDelete';

/**
 * Uploads a variant into the publication storage best-effort.
 *
 * A variant failing does not bring the upload down: with no variant the consumer
 * plainly shows the full file right away, whereas failing the file's own upload
 * because of it would mean losing the user's work for the sake of a secondary
 * artifact.
 *
 * @param deps - The persistence adapters.
 * @param variant - The finished variant.
 * @returns The uploaded variant's URL, or null on a failure.
 */
async function uploadVariantFile(
    deps: IMediaOrchestrationDeps,
    variant: IUploadMediaVariant
): Promise<string | null> {
    try {
        const uploaded = await deps.publish.uploadFile({
            buffer: variant.buffer,
            mimeType: variant.mimeType,
            key: deps.publish.buildFileKey('media', variant.storedFilename),
        });

        return uploaded.url;
    } catch (error: unknown) {
        console.warn('[Media Orchestration] Failed to upload media variant:', error);

        return null;
    }
}

/**
 * Best-effort deletion of the variants' files.
 *
 * In parallel: the deletions are independent, while a sequential pass would pay an
 * extra round trip to storage per variant. Each one's failure is muted by a `catch`
 * of its own, so `Promise.all` here does not cancel the remaining deletions.
 *
 * @param deps - The persistence adapters.
 * @param urls - The variants' URLs (null/undefined are skipped).
 */
async function deleteVariantFiles(
    deps: Pick<IMediaOrchestrationDeps, 'publish'>,
    urls: (string | null | undefined)[],
    options: IFileDeleteOptions
): Promise<void> {
    const ownedUrls = urls
        .filter((url): url is string => Boolean(url))
        .filter((url) => deps.publish.isOwnedUrl(url));

    await Promise.all(
        ownedUrls.map((url) =>
            deleteFileBestEffort(deps.publish, url, '[Media Orchestration] Media variant.', options)
        )
    );
}

/**
 * Compensation of the uploaded files: the record was not created — neither the full
 * file nor the variants must be left as orphans.
 *
 * Called ONLY under a guarantee that the write was refused: on an unknown outcome
 * the deletion would leave a row in the database pointing at a deleted object.
 *
 * @param deps - The persistence adapters.
 * @param fullUrl - The full file's URL.
 * @param variantUrls - The URLs of the successfully uploaded variants.
 */
async function compensateUploadedFiles(
    deps: IMediaOrchestrationDeps,
    fullUrl: string,
    variantUrls: (string | null)[]
): Promise<void> {
    // A single attempt: the caller is holding the error of the upload and the person
    // is waiting behind it — a repeat would only push the answer further away
    await deleteVariantFiles(deps, variantUrls, { repeatOnFailure: false });

    try {
        await deps.publish.deleteFile(fullUrl);
    } catch (cleanupError: unknown) {
        console.error(
            '[Media Orchestration] Failed to cleanup uploaded file after DB error:',
            cleanupError
        );
    }
}

/**
 * Uploads the full file and its downscaled variants into the publication storage.
 *
 * No database is touched here: the record is created by `registerUploadedMedia`
 * afterwards. The split exists because a file reaches the bucket two different
 * ways — a picture is optimized in memory and handed over as a buffer, a video
 * travels there as a stream while the request is still being read — while the
 * rule about the files' fate when the record fails is one and the same.
 *
 * @param deps - The persistence adapters.
 * @param params - The bytes, the MIME and the object names.
 * @returns The URLs storage ended up holding.
 */
export async function uploadMediaFiles(
    deps: IMediaOrchestrationDeps,
    params: IUploadMediaFilesParams
): Promise<IUploadedMediaFiles> {
    const key = deps.publish.buildFileKey('media', params.storedFilename);
    const uploaded = await deps.publish.uploadFile({
        buffer: params.buffer,
        mimeType: params.mimeType,
        key,
        contentDisposition: params.contentDisposition,
    });
    const previewVariant = params.variants?.preview;
    const mockVariant = params.variants?.mock;
    // In parallel: the variants are independent, while a sequential upload added
    // an extra round trip to storage to every upload. A variant's failure is muted
    // by `uploadVariantFile` itself, so there can be no rejection here
    const [previewUrl, mockUrl] = await Promise.all([
        previewVariant ? uploadVariantFile(deps, previewVariant) : null,
        mockVariant ? uploadVariantFile(deps, mockVariant) : null,
    ]);

    return { uploaded, previewUrl, mockUrl };
}

/**
 * Registers in the database the metadata of files that already lie in storage.
 *
 * The files' fate when the write fails is decided by WHAT is known about the
 * write's outcome. Storage guaranteed the refusal
 * (`BricksStorageWriteRejectedError`) — the files are compensated by deletion. The
 * outcome is unknown (a dropped connection, a transport timeout, a 5xx from an
 * external backend) — the former unconditional deletion wiped the files out from
 * under a record the backend had managed to commit, leaving broken tiles in the
 * gallery. That is why ONE retry of the registration happens here: `createMedia` is
 * idempotent by url (a unique index plus rereading the row), so the retry either
 * finds the record already created or creates the missing one. Should it not help
 * either — the files are kept and their addresses go into the log: an invisible
 * object in the bucket costs less than a row pointing at a deleted file forever.
 *
 * The retry's error never reaches the client: it was the FIRST error that made the
 * outcome unknown, and a definite refusal of the retry (the category was deleted just
 * now, for instance) says nothing about the fate of the first attempt — compensating
 * by it is not allowed.
 *
 * @param deps - The persistence adapters.
 * @param params - The uploaded files and the metadata of the record.
 * @returns The created media record.
 */
export async function registerUploadedMedia(
    deps: IMediaOrchestrationDeps,
    params: IRegisterUploadedMediaParams
): Promise<IMediaItem> {
    const previewUrl = params.previewUrl ?? null;
    const mockUrl = params.mockUrl ?? null;
    const payload: ICreateMediaPayload = {
        url: params.uploaded.url,
        filename: params.displayFilename,
        size: params.uploaded.size,
        mimeType: params.mimeType,
        category: params.category,
        svgContent: params.svgContent ?? null,
        width: params.width ?? null,
        height: params.height ?? null,
        previewUrl,
        mockUrl,
    };

    try {
        return await deps.storage.createMedia(payload);
    } catch (error: unknown) {
        if (error instanceof BricksStorageWriteRejectedError) {
            await compensateUploadedFiles(deps, params.uploaded.url, [previewUrl, mockUrl]);

            throw error;
        }

        try {
            return await deps.storage.createMedia(payload);
        } catch (retryError: unknown) {
            console.error(
                '[Media Orchestration] Media registration outcome is unknown, uploaded files are retained:',
                {
                    urls: [params.uploaded.url, previewUrl, mockUrl].filter(Boolean),
                    error,
                    retryError,
                }
            );

            throw error;
        }
    }
}

/**
 * Best-effort deletion of a file uploaded for a record that will never be created.
 *
 * Called when the upload succeeded but what came after refused BEFORE the
 * registration began — a broken tail of the form, a second file part, a limit of
 * the parser. At that point nothing references the object and nothing ever will,
 * so keeping it would leave invisible garbage. Once the registration has started
 * the rule is the other one: an unknown outcome keeps the file.
 *
 * @param publish - The publish adapter.
 * @param url - The URL of the uploaded file.
 */
export async function discardUnregisteredMediaFile(
    publish: Pick<IPublishAdapter, 'deleteFile' | 'isOwnedUrl'>,
    url: string
): Promise<void> {
    if (!publish.isOwnedUrl(url)) {
        return;
    }

    try {
        await publish.deleteFile(url);
    } catch (error: unknown) {
        console.warn('[Media Orchestration] Failed to discard an unregistered media file:', error);
    }
}

/**
 * Deletes the objects of a media item from storage — the half of a purge that goes before
 * the record (`IStorageMediaTrashMethods.purgeTrashedMedia`).
 *
 * The files go first because that order is recoverable: deleting an S3 object is
 * idempotent, so after a database failure a repeated purge carries the operation through.
 * A storage refusal on the full file is a 502, and the record stays in the trash (otherwise
 * the object would stay public by its URL with no record left to purge it through); the
 * variants are best-effort and do not hold the record. A URL outside our own
 * storage (an external file) is not managed by the module — only the record goes.
 *
 * @param deps - The publication adapter.
 * @param media - The record whose objects to delete.
 */
async function removeMediaFiles(
    deps: Pick<IMediaOrchestrationDeps, 'publish'>,
    media: IMediaItem
): Promise<void> {
    if (deps.publish.isOwnedUrl(media.url)) {
        // The full file goes before its variants. A refusal on it keeps the record in the
        // trash, and the record must stay whole there: it can still be restored, and with
        // the variants gone first the grid would show it with broken thumbnails
        try {
            await deps.publish.deleteFile(media.url);
        } catch (error: unknown) {
            console.error('[Media Orchestration] Failed to delete media file:', error);
            throw createError({
                statusCode: 502,
                statusMessage: 'Failed to delete media file from storage',
            });
        }

        // The variants are best-effort, with a repeat: once the full file is gone the
        // record is not worth keeping for them, and a variant that still refuses stays in
        // storage as an orphan, named in the log
        await deleteVariantFiles(deps, [media.previewUrl, media.mockUrl], {
            repeatOnFailure: true,
        });
    } else {
        console.warn(
            '[Media Orchestration] Media url is outside of the managed storage, deleting DB record only:',
            media.url
        );
    }
}

/**
 * Deletes a trashed media item for good: its objects in storage, then its record.
 *
 * @param deps - The persistence adapters.
 * @param id - The media record's identifier.
 * @returns false — the record is not in the trash; true — deleted.
 */
export function purgeTrashedMediaWithFiles(
    deps: IMediaOrchestrationDeps,
    id: number
): Promise<boolean> {
    return deps.storage.purgeTrashedMedia(id, (item) => removeMediaFiles(deps, item));
}

/**
 * Empties the trash: purges every trashed item one by one.
 *
 * One by one rather than in parallel: a purge of the Postgres adapter holds a pooled
 * connection for as long as storage deletes its objects, and a trash of a hundred files
 * purged at once would take the whole pool from the rest of the application. A file that
 * fails stays in the trash and is counted; the rest go on — one stuck object must not keep
 * the others.
 *
 * @param deps - The persistence adapters.
 * @returns How many items were purged and how many stayed.
 */
export async function emptyMediaTrash(
    deps: IMediaOrchestrationDeps
): Promise<IEmptyMediaTrashResult> {
    const items = await deps.storage.listTrashedMedia();
    let purgedCount = 0;
    let failedCount = 0;

    for (const item of items) {
        try {
            // false — restored or purged by someone else meanwhile: neither purged nor failed
            if (await purgeTrashedMediaWithFiles(deps, item.id)) {
                purgedCount += 1;
            }
        } catch (error: unknown) {
            failedCount += 1;
            console.error('[Media Orchestration] Failed to purge a trashed media item:', error);
        }
    }

    return { purgedCount, failedCount };
}
