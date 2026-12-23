// @vitest-environment happy-dom
// #region Imports
import { describe, it, expect, vi } from 'vitest';
import {
    validateHex,
    normalizeHex,
    convertRemToPx,
} from '../../src/runtime/modules/common/utils/main';
import {
    animateFlowPlaceholder,
    applyDropEffect,
    measureDragSize,
    clearDropRefusalMarks,
} from '../../src/runtime/modules/common/utils/dragAndDrop';
// #endregion

describe('Editor values', () => {
    it('accepts RGB and RRGGBB and expands short values without losing case-insensitive digits', () => {
        for (const hex of ['', '#abcd', '12345g', '12345678']) {
            expect(validateHex(hex)).toBe(false);
        }
        for (const hex of ['#AbC', 'Aa00Bb']) {
            expect(validateHex(hex)).toBe(true);
        }
        expect(normalizeHex('#AbC')).toBe('#AABBCC');
        expect(normalizeHex('ff')).toBe('#0000FF');
        expect(normalizeHex('')).toBe('#000000');
        expect(convertRemToPx('bad')).toBe(0);
        expect(convertRemToPx(2, 16)).toBe(32);
    });
    it('moves placed bricks, copies library bricks and rejects unrelated drags', () => {
        for (const [type, effect] of [
            ['component-id', 'move'],
            ['application/json', 'copy'],
            ['text/plain', 'none'],
        ]) {
            const transfer = { types: [type], dropEffect: 'none' };
            expect(applyDropEffect({ dataTransfer: transfer } as unknown as DragEvent)).toBe(
                effect !== 'none'
            );
            expect(transfer.dropEffect).toBe(effect);
        }
        expect(applyDropEffect({ dataTransfer: null } as DragEvent)).toBe(false);
    });
    it('clears refusal feedback and animates the placeholder only when it moves', () => {
        const element = document.createElement('div');
        document.body.append(element);
        element.setAttribute('data-layout-drop-refusal', 'true');
        clearDropRefusalMarks();
        expect(element.hasAttribute('data-layout-drop-refusal')).toBe(false);
        const rect = new DOMRect(10, 20, 90, 45);
        element.getBoundingClientRect = () => rect;
        const animate = vi.fn();
        element.animate = animate;
        animateFlowPlaceholder(element, null);
        animateFlowPlaceholder(element, rect);
        expect(animate).toHaveBeenCalledOnce();
        animateFlowPlaceholder(element, new DOMRect(20, 12));
        expect(animate).toHaveBeenLastCalledWith(
            [{ transform: 'translate(10px, -8px)' }, { transform: 'none' }],
            expect.anything()
        );
        expect(measureDragSize(null).isFullWidth).toBe(false);
        expect(measureDragSize(element)).toMatchObject({ width: 90, height: 45 });
        element.remove();
        expect(measureDragSize(element).isFullWidth).toBe(true);
    });
});
