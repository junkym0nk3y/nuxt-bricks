// #region Imports
import { beforeEach, describe, it, expect, vi } from 'vitest';
import sharp from 'sharp';
import type { IUploadedFilePart } from '../../src/runtime/modules/persistence/types/media';
import { createFakeH3Event } from '../helpers/h3Events';
import upload from '../../src/runtime/server/api/bricks/media/s3-page-thumbnail.post';
// #endregion

// #region Mocks
const { parts, storage, publish, access, prune } = vi.hoisted(() => ({
    parts: [] as IUploadedFilePart[],
    storage: { getPage: vi.fn() },
    publish: { uploadFile: vi.fn(), deleteFile: vi.fn() },
    access: vi.fn(),
    prune: vi.fn(),
}));
vi.mock('nitropack/runtime', () => ({ useRuntimeConfig: () => ({}) }));
vi.mock('../../src/runtime/modules/persistence/server/registry', () => ({
    useBricksStorageAdapter: () => storage,
    useBricksPublishAdapter: () => publish,
}));
vi.mock('../../src/runtime/modules/persistence/server/utils/pageAccessGuard', () => ({
    assertCanEditPage: access,
}));
vi.mock('../../src/runtime/modules/persistence/server/utils/pageThumbnails', () => ({
    buildPageThumbnailKey: () => 'preview.webp',
    prunePageThumbnailsAfterUpload: prune,
}));
vi.mock(
    '../../src/runtime/modules/persistence/server/utils/multipartStream',
    async (importOriginal) => ({
        ...(await importOriginal<Record<string, unknown>>()),
        withMultipartFormData: (
            _event: unknown,
            _limit: number,
            consume: (input: IUploadedFilePart[]) => Promise<unknown>
        ) => consume(parts),
    })
);
// #endregion

/** Submits a page preview through the handler. */
function submit() {
    return upload(
        createFakeH3Event({ path: '/api/bricks/media/s3-page-thumbnail', method: 'POST' })
    );
}
beforeEach(async () => {
    vi.resetAllMocks();
    const data = await sharp({
        create: { width: 160, height: 90, channels: 3, background: '#345678' },
    })
        .png()
        .toBuffer();
    parts.splice(
        0,
        parts.length,
        { name: 'file', filename: 'preview.png', type: 'image/png', data },
        { name: 'pageId', data: Buffer.from('42') }
    );
    storage.getPage.mockResolvedValue({ thumbnailUrl: 'old.webp' });
    publish.uploadFile.mockResolvedValue({ url: 'new.webp' });
});

describe('Page thumbnails', () => {
    it('prunes against the current preview only after checking access and rereading the page', async () => {
        storage.getPage.mockResolvedValueOnce({ thumbnailUrl: 'stale.webp' });
        expect(await submit()).toEqual({ success: true, url: 'new.webp' });
        expect(access).toHaveBeenCalledWith(expect.anything(), storage, 42);
        expect(access).toHaveBeenCalledBefore(publish.uploadFile);
        expect(prune).toHaveBeenCalledWith({ storage, publish }, 42, 'new.webp', 'old.webp');
    });
    it('discards an orphan if the page disappears during upload', async () => {
        storage.getPage.mockResolvedValueOnce({}).mockResolvedValueOnce(null);
        await expect(submit()).rejects.toMatchObject({ statusCode: 404 });
        expect(publish.deleteFile).toHaveBeenCalledWith('new.webp');
        expect(prune).not.toHaveBeenCalled();
    });
    it('rejects a missing page before writing a file', async () => {
        storage.getPage.mockResolvedValue(null);
        await expect(submit()).rejects.toMatchObject({ statusCode: 404 });
        expect(publish.uploadFile).not.toHaveBeenCalled();
    });
    it('does not upload after an access refusal', async () => {
        access.mockRejectedValue({ statusCode: 403 });
        await expect(submit()).rejects.toMatchObject({ statusCode: 403 });
        expect(publish.uploadFile).not.toHaveBeenCalled();
    });
    it('rejects missing identifiers and empty forms', async () => {
        parts.pop();
        await expect(submit()).rejects.toMatchObject({ statusCode: 400 });
        parts.length = 0;
        await expect(submit()).rejects.toMatchObject({ statusCode: 400 });
        expect(storage.getPage).not.toHaveBeenCalled();
    });
});
