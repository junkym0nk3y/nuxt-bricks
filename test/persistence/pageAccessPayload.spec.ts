// #region Imports
import { describe, expect, it } from 'vitest';
import { validatePageAccessUpdatePayload as validate } from '../../src/runtime/modules/persistence/server/utils/pageAccessValidation';
// #endregion

describe('Page access update', () => {
    it('accepts a transfer with disjoint lists and preserves explicit false', () => {
        const payload = {
            authorId: 10,
            addEditorIds: [5, 6],
            removeEditorIds: [7],
            accessRestricted: false,
        };
        expect(validate(payload)).toEqual(payload);
        expect(validate({ accessRestricted: true }).addEditorIds).toBeUndefined();
        expect(
            validate({ addEditorIds: Array.from({ length: 100 }, (_, i) => i + 1) }).addEditorIds
        ).toHaveLength(100);
    });
    it.each([
        {},
        { extra: true },
        { accessRestricted: 'true' },
        { authorId: 0 },
        { removeEditorIds: [-1] },
        { addEditorIds: 4 },
        { addEditorIds: Array(101).fill(1) },
        { addEditorIds: [1, 2], removeEditorIds: [2] },
    ])('rejects invalid changes %j', (payload) => {
        expect(() => validate(payload)).toThrow();
    });
});
