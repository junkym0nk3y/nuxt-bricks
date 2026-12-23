// #region Imports
import { it, expect, vi } from 'vitest';
import sharp from 'sharp';
import {
    getFileExtension,
    toBuffer,
    isVideoFile,
    isImageFile,
    resolveImageMime,
    resolveVideoMime,
    isAnimatedImage,
    readImageDimensions,
    readOrientedImageDimensions,
} from '../../src/runtime/modules/persistence/server/utils/imageProcessing';
// #endregion

it('distinguishes missing filenames from known file types and preserves a supplied MIME fallback', () => {
    expect(getFileExtension()).toBe('');
    expect(getFileExtension('.hidden')).toBe('');
    expect(getFileExtension('BANNER.JPG')).toBe('jpg');
    const pixels = toBuffer('pixels');
    expect(toBuffer(pixels)).toBe(pixels);
    expect(pixels.toString()).toBe('pixels');
    expect(isImageFile(undefined, '')).toBe(false);
    expect(isVideoFile(undefined, '')).toBe(false);
    expect(isImageFile('image/jpeg', '')).toBe(true);
    expect(isVideoFile('video/mp4', '')).toBe(true);
    expect(resolveImageMime('x', 'image/custom')).toBe('image/custom');
    expect(resolveImageMime('x')).toBe('image/png');
    expect(resolveVideoMime('x', 'video/custom')).toBe('video/custom');
    expect(resolveVideoMime('x')).toBe('video/mp4');
});
it('rotates display dimensions according to EXIF without changing the encoded size', async () => {
    const image = await sharp({
        create: { width: 40, height: 30, channels: 3, background: '#345678' },
    })
        .withMetadata({ orientation: 6 })
        .jpeg()
        .toBuffer();
    expect(await readImageDimensions(image)).toEqual({ width: 40, height: 30 });
    expect(await readOrientedImageDimensions(image)).toEqual({ width: 30, height: 40 });
    expect(await isAnimatedImage(image)).toBe(false);
});
it('does not infer dimensions or animation from corrupt bytes', async () => {
    const buffer = Buffer.from('bad');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
        expect(await isAnimatedImage(buffer)).toBe(false);
        expect(await readOrientedImageDimensions(buffer)).toBeNull();
        expect(await readImageDimensions(buffer)).toEqual({ width: null, height: null });
    } finally {
        warn.mockRestore();
    }
});
