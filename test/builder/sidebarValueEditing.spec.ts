// #region Imports
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IPropertyDefinition } from '../../src/runtime/modules/common/types/brick';
import {
    coerceArrayValue,
    coerceNumberValue,
    coerceObjectValue,
} from '../../src/runtime/modules/builder/shell/sidebar/utils/propertyValueCoercion';
import {
    formatDisplayValue,
    formatPrimitiveArrayValue,
} from '../../src/runtime/modules/builder/shell/sidebar/utils/propertyFormatters';
// #endregion

const list: IPropertyDefinition = { name: 'items', type: 'array', label: 'Items', default: [] };
const structured = { ...list, default: [{ title: 'A' }] };

afterEach(() => {
    vi.restoreAllMocks();
});

describe('Sidebar property edits', () => {
    it('keeps decimal precision bounded and restores the current number on an empty edit', () => {
        expect(coerceNumberValue('1.23456', 0)).toBe(1.2346);
        expect(coerceNumberValue(0.1 + 0.2, 0)).toBe(0.3);
        expect(coerceNumberValue(true, 0)).toBe(1);
        expect(coerceNumberValue(' ', 12)).toBe(12);
        expect(coerceNumberValue('', undefined)).toBe(0);
        expect(coerceNumberValue(null, '25')).toBe(25);
        expect(coerceNumberValue({}, undefined)).toBe(0);
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        expect(coerceNumberValue('12px', 12)).toBeNull();
        expect(warn).toHaveBeenCalledOnce();
    });
    it('round trips simple lists using the current type before the default', () => {
        expect(coerceArrayValue(list, '1, 2, bad, , 4', [null, 1])).toEqual([1, 2, 4]);
        expect(coerceArrayValue({ ...list, default: [true] }, 'true,FALSE', undefined)).toEqual([
            true,
            false,
        ]);
        expect(coerceArrayValue({ ...list, default: [1] }, '1,02', ['id'])).toEqual(['1', '02']);
        expect(coerceArrayValue(list, 123, undefined)).toEqual(['123']);
        expect(coerceArrayValue(list, null, [])).toEqual([]);
        expect(coerceArrayValue({ ...list, default: null }, 'a,b', null)).toEqual(['a', 'b']);
        expect(formatDisplayValue([null, 1, true, undefined])).toBe(', 1, true, ');
        expect(formatPrimitiveArrayValue('a')).toBe('');
        expect(formatDisplayValue(10)).toBe('10');
        expect(formatDisplayValue(false)).toBe('false');
        expect(formatDisplayValue(undefined)).toBe('');
    });
    it('preserves commas in repeated records and rejects malformed JSON', () => {
        const rows = [{ title: 'A, B' }];
        expect(coerceArrayValue(structured, formatDisplayValue(rows), rows)).toEqual(rows);
        expect(coerceArrayValue(structured, rows, null)).toBe(rows);
        expect(coerceArrayValue(structured, '', undefined)).toEqual([]);
        expect(coerceArrayValue(structured, '{}', undefined)).toEqual([]);
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        expect(coerceArrayValue(structured, '[{', rows)).toBeNull();
        expect(coerceObjectValue(structured, '{', rows)).toBeNull();
        expect(error).toHaveBeenCalledTimes(2);
    });
    it('keeps the previous object on scalar JSON and distinguishes clearing it', () => {
        const current = { a: 1 };
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        expect(coerceObjectValue(structured, formatDisplayValue(current), null)).toEqual(current);
        expect(coerceObjectValue(structured, current, null)).toBe(current);
        expect(coerceObjectValue(structured, null, current)).toEqual({});
        expect(coerceObjectValue(structured, 'null', current)).toBe(current);
        expect(coerceObjectValue(structured, 1, null)).toBe(structured.default);
        expect(warn).toHaveBeenCalledTimes(2);
    });
});
