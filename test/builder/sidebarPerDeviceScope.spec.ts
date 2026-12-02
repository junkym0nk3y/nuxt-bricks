/**
 * Per-device editing of the properties panel.
 *
 * A block used to take the canvas viewport for its scope as soon as it adapted anything:
 * on a Mobile canvas its plain fields were locked, and a person changing the text there
 * saw the change refused. Per-device editing is now a mode switched on for the block —
 * off, every edit lands in the base props whatever the canvas shows; on, every device
 * starts from a copy of the current values; off again, the values of the open tab stay.
 */

// #region Imports
// Types
import type { IPropertyDefinition } from '../../src/runtime/modules/common/types/brick';

// Vitest
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Vue
import { nextTick } from 'vue';
// #endregion

// #region Mocks
const { stores, spreadMock, collapseMock, fillMock, updatePropMock, updateResponsivePropMock } =
    vi.hoisted(() => ({
        // Reactive objects are created inside the mock factories: `reactive()` called in
        // the hoisted block would reach for an import that has not been initialized yet
        stores: {} as {
            components: { selectedComponentData: unknown };
            canvas: {
                viewport: string;
                activeViewport: string | null;
                isFigmaMode: boolean;
                devices: unknown[];
            };
        },
        spreadMock: vi.fn(),
        collapseMock: vi.fn(),
        fillMock: vi.fn(),
        updatePropMock: vi.fn(),
        updateResponsivePropMock: vi.fn(),
    }));

vi.mock('../../src/runtime/modules/builder/core/stores/components', async () => {
    const { reactive } = await import('vue');
    stores.components = reactive({
        selectedComponentData: null as unknown,
        spreadComponentPropsToDevices: spreadMock,
        collapseComponentResponsiveProps: collapseMock,
        fillComponentDeviceProp: fillMock,
        updateComponentProp: updatePropMock,
        updateComponentResponsiveProp: updateResponsivePropMock,
    });

    return { useComponentsStore: () => stores.components };
});

vi.mock('../../src/runtime/modules/builder/core/stores/canvas', async () => {
    const { reactive } = await import('vue');
    stores.canvas = reactive({
        viewport: 'desktop',
        activeViewport: null as string | null,
        isFigmaMode: false,
        devices: [] as unknown[],
    });

    return { useCanvasStore: () => stores.canvas };
});

vi.mock('vue-i18n', () => ({
    useI18n: () => ({ t: (key: string) => key, te: () => false }),
}));
// #endregion

import { useSidebarResponsiveScope } from '../../src/runtime/modules/builder/shell/sidebar/composables/useSidebarResponsiveScope';
import { useSidebarPropertiesPanel } from '../../src/runtime/modules/builder/shell/sidebar/composables/useSidebarPropertiesPanel';

// #region Data
const FIXED_PROPERTY: IPropertyDefinition = {
    name: 'title',
    type: 'input',
    label: 'title',
    default: '',
};

const ADAPTIVE_PROPERTY: IPropertyDefinition = {
    name: 'size',
    type: 'input',
    label: 'size',
    default: '',
    responsive: true,
};

const ADAPTIVE_WITH_DEFAULT: IPropertyDefinition = {
    name: 'gap',
    type: 'number',
    label: 'gap',
    default: 2,
    responsive: true,
};

const PROPERTIES = [ADAPTIVE_PROPERTY, ADAPTIVE_WITH_DEFAULT, FIXED_PROPERTY];

const DEVICES = [
    { key: 'mobile', label: 'Mobile', width: 375 },
    { key: 'tablet', label: 'Tablet', width: 768 },
    { key: 'desktop', label: 'Desktop', width: 1600 },
];
// #endregion

// #region Methods
/**
 * Selects a brick component with the given props.
 *
 * @param props - Props of the schema component.
 * @param properties - Property definitions of the brick.
 */
function selectBrick(
    props: Record<string, unknown>,
    properties: IPropertyDefinition[] = PROPERTIES
): void {
    stores.components.selectedComponentData = {
        id: 'brick-1',
        component: { id: 'brick-1', type: 'brick', componentName: 'Hero', props },
        properties,
    };
}
// #endregion

beforeEach(() => {
    // The panel takes the canvas device on a CHANGE of the selection, so every case
    // starts from none and selects after the composable is created
    stores.components.selectedComponentData = null;
    stores.canvas.viewport = 'desktop';
    stores.canvas.activeViewport = null;
    stores.canvas.isFigmaMode = false;
    stores.canvas.devices = [...DEVICES];
    spreadMock.mockReset();
    collapseMock.mockReset();
    fillMock.mockReset();
    updatePropMock.mockReset();
    updateResponsivePropMock.mockReset();
});

