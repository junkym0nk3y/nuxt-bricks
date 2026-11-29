/**
 * The server guards of the access of a page: a write of a closed page refused to the
 * editor nobody let in, a deletion refused to an editor who is not the author, and a
 * change of the access refused to whoever does not own it.
 */

// #region Imports
// Vitest
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Types
import type { H3Event } from 'h3';
import type { TBricksUserRole } from '../../src/runtime/modules/common/types/auth';
import type { IPageAccess } from '../../src/runtime/modules/common/types/pageAccess';
import type { IThrownHttpError } from '../helpers/types';

// Utils
import { createFakeH3Event } from '../helpers/h3Events';
// #endregion

// #region Mocks
const { storageMock, publishMock } = vi.hoisted(() => ({
    storageMock: {
        getPageAccess: vi.fn(),
        updatePage: vi.fn(),
        getPage: vi.fn(),
        deletePage: vi.fn(),
    },
    publishMock: {
        buildFileKey: vi.fn((_kind: string, name: string) => `bricks-thumbnails/${name}`),
        listFiles: vi.fn(),
        deleteFile: vi.fn(),
        isOwnedUrl: vi.fn(() => true),
    },
}));

vi.mock('nitropack/runtime', () => ({
    useRuntimeConfig: () => ({ public: {} }),
}));

vi.mock('../../src/runtime/modules/persistence/server/registry', () => ({
    useBricksStorageAdapter: () => storageMock,
    useBricksPublishAdapter: () => publishMock,
}));

const { updatePageFromEvent } =
    await import('../../src/runtime/modules/persistence/server/utils/pageUpdate');
const { assertCanDeletePage, assertCanEditPage, assertMayChangePageAccess } =
    await import('../../src/runtime/modules/persistence/server/utils/pageAccessGuard');
const { default: deletePageHandler } =
    await import('../../src/runtime/server/api/bricks/[id].delete');
const { BRICKS_API_ERROR_CODES } =
    await import('../../src/runtime/modules/common/constants/apiErrors');
// #endregion

/** The author of the page */
const AUTHOR = { id: 1, username: 'oleg', displayName: null, role: 'editor' as const };

/**
 * The access of page 5.
 *
 * @param accessRestricted - Whether it is closed.
 * @returns The access with the author and an empty list.
 */
function makeAccess(accessRestricted: boolean): IPageAccess {
    return { author: AUTHOR, accessRestricted, editors: [] };
}

/**
 * A write of page 5 from an account.
 *
 * @param userId - The account.
 * @param role - Its role.
 * @returns The event.
 */
function makeEvent(userId: number, role: TBricksUserRole): H3Event {
    return createFakeH3Event({
        path: '/api/bricks/5',
        method: 'PUT',
        context: {
            params: { id: '5' },
            bricksUser: { id: userId, username: 'someone', isActive: true, role },
        },
    });
}

/**
 * Runs a call and returns the error it threw.
 *
 * @param run - The call.
 * @returns The thrown error.
 */
async function catchError(run: () => unknown): Promise<IThrownHttpError> {
    try {
        await run();
    } catch (error: unknown) {
        return error as IThrownHttpError;
    }

    throw new Error('Expected a refusal');
}

beforeEach(() => {
    for (const mock of Object.values(storageMock)) {
        mock.mockReset();
    }

    publishMock.listFiles.mockReset();
    publishMock.deleteFile.mockReset();
});

describe('a write of a closed page', () => {
    it('refuses an editor nobody let in before anything is written', async () => {
        storageMock.getPageAccess.mockResolvedValue(makeAccess(true));

        const error = await catchError(() => updatePageFromEvent(makeEvent(9, 'editor')));

        expect(error.statusCode).toBe(403);
        expect(error.data?.code).toBe(BRICKS_API_ERROR_CODES.pageAccessDenied);
        expect(storageMock.updatePage).not.toHaveBeenCalled();
    });

    it('lets the same editor write the page once it is open', async () => {
        storageMock.getPageAccess.mockResolvedValue(makeAccess(false));

        await expect(
            assertCanEditPage(makeEvent(9, 'editor'), storageMock as never, 5)
        ).resolves.toBeUndefined();
    });
});

