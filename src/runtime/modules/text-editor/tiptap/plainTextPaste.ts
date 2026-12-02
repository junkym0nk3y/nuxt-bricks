// #region Imports
// Tiptap
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
// #endregion

/**
 * Clipboard type the editors of the builder add to what they copy. It is the only sign
 * that tells their own HTML from somebody else's: `data-pm-slice` marks the copies of any
 * ProseMirror editor, Confluence or another TipTap application included.
 */
const BRICKS_RICH_TEXT_CLIPBOARD_TYPE = 'application/x-bricks-rich-text';

const plainTextPasteKey = new PluginKey('plainTextPaste');

/**
 * Line breaks closing the plain text. Word ends the text of whole copied paragraphs with
 * their last paragraph mark, and ProseMirror turns every line into a paragraph: the break
 * at the end became an empty paragraph, and the tail of the paragraph under the cursor
 * moved into it ("Hello |world" pasted with "A\r\n" gave "Hello A" and "world" apart).
 */
const TRAILING_LINE_BREAKS = /(?:\r\n?|\n)+$/;

/**
 * Pastes content from outside the builder as plain text, the way Shift+Mod+V does.
 *
 * HTML from Word or Google Docs carries its fonts, sizes, colors and spacing inline, and
 * the font, color and spacing extensions parse every one of them: the pasted text kept the
 * look of the document it came from instead of the page. Lines of the plain text become
 * paragraphs, and the text takes the marks at the cursor.
 *
 * A copy out of an editor of the builder keeps its formatting: cutting a link or a bold
 * phrase to move it inside the text would otherwise strip it. Such a copy is told apart
 * by `BRICKS_RICH_TEXT_CLIPBOARD_TYPE`, which a listener adds after ProseMirror has
 * written the clipboard; ProseMirror clears the clipboard data before writing it, so the
 * type cannot be set from a `handleDOMEvents` handler, which runs first.
 *
 * A clipboard without plain text (an image copied out of a browser, HTML a program puts
 * there alone) is left to the default paste. The paste rules of the marks, which would
 * read `*text*` in the pasted text as italic, are switched off where the editor is built
 * (`createTiptapEditor`).
 */
export const PlainTextPaste = Extension.create({
    name: 'plainTextPaste',

    addProseMirrorPlugins() {
        // `pasteText` runs the paste handlers again, this one included
        let isPastingText = false;

        return [
            new Plugin({
                key: plainTextPasteKey,

                props: {
                    handlePaste(view, event) {
                        const data = event.clipboardData;
                        if (
                            isPastingText ||
                            !data ||
                            data.getData(BRICKS_RICH_TEXT_CLIPBOARD_TYPE) !== ''
                        ) {
                            return false;
                        }

                        const raw = data.getData('text/plain');
                        if (!raw) {
                            return false;
                        }

                        // Nothing but line breaks stays as it is: ProseMirror pastes them
                        // as empty paragraphs
                        const text = raw.replace(TRAILING_LINE_BREAKS, '') || raw;

                        isPastingText = true;
                        try {
                            view.pasteText(text, event);
                        } finally {
                            isPastingText = false;
                        }

                        return true;
                    },
                },

                view(editorView) {
                    /**
                     * Marks a copy written by ProseMirror as one of the builder.
                     *
                     * @param event - Copy or cut event of the editor.
                     */
                    function markOwnCopy(event: ClipboardEvent): void {
                        if (event.defaultPrevented && event.clipboardData) {
                            event.clipboardData.setData(BRICKS_RICH_TEXT_CLIPBOARD_TYPE, '1');
                        }
                    }

                    editorView.dom.addEventListener('copy', markOwnCopy);
                    editorView.dom.addEventListener('cut', markOwnCopy);

                    return {
                        destroy() {
                            editorView.dom.removeEventListener('copy', markOwnCopy);
                            editorView.dom.removeEventListener('cut', markOwnCopy);
                        },
                    };
                },
            }),
        ];
    },
});