describe('outside the per-device mode', () => {
    it('every edit lands in the base props whatever device the canvas shows', async () => {
        const panel = useSidebarPropertiesPanel({ onOpenMediaGallery: vi.fn() });
        selectBrick({ size: 'L' });

        stores.canvas.viewport = 'mobile';
        await nextTick();

        expect(panel.isPerDeviceEnabled.value).toBe(false);
        expect(panel.layoutDeviceScope.value).toBe('desktop');

        panel.handleChangeValues(ADAPTIVE_PROPERTY, 'S');
        panel.handleChangeValues(FIXED_PROPERTY, 'Title');

        expect(updatePropMock).toHaveBeenCalledWith('brick-1', 'size', 'S');
        expect(updatePropMock).toHaveBeenCalledWith('brick-1', 'title', 'Title');
        expect(updateResponsivePropMock).not.toHaveBeenCalled();
    });

    it('a leftover of a common or an undeclared property does not switch the mode on', () => {
        // A schema keeps the values of a property the block no longer declares: the mode
        // would open over values nobody can see and write them into the base on the way out
        selectBrick({ responsive: { mobile: { title: 'stale', fontSize: 1.4 } } });
        const { isPerDeviceEnabled } = useSidebarResponsiveScope();

        expect(isPerDeviceEnabled.value).toBe(false);
    });

    it('a page set of the base device alone offers no mode at all', () => {
        stores.canvas.devices = [DEVICES[2]];
        selectBrick({ size: 'L', responsive: { mobile: { size: 'S' } } });
        const { canSetPerDevice, isPerDeviceEnabled } = useSidebarResponsiveScope();

        expect(canSetPerDevice.value).toBe(false);
        expect(isPerDeviceEnabled.value).toBe(false);
    });
});

describe('switching the per-device mode', () => {
    it('on, every other device gets a copy of the stored base values, not the defaults', () => {
        // A render folds a missing value its own way: a Grid without `columns` draws one
        // column against the default of four, so a copy of the default would change the page
        selectBrick({ size: 'L', title: 'Common' });
        const { handleTogglePerDevice } = useSidebarResponsiveScope();

        handleTogglePerDevice(true);

        expect(spreadMock).toHaveBeenCalledWith('brick-1', ['mobile', 'tablet'], { size: 'L' });
    });

    it('on with nothing to copy does nothing at all', () => {
        // Empty copies would switch nothing on and still cost a history step per click
        selectBrick({}, [
            { name: 'size', type: 'input', label: 'size', default: undefined, responsive: true },
        ]);
        const { handleTogglePerDevice } = useSidebarResponsiveScope();

        handleTogglePerDevice(true);

        expect(spreadMock).not.toHaveBeenCalled();
    });

    it('on again opens the tab of the canvas device, not the one picked last time', async () => {
        stores.canvas.viewport = 'mobile';
        const { layoutDeviceScope, handleSetLayoutDeviceScope, handleTogglePerDevice } =
            useSidebarResponsiveScope();
        selectBrick({ size: 'L' });
        await nextTick();
        handleSetLayoutDeviceScope('tablet');

        handleTogglePerDevice(true);
        selectBrick({ size: 'L', responsive: { mobile: { size: 'L' }, tablet: { size: 'L' } } });

        expect(layoutDeviceScope.value).toBe('mobile');
    });

    it('on in Figma mode opens the tab of the sheet the block was picked on', async () => {
        stores.canvas.isFigmaMode = true;
        const { layoutDeviceScope, handleSetLayoutDeviceScope, handleTogglePerDevice } =
            useSidebarResponsiveScope();
        selectBrick({ size: 'L' });
        await nextTick();
        handleSetLayoutDeviceScope('tablet');
        stores.canvas.activeViewport = 'mobile';

        handleTogglePerDevice(true);
        selectBrick({ size: 'L', responsive: { mobile: { size: 'L' }, tablet: { size: 'L' } } });

        expect(layoutDeviceScope.value).toBe('mobile');
    });

    it('off, the values of the open tab become the values of every device', async () => {
        stores.canvas.viewport = 'mobile';
        const { layoutDeviceScope, handleTogglePerDevice } = useSidebarResponsiveScope();
        selectBrick({
            size: 'L',
            responsive: { mobile: { size: 'S', title: 'stale' }, tablet: { size: 'M' } },
        });
        await nextTick();

        expect(layoutDeviceScope.value).toBe('mobile');

        handleTogglePerDevice(false);

        expect(collapseMock).toHaveBeenCalledWith('brick-1', { size: 'S' }, ['mobile', 'tablet']);
    });

    it('off on the base tab keeps the base values', () => {
        selectBrick({ size: 'L', responsive: { mobile: { size: 'S' } } });
        const { handleTogglePerDevice } = useSidebarResponsiveScope();

        handleTogglePerDevice(false);

        expect(collapseMock).toHaveBeenCalledWith('brick-1', {}, ['mobile', 'tablet']);
    });
});