describe('a deletion of a page', () => {
    it('is refused to an editor who is not the author, even a listed one of an open page', async () => {
        storageMock.getPageAccess.mockResolvedValue({
            ...makeAccess(false),
            editors: [{ ...AUTHOR, id: 9 }],
        });

        const error = await catchError(() => deletePageHandler(makeEvent(9, 'editor')));

        expect(error.statusCode).toBe(403);
        expect(error.data?.code).toBe(BRICKS_API_ERROR_CODES.pageAccessDenied);
        expect(storageMock.deletePage).not.toHaveBeenCalled();
    });

    it('lets the author and an admin through, and leaves a page with no author to an admin', async () => {
        storageMock.getPageAccess.mockResolvedValue(makeAccess(true));

        await expect(
            assertCanDeletePage(makeEvent(AUTHOR.id, 'editor'), storageMock as never, 5)
        ).resolves.toBeUndefined();
        await expect(
            assertCanDeletePage(makeEvent(9, 'admin'), storageMock as never, 5)
        ).resolves.toBeUndefined();

        storageMock.getPageAccess.mockResolvedValue({ ...makeAccess(false), author: null });

        await expect(
            assertCanDeletePage(makeEvent(9, 'admin'), storageMock as never, 5)
        ).resolves.toBeUndefined();
        expect(
            (
                await catchError(() =>
                    assertCanDeletePage(makeEvent(9, 'editor'), storageMock as never, 5)
                )
            ).statusCode
        ).toBe(403);
    });
    it('deletes the frames under the page prefixes and never the object its row names', async () => {
        // The row field is writable through PATCH: an author could point it at an avatar
        // and delete it along with their own page
        const avatarUrl = 'https://cdn.example.com/bricks-avatars/user-4.webp';
        const frameUrl = 'https://cdn.example.com/bricks-thumbnails/page-5-a.webp';

        storageMock.getPageAccess.mockResolvedValue(makeAccess(false));
        storageMock.getPage.mockResolvedValue({ id: 5, thumbnailUrl: avatarUrl });
        storageMock.deletePage.mockResolvedValue(true);
        publishMock.listFiles.mockImplementation(async (prefix: string) =>
            prefix === 'bricks-thumbnails/page-5-' ? [{ url: frameUrl }] : []
        );

        await deletePageHandler(makeEvent(AUTHOR.id, 'editor'));

        expect(storageMock.deletePage).toHaveBeenCalledWith(5);
        expect(publishMock.deleteFile).toHaveBeenCalledWith(frameUrl);
        expect(publishMock.deleteFile).not.toHaveBeenCalledWith(avatarUrl);
    });
});

describe('a change of the access', () => {
    it('is refused to a listed editor and naming the author to the author', async () => {
        const listed = { userId: 9, role: 'editor' as const };
        const access = { ...makeAccess(true), editors: [{ ...AUTHOR, id: 9 }] };

        const listError = await catchError(() =>
            assertMayChangePageAccess(listed, access, { addEditorIds: [4] })
        );
        const authorError = await catchError(() =>
            assertMayChangePageAccess({ userId: AUTHOR.id, role: 'editor' }, access, {
                authorId: 4,
            })
        );

        expect(listError.data?.code).toBe(BRICKS_API_ERROR_CODES.pageAccessDenied);
        expect(authorError.data?.code).toBe(BRICKS_API_ERROR_CODES.pageAccessDenied);
        expect(() =>
            assertMayChangePageAccess({ userId: AUTHOR.id, role: 'editor' }, access, {
                accessRestricted: false,
            })
        ).not.toThrow();
    });
});
