/**
 * The UPDATE of a page row for `IStorageAdapter.updatePage`: the statement assembled out of
 * the payload, the version snapshot taken before it, and the write under a lock on the row
 * that both a snapshot and a naming of the author need. The adapter opens the transactions;
 * nothing here opens one.
 */
import type { TTransactionQuery } from './client';
import { PAGE_SELECT_FIELDS, PAGE_UPDATE_FIELDS, buildUpdateQuery } from './queryBuilders';
import { AUTHOR_ROLES } from './postgresPageAccessMethods';
import { BricksRevisionConflictError } from '../utils/storageErrors';
import type { IBricksPageRow, IUpdatePagePayload } from '../../../common/types/bricks-api';
import type { ILockedPageWrite, IPostgresStatement } from '../../types/postgres';

/**
 * A snapshot of the current bricks_pages row into the version history
 * (page_updated_at = updated_at). 0 rows in the result = the page was not found.
 *
 * `thumbnail_url` is copied along with the schema and for the same reason: the
 * canvas snapshot is taken AFTER the save and arrives with a separate PATCH, so at
 * the moment of the snapshot the page's thumbnail_url is the frame of exactly the
 * state the snapshot carries off into the history. Filling it with a snapshot that
 * arrived after the snapshot is not allowed: that frame shows the page's new content
 * already.
 *
 * `created_at` is the moment of the INSERT (`clock_timestamp()`) rather than the start of
 * the transaction the column default gives. Two saves of one page line up on the page lock,
 * and the one that began first may take its snapshot second: stamped with the start of its
 * transaction, the later snapshot read as the older one, and a trim down to one version
 * deleted it and kept the state before.
 */
const SNAPSHOT_VERSION_SQL = `
INSERT INTO bricks_page_versions
    (page_id, pagename, title, description, keywords, social_image, layout,
     background_color, url_prefix, subdomain, thumbnail_url, viewport_config, schema,
     published, page_updated_at, created_at)
SELECT id, pagename, title, description, keywords, social_image, layout,
       background_color, url_prefix, subdomain, thumbnail_url, viewport_config, schema,
       published, updated_at, clock_timestamp()
FROM bricks_pages
WHERE id = $1
RETURNING id
`;

/**
 * Trims a page's version history down to the N latest snapshots.
 */
const PRUNE_VERSIONS_SQL = `
DELETE FROM bricks_page_versions
WHERE page_id = $1 AND id NOT IN (
    SELECT id FROM bricks_page_versions
    WHERE page_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2
)
`;

/**
 * The machine fields whose change does not count as a content one: an update of
 * them alone does not increment the revision. thumbnailUrl is written by a
 * fire-and-forget PATCH after the canvas snapshot — were it to move the revision, a
 * parallel preview PATCH would bring the user's next save down with a false 409.
 */
const REVISION_NEUTRAL_FIELDS: ReadonlySet<string> = new Set(['thumbnailUrl']);

/**
 * Assembles the bricks_pages UPDATE out of the payload: a content update increments
 * the revision, and a passed expectedRevision becomes a precondition in the WHERE —
 * on a mismatch the UPDATE matches no row (optimistic locking).
 *
 * A passed writer becomes the author of a page that has none, in the same statement, when
 * the account may be named one at all (`AUTHOR_ROLES`, active) — the session was checked
 * before the body was read, and an account disabled or demoted meanwhile is not named.
 * `FOR SHARE` makes that hold for a change still being committed: without it the subquery
 * read the account as the statement found it, and a write waiting on the page named an
 * account disabled a moment before; with it the read waits for the change and sees it. The
 * page must be locked before this statement runs (`writeLockedPage`). The right side
 * of SET reads the old row, so the closing flag of an authorless page goes down with it (a
 * flag left from a deleted author would otherwise lock the page the moment it got one). The
 * entry of the new author on the list of editors is left to `settleAuthorClaim`.
 *
 * @param id - The page identifier.
 * @param payload - The changed fields + an optional expectedRevision.
 * @param claimAuthorId - The account that writes; null — none to name.
 * @returns The SQL and the parameters; null — there are no changed fields.
 */
