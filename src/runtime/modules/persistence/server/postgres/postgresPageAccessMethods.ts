/**
 * The page access part of the Postgres adapter: the author of a page (`bricks_pages.
 * author_id`), its closing (`access_restricted`) and its listed editors
 * (`bricks_page_editors`). Mixed into the adapter with a spread, as the media half is: the
 * contract is `IStoragePageAccessMethods` in `types/pageAccessAdapters.d.ts`.
 */
import { queryOne, withTransaction, type TTransactionQuery } from './client';
import { BricksPageAccessRejectedError } from '../utils/storageErrors';
import type { IStoragePageAccessMethods } from '../../types/pageAccessAdapters';
import type { TBricksUserRole } from '../../../common/types/auth';
import type { IPageAccess, IPageAccessUpdatePayload } from '../../../common/types/pageAccess';

/**
 * One account of the access as a JSON object; `u` is the alias of `bricks_users`.
 */
const ACCESS_USER_JSON = `json_build_object(
    'id', u.id,
    'username', u.username,
    'displayName', u.display_name,
    'role', u.role
)`;

/**
 * The access of one page in a single query: the author and the editors come back as JSON
 * the driver parses. A closed page that lost its author reads as open (the reason is at
 * `PAGE_ACCESS_FIELDS` in `queryBuilders.ts`). The editors keep the order they were let in.
 */
const PAGE_ACCESS_SQL = `
SELECT
    (p.access_restricted AND p.author_id IS NOT NULL) as "accessRestricted",
    (SELECT ${ACCESS_USER_JSON} FROM bricks_users u WHERE u.id = p.author_id) as author,
    COALESCE(
        (SELECT json_agg(${ACCESS_USER_JSON} ORDER BY e.created_at, u.id)
         FROM bricks_page_editors e
         JOIN bricks_users u ON u.id = e.user_id
         WHERE e.page_id = p.id),
        '[]'::json
    ) as editors
FROM bricks_pages p
WHERE p.id = $1
`;

/**
 * Who may be let onto the list: an active editor only. A viewer cannot edit at all, and an
 * admin edits every page without being named.
 */
const LISTED_ROLES: readonly TBricksUserRole[] = ['editor'];

/**
 * Who may be named the author: an active editor or admin. The author is the one who
 * manages the access, and an admin who made the page owns it the same way an editor does.
 * The write that names the author of an authorless page holds to it as well.
 */
export const AUTHOR_ROLES: readonly TBricksUserRole[] = ['editor', 'admin'];

/**
 * Checks that every account is active and holds one of the roles.
 *
 * @param txQuery - The query of the open transaction.
 * @param userIds - The accounts to check.
 * @param roles - The roles allowed.
 * @param what - What the accounts are for, for the message of the refusal.
 */
async function assertActiveAccounts(
    txQuery: TTransactionQuery,
    userIds: number[],
    roles: readonly TBricksUserRole[],
    what: string
): Promise<void> {
    const unique = [...new Set(userIds)];

    if (unique.length === 0) {
        return;
    }

    const rows = await txQuery<{ id: number }>(
        `SELECT id FROM bricks_users
         WHERE id = ANY($1::int[]) AND is_active AND role = ANY($2::text[])`,
        [unique, roles]
    );

    if (rows.length !== unique.length) {
        throw new BricksPageAccessRejectedError(
            `${what} must be active accounts with the role ${roles.join(' or ')}`
        );
    }
}

/**
 * Names a new author. The former one stays on the list — the person who made the page
 * does not lose it without a word — when an entry would grant them anything, that is,
 * when they are an active editor: an admin edits without an entry, and a viewer or a
 * disabled account could not edit by one; the new one is taken off the list, the author
 * needs no entry.
 *
 * A page with no author is open whatever its flag says, and naming one opens it for real.
 * The flag of such a page may be left from an author whose account was deleted (the link
 * goes null, the flag stays), and naming somebody new used to close the page again with
 * nobody having closed it — naming an author locks nothing, closing it is a step of its
 * own. A payload that closes the page along with naming the author still does: the flag
 * is applied after the author.
 *
 * @param txQuery - The query of the open transaction.
 * @param pageId - The page.
 * @param formerAuthorId - The author before the change; null — none.
 * @param authorId - The new author.
 */
