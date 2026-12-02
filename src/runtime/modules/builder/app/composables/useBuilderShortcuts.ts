// #region Imports
// Pinia
import { useComponentsStore } from '../../core/stores/components';

// Composables
import { useBuilderPermissions } from '../../core/composables/useBuilderPermissions';
// #endregion

/** A character a Latin layout prints: printable ASCII or a letter of the Latin script */
const LATIN_LAYOUT_CHARACTER = /^[\x20-\x7E\p{Script=Latin}]$/u;

/**
 * The hotkeys of the builder: Delete/Backspace (removal), Ctrl/Cmd+C/V (copy and
 * paste), Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z (undo/redo), Escape (dropping the
 * selection → hiding the properties panel). It returns the handler for the
 * `keydown` on window — subscribing and unsubscribing is the caller's (the
 * composition root's).
 *
 * A role without the editing right is left with Escape alone: the keyboard is a
 * path around the interface, and hidden buttons are not enough against it (Ctrl+V
 * would paste a block onto a canvas that carries no visible editing button at all).
 */
export function useBuilderShortcuts() {
    const componentsStore = useComponentsStore();
    const { canEdit } = useBuilderPermissions();

    /**
     * Checks whether a keyboard event is to be ignored.
     *
     * Ignored are the events inside input fields, text areas and editable elements,
     * as well as everything that happens inside an open dialog.
     *
     * The dialogs are not a belt-and-braces measure: the handler sits on window
     * while the modals are teleported into body, so Delete on a button of theirs
     * ("Cancel" in the create-page window, for one) used to remove the block
     * selected on the canvas behind the modal, and Ctrl/Cmd+Z used to edit a canvas
     * that is not visible on the screen.
     *
     * @param target - The HTML element the event happened on.
     * @returns true when the event is to be ignored.
     */
    function shouldIgnoreKeyEvent(target: HTMLElement): boolean {
        return (
            target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable ||
            Boolean(target.closest('[role="dialog"], [role="alertdialog"]'))
        );
    }

    /**
     * Checks whether a keyboard event carries the given letter of a shortcut.
     *
     * A character a Latin layout printed decides by itself: Ctrl+Z stays on the key a French
     * or a Dvorak layout puts Z on, and the keys sitting where QWERTY has Z, C and V stay
     * what they print — ";" of Dvorak, "à" and "." of BÉPO — instead of turning into a second
     * undo or paste. A layout of another script reports a character of its own: with the
     * Russian one on Windows, Ctrl+C arrives as the Cyrillic Es, and copy, paste, undo and
     * redo used to stay silent. Only such a character, or a key name like "Process", leaves
     * the decision to the physical key.
     *
     * And only without Alt: the physical key brings back the plain shortcut, it does not
     * add new ones. Windows keeps Ctrl and Alt on a combination the layout gives no AltGr
     * character for, so Ctrl+Alt+Z of the Russian layout would turn into an undo.
     *
     * @param event - The keyboard event.
     * @param letter - Lowercase Latin letter of the shortcut.
     * @returns true when the event carries the letter.
     */
    function isShortcutLetter(event: KeyboardEvent, letter: string): boolean {
        const key = event.key.toLowerCase();

        if (LATIN_LAYOUT_CHARACTER.test(key)) {
            return key === letter;
        }

        return !event.altKey && event.code === `Key${letter.toUpperCase()}`;
    }

    /**
     * Handles the hotkey removing a component (Delete/Backspace).
     *
     * @param event - The keyboard event.
     * @returns true when the event has been handled.
     */
    function handleDeleteShortcut(event: KeyboardEvent): boolean {
        if (event.key !== 'Delete' && event.key !== 'Backspace') {
            return false;
        }
        if (!componentsStore.selectedComponent) {
            return false;
        }
        event.preventDefault();
        componentsStore.removeComponent(componentsStore.selectedComponent.id);
        return true;
    }

    /**
     * Handles the hotkey copying a component (Ctrl/Cmd+C).
     *
     * @param event - The keyboard event.
     * @returns true when the event has been handled.
     */
    function handleCopyShortcut(event: KeyboardEvent): boolean {
        if (!(event.ctrlKey || event.metaKey) || !isShortcutLetter(event, 'c')) {
            return false;
        }
        if (!componentsStore.selectedComponent) {
            return false;
        }
        event.preventDefault();
        componentsStore.copyComponentToClipboard(componentsStore.selectedComponent.id);
        return true;
    }

    /**
     * Handles the hotkey pasting a component (Ctrl/Cmd+V).
     *
     * @param event - The keyboard event.
     * @returns true when the event has been handled.
     */
    function handlePasteShortcut(event: KeyboardEvent): boolean {
        if (!(event.ctrlKey || event.metaKey) || !isShortcutLetter(event, 'v')) {
            return false;
        }
        event.preventDefault();
        componentsStore.pasteFromClipboard();
        return true;
    }

    /**
     * Handles Escape: drops the selection of a component (the properties panel
     * leaves).
     *
     * @param event - The keyboard event.
     * @returns true when the event has been handled.
     */
    function handleEscapeShortcut(event: KeyboardEvent): boolean {
        if (event.key !== 'Escape') {
            return false;
        }
        // The event has been handled already (by the closing of a modal, for one)
        // — the selection is not dropped
        if (event.defaultPrevented) {
            return true;
        }
        if (!componentsStore.selectedComponent) {
            return false;
        }
        componentsStore.deselectComponent();
        return true;
    }

    /**
     * Handles the undo/redo hotkeys (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z).
     *
     * @param event - The keyboard event.
     */
    function handleUndoRedoShortcut(event: KeyboardEvent): void {
        if (!(event.ctrlKey || event.metaKey) || !isShortcutLetter(event, 'z')) {
            return;
        }
        event.preventDefault();
        if (event.shiftKey) {
            componentsStore.redo();
            return;
        }
        componentsStore.undo();
    }

    /**
     * The main handler of the keyboard events. It delegates the handling to the
     * specialized functions depending on the key that was pressed.
     *
     * @param event - The keyboard event.
     */
    function handleKeyDown(event: KeyboardEvent): void {
        const target = event.target as HTMLElement;
        if (shouldIgnoreKeyEvent(target)) {
            return;
        }
        if (!canEdit.value) {
            // Escape merely drops the selection — the only thing available anyway
            handleEscapeShortcut(event);
            return;
        }
        if (handleDeleteShortcut(event)) {
            return;
        }
        if (handleCopyShortcut(event)) {
            return;
        }
        if (handlePasteShortcut(event)) {
            return;
        }
        if (handleEscapeShortcut(event)) {
            return;
        }
        handleUndoRedoShortcut(event);
    }

    return { handleKeyDown };
}
