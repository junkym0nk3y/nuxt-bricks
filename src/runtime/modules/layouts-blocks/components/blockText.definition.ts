// Types
import type { IBlockCanvasContext, IBlockDefinition, IBlockRenderContext } from '../types/registry';

// Vue
import { h, defineAsyncComponent, type VNode } from 'vue';

// Utils
import { coerceBlockProps } from '../utils/propertyCoercion';
import { hasOwnKey } from '../../common/utils/safeRecord';
import {
    gridPlacementStyle,
    hasResponsiveValue,
    makeResponsiveVars,
    toSignedRem,
} from '../utils/responsiveVars';

// Components
// Async import (the blockSlider pattern): the registry is imported by the bricks-styles
// plugin on every page, and a static .vue import would drag the component (and the xss
// sanitizer with it) into the entry bundle of every page of the consumer. The canvas uses
// the eager version out of canvasBlockComponents.ts.
const BlockText = defineAsyncComponent(() => import('./BlockText.vue'));

/** Panel properties of Text: the props BlockText declares, `componentId` aside */
const TEXT_PROPERTIES: IBlockDefinition['properties'] = [
    {
        name: 'content',
        type: 'textarea',
        label: 'bricks.blocks.text.props.content.label',
        default: '',
    },
    {
        name: 'marginTop',
        responsive: true,
        type: 'number',
        label: 'bricks.blocks.text.props.marginTop.label',
        default: 0,
        step: 0.2,
        unit: 'rem',
        group: 'bricks.blocks.text.groups.spacing',
    },
    {
        name: 'marginBottom',
        responsive: true,
        type: 'number',
        label: 'bricks.blocks.text.props.marginBottom.label',
        default: 0,
        step: 0.2,
        unit: 'rem',
        group: 'bricks.blocks.text.groups.spacing',
    },
];

/**
 * Picks the props of the declared properties out of the props of a schema.
 *
 * A key BlockText does not declare falls through onto its root element as an attribute,
 * on the canvas and on the published page alike: the overrides turned into
 * `responsive="[object Object]"`, and a `fontSize` saved while Text still had the
 * property — every block added back then has one — into `fontsize="1.8"`.
 *
 * @param props - Props of the schema component.
 * @returns The props BlockText declares.
 */
function pickTextProps(props: Record<string, unknown>): Record<string, unknown> {
    const picked: Record<string, unknown> = {};

    for (const property of TEXT_PROPERTIES) {
        if (hasOwnKey(props, property.name)) {
            picked[property.name] = props[property.name];
        }
    }

    return picked;
}

/**
 * Published render of Text: the canvas component without the editor chrome, so it is
 * rendered directly.
 *
 * @param ctx - Render context of the published page.
 * @returns Text VNode.
 */
function renderTextPublished(ctx: IBlockRenderContext): VNode {
    const { component, definition, extraClasses, extraAttrs, styles } = ctx;
    // Both surfaces used to read the raw schema here — the canvas binds `boundProps`
    // and builds the same variables out of the same untouched object — so neither
    // consulted the descriptor, and a value it rejects (a number of Infinity) reached
    // the variables of the block in the editor and on the page alike. Coercion never
    // adds a property the schema lacks.
    const componentProps = coerceBlockProps(
        definition.properties,
        component.props as Record<string, unknown>
    );
    const style: Record<string, string> = {
        ...gridPlacementStyle(component),
        ...buildTextSpacingVars(componentProps),
    };

    return h(BlockText, {
        ...pickTextProps(componentProps),
        key: component.id,
        id: component.htmlId || undefined,
        class: [styles.bricksText, ...extraClasses],
        style,
        // The attribute is mandatory: it is what the generated rule that selects the
        // per-device margins matches on (`[data-bricks-layout="text"]`)
        'data-bricks-layout': 'text',
        ...extraAttrs,
    });
}

/**
 * Computes the per-device margin variables of Text.
 *
 * The margins live in variables rather than in the props of the component: the value of
 * the device is picked by the generated CSS rule, one rule for the canvas sheet and one
 * for the width of the published page, so both surfaces read one table instead of each
 * folding the overrides on its own.
 *
 * @param props - Block props coerced against the property definitions, `responsive`
 *   included.
 * @returns CSS variables of the margins.
 */
function buildTextSpacingVars(props: Record<string, unknown>): Record<string, string> {
    const vars: Record<string, string> = {};

    // A margin of zero needs no variable at all: the component falls back to `0rem` on
    // its own, and a table emitted for every block of every page would be bytes paid
    // for a value nobody set
    if (hasResponsiveValue(props, 'marginTop', props.marginTop)) {
        Object.assign(
            vars,
            makeResponsiveVars('--bricks-text-mt', props.marginTop, props, 'marginTop', toSignedRem)
        );
    }

    if (hasResponsiveValue(props, 'marginBottom', props.marginBottom)) {
        Object.assign(
            vars,
            makeResponsiveVars(
                '--bricks-text-mb',
                props.marginBottom,
                props,
                'marginBottom',
                toSignedRem
            )
        );
    }

    return vars;
}

/**
 * Canvas binding of Text: the declared props, the id the editor needs for the double
 * click, and the same per-device variables the published render gets.
 *
 * The variables are needed on the canvas too: the margin of the drawn sheet is chosen by
 * the generated rule keyed on `data-bricks-viewport`, not by the prop.
 *
 * @param ctx - Canvas binding context.
 * @param coercedProps - Block props folded against the property definitions.
 * @returns Props of the canvas component.
 */
function bindTextCanvas(
    ctx: IBlockCanvasContext,
    coercedProps: Record<string, unknown>
): Record<string, unknown> {
    return {
        componentId: ctx.component.id,
        ...pickTextProps(ctx.boundProps),
        id: ctx.component.htmlId || undefined,
        style: buildTextSpacingVars(coercedProps),
        'data-bricks-layout': 'text',
    };
}

/**
 * Definition of the Text block: HTML text.
 *
 * The structural default of `content` is empty, and the starting text arrives through
 * `seedProps`: a default travels into the page schema on the first save and from that
 * moment belongs to the person editing, not to the interface. An empty block would be
 * next to impossible to hit with the cursor, which is why the seed is not simply
 * dropped.
 */
export const blockTextDefinition: IBlockDefinition = {
    name: 'Text',
    description: 'bricks.blocks.text.description',
    thumbnail: 'images/layouts/text.svg',
    responsiveMode: 'all',
    responsiveCssVars: {
        prefix: 'text',
        vars: ['mt', 'mb'],
    },
    canvasBind: bindTextCanvas,
    renderPublished: renderTextPublished,
    seedProps: (translate) => ({
        content: `<p>${translate('bricks.blocks.text.defaultContent')}</p>`,
    }),
    properties: TEXT_PROPERTIES,
};
