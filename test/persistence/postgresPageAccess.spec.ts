/**
 * The rules the Postgres adapter keeps when the access of a page changes: who may be let
 * in, what happens to the former author, and that the change is never an edit of the page.
 */

// #region Imports
// Vitest
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Types
import type { TTransactionQuery } from '../../src/runtime/modules/persistence/server/postgres/client';
// #endregion

// #region Mocks
const { txQueryMock, withTransactionMock } = vi.hoisted(() => ({
    txQueryMock: vi.fn(),
    withTransactionMock: vi.fn(),
}));

vi.mock('../../src/runtime/modules/persistence/server/postgres/client', () => ({
    query: vi.fn(),
    queryOne: vi.fn(),
    withTransaction: withTransactionMock,
}));

const { createPostgresPageAccessMethods } =
    await import('../../src/runtime/modules/persistence/server/postgres/postgresPageAccessMethods');
const { BricksPageAccessRejectedError } =
    await import('../../src/runtime/modules/persistence/server/utils/storageErrors');
// #endregion

/** The active accounts the database knows, by id; 6 is an admin */
const ACTIVE_ROLES: Record<number, string> = { 2: 'editor', 3: 'editor', 6: 'admin' };

/**
 * Answers the queries of the transaction by their text: the page with the given author,
 * the active accounts of the asked roles among the asked ids, an empty answer to the
 * writes.
 *
 * @param authorId - The author of the page; null — none.
 */
function answerQueries(authorId: number | null): void {
    txQueryMock.mockImplementation(async (text: string, params: unknown[] = []) => {
        if (text.includes('FOR UPDATE')) {
            return [{ authorId }];
        }

        if (text.includes('ANY($1::int[]) AND is_active')) {
            const roles = params[1] as string[];

            return (params[0] as number[])
                .filter((id) => roles.includes(ACTIVE_ROLES[id] ?? ''))
                .map((id) => ({ id }));
        }

        if (text.includes('json_build_object')) {
            return [{ author: null, accessRestricted: false, editors: [] }];
        }

        return [];
    });
}

/**
 * The texts of the queries the transaction sent, with their parameters.
 *
 * @returns The calls.
 */
function sentQueries(): Array<[string, unknown[] | undefined]> {
    return txQueryMock.mock.calls as Array<[string, unknown[] | undefined]>;
}

beforeEach(() => {
    txQueryMock.mockReset();
    withTransactionMock.mockReset();
    withTransactionMock.mockImplementation((run: (txQuery: TTransactionQuery) => unknown) =>
        run(txQueryMock as TTransactionQuery)
    );
});

describe('a change of the access of a page', () => {
    it('keeps the former author on the list and never touches the revision or the date', async () => {
        answerQueries(1);

        await createPostgresPageAccessMethods().updatePageAccess(5, { authorId: 2 });

        const queries = sentQueries();
        const keepsFormer = queries.find(
            ([text, params]) =>
                text.includes('INSERT INTO bricks_page_editors') && params?.[1] === 1
        );

        expect(keepsFormer).toBeDefined();
        expect(queries.some(([text]) => text.includes('bricks.keep_updated_at'))).toBe(true);
        expect(queries.some(([text]) => text.includes('revision'))).toBe(false);
    });

    it('refuses to close a page with no author', async () => {
        answerQueries(null);

        await expect(
            createPostgresPageAccessMethods().updatePageAccess(5, { accessRestricted: true })
        ).rejects.toBeInstanceOf(BricksPageAccessRejectedError);
    });

    it('refuses to let in an account that is not an active editor, an admin included', async () => {
        answerQueries(1);

        for (const addEditorIds of [[2, 7], [6]]) {
            await expect(
                createPostgresPageAccessMethods().updatePageAccess(5, { addEditorIds })
            ).rejects.toBeInstanceOf(BricksPageAccessRejectedError);
        }

        expect(
            sentQueries().some(([text]) => text.includes('INSERT INTO bricks_page_editors'))
        ).toBe(false);
    });

    it('names an active admin the author, and refuses an account that is neither', async () => {
        answerQueries(1);

        await expect(
            createPostgresPageAccessMethods().updatePageAccess(5, { authorId: 6 })
        ).resolves.toBeDefined();
        await expect(
            createPostgresPageAccessMethods().updatePageAccess(5, { authorId: 7 })
        ).rejects.toBeInstanceOf(BricksPageAccessRejectedError);
    });
});
