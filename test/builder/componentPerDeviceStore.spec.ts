/**
 * The store actions behind the per-device mode of the properties panel: a copy of the
 * values for every device, and the fold of one device back into the base props.
 */

// #region Imports
// Vitest
import { beforeEach, describe, expect, it } from 'vitest';

// Pinia
import { createPinia, setActivePinia } from 'pinia';

// Types
import type { IBricksComponent } from '../../src/runtime/modules/common/types/brick';

// Stores
import { useComponentsStore } from '../../src/runtime/modules/builder/core/stores/components';
import { useHistoryStore } from '../../src/runtime/modules/builder/core/stores/history';
// #endregion

/**
 * Builds a brick component with the given props.
 *
 * @param props - Props of the component.
 * @returns The component.
 */
function buildBrick(props: Record<string, unknown>): IBricksComponent {
    return {
        id: 'brick',
        type: 'component',
        componentName: 'TestBrick',
        brickPath: 'bricks/TestBrick.brick.ts',
        zIndex: 1,
        props,
    };
}

describe('per-device values in the store', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
    });

    it('every device gets a copy of its own, and the others keep theirs', () => {
        // One shared object would carry an edit of an array on one device to all of them
        const store = useComponentsStore();
        store.components = [buildBrick({ slides: [], responsive: { laptop: { slides: [] } } })];

        store.spreadComponentPropsToDevices('brick', ['mobile', 'tablet'], {
            slides: [{ url: '/a.webp' }],
        });

        const responsive = store.components[0].props.responsive as Record<
            string,
            { slides: Array<{ url: string }> }
        >;
        responsive.mobile.slides[0].url = '/changed.webp';

        expect(responsive.tablet.slides[0].url).toBe('/a.webp');
        expect(responsive.laptop).toEqual({ slides: [] });
    });

    it('a copy of nothing drops the values of the device instead of leaving an empty one', () => {
        const store = useComponentsStore();
        store.components = [buildBrick({ responsive: { mobile: { size: 'S' } } })];

        store.spreadComponentPropsToDevices('brick', ['mobile'], {});

        expect(store.components[0].props).toEqual({});
    });

    it('a switch takes its own history step after an edit still waiting for one', () => {
        // The edit made a moment before the switch is debounced; folded into the switch,
        // one undo would take back both
        const store = useComponentsStore();
        const history = useHistoryStore();
        store.components = [buildBrick({ size: 'L' })];
        store.saveToHistory();

        store.updateComponentProp('brick', 'size', 'XL');
        store.spreadComponentPropsToDevices('brick', ['mobile'], { size: 'XL' });
        store.collapseComponentResponsiveProps('brick', { size: 'XL' }, ['mobile']);

        expect(history.history).toHaveLength(4);
    });

    it('a fold writes the values into the base and keeps devices outside the set', () => {
        // An imported schema may carry a device this set lacks; the confirmation of a set
        // edit promises its values survive
        const store = useComponentsStore();
        store.components = [
            buildBrick({
                size: 'L',
                title: 'Common',
                responsive: { mobile: { size: 'S' }, tablet: { size: 'M' }, tv: { size: 'XL' } },
            }),
        ];

        store.collapseComponentResponsiveProps('brick', { size: 'S' }, ['mobile', 'tablet']);

        expect(store.components[0].props).toEqual({
            size: 'S',
            title: 'Common',
            responsive: { tv: { size: 'XL' } },
        });
    });

    it('a fill leaves a device that already holds its own value alone', () => {
        const store = useComponentsStore();
        store.components = [buildBrick({ size: 'L', responsive: { mobile: { size: 'S' } } })];

        store.fillComponentDeviceProp('brick', ['mobile', 'tablet'], 'size', 'L');

        expect(store.components[0].props.responsive).toEqual({
            mobile: { size: 'S' },
            tablet: { size: 'L' },
        });
    });
});
