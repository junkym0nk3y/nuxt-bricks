/**
 * Local writes into the shared page list beyond a plain replacement of a row by a page
 * answer: the optimistic publication flag of the switch in the dashboard, which goes
 * AHEAD of the server answer, and the access of a page, which no page answer is allowed
 * to bring back to a former state.
 *
 * Apart from the store for the reason the rest of `utils/` is: the store dependency
 * arrives as a narrow contract, so the rule about what a rollback is allowed to
 * touch is tested without Pinia (the pattern of `currentPageWrite.ts`).
 */
import type { IPublishedPage, TPublishedPageSummary } from '../../../common/types/bricks-api';
import type { IPageAccess, IPageAccessFields } from '../../../common/types/pageAccess';
import { readPageAccessFields, toPageAccessFields } from '../../../common/utils/pageAccess';
import type {
    IPageAccessListWriteStoreDeps,
    IPagesListWriteStoreDeps,
} from '../types/publishStore';

/**
 * Writes the publication flag of a page into the local list before the server has
 * answered.
 *
 * The record is REPLACED rather than edited in place, and the record AS THE LIST NOW
 * HOLDS IT is returned: it is the identity of that value that lets the caller tell
 * later whether its own optimistic write is still the one in the list. A rollback
 * comparing the flag alone would undo a fresh server answer that happens to carry
 * the same value — `syncPageInList` and `loadAllPages` both put NEW objects in, and
 * the person would see the publication state jump back to what it was before
 * somebody else's write.
 *
 * The value is read back out of the list rather than the object just built being
 * returned: the list lives in a Pinia store, that is, behind a reactive proxy, and
 * a read gives the proxy while the built object stays the raw one — the identity
 * check would then never match and the rollback would never happen at all. A read
 * of the same element gives the same proxy every time (Vue caches them per object),
 * so the comparison holds.
 *
 * @param store - Narrow contract of the store.
 * @param id - Page identifier.
 * @param published - The publication flag to show right away.
 * @returns The record put into the list; null — there is no such page.
 */
export function writePagePublishedLocally(
    store: IPagesListWriteStoreDeps,
    id: string | number,
    published: boolean
): TPublishedPageSummary | null {
    const index = store.publishedPages.findIndex((page) => String(page.id) === String(id));

    if (index === -1) {
        return null;
    }

    store.publishedPages.splice(index, 1, { ...store.publishedPages[index], published });

    return store.publishedPages[index];
}

/**
 * Writes the access fields of a page into its row of the list: the lock of the row, the
 * "Mine" filter and the builder read the access out of the list.
 *
 * The row is edited in place rather than replaced, unlike everywhere else in this file:
 * its identity is what the optimistic publication toggle checks before its rollback
 * (`writePagePublishedLocally`), and the access is no server record of the flag. A
 * replaced row made a toggle refused after a change of the access skip its rollback, and
 * the dashboard went on showing published a page the server had left a draft.
 *
 * The page requests in flight are devalued: a GET that left before the access was read
 * would otherwise bring the former access back.
 *
 * @param store - Narrow contract of the store.
 * @param id - Page identifier.
 * @param fields - The access fields as they now are.
 */
export function writePageAccessFieldsInList(
    store: IPageAccessListWriteStoreDeps,
    id: string | number,
    fields: IPageAccessFields
): void {
    const row = store.publishedPages.find((page) => String(page.id) === String(id));

    if (!row) {
        return;
    }

    Object.assign(row, fields);
    store.invalidatePendingPagesLoad();
}

/**
 * Writes the access of a page, as the access endpoint answered it, into its row of the
 * list; the endpoint answers with the access alone rather than with the row.
 *
 * @param store - Narrow contract of the store.
 * @param id - Page identifier.
 * @param access - The access after the change.
 */
export function writePageAccessInList(
    store: IPageAccessListWriteStoreDeps,
    id: string | number,
    access: IPageAccess
): void {
    writePageAccessFieldsInList(store, id, toPageAccessFields(access));
}

/**
 * Synchronizes a page in the local list by the answer of the server: replaces the
 * existing record (a fresh updatedAt/revision), or adds a new one. The list stores
 * summaries — the schema of a PUT/PATCH answer is not put into it.
 *
 * A replaced record keeps the access fields of the row. Its answer holds the access as it
 * was when the answer was built: arriving after a change of the access (a publication
 * toggled, then the access closed at once) it put the former access back into the row —
 * the lock went away while the section showed the page closed.
 *
 * The one change of the access a write makes is naming the writer the author of a page
 * that had none (`IStorageAdapter.updatePage`), and a row with no author takes the access
 * of the answer that names one. The answer is newer than such a row: any later change
 * keeps an author, so the row would have one already. Kept, the row hid the page from
 * "Mine" and the controls of the author until the list was read again.
 *
 * @param store - Narrow contract of the store.
 * @param page - The normalized page from the API answer.
 */
export function writePageAnswerInList(
    store: IPageAccessListWriteStoreDeps,
    page: IPublishedPage
): void {
    const { schema: _schema, isPreview: _isPreview, ...summary } = page;
    const index = store.publishedPages.findIndex(
        (existing) => String(existing.id) === String(page.id)
    );

    if (index === -1) {
        store.publishedPages = [summary, ...store.publishedPages];
    } else {
        const kept = readPageAccessFields(store.publishedPages[index]);
        const answered = readPageAccessFields(summary);
        const access = kept.authorId === null && answered.authorId !== null ? answered : kept;

        store.publishedPages.splice(index, 1, { ...summary, ...access });
    }

    store.invalidatePendingPagesLoad();
}
