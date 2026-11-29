/**
 * Стор категорий медиатеки: одновременные чтения и снимок ряда чипов.
 *
 * Раздел «Медиатека» на дашборде монтируется на каждое переключение рейла,
 * поэтому быстрый уход-возврат заводил два GET подряд. Это не просто лишний
 * запрос: второй обесценивает ответ первого номером запроса, и если сам он потом
 * откажет, ряд чипов останется пустым при успешном первом ответе.
 */

// #region Imports
// Vitest
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Pinia
import { createPinia, setActivePinia } from 'pinia';
// #endregion

// #region Mocks
const { apiFetcherMock } = vi.hoisted(() => ({ apiFetcherMock: vi.fn() }));

vi.mock('../../src/runtime/modules/common/composables/useApiClient', () => ({
    useApiClient: () => ({ apiFetcher: apiFetcherMock }),
}));
// #endregion

import { useMediaCategoriesStore } from '../../src/runtime/modules/builder/media/stores/mediaCategories';

// #region Helpers
/** Ответ ручки списка категорий. */
const CATEGORIES_RESPONSE = {
    success: true,
    items: [{ id: 1, slug: 'promo', label: 'Промо', sort_order: 1 }],
};

/**
 * Откладывает ответ ручки до ручного разрешения — так ловится состояние
 * «запрос ещё летит».
 *
 * @returns Промис ответа и его разрешатель.
 */
function createDeferredResponse(): { promise: Promise<unknown>; resolve: () => void } {
    let release: (() => void) | null = null;
    const promise = new Promise<unknown>((resolvePromise) => {
        release = () => resolvePromise(CATEGORIES_RESPONSE);
    });

    if (!release) {
        throw new Error('Разрешатель ответа не собрался');
    }

    return { promise, resolve: release };
}
// #endregion

describe('стор категорий: одновременные чтения', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        apiFetcherMock.mockReset();
    });

    it('второе чтение ждёт летящее, а не заводит свой запрос', async () => {
        const store = useMediaCategoriesStore();
        const deferred = createDeferredResponse();

        apiFetcherMock.mockImplementationOnce(() => deferred.promise);

        // The Pinia devtools of a dev build give every action call a proxy of its own
        const first = store.loadCategories.call(new Proxy(store, {}));
        const second = store.loadCategories.call(new Proxy(store, {}));

        deferred.resolve();
        await Promise.all([first, second]);

        expect(apiFetcherMock).toHaveBeenCalledTimes(1);
        expect(store.categories).toHaveLength(1);
        expect(store.hasLoadedCategoriesSnapshot).toBe(true);
    });

    it('прочитанный ряд повторно не запрашивается вызывающими со снимком', async () => {
        const store = useMediaCategoriesStore();

        apiFetcherMock.mockResolvedValueOnce(CATEGORIES_RESPONSE);
        await store.loadCategories();

        expect(store.hasLoadedCategoriesSnapshot).toBe(true);

        apiFetcherMock.mockResolvedValueOnce(CATEGORIES_RESPONSE);
        await store.loadCategories();

        // Сам стор чтение не гасит: гард по снимку живёт у вызывающего, и
        // повторный вызов обязан сходить на сервер
        expect(apiFetcherMock).toHaveBeenCalledTimes(2);
    });

    // Локальная вставка или удаление чипа обесценивает летящий ответ: следующий
    // вызов обязан завести свой запрос, иначе он дождался бы ответа, который
    // уже некуда применить
    it('после обесценивания следующее чтение идёт своим запросом', async () => {
        const store = useMediaCategoriesStore();
        const deferred = createDeferredResponse();

        apiFetcherMock.mockImplementationOnce(() => deferred.promise);

        const stale = store.loadCategories();

        store.invalidatePendingCategoriesLoad();

        apiFetcherMock.mockResolvedValueOnce(CATEGORIES_RESPONSE);
        const fresh = store.loadCategories();

        deferred.resolve();
        await Promise.all([stale, fresh]);

        expect(apiFetcherMock).toHaveBeenCalledTimes(2);
        expect(store.categories).toHaveLength(1);
    });

    // A write invalidates the read in flight, and its news goes along with it: with a
    // snapshot at hand a folder deleted in another tab stayed open
    it('создание папки, вытеснившее летящее чтение, перечитывает список и со снимком', async () => {
        const store = useMediaCategoriesStore();

        apiFetcherMock.mockResolvedValueOnce(CATEGORIES_RESPONSE);
        await store.loadCategories();

        const deferred = createDeferredResponse();

        apiFetcherMock.mockImplementationOnce(() => deferred.promise);
        const displaced = store.loadCategories();

        apiFetcherMock.mockResolvedValueOnce({ id: 2, slug: 'news', label: 'News', sort_order: 2 });
        apiFetcherMock.mockResolvedValueOnce({ success: true, items: [] });
        await store.createCategory('News');

        deferred.resolve();
        await displaced;

        await vi.waitFor(() => expect(apiFetcherMock).toHaveBeenCalledTimes(4));
        await vi.waitFor(() => expect(store.categories).toEqual([]));
    });

    // Перечитывание после обрыва записи обязано идти СВОИМ запросом: летящий GET
    // мог стартовать до неё и об исходе записи ничего не знает, а коалесинг
    // подсунул бы его ответ как достоверный снимок
    it('перечитывание после таймаута записи не присоединяется к летящему чтению', async () => {
        const store = useMediaCategoriesStore();
        const deferred = createDeferredResponse();

        apiFetcherMock.mockImplementationOnce(() => deferred.promise);

        const stale = store.loadCategories();

        apiFetcherMock.mockResolvedValueOnce(CATEGORIES_RESPONSE);
        store.reloadCategoriesDetached();

        deferred.resolve();
        await stale;
        await Promise.resolve();

        expect(apiFetcherMock).toHaveBeenCalledTimes(2);
    });
});