async function changeAuthor(
    txQuery: TTransactionQuery,
    pageId: number,
    formerAuthorId: number | null,
    authorId: number
): Promise<void> {
    await assertActiveAccounts(txQuery, [authorId], AUTHOR_ROLES, 'The author');
    await txQuery(
        `UPDATE bricks_pages
         SET author_id = $2,
             access_restricted = access_restricted AND author_id IS NOT NULL
         WHERE id = $1`,
        [pageId, authorId]
    );

    if (formerAuthorId !== null && formerAuthorId !== authorId) {
        await txQuery(
            `INSERT INTO bricks_page_editors (page_id, user_id)
             SELECT $1, id FROM bricks_users WHERE id = $2 AND is_active AND role = 'editor'
             ON CONFLICT DO NOTHING`,
            [pageId, formerAuthorId]
        );
    }

    await txQuery('DELETE FROM bricks_page_editors WHERE page_id = $1 AND user_id = $2', [
        pageId,
        authorId,
    ]);
}

/**
 * Creates the access methods of the Postgres adapter.
 *
 * @returns The methods of `IStoragePageAccessMethods`.
 */
export function createPostgresPageAccessMethods(): IStoragePageAccessMethods {
    return {
        /**
         * The access of a page; null — no such page.
         */
        async getPageAccess(pageId: number): Promise<IPageAccess | null> {
            return queryOne<IPageAccess>(PAGE_ACCESS_SQL, [pageId]);
        },

        /**
         * Applies a change of the access in one transaction: the author first (the
         * editors and the closing are checked against the author it leaves), then the
         * list, then the closing. The page row is locked for the duration, so two changes
         * of one page line up rather than interleave.
         *
         * `bricks.keep_updated_at` keeps the date of the page: the trigger of
         * `updated_at` steps aside for this transaction (see the function in
         * `migrations/0003_page_access_media_trash.sql`). The revision is never touched
         * here at all.
         */
        async updatePageAccess(
            pageId: number,
            payload: IPageAccessUpdatePayload
        ): Promise<IPageAccess | null> {
            return withTransaction(async (txQuery) => {
                const [page] = await txQuery<{ authorId: number | null }>(
                    'SELECT author_id as "authorId" FROM bricks_pages WHERE id = $1 FOR UPDATE',
                    [pageId]
                );

                if (!page) {
                    return null;
                }

                await txQuery("SET LOCAL bricks.keep_updated_at = 'on'");

                let authorId = page.authorId;

                if (payload.authorId !== undefined && payload.authorId !== authorId) {
                    await changeAuthor(txQuery, pageId, authorId, payload.authorId);
                    authorId = payload.authorId;
                }

                if (payload.removeEditorIds?.length) {
                    await txQuery(
                        'DELETE FROM bricks_page_editors WHERE page_id = $1 AND user_id = ANY($2::int[])',
                        [pageId, payload.removeEditorIds]
                    );
                }

                // The author is never put on the list: an entry would grant nothing
                const addEditorIds = (payload.addEditorIds ?? []).filter((id) => id !== authorId);

                if (addEditorIds.length > 0) {
                    await assertActiveAccounts(txQuery, addEditorIds, LISTED_ROLES, 'Editors');
                    await txQuery(
                        `INSERT INTO bricks_page_editors (page_id, user_id)
                         SELECT $1, unnest($2::int[])
                         ON CONFLICT DO NOTHING`,
                        [pageId, addEditorIds]
                    );
                }

                if (payload.accessRestricted !== undefined) {
                    if (payload.accessRestricted && authorId === null) {
                        throw new BricksPageAccessRejectedError(
                            'A page with no author cannot be closed'
                        );
                    }

                    await txQuery('UPDATE bricks_pages SET access_restricted = $2 WHERE id = $1', [
                        pageId,
                        payload.accessRestricted,
                    ]);
                }

                const [access] = await txQuery<IPageAccess>(PAGE_ACCESS_SQL, [pageId]);

                return access ?? null;
            });
        },
    };
}
