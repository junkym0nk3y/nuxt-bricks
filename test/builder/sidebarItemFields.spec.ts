/**
 * Pins what tells the two kinds of `fields` apart and which stored values a plain field
 * shows as text: the output of the rich editor yes, plain text with tags typed in it no.
 */

// #region Imports
// Vitest
import { describe, expect, it } from 'vitest';

// Utils
import {
    readAccordionFields,
    readGalleryFields,
    toPlainFieldText,
} from '../../src/runtime/modules/builder/shell/sidebar/utils/itemFields';
// #endregion

describe('fields of the list editors', () => {
    it('gives each accordion field its editor and the rich one to anything else', () => {
        expect(readAccordionFields({ title: 'input', content: 'textarea' })).toEqual({
            title: 'input',
            content: 'textarea',
        });
        expect(readAccordionFields({ title: true, tags: true })).toEqual({
            title: 'rich',
            content: 'rich',
        });
    });

    it('reads the gallery switches and drops an accordion configuration', () => {
        expect(readGalleryFields({ title: false, tags: true })).toEqual({
            title: false,
            tags: true,
        });
        expect(readGalleryFields({ title: 'input' })).toBeUndefined();
    });
});

describe('a stored value in a plain field', () => {
    const richValue = '<p>Tom &amp; Jerry&nbsp;&#8381;</p><p>second<br>third</p>';

    it('shows the output of the rich editor as text, on one line or on several', () => {
        expect(toPlainFieldText('<p>до 7.2 млн ₽</p>', false)).toBe('до 7.2 млн ₽');
        expect(toPlainFieldText('<p>Question</p> (copy)', false)).toBe('Question (copy)');
        expect(toPlainFieldText(richValue, false)).toBe('Tom & Jerry\u00a0₽ second third');
        expect(toPlainFieldText(richValue, true)).toBe('Tom & Jerry\u00a0₽\nsecond\nthird');
    });

    it('leaves plain text as it is, entities and typed tags included', () => {
        expect(toPlainFieldText('a <b> &amp; c', false)).toBe('a <b> &amp; c');
        expect(toPlainFieldText('<p> opens it', false)).toBe('<p> opens it');
    });
});
