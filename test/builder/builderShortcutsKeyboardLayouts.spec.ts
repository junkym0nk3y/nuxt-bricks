/**
 * Hotkeys of the builder under keyboard layouts other than the US one.
 *
 * The letter of a shortcut was compared with `event.key` alone. A layout without Latin
 * letters reports a letter of its own alphabet — with the Russian one on Windows, Ctrl+C
 * arrives as "с" — and copy, paste, undo and redo stayed silent there.
 */

// #region Imports
// Vitest
import { beforeEach, describe, expect, it, vi } from 'vitest';
// #endregion

// #region Mocks
const { storeMock } = vi.hoisted(() => ({
    storeMock: {
        selectedComponent: { id: 'component-1' } as { id: string } | null,
        copyComponentToClipboard: vi.fn(),
        pasteFromClipboard: vi.fn(),
        undo: vi.fn(),
        redo: vi.fn(),
        removeComponent: vi.fn(),
        deselectComponent: vi.fn(),
    },
}));

vi.mock('../../src/runtime/modules/builder/core/stores/components', () => ({
    useComponentsStore: () => storeMock,
}));

vi.mock('../../src/runtime/modules/builder/core/composables/useBuilderPermissions', () => ({
    useBuilderPermissions: () => ({ canEdit: { value: true } }),
}));
// #endregion

import { useBuilderShortcuts } from '../../src/runtime/modules/builder/app/composables/useBuilderShortcuts';

// #region Methods
/**
 * Builds a keydown with Ctrl held, fired outside of any field.
 *
 * @param key - Character the layout reports.
 * @param code - Physical key.
 * @param modifiers - Extra modifiers held.
 * @returns The event.
 */
function ctrlKey(
    key: string,
    code: string,
    modifiers: { shiftKey?: boolean; altKey?: boolean } = {}
): KeyboardEvent {
    return {
        key,
        code,
        ctrlKey: true,
        metaKey: false,
        shiftKey: modifiers.shiftKey ?? false,
        altKey: modifiers.altKey ?? false,
        defaultPrevented: false,
        preventDefault: vi.fn(),
        target: { tagName: 'DIV', isContentEditable: false, closest: () => null },
    } as unknown as KeyboardEvent;
}
// #endregion

beforeEach(() => {
    vi.clearAllMocks();
});

describe('builder hotkeys under keyboard layouts', () => {
    it('a layout without Latin letters falls back to the physical key', () => {
        const { handleKeyDown } = useBuilderShortcuts();

        handleKeyDown(ctrlKey('с', 'KeyC'));
        handleKeyDown(ctrlKey('м', 'KeyV'));
        handleKeyDown(ctrlKey('я', 'KeyZ'));
        handleKeyDown(ctrlKey('Я', 'KeyZ', { shiftKey: true }));

        expect(storeMock.copyComponentToClipboard).toHaveBeenCalledWith('component-1');
        expect(storeMock.pasteFromClipboard).toHaveBeenCalledOnce();
        expect(storeMock.undo).toHaveBeenCalledOnce();
        expect(storeMock.redo).toHaveBeenCalledOnce();
    });

    it('a Latin layout keeps what it prints, not the physical key', () => {
        // AZERTY puts Z where QWERTY has W; Dvorak prints ";" where QWERTY has Z
        const { handleKeyDown } = useBuilderShortcuts();

        handleKeyDown(ctrlKey('w', 'KeyZ'));
        handleKeyDown(ctrlKey(';', 'KeyZ'));
        expect(storeMock.undo).not.toHaveBeenCalled();

        handleKeyDown(ctrlKey('z', 'KeyW'));
        handleKeyDown(ctrlKey('Z', 'KeyW', { shiftKey: true }));
        expect(storeMock.undo).toHaveBeenCalledOnce();
        expect(storeMock.redo).toHaveBeenCalledOnce();
    });

    it('a letter of the Latin script beyond ASCII decides by itself', () => {
        // BÉPO prints "à" where QWERTY has Z
        const { handleKeyDown } = useBuilderShortcuts();

        handleKeyDown(ctrlKey('à', 'KeyZ'));

        expect(storeMock.undo).not.toHaveBeenCalled();
    });

    it('the physical key does not turn Ctrl+Alt into a shortcut', () => {
        // Windows keeps Ctrl and Alt on a combination the layout gives no AltGr character for
        const { handleKeyDown } = useBuilderShortcuts();

        handleKeyDown(ctrlKey('я', 'KeyZ', { altKey: true }));

        expect(storeMock.undo).not.toHaveBeenCalled();
    });
});
