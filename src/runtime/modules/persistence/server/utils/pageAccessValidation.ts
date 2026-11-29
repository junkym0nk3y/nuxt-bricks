/**
 * Validates the body of `PATCH /api/bricks/:id/access`. The shapes only: whether the
 * accounts are editors is checked by the adapter inside its transaction, and who may send
 * what — by the handler.
 */
import {
    assertKnownKeys,
    invalid,
    optionalBoolean,
    requirePositiveInteger,
} from './payloadPrimitives';
import type { IPageAccessUpdatePayload } from '../../../common/types/pageAccess';

/** The keys the body may carry */
const PAGE_ACCESS_UPDATE_KEYS = new Set([
    'addEditorIds',
    'removeEditorIds',
    'accessRestricted',
    'authorId',
]);

/**
 * The ceiling of the ids in one list of a request: a change of the access is a click on
 * a person rather than a bulk import, and an unbounded array would only feed an `ANY()`
 * of any size.
 */
const MAX_IDS_PER_REQUEST = 100;

/**
 * Validates an optional list of account ids.
 *
 * @param value - The field's raw value.
 * @param field - The field's name for the error message.
 * @returns The ids, or undefined when the field was not passed.
 */
function optionalIdList(value: unknown, field: string): number[] | undefined {
    if (value === undefined) {
        return undefined;
    }

    if (!Array.isArray(value) || value.length > MAX_IDS_PER_REQUEST) {
        invalid(`Field "${field}" must be an array of at most ${MAX_IDS_PER_REQUEST} ids`);
    }

    return value.map((id: unknown) => requirePositiveInteger(id, field));
}

/**
 * Validates a change of the access of a page.
 *
 * An id both let in and taken off in one request is refused rather than resolved by an
 * order nobody would guess; an empty change is refused as a request that asks nothing.
 *
 * @param body - The normalized request body.
 * @returns The change.
 */
export function validatePageAccessUpdatePayload(
    body: Record<string, unknown>
): IPageAccessUpdatePayload {
    assertKnownKeys(body, PAGE_ACCESS_UPDATE_KEYS);

    const payload: IPageAccessUpdatePayload = {
        addEditorIds: optionalIdList(body.addEditorIds, 'addEditorIds'),
        removeEditorIds: optionalIdList(body.removeEditorIds, 'removeEditorIds'),
        accessRestricted: optionalBoolean(body.accessRestricted, 'accessRestricted'),
        authorId:
            body.authorId === undefined
                ? undefined
                : requirePositiveInteger(body.authorId, 'authorId'),
    };

    if (Object.values(payload).every((value) => value === undefined)) {
        invalid('The change of the access is empty');
    }

    const removed = new Set(payload.removeEditorIds ?? []);

    if ((payload.addEditorIds ?? []).some((id) => removed.has(id))) {
        invalid('An account cannot be both added and removed in one request');
    }

    return payload;
}
