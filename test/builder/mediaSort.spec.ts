/**
 * The order of the files and the folder cards in a view of the media library.
 */

// #region Imports
// Vitest
import { describe, expect, it } from 'vitest';

// Types
import type { IMediaItem } from '../../src/runtime/modules/common/types/media';
import type { IMediaFolderEntry } from '../../src/runtime/modules/builder/media/types/media';

// Utils
import {
    sortMediaFolders,
    sortMediaItems,
} from '../../src/runtime/modules/builder/media/utils/mediaSort';
// #endregion

// #region Helpers
/** The fields of a folder card that a search sets and the order ignores. */
const FOLDER_SEARCH: Pick<IMediaFolderEntry, 'description' | 'matchCount' | 'searchState'> = {
    description: '',
    matchCount: 0,
    searchState: 'none',
};

/**
 * A media file with the given fields.
 *
 * @param overrides - The fields differing from the base ones.
 * @returns The media record.
 */
function makeItem(overrides: Partial<IMediaItem> = {}): IMediaItem {
    return {
        id: 1,
        url: 'https://cdn.example.com/a.webp',
        filename: 'a.webp',
        alt: '',
        size: 100,
        uploadedAt: '2026-01-01T00:00:00.000Z',
        mimeType: 'image/webp',
        category: null,
        svgContent: null,
        width: null,
        height: null,
        previewUrl: null,
        mockUrl: null,
        ...overrides,
    };
}

/**
 * The ids of the files in the order given.
 *
 * @param items - The files.
 * @returns Their ids.
 */
function ids(items: IMediaItem[]): number[] {
    return items.map((item) => item.id);
}
// #endregion

describe('the order of the media files', () => {
    it('newest first puts the latest upload on top, the id settling a shared second', () => {
        const items = [
            makeItem({ id: 1, uploadedAt: '2026-01-01T00:00:00.000Z' }),
            makeItem({ id: 2, uploadedAt: '2026-03-01T00:00:00.000Z' }),
            makeItem({ id: 3, uploadedAt: '2026-03-01T00:00:00.000Z' }),
        ];

        expect(ids(sortMediaItems(items, 'recent'))).toEqual([3, 2, 1]);
        // The input stays as the store holds it
        expect(ids(items)).toEqual([1, 2, 3]);
    });

    it('a file with no date goes last whatever order the answer brought', () => {
        const items = [
            makeItem({ id: 1, uploadedAt: '2026-03-01T00:00:00.000Z' }),
            makeItem({ id: 2, uploadedAt: '' }),
            makeItem({ id: 3, uploadedAt: '2026-01-01T00:00:00.000Z' }),
            makeItem({ id: 4, uploadedAt: '2026-02-01T00:00:00.000Z' }),
        ];

        expect(ids(sortMediaItems(items, 'recent'))).toEqual([1, 4, 3, 2]);
    });

    it('by name reads numbers as numbers and ignores the case', () => {
        const items = [
            makeItem({ id: 1, filename: 'shot-10.png' }),
            makeItem({ id: 2, filename: 'Shot-2.png' }),
            makeItem({ id: 3, filename: 'banner.png' }),
        ];

        expect(ids(sortMediaItems(items, 'name'))).toEqual([3, 2, 1]);
    });

    it('by type groups the kinds, then the formats, then the names', () => {
        const items = [
            makeItem({ id: 1, filename: 'a.pdf', mimeType: 'application/pdf' }),
            makeItem({ id: 2, filename: 'b.png', mimeType: 'image/png' }),
            makeItem({ id: 3, filename: 'c.mp4', mimeType: 'video/mp4' }),
            makeItem({ id: 4, filename: 'a.png', mimeType: 'image/png' }),
            makeItem({ id: 5, filename: 'z.jpg', mimeType: 'image/jpeg' }),
        ];

        expect(ids(sortMediaItems(items, 'type'))).toEqual([5, 4, 2, 3, 1]);
    });

    it('only the order by name reorders the folder cards', () => {
        const folders = [
            { ...FOLDER_SEARCH, slug: 'promo', label: 'Promo', count: 1 },
            { ...FOLDER_SEARCH, slug: 'icons', label: 'Icons', count: 2 },
        ];

        expect(sortMediaFolders(folders, 'name').map((folder) => folder.slug)).toEqual([
            'icons',
            'promo',
        ]);
        expect(sortMediaFolders(folders, 'recent')).toBe(folders);
    });
});
