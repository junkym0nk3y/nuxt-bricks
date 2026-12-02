/**
 * @vitest-environment happy-dom
 *
 * Paste into the rich-text editor: HTML from outside the builder (Word, Google Docs)
 * arrives as plain text, while a copy out of an editor of the builder keeps its marks.
 */

// #region Imports
// Vitest
import { afterEach, describe, expect, it } from 'vitest';

// Tiptap
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TextStyle } from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import FontFamily from '@tiptap/extension-font-family';

// Extensions
import { PlainTextPaste } from '../../src/runtime/modules/text-editor/tiptap/plainTextPaste';

// Utils
import { createTiptapEditor } from '../../src/runtime/modules/text-editor/utils/createTiptapEditor';
// #endregion

/** HTML of the kind Word puts on the clipboard: inline fonts, colors and a bold run. */
const WORD_HTML =
    '<p class="MsoNormal" style="font-family:Calibri;color:#c00000">' +
    '<b><span style="font-family:Calibri">First</span></b> line</p>' +
    '<p class="MsoNormal"><span style="color:#c00000">Second line</span></p>';

let editor: Editor | null = null;

/**
 * Creates an editor with the extensions that parse inline styles, mounted into the document.
 *
 * @param content - Initial HTML.
 * @returns The editor.
 */
function createEditor(content: string): Editor {
    const element = document.createElement('div');
    document.body.append(element);
    editor = new Editor({
        element,
        content,
        extensions: [StarterKit, TextStyle, Color, FontFamily, PlainTextPaste],
    });

    return editor;
}

/**
 * Dispatches a clipboard event on the editable element of the editor.
 *
 * @param target - Editor to dispatch the event on.
 * @param type - Event type.
 * @param clipboardData - Clipboard contents the event carries.
 */
function dispatchClipboard(
    target: Editor,
    type: 'copy' | 'paste',
    clipboardData: DataTransfer
): void {
    target.view.dom.dispatchEvent(
        new ClipboardEvent(type, { clipboardData, bubbles: true, cancelable: true })
    );
}

afterEach(() => {
    editor?.destroy();
    editor = null;
    document.body.innerHTML = '';
});

describe('PlainTextPaste', () => {
    it('pastes HTML from outside the builder as plain lines without styles or a closing break', () => {
        const target = createEditor('<p>Before after</p>');
        target.commands.setTextSelection(8);
        const clipboard = new DataTransfer();
        clipboard.setData('text/html', WORD_HTML);
        clipboard.setData('text/plain', 'First line\r\nSecond line\r\n');

        dispatchClipboard(target, 'paste', clipboard);

        expect(target.getHTML()).toBe('<p>Before First line</p><p>Second lineafter</p>');
    });

    it('keeps the marks of a copy made in an editor of the builder', () => {
        const source = createEditor('<p><strong>Bold</strong> text</p>');
        source.commands.selectAll();
        const clipboard = new DataTransfer();
        dispatchClipboard(source, 'copy', clipboard);
        source.destroy();

        const target = createEditor('<p></p>');
        dispatchClipboard(target, 'paste', clipboard);

        expect(target.getHTML()).toBe('<p><strong>Bold</strong> text</p>');
    });

    it('keeps the characters of pasted markup, while an address still becomes a link', async () => {
        const { editor: target } = await createTiptapEditor({ content: '<p></p>' });
        editor = target;
        const element = document.createElement('div');
        document.body.append(element);
        target.mount(element);
        const clipboard = new DataTransfer();
        clipboard.setData('text/plain', 'Price *with discount* ~~old~~ at https://example.com');

        dispatchClipboard(target, 'paste', clipboard);

        expect(target.getHTML()).toBe(
            '<p>Price *with discount* ~~old~~ at ' +
                '<a href="https://example.com">https://example.com</a></p>'
        );
    });
});
