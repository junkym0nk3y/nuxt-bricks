// #region Imports
// Types
import type { IMediaItem, IMediaTrashItem } from '../../src/runtime/modules/common/types/media';
import type {
    ICreateMediaPayload,
    IUploadFileParams,
} from '../../src/runtime/modules/persistence/types/adapters';
import type {
    IMediaOrchestrationDeps,
    IRegisterUploadedMediaParams,
    IUploadMediaFilesParams,
} from '../../src/runtime/modules/persistence/types/mediaOrchestration';

// Vitest
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Utils
import {
    discardUnregisteredMediaFile,
    emptyMediaTrash,
    purgeTrashedMediaWithFiles,
    registerUploadedMedia,
    uploadMediaFiles,
} from '../../src/runtime/modules/persistence/server/utils/mediaOrchestration';
import {
    BricksStatementTimeoutError,
    BricksStorageWriteRejectedError,
    BricksUnknownMediaCategoryError,
} from '../../src/runtime/modules/persistence/server/utils/storageErrors';
// #endregion

// #region Fakes
/** Медиа-запись для фейкового storage. */
function makeMediaItem(overrides: Partial<IMediaItem> = {}): IMediaItem {
    return {
        id: 7,
        url: 'https://storage.example.com/my-bucket/bricks-media/a.webp',
        filename: 'a.webp',
        alt: '',
        size: 1024,
        uploadedAt: '2026-07-10T00:00:00.000Z',
        mimeType: 'image/webp',
        category: 'other',
        svgContent: null,
        width: null,
        height: null,
        previewUrl: null,
        mockUrl: null,
        ...overrides,
    };
}

/**
 * Builds a media record lying in the trash.
 *
 * @param overrides - Fields to override.
 */
function makeTrashItem(overrides: Partial<IMediaItem> = {}): IMediaTrashItem {
    return {
        ...makeMediaItem(overrides),
        deletedAt: '2026-11-28T00:00:00.000Z',
        deletedByName: null,
        trashedCategoryLabel: null,
    };
}

/**
 * Журналируемые фейки адаптеров: каждый вызов пишется в calls.
 *
 * `createMediaErrors` — очередь отказов по попыткам: первый элемент достаётся
 * первому вызову, второй — повтору. Пустое место в очереди означает успех.
 */
function makeDeps(overrides: {
    trashed?: IMediaTrashItem[];
    createMediaError?: Error;
    createMediaErrors?: (Error | null)[];
    deleteFileError?: Error;
    /** Only these URLs fail to delete; absent — the rule of `deleteFileError` */
    failingUrls?: string[];
    isOwned?: boolean;
}): { deps: IMediaOrchestrationDeps; calls: string[] } {
    const calls: string[] = [];
    const createErrors = overrides.createMediaErrors ?? [];
    let createAttempt = 0;

    const deps: IMediaOrchestrationDeps = {
        storage: {
            async createMedia(payload: ICreateMediaPayload): Promise<IMediaItem> {
                calls.push(`createMedia:${payload.url}`);
                const queuedError = createErrors[createAttempt];
                createAttempt += 1;

                if (queuedError) {
                    throw queuedError;
                }

                if (overrides.createMediaError) {
                    throw overrides.createMediaError;
                }
                return makeMediaItem({ url: payload.url, filename: payload.filename });
            },
            async listTrashedMedia(): Promise<IMediaTrashItem[]> {
                return overrides.trashed ?? [];
            },
            // The adapter's half: finds the record, has the files removed, deletes the row
            async purgeTrashedMedia(id, removeFiles): Promise<boolean> {
                calls.push(`purgeTrashedMedia:${id}`);
                const item = (overrides.trashed ?? []).find((candidate) => candidate.id === id);

                if (!item) {
                    return false;
                }

                await removeFiles(item);
                calls.push(`deleteRow:${id}`);

                return true;
            },
        },
        publish: {
            buildFileKey(kind, filename): string {
                calls.push(`buildFileKey:${kind}:${filename}`);
                return `${kind === 'media' ? 'bricks-media/' : 'bricks-thumbnails/'}${filename}`;
            },
            async uploadFile(params: IUploadFileParams) {
                calls.push(`uploadFile:${params.key}`);
                return {
                    url: `https://storage.example.com/my-bucket/${params.key}`,
                    key: params.key,
                    size: params.buffer.length,
                };
            },
            async deleteFile(url: string): Promise<void> {
                calls.push(`deleteFile:${url}`);
                if (overrides.failingUrls?.includes(url)) {
                    throw new Error('s3 down');
                }
                if (overrides.deleteFileError) {
                    throw overrides.deleteFileError;
                }
            },
            isOwnedUrl(url: string): boolean {
                calls.push(`isOwnedUrl:${url}`);
                return overrides.isOwned ?? true;
            },
        },
    };

    return { deps, calls };
}

/**
 * Два шага загрузки в том порядке, в каком их делает ручка: сначала файлы, потом
 * запись. Компенсация и повтор живут во втором шаге, поэтому кейсы про судьбу
 * файлов проверяют именно эту связку.
 */
