// #region Imports
// Types
import type { TRepeaterItem } from '../components/property-editors/types';
import type {
    IBrickAccordionFieldsConfig,
    IBrickGalleryFieldsConfig,
    TBrickAccordionFieldEditor,
    TBrickItemFieldsConfig,
    TBrickRepeaterFields,
} from '../../../../common/types/index';
// #endregion

// #region Constants
/** Editors an accordion field can be given; any other value keeps the rich one */
const ACCORDION_FIELD_EDITORS = [
    'rich',
    'input',
    'textarea',
] as const satisfies readonly TBrickAccordionFieldEditor[];

/** Editor of an accordion field nothing configures */
const DEFAULT_ACCORDION_FIELD_EDITOR: TBrickAccordionFieldEditor = 'rich';

/** Names of the blocks the output of the rich editor opens and closes with */
const RICH_BLOCK_TAGS = 'p|div|h[1-6]|ul|ol|blockquote|pre';

/**
 * What the rich editor writes: a run of blocks, opening with a block and closing one. Any
 * tag at all would be a wider test, and it would eat a `<b>` typed into the plain field as
 * text. The opening alone would empty the field while a person types `<p>` at its start:
 * the field shows what `toPlainFieldText` returns. The closing need not end the value: the
 * copy of an item in the rich mode glues its suffix past the last paragraph. A complete
 * block typed by hand still reads as rich and shows as its text, the way a page renders it.
 */
const RICH_TEXT_PATTERN = new RegExp(
    `^\\s*<(?:${RICH_BLOCK_TAGS}|hr)[\\s/>][\\s\\S]*(?:</(?:${RICH_BLOCK_TAGS})>|<hr\\s*/?>)`,
    'i'
);

/** The end of a block or a line break of the rich editor: a line break of the text */
const LINE_END_PATTERN = /<\/(?:p|div|li|h[1-6]|blockquote|pre)>|<br\s*\/?>/gi;

const TAG_PATTERN = /<[^>]*>/g;

const ENTITY_PATTERN = /&(#x[\da-f]+|#\d+|[a-z]+);/gi;

/** Named entities of HTML text; the numeric references are decoded as well */
const NAMED_ENTITIES: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: '\u00a0',
};
// #endregion

// #region Methods
/**
 * The panel and the picker must address the same row, including when a legacy value
 * falls back to defaults. Repair missing or duplicate keys without mutating the schema.
 */
export function readRepeaterItems(value: unknown, fallback: unknown): TRepeaterItem[] {
    const rows = Array.isArray(value) ? value : Array.isArray(fallback) ? fallback : [];
    const ids = new Set<string>();
    const items: TRepeaterItem[] = [];

    for (const [index, row] of rows.entries()) {
        if (!row || typeof row !== 'object' || Array.isArray(row)) {
            continue;
        }

        let id = typeof row.id === 'string' && row.id.trim() ? row.id : `row-${index}`;
        while (ids.has(id)) {
            id += '-copy';
        }
        ids.add(id);
        items.push({ ...row, id });
    }
    return items;
}

/**
 * Reject the other list configurations and keys which must never be item fields.
 */
export function readRepeaterFields(fields?: TBrickItemFieldsConfig): TBrickRepeaterFields {
    const result: TBrickRepeaterFields = {};
    for (const [name, field] of Object.entries(fields ?? {})) {
        if (name === 'id' || Object.hasOwn(Object.prototype, name) || name === 'prototype') {
            continue;
        }
        if (
            field &&
            typeof field === 'object' &&
            typeof field.desc === 'string' &&
            ['input', 'textarea', 'image'].includes(field.type)
        ) {
            result[name] = field;
        }
    }
    return result;
}

/**
 * Whether a value names an editor of an accordion field.
 *
 * @param value - Value from the brick file.
 * @returns Whether it is one of the known editors.
 */
function isAccordionFieldEditor(value: unknown): value is TBrickAccordionFieldEditor {
    return ACCORDION_FIELD_EDITORS.some((editor) => editor === value);
}

/**
 * Reads the editors of the accordion item fields from `fields`.
 *
 * One `fields` key serves the gallery and the accordion, and its values tell them apart:
 * switches for the gallery, editor names here. A field that is unset or holds anything
 * else keeps the rich editor, so the accordion of the package and the bricks written
 * before the option stay as they were.
 *
 * @param fields - `fields` of the property.
 * @returns The editor of each field.
 */
export function readAccordionFields(
    fields: TBrickItemFieldsConfig | undefined
): Required<IBrickAccordionFieldsConfig> {
    const source: Partial<Record<keyof IBrickAccordionFieldsConfig, unknown>> = fields ?? {};

    return {
        title: isAccordionFieldEditor(source.title) ? source.title : DEFAULT_ACCORDION_FIELD_EDITOR,
        content: isAccordionFieldEditor(source.content)
            ? source.content
            : DEFAULT_ACCORDION_FIELD_EDITOR,
    };
}

/**
 * Whether a field configuration holds switches only, as the gallery one does.
 *
 * @param fields - `fields` of the property.
 * @returns Whether every value is a switch.
 */
function isGalleryFieldsConfig(
    fields: TBrickItemFieldsConfig
): fields is IBrickGalleryFieldsConfig {
    return Object.values(fields).every((value) => typeof value === 'boolean');
}

/**
 * Reads the switches of the gallery fields from `fields`. A configuration with values
 * other than switches is the accordion one and reads as unset: the gallery keeps its
 * defaults.
 *
 * @param fields - `fields` of the property.
 * @returns The switches, or nothing.
 */
export function readGalleryFields(
    fields: TBrickItemFieldsConfig | undefined
): IBrickGalleryFieldsConfig | undefined {
    return fields && isGalleryFieldsConfig(fields) ? fields : undefined;
}

/**
 * Turns the entities of a text back into characters. An unknown entity stays as it is.
 *
 * @param text - Text without tags.
 * @returns The text with the characters in place of the entities.
 */
function decodeEntities(text: string): string {
    return text.replace(ENTITY_PATTERN, (entity: string, name: string) => {
        if (!name.startsWith('#')) {
            return NAMED_ENTITIES[name.toLowerCase()] ?? entity;
        }

        const isHex = name[1] === 'x' || name[1] === 'X';
        const code = isHex
            ? Number.parseInt(name.slice(2), 16)
            : Number.parseInt(name.slice(1), 10);
        return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    });
}

/**
 * Shows a stored field value as plain text for an input or a textarea.
 *
 * Plain text comes back as it is: an `&amp;` someone typed stays those five characters.
 * The output of the rich editor (it wrote the value before the field became plain) loses
 * its tags: the end of a paragraph or a `<br>` turns into a line break, or into a space in
 * a one-line field, and the entities into characters. The value is shown, not rewritten:
 * it turns into plain text with the first edit.
 *
 * @param value - Stored value of the field.
 * @param isMultiline - Whether the field keeps line breaks.
 * @returns The text of the value.
 */
export function toPlainFieldText(value: string, isMultiline: boolean): string {
    if (!RICH_TEXT_PATTERN.test(value)) {
        return value;
    }

    const text = decodeEntities(value.replace(LINE_END_PATTERN, '\n').replace(TAG_PATTERN, ''));
    const lines = text
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length > 0);

    return lines.join(isMultiline ? '\n' : ' ');
}
// #endregion