export function buildPageUpdateSql(
    id: number,
    payload: IUpdatePagePayload,
    claimAuthorId: number | null
): IPostgresStatement | null {
    const { updates, values } = buildUpdateQuery(payload, PAGE_UPDATE_FIELDS);

    if (updates.length === 0) {
        return null;
    }

    const hasContentChange = Object.entries(payload).some(
        ([key, value]) =>
            value !== undefined && PAGE_UPDATE_FIELDS.has(key) && !REVISION_NEUTRAL_FIELDS.has(key)
    );

    if (hasContentChange) {
        updates.push('revision = revision + 1');
    }

    if (claimAuthorId !== null) {
        values.push(claimAuthorId, AUTHOR_ROLES);
        updates.push(
            `author_id = COALESCE(author_id, (
                SELECT u.id FROM bricks_users u
                WHERE u.id = $${values.length - 1} AND u.is_active
                    AND u.role = ANY($${values.length}::text[])
                FOR SHARE
            ))`,
            'access_restricted = access_restricted AND author_id IS NOT NULL'
        );
    }

    values.push(id);
    let where = `id = $${values.length}`;

    if (payload.expectedRevision !== undefined) {
        values.push(payload.expectedRevision);
        where += ` AND revision = $${values.length}`;
    }

    const sql = `UPDATE bricks_pages
        SET ${updates.join(', ')}
        WHERE ${where}
        RETURNING ${PAGE_SELECT_FIELDS}`;

    return { sql, values };
}

/**
 * Takes the writer named the author by an update off the list of editors, in the transaction
 * of that update: the author needs no entry.
 *
 * Statements of their own rather than a DELETE in a WITH of the update: the statements of a
 * WITH share one snapshot, and an entry added meanwhile stayed behind — the writer ended up
 * both the author and an editor. Under READ COMMITTED (the PostgreSQL default the adapter
 * relies on) each next statement reads afresh. The list is read again rather than the
 * `editorIds` of the update filtered: those were read before the DELETE, and not every change
 * of the list waits for the page lock (the deletion of an account drops its entries alone).
 *
 * @param txQuery - The query of the open transaction.
 * @param row - The row as the update returned it.
 * @param claimAuthorId - The writer the update was to name.
 * @returns The row as it stands after the write.
 */
async function settleAuthorClaim(
    txQuery: TTransactionQuery,
    row: IBricksPageRow,
    claimAuthorId: number
): Promise<IBricksPageRow> {
    // Nobody named: the account may not be an author (`buildPageUpdateSql`)
    if (row.authorId !== claimAuthorId) {
        return row;
    }

    await txQuery('DELETE FROM bricks_page_editors WHERE page_id = $1 AND user_id = $2', [
        row.id,
        claimAuthorId,
    ]);

    const [list] = await txQuery<{ editorIds: number[] }>(
        `SELECT ARRAY(SELECT user_id FROM bricks_page_editors
            WHERE page_id = $1 ORDER BY user_id) as "editorIds"`,
        [row.id]
    );

    return { ...row, editorIds: list.editorIds };
}

/**
 * Writes a page under a lock on its row (`IStorageAdapter.updatePage`), in a transaction the
 * caller opened: a write that takes a version snapshot or may name the author.
 *
 * The page row is locked before anything else, for two reasons. The snapshot has to read
 * the state the UPDATE replaces: taken before the lock, two saves of one page both copied the
 * same state, and the state between them never reached the history. Naming the author locks
 * the account too (`buildPageUpdateSql`), and the UPDATE used to take the account first and
 * the page second — the reverse of `updatePageAccess`; with a change of accounts in between,
 * three requests waited on each other and PostgreSQL failed one of them to break the cycle.
 * The lock also tells whether the page has an author at all: a page that has one, or a write
 * with no writer, goes with the UPDATE the caller assembled, and only a naming pays for a
 * second assembly and for settling the list of editors.
 *
 * @param txQuery - The query of the open transaction.
 * @param write - The page, the change, the writer and the history limit.
 * @returns The written row; null — the page was not found.
 */
export async function writeLockedPage(
    txQuery: TTransactionQuery,
    write: ILockedPageWrite
): Promise<IBricksPageRow | null> {
    const { id, payload, claimAuthorId, plainUpdate, versionsLimit } = write;
    const [page] = await txQuery<{ authorId: number | null }>(
        'SELECT author_id as "authorId" FROM bricks_pages WHERE id = $1 FOR UPDATE',
        [id]
    );

    if (!page) {
        return null;
    }

    const claim = page.authorId === null ? claimAuthorId : null;
    const update: IPostgresStatement | null =
        claim === null ? plainUpdate : buildPageUpdateSql(id, payload, claim);

    if (!update) {
        throw new Error('No fields to update');
    }

    if (versionsLimit > 0) {
        await txQuery(SNAPSHOT_VERSION_SQL, [id]);
    }

    const rows = await txQuery<IBricksPageRow>(update.sql, update.values);

    if (rows.length === 0) {
        // The page is there (it is locked) → a revision mismatch; the throw rolls the
        // transaction back along with the snapshot
        throw new BricksRevisionConflictError(id);
    }

    if (versionsLimit > 0) {
        await txQuery(PRUNE_VERSIONS_SQL, [id, versionsLimit]);
    }

    return claim === null ? rows[0] : settleAuthorClaim(txQuery, rows[0], claim);
}
