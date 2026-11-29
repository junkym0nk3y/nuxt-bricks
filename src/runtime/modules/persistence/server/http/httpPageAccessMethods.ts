/**
 * The page access of the HTTP adapter over an external backend.
 *
 * The contract of the external backend (docs/external-backend-contract.md) knows no
 * authors yet, so every page of such a backend reads as one with no author and an open
 * access — exactly what a page created before there were authors reads as locally: any
 * editor edits it. The fields are set here rather than taken from the answer even when a
 * backend happens to send them: the write guard asks `getPageAccess`, which has no endpoint
 * to ask, and a lock drawn from a row the guard does not share would promise a refusal
 * the server never gives.
 *
 * A change of the access is refused outright: storing it is the external backend's part
 * of the contract, and pretending to apply it locally would lose it at the next read.
 */
import { BricksPageAccessRejectedError } from '../utils/storageErrors';
import { readPageAccessFields } from '../../../common/utils/pageAccess';
import type { IStoragePageAccessMethods } from '../../types/pageAccessAdapters';
import type { IPageAccess, IPageAccessFields } from '../../../common/types/pageAccess';

/**
 * Gives a page row of the external backend the access fields of a page with no author.
 *
 * @param row - The row as the backend answered it.
 * @returns The row with the access fields of an open page.
 */
export function withOpenPageAccess<T extends object>(row: T): T & IPageAccessFields {
    return { ...row, ...readPageAccessFields({}) };
}

/**
 * Creates the access methods of the HTTP adapter.
 *
 * @returns The methods of `IStoragePageAccessMethods`.
 */
export function createHttpPageAccessMethods(): IStoragePageAccessMethods {
    return {
        /**
         * The access of an open page with no author, without a request: there is nothing
         * to ask. A page that does not exist is not told apart here — the write the access
         * guards answers 404 for it by itself.
         */
        async getPageAccess(): Promise<IPageAccess | null> {
            return { author: null, accessRestricted: false, editors: [] };
        },

        /**
         * Refuses: the external backend has no place to keep the access.
         */
        async updatePageAccess(): Promise<IPageAccess | null> {
            throw new BricksPageAccessRejectedError(
                'Page access is not part of the external backend contract'
            );
        },
    };
}
