import type { Component } from 'vue';
import type {
    IPropertyDefinition,
    IDeviceVisibilityConfig,
    TBricksDeviceKey,
    TBrickPropValue,
} from '../../../../common/types/brick';
import type {
    TComponentVariantsMap,
    TRepeaterImagePayload,
    IComponentVariant,
    IGridSizeVariants,
    TPropertyEditorType,
    TSpacingSlot,
} from '../components/property-editors/types';

/**
 * Array of property values fit for the comma-separated input: primitives, plus the holes
 * a schema is free to carry. The holes are part of the type on purpose — the check that
 * produces such an array lets `null` and `undefined` through, and a narrower type would
 * promise the consumer a solid array it never gets.
 */
export type TPrimitiveArrayValue = Array<string | number | boolean | null | undefined>;

export type TInlineGalleryPayload =
    | TRepeaterImagePayload
    | {
          action: 'append' | 'replace';
          insertIndex?: number;
          itemIndex?: number;
      };

export type TMediaContext =
    | {
          kind: 'property';
          property: IPropertyDefinition;
      }
    | ({
          kind: 'image-gallery';
          property: IPropertyDefinition;
      } & Exclude<TInlineGalleryPayload, TRepeaterImagePayload>)
    | ({
          kind: 'repeater';
          property: IPropertyDefinition;
          componentId: string;
      } & TRepeaterImagePayload);

/** Shared property handlers passed down into the editors of the panel */
export interface ISidebarPropertyHandlers {
    handleChangeValues: (property: IPropertyDefinition, value: TBrickPropValue) => void;
    handleOpenMediaGallery: (
        property: IPropertyDefinition,
        payload?: TInlineGalleryPayload
    ) => void;
}

export interface ISidebarPropertyEditorsProps extends ISidebarPropertyHandlers {
    componentEditors: Record<TPropertyEditorType, Component>;
    componentVariants: TComponentVariantsMap;
    /**
     * The device scope the panel is showing values for. It is part of the key of every
     * editor row rather than decoration: a scope with no override of its own shows the
     * inherited value, that is a value INDISTINGUISHABLE from the previous scope, and
     * an editor holding an unfinished draft (the JSON field, for one) would carry it
     * across the switch and write it into the new scope on the next valid keystroke.
     */
    deviceScope: TBricksDeviceKey;
    orderedPropertyNames?: string[];
    fullWidthValue: boolean;
    showFullWidthControl: boolean;
    isHiddenValue: boolean;
    deviceVisibilityValue: IDeviceVisibilityConfig;
    handleToggleFullWidth: (value: boolean) => void;
    handleToggleHidden: (value: boolean) => void;
    handleToggleDeviceVisibility: (device: TBricksDeviceKey, value: boolean) => void;
    htmlIdValue: string;
    handleSetHtmlId: (htmlId: string) => void;
    propertyOrder?: readonly TPropertyEditorType[];
}

/**
 * One row of the properties panel: the kind of editor it is drawn with and the variant
 * that carries the value and the definition behind it.
 */
export interface ISidebarPropertyEditorItem {
    type: TPropertyEditorType;
    componentData: IComponentVariant;
}

export interface ISidebarPropertyEditorRowProps extends ISidebarPropertyHandlers {
    type: TPropertyEditorType;
    variant: IComponentVariant;
    componentEditors: Record<TPropertyEditorType, Component>;
}

export interface ISidebarPropertySpacingEditorProps {
    /**
     * Variants of the spacing properties of the group (paddingTop, paddingBottom,
     * paddingX, paddingY, marginTop, marginBottom)
     */
    items: IComponentVariant[];
    handleChangeValues: (property: IPropertyDefinition, value: TBrickPropValue) => void;
}

export interface ISidebarPropertyGridSizeEditorProps extends IGridSizeVariants {
    handleChangeValues: (property: IPropertyDefinition, value: TBrickPropValue) => void;
}

export interface ISidebarPropertySpacingEditorSideEmits {
    step: [direction: 1 | -1];
    'start-edit': [];
    'commit-edit': [];
    'cancel-edit': [];
    'update:editingValue': [value: string];
}

export interface ISidebarPropertySpacingEditorSideProps {
    /** Slot of a box-model side: a stepper, or a read-only mirror of the paired side */
    item: TSpacingSlot;
    /** Whether the inline input of this side is active */
    isEditing?: boolean;
    /** Current text of the inline input (v-model:editing-value) */
    editingValue?: string;
    /** Vertical layout of the stepper (the left side of the box model) */
    vertical?: boolean;
}