describe('in the per-device mode', () => {
    it('the tab follows the canvas viewport and writes adaptive values to its device', async () => {
        const panel = useSidebarPropertiesPanel({ onOpenMediaGallery: vi.fn() });
        selectBrick({ size: 'L', responsive: { mobile: { size: 'S' } } });

        stores.canvas.viewport = 'mobile';
        await nextTick();
        expect(panel.layoutDeviceScope.value).toBe('mobile');

        panel.handleChangeValues(ADAPTIVE_PROPERTY, 'XS');
        // A common property is written into the base even on a device tab: refusing it
        // is how the typed text used to vanish
        panel.handleChangeValues(FIXED_PROPERTY, 'Title');

        expect(updateResponsivePropMock).toHaveBeenCalledWith('brick-1', 'mobile', 'size', 'XS');
        expect(updatePropMock).toHaveBeenCalledWith('brick-1', 'title', 'Title');
    });

    it('an edit of the base first pins the old value into devices without their own', () => {
        // A device lacking the key follows the base: one added to the set later, say.
        // The edit of the base device must not move it
        const panel = useSidebarPropertiesPanel({ onOpenMediaGallery: vi.fn() });
        selectBrick({ size: 'L', responsive: { mobile: { size: 'S' } } });

        panel.handleChangeValues(ADAPTIVE_PROPERTY, 'XL');

        expect(fillMock).toHaveBeenCalledWith('brick-1', ['tablet'], 'size', 'L');
        expect(updatePropMock).toHaveBeenCalledWith('brick-1', 'size', 'XL');
        expect(fillMock.mock.invocationCallOrder[0]).toBeLessThan(
            updatePropMock.mock.invocationCallOrder[0]
        );
    });

    it('a device that differs from the base is brought back by a fresh copy', async () => {
        stores.canvas.viewport = 'mobile';
        const { isScopeDifferentFromBase, handleResetLayoutDeviceScopeOverrides } =
            useSidebarResponsiveScope();
        selectBrick({ size: 'L', responsive: { mobile: { size: 'L' } } });
        await nextTick();

        expect(isScopeDifferentFromBase.value).toBe(false);

        selectBrick({ size: 'L', responsive: { mobile: { size: 'S' } } });
        await nextTick();
        expect(isScopeDifferentFromBase.value).toBe(true);

        handleResetLayoutDeviceScopeOverrides();

        expect(spreadMock).toHaveBeenCalledWith('brick-1', ['mobile'], { size: 'L' });
    });

    it('a device of a base with nothing stored is brought back to no values of its own', async () => {
        stores.canvas.viewport = 'mobile';
        const { isScopeDifferentFromBase, handleResetLayoutDeviceScopeOverrides } =
            useSidebarResponsiveScope();
        selectBrick({ responsive: { mobile: { size: 'S' } } });
        await nextTick();

        expect(isScopeDifferentFromBase.value).toBe(true);

        handleResetLayoutDeviceScopeOverrides();

        expect(spreadMock).toHaveBeenCalledWith('brick-1', ['mobile'], {});
    });

    it('keeps the picked tab in Figma mode', async () => {
        stores.canvas.isFigmaMode = true;
        const { layoutDeviceScope, handleSetLayoutDeviceScope } = useSidebarResponsiveScope();
        selectBrick({ size: 'L', responsive: { mobile: { size: 'S' } } });
        await nextTick();
        handleSetLayoutDeviceScope('mobile');

        stores.canvas.viewport = 'tablet';
        await nextTick();

        expect(layoutDeviceScope.value).toBe('mobile');
    });

    it('falls back to the base tab when the active device leaves the set', async () => {
        const { layoutDeviceScope, handleSetLayoutDeviceScope } = useSidebarResponsiveScope();
        selectBrick({ size: 'L', responsive: { tablet: { size: 'M' } } });
        await nextTick();
        handleSetLayoutDeviceScope('mobile');
        expect(layoutDeviceScope.value).toBe('mobile');

        stores.canvas.devices = [DEVICES[1], DEVICES[2]];
        await nextTick();

        expect(layoutDeviceScope.value).toBe('desktop');
    });
});
