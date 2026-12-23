/**
 * Field configuration of the list editors of brick properties (`fields` in a brick file).
 * Kept apart from `index.ts`: `brick.ts` needs these types, and `index.ts` imports `brick.ts`.
 * TypeScript takes such a type-only cycle, but `deps:check` counts type-only imports as well
 * (`tsPreCompilationDeps`) and fails on it.
 */

/**
 * Configuration of the additional fields of the image-gallery editor.
 */
export interface IBrickGalleryFieldsConfig {
    /** Whether to show the title field (default: true) */
    title?: boolean;
    /** Whether to show the caption field (default: false) */
    caption?: boolean;
    /** Whether to show the tags editor (default: false) */
    tags?: boolean;
}

/**
 * Editor of a text field of an accordion item: `rich` — the rich text editor with its
 * toolbar (the default), `input` — a one-line field, `textarea` — a multi-line field
 * without formatting. The last two write plain text and show a stored HTML value (the
 * rich editor wrote one) as its text.
 */
export type TBrickAccordionFieldEditor = 'rich' | 'input' | 'textarea';

/**
 * Configuration of the item fields of the accordion-items editor. An unset field, like
 * an unknown name, keeps the rich editor: the accordion of the package and the bricks
 * written before the option stay as they were.
 */
export interface IBrickAccordionFieldsConfig {
    title?: TBrickAccordionFieldEditor;
    content?: TBrickAccordionFieldEditor;
}

/**
 * A named field in a repeatable group. Only scalar fields are supported. The item
 * identity belongs to the editor and never appears as an editable field.
 */
export interface IBrickRepeaterField {
    type: 'input' | 'textarea' | 'image';
    desc: string;
    default?: string;
}

export type TBrickRepeaterFields = Record<string, IBrickRepeaterField>;

/** Field configuration of a list editor */
export type TBrickItemFieldsConfig =
    | IBrickGalleryFieldsConfig
    | IBrickAccordionFieldsConfig
    | TBrickRepeaterFields;
