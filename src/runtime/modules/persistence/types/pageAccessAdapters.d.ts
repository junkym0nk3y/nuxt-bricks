/**
 * The page access part of the storage contract: the author of a page, the closing of its
 * access and the list of the editors the author let in.
 *
 * A file of its own rather than more lines in `adapters.d.ts`: the contract file is close
 * to the line ceiling, and the access is a seam of its own — a custom adapter that knows
 * nothing of authors implements these two methods and nothing else changes for it.
 *
 * The candidates for the list are not here: they are accounts, and the accounts live in
 * the auth adapter (`listUsers`) whatever stores the pages.
 */
import type { IPageAccess, IPageAccessUpdatePayload } from '../../common/types/pageAccess';

/** The access methods every storage adapter implements */
export interface IStoragePageAccessMethods {
    /**
     * The access of a page: its author, whether its access is closed and its listed
     * editors; null — no such page.
     *
     * A closed page that lost its author (the account was deleted) answers as open: the
     * deletion of an account must not lock its pages away from every editor at once.
     */
    getPageAccess(pageId: number): Promise<IPageAccess | null>;
    /**
     * Applies a change of the access of a page and returns the access as it now is;
     * null — no such page.
     *
     * Rules the implementation enforces, refusing with `BricksPageAccessRejectedError`
     * (nothing is applied): only active editors are let in, only an active editor or admin
     * is made the author; a page with no author cannot be closed. A change of the author
     * keeps the former one on the list (unless it is an admin, who edits without it) and
     * takes the new one off it — the author needs no entry.
     *
     * The change is not an edit of the page: `revision` and `updatedAt` stay as they were
     * — a builder open on the page would otherwise meet a revision conflict at its next
     * save, and the list sorted by the date would throw the page to the top.
     *
     * Who may send what is decided by the handler, not by the adapter.
     */
    updatePageAccess(
        pageId: number,
        payload: IPageAccessUpdatePayload
    ): Promise<IPageAccess | null>;
}
