// #region Imports
// Vitest
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Types
import type { TTransactionQuery } from '../../src/runtime/modules/persistence/server/postgres/client';
// #endregion

const { queryMock, queryOneMock, withTransactionMock, runtimeConfigMock } = vi.hoisted(() => ({
    queryMock: vi.fn(),
    queryOneMock: vi.fn(),
    withTransactionMock: vi.fn(),
    runtimeConfigMock: vi.fn(),
}));

vi.mock('../../src/runtime/modules/persistence/server/postgres/client', () => ({
    query: queryMock,
    queryOne: queryOneMock,
    withTransaction: withTransactionMock,
}));

vi.mock('nitropack/runtime', () => ({
    useRuntimeConfig: runtimeConfigMock,
}));

import { createPostgresStorageAdapter } from '../../src/runtime/modules/persistence/server/postgres/postgresStorageAdapter';
import {
    BricksPageAddressConflictError,
    BricksRevisionConflictError,
} from '../../src/runtime/modules/persistence/server/utils/storageErrors';

/** Строка страницы, как её возвращает RETURNING. */
function makeRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return { id: 1, pagename: 'landing', revision: 2, ...overrides };
}

/**
 * Оборачивает мок в generic-сигнатуру транзакционного запроса: мок отдаёт
 * `unknown[]`, адаптер ждёт `Promise<T[]>`, и без обёртки присваивание пришлось
 * бы протаскивать двойным приведением, запрещённым в проекте.
 *
 * @param mock - Мок запроса внутри транзакции.
 * @returns Функция в сигнатуре withTransaction.
 */
function asTransactionQuery(
    mock: (text: string, params?: unknown[]) => Promise<unknown[]>
): TTransactionQuery {
    return <T>(text: string, params?: unknown[]): Promise<T[]> =>
        mock(text, params) as Promise<T[]>;
}

/**
 * Ошибка pg с SQLSTATE unique_violation.
 *
 * @param constraint - Имя нарушенного индекса; не передан — драйвер имени не
 * прислал (совместимый сервер, прокси).
 * @returns Ошибка запроса.
 */
function makeUniqueViolation(constraint?: string): Error & { code: string } {
    return Object.assign(new Error('duplicate key value violates unique constraint'), {
        code: '23505',
        ...(constraint === undefined ? {} : { constraint }),
    });
}