async function uploadAndRegister(
    deps: IMediaOrchestrationDeps,
    params: IUploadMediaFilesParams & Omit<IRegisterUploadedMediaParams, 'uploaded'>
): Promise<IMediaItem> {
    const files = await uploadMediaFiles(deps, params);

    return registerUploadedMedia(deps, {
        ...params,
        uploaded: files.uploaded,
        previewUrl: files.previewUrl,
        mockUrl: files.mockUrl,
    });
}

/** Загрузка изображения с одним уменьшенным вариантом. */
function makeUploadParams(): IUploadMediaFilesParams &
    Omit<IRegisterUploadedMediaParams, 'uploaded'> {
    return {
        buffer: Buffer.from('binary'),
        mimeType: 'image/webp',
        storedFilename: 'uuid.webp',
        displayFilename: 'photo.webp',
        category: 'image',
        variants: {
            preview: {
                buffer: Buffer.from('preview'),
                mimeType: 'image/webp',
                storedFilename: 'uuid-preview.webp',
            },
        },
    };
}
// #endregion

beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('uploadMediaFiles + registerUploadedMedia: файл и запись двумя шагами', () => {
    it('строит managed-ключ, грузит файл и регистрирует запись', async () => {
        const { deps, calls } = makeDeps({});

        const item = await uploadAndRegister(deps, {
            buffer: Buffer.from('binary'),
            mimeType: 'image/webp',
            storedFilename: 'uuid.webp',
            displayFilename: 'photo.webp',
            category: 'image',
        });

        expect(calls).toEqual([
            'buildFileKey:media:uuid.webp',
            'uploadFile:bricks-media/uuid.webp',
            'createMedia:https://storage.example.com/my-bucket/bricks-media/uuid.webp',
        ]);
        expect(item.url).toBe('https://storage.example.com/my-bucket/bricks-media/uuid.webp');
        expect(item.filename).toBe('photo.webp');
    });

    it('компенсирует по базовому маркеру, а не по конкретному классу отказа', async () => {
        // Оркестрация обязана понимать сам факт «запись отвергнута», иначе
        // адаптер не сможет сообщить его ничем, кроме известных ей классов
        const rejected = new BricksStorageWriteRejectedError('schema is missing');
        const { deps, calls } = makeDeps({ createMediaError: rejected });

        await expect(uploadAndRegister(deps, makeUploadParams())).rejects.toBe(rejected);

        expect(calls).toContain(
            'deleteFile:https://storage.example.com/my-bucket/bricks-media/uuid.webp'
        );
        expect(calls.filter((call) => call.startsWith('createMedia'))).toHaveLength(1);
    });

    it('остановка запроса лимитом времени не компенсирует сама по себе', async () => {
        // Отменён мог быть любой statement, в том числе чтение уже
        // существующей строки: гарантию даёт адаптер, обернув отказ вставки
        const { deps, calls } = makeDeps({
            createMediaErrors: [
                new BricksStatementTimeoutError(),
                new BricksStatementTimeoutError(),
            ],
        });

        await expect(uploadAndRegister(deps, makeUploadParams())).rejects.toBeInstanceOf(
            BricksStatementTimeoutError
        );

        expect(calls.filter((call) => call.startsWith('deleteFile'))).toEqual([]);
    });

    it('компенсирует файл и варианты, когда хранилище гарантировало отказ записи', async () => {
        const rejected = new BricksUnknownMediaCategoryError('gone');
        const { deps, calls } = makeDeps({ createMediaError: rejected });

        await expect(uploadAndRegister(deps, makeUploadParams())).rejects.toBe(rejected);

        expect(calls).toContain(
            'deleteFile:https://storage.example.com/my-bucket/bricks-media/uuid.webp'
        );
        expect(calls).toContain(
            'deleteFile:https://storage.example.com/my-bucket/bricks-media/uuid-preview.webp'
        );
        // Повтора при гарантированном отказе быть не должно: он заведомо
        // упрётся в тот же отказ и лишь задержит ответ
        expect(calls.filter((call) => call.startsWith('createMedia'))).toHaveLength(1);
    });

    it('ошибка компенсации не затеняет исходный отказ записи', async () => {
        const { deps } = makeDeps({
            createMediaError: new BricksUnknownMediaCategoryError('gone'),
            deleteFileError: new Error('s3 down'),
        });

        await expect(uploadAndRegister(deps, makeUploadParams())).rejects.toThrow(
            'Unknown media category: gone'
        );
    });

    it('неизвестный исход: повтор регистрации возвращает запись, файлы остаются', async () => {
        // Ответ мог не доехать уже после коммита — повтор идемпотентен по url и
        // возвращает как уже созданную запись, так и создаёт недостающую
        const { deps, calls } = makeDeps({
            createMediaErrors: [new Error('connection terminated')],
        });

        const item = await uploadAndRegister(deps, makeUploadParams());

        expect(item.url).toBe('https://storage.example.com/my-bucket/bricks-media/uuid.webp');
        expect(calls.filter((call) => call.startsWith('createMedia'))).toHaveLength(2);
        expect(calls.filter((call) => call.startsWith('deleteFile'))).toEqual([]);
    });

    it('неизвестный исход и неудачный повтор: файлы сохраняются, наружу идёт первая ошибка', async () => {
        const first = new Error('connection terminated');
        const { deps, calls } = makeDeps({
            createMediaErrors: [first, new Error('connection terminated again')],
        });

        await expect(uploadAndRegister(deps, makeUploadParams())).rejects.toBe(first);

        // Удаление здесь снесло бы файлы из-под записи, которую backend мог
        // успеть закоммитить: битая плитка в галерее хуже объекта-сироты
        expect(calls.filter((call) => call.startsWith('deleteFile'))).toEqual([]);
    });

    it('определённый отказ ПОВТОРА не разрешает компенсацию: судьбу первой попытки он не доказывает', async () => {
        const { deps, calls } = makeDeps({
            createMediaErrors: [
                new Error('connection terminated'),
                new BricksUnknownMediaCategoryError('gone'),
            ],
        });

        await expect(uploadAndRegister(deps, makeUploadParams())).rejects.toThrow(
            'connection terminated'
        );

        expect(calls.filter((call) => call.startsWith('deleteFile'))).toEqual([]);
    });
});

