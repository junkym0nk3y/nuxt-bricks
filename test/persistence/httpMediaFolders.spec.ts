// #region Imports
import { describe, expect, it, vi } from 'vitest';
import { createHttpMediaMethods } from '../../src/runtime/modules/persistence/server/http/httpMediaMethods';
import { BricksBackendRequestError } from '../../src/runtime/modules/persistence/server/http/httpClient';
// #endregion

/** Supplies an isolated transport for each folder or trash workflow. */
function setup() {
    const request = vi.fn();
    return {
        request,
        media: createHttpMediaMethods({ request, probeHealth: () => Promise.resolve() }),
    };
}
const folder = { label: 'Shots', slug: 'shots', description: '' };
const deletion = { files: 'trash' as const, deletedByName: 'Editor' };
const missing = new BricksBackendRequestError(404, null, 'Missing');
const conflict = new BricksBackendRequestError(409, null, 'Conflict');

describe('External media folders', () => {
    it('renames and deletes by encoded slug, preserving the actor and file disposition', async () => {
        const { request, media } = setup();
        request
            .mockResolvedValueOnce(folder)
            .mockResolvedValueOnce(folder)
            .mockResolvedValueOnce({ trashedCount: '3' });
        expect(await media.createMediaCategory(folder)).toMatchObject(folder);
        expect(await media.updateMediaCategory('a/b', { label: 'Shots' })).toMatchObject(folder);
        expect(request).toHaveBeenCalledWith('PATCH', 'media/categories/a%2Fb', { label: 'Shots' });
        expect(await media.deleteMediaCategory('a/b', deletion)).toEqual({
            clearedCount: 0,
            trashedCount: 3,
        });
        expect(request).toHaveBeenCalledWith('DELETE', 'media/categories/a%2Fb?files=trash', {
            deletedByName: 'Editor',
        });
    });
    it('resolves a conflict only when the same slug can be read back', async () => {
        const { request, media } = setup();
        request
            .mockRejectedValueOnce(conflict)
            .mockResolvedValueOnce({ items: [folder] })
            .mockRejectedValueOnce(conflict)
            .mockResolvedValueOnce({ items: [] });
        expect(await media.createMediaCategory(folder)).toMatchObject(folder);
        await expect(media.createMediaCategory(folder)).rejects.toBe(conflict);
    });
    it('distinguishes missing objects from an unavailable service', async () => {
        const { request, media } = setup();
        request.mockRejectedValue(missing);
        expect(await media.updateMediaCategory('gone', {})).toBeNull();
        expect(await media.deleteMediaCategory('gone', deletion)).toBeNull();
        expect(await media.updateMedia(5, { category: null })).toBeNull();
        expect(await media.trashMedia(5, null)).toBe(false);
        expect(await media.restoreMedia(5)).toBeNull();
        const error = new Error('offline');
        request.mockRejectedValue(error);
        await expect(media.createMediaCategory(folder)).rejects.toBe(error);
        await expect(media.updateMediaCategory('shots', {})).rejects.toBe(error);
        await expect(media.deleteMediaCategory('shots', deletion)).rejects.toBe(error);
        await expect(media.updateMedia(5, { category: 'shots' })).rejects.toBe(error);
        await expect(media.trashMedia(5, null)).rejects.toBe(error);
        await expect(media.restoreMedia(5)).rejects.toBe(error);
    });
    it('moves, restores and purges only known files', async () => {
        const { request, media } = setup();
        const item = { id: 5, url: '/photo.png' };
        request
            .mockResolvedValueOnce({ items: [item] })
            .mockResolvedValueOnce({ items: [folder] })
            .mockResolvedValueOnce(item)
            .mockResolvedValueOnce({})
            .mockResolvedValueOnce(item)
            .mockResolvedValue({ items: [item] });
        expect(await media.listMedia()).toEqual([item]);
        expect(await media.listMediaCategories()).toEqual([folder]);
        expect(await media.updateMedia(5, { category: 'shots' })).toEqual(item);
        expect(await media.trashMedia(5, 'Editor')).toBe(true);
        expect(await media.restoreMedia(5)).toEqual(item);
        expect(await media.listTrashedMedia()).toEqual([item]);
        const remove = vi.fn().mockResolvedValue(undefined);
        expect(await media.purgeTrashedMedia(6, remove)).toBe(false);
        expect(remove).not.toHaveBeenCalled();
        expect(await media.purgeTrashedMedia(5, remove)).toBe(true);
        expect(remove).toHaveBeenCalledWith(item);
        expect(request).toHaveBeenLastCalledWith('DELETE', 'media/trash/5');
    });
});