describe('стор категорий: переименование', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        apiFetcherMock.mockReset();
    });

    it('переименованная папка остаётся на своём месте ряда с новой подписью', async () => {
        const store = useMediaCategoriesStore();

        apiFetcherMock.mockResolvedValueOnce({
            success: true,
            items: [
                { id: 1, slug: 'promo', label: 'Промо', sort_order: 1 },
                { id: 2, slug: 'news', label: 'Новости', sort_order: 2 },
            ],
        });
        await store.loadCategories();

        apiFetcherMock.mockResolvedValueOnce({
            id: 1,
            slug: 'promo',
            label: 'Акции',
            sort_order: 1,
        });
        await store.updateCategory('promo', { label: 'Акции' }, 'rename failed');

        expect(store.categories.map((category) => [category.slug, category.label])).toEqual([
            ['promo', 'Акции'],
            ['news', 'Новости'],
        ]);
        expect(apiFetcherMock).toHaveBeenLastCalledWith('/api/bricks/media/categories/promo', {
            method: 'PATCH',
            body: { label: 'Акции' },
        });
    });

    it('запоздалый ответ не подменяет папку, пересозданную под тем же slug', async () => {
        const store = useMediaCategoriesStore();
        const recreated = {
            success: true,
            items: [{ id: 7, slug: 'promo', label: 'Промо', sort_order: 1 }],
        };

        apiFetcherMock.mockResolvedValueOnce(recreated);
        await store.loadCategories();

        // The answer belongs to the folder deleted since (id 1); the list rereads
        apiFetcherMock.mockResolvedValueOnce({
            id: 1,
            slug: 'promo',
            label: 'Акции',
            sort_order: 1,
        });
        apiFetcherMock.mockResolvedValueOnce(recreated);
        await store.updateCategory('promo', { label: 'Акции' }, 'rename failed');

        await vi.waitFor(() => expect(apiFetcherMock).toHaveBeenCalledTimes(3));
        expect(store.categories.map((category) => category.label)).toEqual(['Промо']);
    });
});
