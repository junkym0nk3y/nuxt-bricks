import type { TBrickDemoValues } from './brick';
import type { TBrickItemFieldsConfig } from './itemFields';

export type { TBrickDemoValues } from './brick';
export type {
    IBrickAccordionFieldsConfig,
    IBrickGalleryFieldsConfig,
    TBrickRepeaterFields,
    TBrickAccordionFieldEditor,
    TBrickItemFieldsConfig,
} from './itemFields';

export interface IBrickFileStructure {
    category?: string;
    description?: string;
    values: Record<string, IBrickValues>;
    slots?: Record<string, IBrickSlotDefinition> | Array<string | IBrickSlotDefinition>;
}

export interface IBrickShowWhen {
    field: string;
    equals: TBrickDemoValues;
}

export interface IBrickValues {
    type:
        | 'select'
        | 'tabs'
        | 'switch'
        | 'input'
        | 'boolean'
        | 'interaction'
        | 'readonly'
        | 'image'
        | 'video'
        | 'file'
        | 'array'
        | 'object'
        | 'modal-select'
        | 'image-gallery'
        | 'repeater'
        | 'inline-content'
        | 'tags'
        | string;
    default?: TBrickDemoValues;
    defaultValue?: TBrickDemoValues;
    newValue?: TBrickDemoValues;
    desc?: string;
    vars?: TBrickDemoValues[];
    listDelimiter?: string;
    /**
     * Field configuration of a list editor: `{ title: true, tags: true }` for
     * image-gallery, `{ title: 'input', content: 'textarea' }` for accordion-items
     */
    fields?: TBrickItemFieldsConfig;
    /** When a prop with forceRender changes, the component is recreated entirely (for lazy loading) */
    forceRender?: boolean;
    /** Minimum value for number properties */
    min?: number;
    /** Maximum value for number properties */
    max?: number;
    /** Step for number properties */
    step?: number;
    showWhen?: IBrickShowWhen;
    /** Name of the property to store svgContent in when an SVG is picked from the gallery */
    svgContentProperty?: string;
    /**
     * Extensions a `file` property takes (`['pdf']`), without the dot. Unset — every
     * document of the media library (PDF, DOCX, XLSX).
     */
    accept?: string[];
    /** Unit suffix for the input (for example, 'rem') */
    unit?: string;
    /** Group name that folds the properties into a collapsible accordion */
    group?: string;
    /** The property supports responsive values per breakpoint */
    responsive?: boolean;
}

export interface IBrickSlotDefinition {
    /** Slot name — required in the array notation, in the Record notation it comes from the key */
    name?: string;
    label?: string;
    description?: string;
    allowMultiple?: boolean;
}

export interface IBrickExportModule {
    default?: unknown;
    brick?: {
        values?: Record<string, IBrickValues>;
        category?: string;
        description?: string;
        slots?: Record<string, IBrickSlotDefinition> | Array<string | IBrickSlotDefinition>;
        dataSources?: import('./dataSource').IBrickDataSource[];
    };
}

export type { IBrickDataSource, IBrickDataSourceParam } from './dataSource';
export type { IGalleryItem, IInlineContentSegment } from './content';