describe('postgresStorageAdapter: конфликты и RETURNING-мутации страниц', () => {
    beforeEach(() => {
        queryMock.mockReset();
        queryOneMock.mockReset();
        withTransactionMock.mockReset();
        runtimeConfigMock.mockReset();
        runtimeConfigMock.mockReturnValue({ bricksVersionsLimit: 5 });
    });

    it('listPages: summary-проекция без schema, полная строка — только point-lookup', async () => {
        queryMock.mockResolvedValueOnce([makeRow()]);
        queryOneMock.mockResolvedValueOnce(makeRow());

        const adapter = createPostgresStorageAdapter();
        await adapter.listPages();
        await adapter.getPage(1);

        const [listSql] = queryMock.mock.calls[0] as [string];
        expect(listSql).not.toContain('schema');
        expect(listSql).toContain('revision');
        expect(listSql).toContain('thumbnail_url');

        const [getSql] = queryOneMock.mock.calls[0] as [string];
        expect(getSql).toContain('schema');
    });

    it('createPage: unique_violation → BricksPageAddressConflictError (гонка create)', async () => {
        queryOneMock.mockRejectedValueOnce(makeUniqueViolation());

        const adapter = createPostgresStorageAdapter();

        await expect(
            adapter.createPage({ pagename: 'landing', schema: { components: [] } })
        ).rejects.toBeInstanceOf(BricksPageAddressConflictError);
    });

    // Оба адресных индекса означают ровно то, о чём говорит ответ 409: адрес занят
    it.each(['uq_bricks_pages_address', 'uq_bricks_pages_address_bare'])(
        'createPage: нарушение %s → конфликт адреса',
        async (constraint) => {
            queryOneMock.mockRejectedValueOnce(makeUniqueViolation(constraint));

            const adapter = createPostgresStorageAdapter();

            await expect(
                adapter.createPage({ pagename: 'landing', schema: { components: [] } })
            ).rejects.toBeInstanceOf(BricksPageAddressConflictError);
        }
    );

    // Отставшая после восстановления дампа SERIAL-sequence упирает вставку в
    // первичный ключ. Адрес при этом свободен, и ответ «страница с таким адресом
    // уже существует» отправил бы человека придумывать другой адрес, а поломанную
    // базу оставил бы ненайденной
    it('createPage: нарушение первичного ключа конфликтом адреса НЕ считается', async () => {
        const violation = makeUniqueViolation('bricks_pages_pkey');
        queryOneMock.mockRejectedValueOnce(violation);

        const adapter = createPostgresStorageAdapter();

        await expect(
            adapter.createPage({ pagename: 'landing', schema: { components: [] } })
        ).rejects.toBe(violation);
    });

    it('updatePage без schema: UPDATE с RETURNING, без pre-SELECT', async () => {
        queryMock.mockResolvedValueOnce([makeRow()]);

        const adapter = createPostgresStorageAdapter();
        const result = await adapter.updatePage(1, { title: 'New' });

        expect(result).toEqual(makeRow());
        expect(queryOneMock).not.toHaveBeenCalled();
        const [sql, values] = queryMock.mock.calls[0] as [string, unknown[]];
        expect(sql).toContain('revision = revision + 1');
        expect(sql).toContain('RETURNING');
        expect(values).toContain(1);
    });

    it('updatePage: несовпавший expectedRevision у существующей страницы → RevisionConflict', async () => {
        queryMock.mockResolvedValueOnce([]); // UPDATE не сматчил строку
        queryOneMock.mockResolvedValueOnce({ id: 1 }); // страница существует

        const adapter = createPostgresStorageAdapter();

        await expect(
            adapter.updatePage(1, { title: 'New', expectedRevision: 1 })
        ).rejects.toBeInstanceOf(BricksRevisionConflictError);

        const [sql, values] = queryMock.mock.calls[0] as [string, unknown[]];
        expect(sql).toContain('AND revision =');
        expect(values).toContain(1);
    });

    it('updatePage: 0 строк без страницы → null (404), с expectedRevision и без', async () => {
        queryMock.mockResolvedValue([]);
        queryOneMock.mockResolvedValue(null);

        const adapter = createPostgresStorageAdapter();

        await expect(adapter.updatePage(9, { title: 'x' })).resolves.toBeNull();
        await expect(
            adapter.updatePage(9, { title: 'x', expectedRevision: 4 })
        ).resolves.toBeNull();
    });

    it('updatePage с пишущим: страница без автора получает его, автор уходит из списка', async () => {
        const txQuery = vi.fn<(text: string, params?: unknown[]) => Promise<unknown[]>>();
        txQuery.mockResolvedValueOnce([{ authorId: null }]); // the page lock
        txQuery.mockResolvedValueOnce([makeRow({ authorId: 7, editorIds: [3, 7] })]); // UPDATE
        txQuery.mockResolvedValueOnce([]); // the entry of the author
        // The list as it stands now: 9 is an entry the answer of the update did not see
        txQuery.mockResolvedValueOnce([{ editorIds: [3, 9] }]);

        withTransactionMock.mockImplementation(
            async (fn: (tx: TTransactionQuery) => Promise<unknown>) =>
                fn(asTransactionQuery(txQuery))
        );

        const adapter = createPostgresStorageAdapter();
        const result = await adapter.updatePage(1, { title: 'New' }, 7);

        // The page is locked before the account: the order updatePageAccess takes them in
        expect(txQuery.mock.calls[0][0]).toContain('FOR UPDATE');

        const [sql, values] = txQuery.mock.calls[1] as [string, unknown[]];
        // An author already named stays: the writer only fills an empty slot, and only an
        // account that may be named one at all
        expect(sql).toContain('author_id = COALESCE(author_id, (');
        expect(sql).toContain('u.is_active');
        // The account is locked, so a change of it still being committed is waited for
        expect(sql).toMatch(/text\[\]\)\s+FOR SHARE/);
        expect(values).toContain(7);
        expect(values).toContainEqual(['editor', 'admin']);
        // The flag of an authorless page goes down with the naming, as in changeAuthor
        expect(sql).toContain('access_restricted = access_restricted AND author_id IS NOT NULL');
        // The entry leaves the list by a statement of its own, which reads afresh
        expect(txQuery.mock.calls[2]).toEqual([
            'DELETE FROM bricks_page_editors WHERE page_id = $1 AND user_id = $2',
            [1, 7],
        ]);
        // The answer of the update was read before the DELETE, so the list is read again
        expect(result?.editorIds).toEqual([3, 9]);
    });

    it('updatePage с пишущим и схемой: снимок версии идёт после блокировки страницы', async () => {
        const txQuery = vi.fn<(text: string, params?: unknown[]) => Promise<unknown[]>>();
        txQuery.mockResolvedValueOnce([{ authorId: null }]); // the page lock
        txQuery.mockResolvedValueOnce([{ id: 100 }]); // snapshot
        txQuery.mockResolvedValueOnce([makeRow({ authorId: 7, editorIds: [] })]); // UPDATE
        txQuery.mockResolvedValueOnce([]); // prune
        txQuery.mockResolvedValueOnce([]); // the entry of the author
        txQuery.mockResolvedValueOnce([{ editorIds: [] }]);

        withTransactionMock.mockImplementation(
            async (fn: (tx: TTransactionQuery) => Promise<unknown>) =>
                fn(asTransactionQuery(txQuery))
        );

        const adapter = createPostgresStorageAdapter();
        await adapter.updatePage(1, { schema: { components: [] } }, 7);

        const statements = txQuery.mock.calls.map(([text]) => text.trim().split(/\s+/)[0]);
        expect(statements).toEqual(['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'DELETE', 'SELECT']);
        expect(txQuery.mock.calls[0][0]).toContain('FOR UPDATE');
        expect(txQuery.mock.calls[1][0]).toContain('INSERT INTO bricks_page_versions');
    });

    it('updatePage с пишущим: у страницы с автором запись та же, что без пишущего', async () => {
        const txQuery = vi.fn<(text: string, params?: unknown[]) => Promise<unknown[]>>();

        withTransactionMock.mockImplementation(
            async (fn: (tx: TTransactionQuery) => Promise<unknown>) =>
                fn(asTransactionQuery(txQuery))
        );

        const adapter = createPostgresStorageAdapter();

        txQuery.mockResolvedValueOnce([{ authorId: 4 }]);
        txQuery.mockResolvedValueOnce([makeRow({ authorId: 4, editorIds: [7] })]);

        const kept = await adapter.updatePage(1, { title: 'New' }, 7);

        // No naming, no locked account and no settling of the list
        expect(txQuery).toHaveBeenCalledTimes(2);
        expect(txQuery.mock.calls[1][0]).not.toContain('COALESCE(author_id');
        expect(kept?.editorIds).toEqual([7]);

        txQuery.mockReset();
        txQuery.mockResolvedValueOnce([]);

        await expect(adapter.updatePage(1, { title: 'New' }, 7)).resolves.toBeNull();

        txQuery.mockReset();
        txQuery.mockResolvedValueOnce([{ authorId: null }]);
        txQuery.mockResolvedValueOnce([]);

        // The page is there (locked), so no row means the revision did not match
        await expect(
            adapter.updatePage(1, { title: 'New', expectedRevision: 1 }, 7)
        ).rejects.toBeInstanceOf(BricksRevisionConflictError);

        queryMock.mockResolvedValueOnce([makeRow()]);
        await adapter.updatePage(1, { title: 'New' });

        const [plainSql] = queryMock.mock.calls[0] as [string];
        expect(plainSql).not.toContain('COALESCE(author_id');
    });

    it('updatePage: thumbnail-only PATCH не инкрементит revision', async () => {
        queryMock.mockResolvedValueOnce([makeRow()]);

        const adapter = createPostgresStorageAdapter();
        await adapter.updatePage(1, { thumbnailUrl: 'https://cdn.example.com/t.webp' });

        const [sql] = queryMock.mock.calls[0] as [string];
        expect(sql).not.toContain('revision = revision + 1');
    });

    it('updatePage со schema: конфликт внутри транзакции откатывает снапшот (throw)', async () => {
        const txQuery = vi.fn<(text: string, params?: unknown[]) => Promise<unknown[]>>();
        txQuery.mockResolvedValueOnce([{ authorId: 4 }]); // the page lock: the page is there
        txQuery.mockResolvedValueOnce([{ id: 100 }]); // snapshot
        txQuery.mockResolvedValueOnce([]); // UPDATE не сматчил precondition

        withTransactionMock.mockImplementation(
            async (fn: (tx: TTransactionQuery) => Promise<unknown>) =>
                fn(asTransactionQuery(txQuery))
        );

        const adapter = createPostgresStorageAdapter();

        await expect(
            adapter.updatePage(1, { schema: { components: [] }, expectedRevision: 1 })
        ).rejects.toBeInstanceOf(BricksRevisionConflictError);

        // prune после несматченного UPDATE не выполняется
        expect(txQuery).toHaveBeenCalledTimes(3);
    });

    it('updatePage со schema: снапшот уносит в версию thumbnail_url страницы', async () => {
        const txQuery = vi.fn<(text: string, params?: unknown[]) => Promise<unknown[]>>();
        txQuery.mockResolvedValueOnce([{ authorId: 4 }]); // the page lock
        txQuery.mockResolvedValueOnce([{ id: 100 }]); // снапшот
        txQuery.mockResolvedValueOnce([makeRow()]); // UPDATE
        txQuery.mockResolvedValueOnce([]); // prune

        withTransactionMock.mockImplementation(
            async (fn: (tx: TTransactionQuery) => Promise<unknown>) =>
                fn(asTransactionQuery(txQuery))
        );

        const adapter = createPostgresStorageAdapter();
        await adapter.updatePage(1, { schema: { components: [] } });

        // Кадр страницы на момент снапшота — это кадр сохраняемого состояния:
        // снимок канваса приезжает отдельным PATCH'ем уже после сохранения
        const [snapshotSql] = txQuery.mock.calls[1] as [string];
        expect(snapshotSql).toContain('thumbnail_url');
        expect(snapshotSql).toContain('INSERT INTO bricks_page_versions');
        // Stamped when it is taken, not when its transaction began: the trim keeps the
        // newest by this column, and saves of one page line up on the page lock
        expect(snapshotSql).toContain('clock_timestamp()');
        // The page is locked before the snapshot with no writer as well: two saves that
        // snapshot first both copied the same state, and the one between them was lost
        expect(txQuery.mock.calls[0][0]).toContain('FOR UPDATE');
    });

    it('updatePage со schema: нет страницы под блокировкой → null без снимка', async () => {
        const txQuery = vi.fn<(text: string, params?: unknown[]) => Promise<unknown[]>>();
        txQuery.mockResolvedValueOnce([]); // the page lock found nothing

        withTransactionMock.mockImplementation(
            async (fn: (tx: TTransactionQuery) => Promise<unknown>) =>
                fn(asTransactionQuery(txQuery))
        );

        const adapter = createPostgresStorageAdapter();

        await expect(adapter.updatePage(9, { schema: { components: [] } })).resolves.toBeNull();
        expect(txQuery).toHaveBeenCalledTimes(1);
    });

    it('updatePage со schema и адресом: нарушение ключа версий конфликтом адреса НЕ считается', async () => {
        const violation = makeUniqueViolation('bricks_page_versions_pkey');
        const txQuery = vi.fn<(text: string, params?: unknown[]) => Promise<unknown[]>>();
        txQuery.mockResolvedValueOnce([{ authorId: 4 }]); // the page lock
        txQuery.mockRejectedValueOnce(violation); // the snapshot

        withTransactionMock.mockImplementation(
            async (fn: (tx: TTransactionQuery) => Promise<unknown>) =>
                fn(asTransactionQuery(txQuery))
        );

        const adapter = createPostgresStorageAdapter();

        // A sequence left behind by a restored dump, with the address free
        await expect(
            adapter.updatePage(1, { schema: { components: [] }, pagename: 'landing' })
        ).rejects.toBe(violation);
    });

    it('updatePage: занятый адрес → BricksPageAddressConflictError по любому полю пары', async () => {
        const adapter = createPostgresStorageAdapter();

        queryMock.mockRejectedValueOnce(makeUniqueViolation());
        await expect(adapter.updatePage(1, { pagename: 'taken' })).rejects.toBeInstanceOf(
            BricksPageAddressConflictError
        );

        // PATCH одного префикса собирает занятую пару так же, как переименование:
        // с проверкой только по `pagename` такой конфликт уходил наружу драйверной
        // ошибкой и превращался в 500 вместо 409
        queryMock.mockRejectedValueOnce(makeUniqueViolation());
        await expect(adapter.updatePage(1, { urlPrefix: 'blog' })).rejects.toBeInstanceOf(
            BricksPageAddressConflictError
        );
    });

    it('getPageByAddress: точные условия составного индекса, а не Filter по префиксу', async () => {
        const adapter = createPostgresStorageAdapter();

        queryOneMock.mockResolvedValueOnce(null);
        await adapter.getPageByAddress({ pagename: 'post', urlPrefix: null });

        // Отсутствие префикса — значение, а не «любой префикс»: `/post` не должен
        // находиться по адресу `/blog/post` и наоборот
        const [bareSql, bareParams] = queryOneMock.mock.calls[0] as [string, unknown[]];
        expect(bareSql).toContain('url_prefix IS NULL');
        expect(bareParams).toEqual(['post']);

        queryOneMock.mockResolvedValueOnce(null);
        await adapter.getPageByAddress({ pagename: 'post', urlPrefix: ' blog ' });

        // Равенство, а не `IS NOT DISTINCT FROM`: второе индексируется только по
        // ведущей колонке, и префикс уходит в Filter — на масштабе, который эта
        // фича и создаёт (один слаг под многими префиксами), это сотни лишних
        // buffer hits на каждый SSR-визит
        const [prefixedSql, prefixedParams] = queryOneMock.mock.calls[1] as [string, unknown[]];
        expect(prefixedSql).toContain('url_prefix = $2');
        expect(prefixedSql).not.toContain('IS NOT DISTINCT FROM');
        // Префикс нормализован: пробельное значение не создаёт второго адреса
        expect(prefixedParams).toEqual(['post', 'blog']);
    });

    it('deletePage: DELETE ... RETURNING вместо SELECT-then-DELETE', async () => {
        queryMock.mockResolvedValueOnce([{ id: 1 }]);

        const adapter = createPostgresStorageAdapter();

        await expect(adapter.deletePage(1)).resolves.toBe(true);
        expect(queryMock.mock.calls[0][0]).toContain('RETURNING id');
        expect(queryOneMock).not.toHaveBeenCalled();
    });

    it('updateMedia: UPDATE с RETURNING, null — если запись не найдена', async () => {
        queryOneMock.mockResolvedValueOnce(null);

        const adapter = createPostgresStorageAdapter();

        await expect(adapter.updateMedia(5, { alt: 'x' })).resolves.toBeNull();
        expect(queryOneMock.mock.calls[0][0]).toContain('RETURNING');
    });
});

describe('postgresStorageAdapter: checkHealth (readiness)', () => {
    beforeEach(() => {
        queryMock.mockReset();
        runtimeConfigMock.mockReset();
    });

    it('без сконфигурированной БД (proxy-режим) проверка пропускается', async () => {
        runtimeConfigMock.mockReturnValue({ bricksVersionsLimit: 5 });

        const adapter = createPostgresStorageAdapter();

        await expect(adapter.checkHealth?.()).resolves.toBeUndefined();
        expect(queryMock).not.toHaveBeenCalled();
    });

    it('со сконфигурированной БД выполняет SELECT 1 и пробрасывает ошибку', async () => {
        runtimeConfigMock.mockReturnValue({
            bricksVersionsLimit: 5,
            bricksDatabaseUrl: 'postgres://localhost/bricks',
        });
        queryMock.mockResolvedValueOnce([]);

        const adapter = createPostgresStorageAdapter();

        await expect(adapter.checkHealth?.()).resolves.toBeUndefined();
        expect(queryMock).toHaveBeenCalledWith('SELECT 1');

        queryMock.mockRejectedValueOnce(new Error('connection refused'));
        await expect(adapter.checkHealth?.()).rejects.toThrow('connection refused');
    });
});