describe('purgeTrashedMediaWithFiles: файл раньше записи', () => {
    it('возвращает false, если записи нет в корзине, файлы не трогает', async () => {
        const { deps, calls } = makeDeps({ trashed: [] });

        expect(await purgeTrashedMediaWithFiles(deps, 7)).toBe(false);
        expect(calls).toEqual(['purgeTrashedMedia:7']);
    });

    it('удаляет файл, затем запись', async () => {
        const media = makeTrashItem();
        const { deps, calls } = makeDeps({ trashed: [media] });

        expect(await purgeTrashedMediaWithFiles(deps, 7)).toBe(true);
        expect(calls).toEqual([
            'purgeTrashedMedia:7',
            `isOwnedUrl:${media.url}`,
            `deleteFile:${media.url}`,
            'deleteRow:7',
        ]);
    });

    it('при отказе хранилища по файлу бросает 502 и оставляет запись целой, с вариантами', async () => {
        const media = makeTrashItem({
            previewUrl: 'https://storage.example.com/my-bucket/bricks-media/uuid-preview.webp',
        });
        const { deps, calls } = makeDeps({ trashed: [media], failingUrls: [media.url] });

        await expect(purgeTrashedMediaWithFiles(deps, 7)).rejects.toMatchObject({
            statusCode: 502,
        });
        expect(calls).not.toContain('deleteRow:7');
        // A restore after the refusal must find the thumbnail where the record points
        expect(calls).not.toContain(`deleteFile:${media.previewUrl}`);
    });

    it('URL вне managed-хранилища: удаляет только запись, файл не трогает', async () => {
        const media = makeTrashItem({ url: 'https://cdn.example.com/external.png' });
        const { deps, calls } = makeDeps({ trashed: [media], isOwned: false });

        expect(await purgeTrashedMediaWithFiles(deps, 7)).toBe(true);
        expect(calls).not.toContain(`deleteFile:${media.url}`);
        expect(calls).toContain('deleteRow:7');
    });
});

describe('emptyMediaTrash: очистка корзины', () => {
    it('отказ хранилища по одному файлу не останавливает остальные и попадает в счёт', async () => {
        const stuck = makeTrashItem({ id: 7, url: 'https://storage.example.com/b/stuck.webp' });
        const fine = makeTrashItem({ id: 8, url: 'https://storage.example.com/b/fine.webp' });
        const { deps, calls } = makeDeps({ trashed: [stuck, fine], failingUrls: [stuck.url] });

        await expect(emptyMediaTrash(deps)).resolves.toEqual({ purgedCount: 1, failedCount: 1 });
        expect(calls).not.toContain('deleteRow:7');
        expect(calls).toContain('deleteRow:8');
    });
});

describe('discardUnregisteredMediaFile: файл, для которого записи уже не будет', () => {
    it('удаляет свой файл и молчит про чужой', async () => {
        const { deps, calls } = makeDeps({});

        await discardUnregisteredMediaFile(
            deps.publish,
            'https://storage.example.com/my-bucket/bricks-media/uuid.mp4'
        );

        expect(calls).toContain(
            'deleteFile:https://storage.example.com/my-bucket/bricks-media/uuid.mp4'
        );

        const foreign = makeDeps({ isOwned: false });

        await discardUnregisteredMediaFile(foreign.deps.publish, 'https://cdn.example.com/a.mp4');

        expect(foreign.calls.filter((call) => call.startsWith('deleteFile'))).toEqual([]);
    });

    it('отказ удаления не выбрасывается: наружу пойдёт причина, из-за которой файл лишний', async () => {
        const { deps } = makeDeps({ deleteFileError: new Error('s3 down') });

        await expect(
            discardUnregisteredMediaFile(
                deps.publish,
                'https://storage.example.com/my-bucket/bricks-media/uuid.mp4'
            )
        ).resolves.toBeUndefined();
    });
});
