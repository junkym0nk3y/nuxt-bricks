import type { IPropertyDefinition, TBrickPropValue } from '../../../../../common/types/brick';
import type { IGalleryItem } from '../../../../../common/types/content';
import type { IAccordionItem } from '../../../../../layouts-blocks/types/blockProps';
import type {
    TBrickRepeaterFields,
    IBrickAccordionFieldsConfig,
    IBrickGalleryFieldsConfig,
    TBrickAccordionFieldEditor,
} from '../../../../../common/types/index';

export type TRepeaterImagePayload = {
    action: 'field';
    itemId: string;
    field: string;
};

export type TRepeaterItem = Record<string, string> & { id: string };

export interface IPropertyRepeaterEditorProps {
    modelValue: TRepeaterItem[];
    fields: TBrickRepeaterFields;
    label: string;
    disabled?: boolean;
}

export interface IPropertyRepeaterEditorEmits {
    'update:modelValue': [items: TRepeaterItem[]];
    openGallery: [payload: TRepeaterImagePayload];
}

interface ISelectOption {
    label: string;
    value: string;
}

export interface IComponentVariant {
    label: string;
    value: TBrickPropValue;
    disabled: boolean;
    placeholder?: string;
    specs?: ISelectOption[];
    facets?: string[];
    trueValue?: string | boolean;
    trueLabel?: string;
    falseValue?: string | boolean;
    falseLabel?: string;
    size?: 'small' | 'medium';
    property: IPropertyDefinition;
}

/**
 * Length ceiling of a text field in the properties panel: a text property of a block and
 * the title and caption of a gallery item.
 *
 * Above the 120 of the kit field: such fields take links as well (a button link with UTM
 * parameters, a document link in a gallery caption), and a media library address alone
 * runs past 120 characters. The native `maxlength` cut a pasted address at 120 without a
 * word, and the block went on to link to a file that does not exist.
 */
export const PROPERTY_TEXT_MAX_LENGTH = 300;

/**
 * Allow-list of the numeric spacing properties: a group made up entirely of them is
 * rendered by the composite box-model editor instead of flat inputs.
 */
export const SPACING_PROPERTY_NAMES: ReadonlySet<string> = new Set([
    'paddingTop',
    'paddingBottom',
    'paddingX',
    'paddingY',
    'marginTop',
    'marginBottom',
]);

/**
 * Names of the pair of numeric properties the panel draws as a single composite grid
 * size editor. These properties have no group, so the pair is intercepted right in
 * the flat list; a block with no `rows` (flex) falls outside the rule.
 */
export const GRID_SIZE_PROPERTY_NAMES = {
    columns: 'columns',
    rows: 'rows',
} as const;

/** The "columns/rows" pair of variants consumed by the grid size editor */
export interface IGridSizeVariants {
    columnsVariant: IComponentVariant;
    rowsVariant: IComponentVariant;
}

export const PROPERTY_EDITOR_ORDER = [
    'boolean',
    'switch',
    'select',
    'input',
    'textarea',
    'json',
    'tags',
    'color',
    'image-gallery',
    'accordion-items',
    'repeater',
    'image',
    'video',
    'file',
] as const;

export type TPropertyEditorType = (typeof PROPERTY_EDITOR_ORDER)[number];

export type TComponentVariantsMap = Record<TPropertyEditorType, IComponentVariant[]>;

export interface IPropertyVariantContext {
    property: IPropertyDefinition;
    componentProps: Record<string, unknown>;
    variants: TComponentVariantsMap;
}

export type TSpacingSideKey = 'top' | 'bottom' | 'left' | 'right';

/** Editable side of the box model: a stepper with a value */
export interface ISpacingStepperSlot {
    kind: 'stepper';
    side: TSpacingSideKey;
    variant: IComponentVariant;
    value: number;
}

/** Read-only mirror of the paired side (paddingX/paddingY are shown on both sides) */
interface ISpacingMirrorSlot {
    kind: 'mirror';
    side: TSpacingSideKey;
    value: number;
}

export type TSpacingSlot = ISpacingStepperSlot | ISpacingMirrorSlot;

export interface IPropertyImageGalleryEditorProps {
    modelValue?: IGalleryItem[];
    label?: string;
    /** Configuration of the extra fields (title, tags) */
    fields?: IBrickGalleryFieldsConfig;
    /** The editor is shown but takes no action */
    disabled?: boolean;
}

export interface IPropertyImageGalleryEditorEmits {
    'update:modelValue': [value: IGalleryItem[]];
    openGallery: [
        {
            action: 'append' | 'replace';
            itemIndex?: number;
            insertIndex?: number;
        },
    ];
}

export interface IPropertyMediaPickerProps {
    modelValue?: string;
    label?: string;
    type?: 'image' | 'video' | 'file';
    /** The picker is shown but takes no action */
    disabled?: boolean;
}

export interface IPropertyMediaPickerEmits {
    'update:modelValue': [value: string];
    openGallery: [];
}

export interface IPropertyAccordionItemsEditorProps {
    modelValue?: IAccordionItem[];
    label?: string;
    /** Editor of each text field of an item; an unset field keeps the rich editor */
    fields?: IBrickAccordionFieldsConfig;
    /** The editor is shown but takes no action */
    disabled?: boolean;
}

/** A text field of an accordion item card: which one, its editor and its captions */
export interface IAccordionItemFieldRow {
    key: keyof IAccordionItem;
    editor: TBrickAccordionFieldEditor;
    label: string;
    placeholder: string;
    /** Height of the rich editor area, in pixels */
    minHeight: number;
}

export interface IPropertyAccordionItemsEditorEmits {
    'update:modelValue': [value: IAccordionItem[]];
}

/** Kind of a token of the JSON highlight layer; `plain` is text the lexer did not recognize */
type TJsonTokenKind = 'key' | 'string' | 'number' | 'boolean' | 'null' | 'punctuation' | 'plain';

/** One token of the highlight layer: its kind and the text as it stands in the field */
export interface IJsonHighlightToken {
    kind: TJsonTokenKind;
    text: string;
}

export interface IPropertyJsonEditorProps {
    modelValue?: unknown;
    label?: string;
}

export interface IPropertyJsonEditorEmits {
    'update:modelValue': [value: unknown];
}
