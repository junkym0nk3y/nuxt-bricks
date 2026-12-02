// Types
import type {
    IPropertyDefinition,
    TBricksDeviceKey,
    TBrickPropValue,
} from '../../../../common/types/brick';
import type { IUseSidebarResponsiveScopeReturn } from '../types/composables';

// Vue
import { computed, ref, watch } from 'vue';

// Pinia
import { useComponentsStore } from '../../../core/stores/components';
import { useCanvasStore } from '../../../core/stores/canvas';

// Constants
import { BASE_DEVICE_KEY } from '../../../../common/constants/devices';

// Utils
import { hasOwnKey, readOwnKey } from '../../../../common/utils/safeRecord';

/**
 * Responsive scope of the properties panel: whether the values of the selection are set
 * per device, which device tab is active, the merge of the overrides into the props so
 * the values can be previewed, and the sync of the scope with the canvas viewport.
 *
 * Per-device editing is a mode the person switches on for a block. Without it the panel
 * has no device tabs and every edit lands in the base props, whichever device the canvas
 * shows: a block edited on a Mobile canvas used to have its plain fields locked there,
 * and a person changing the text on that canvas saw the change refused. The mode is not
 * a flag of its own in the schema — a block is set per device exactly while one of its
 * devices holds values of its own, so schemas saved before the mode existed open in it
 * whenever they carry overrides.
 */
export function useSidebarResponsiveScope(): IUseSidebarResponsiveScopeReturn {
    const store = useComponentsStore();
    const canvasStore = useCanvasStore();

    /**
     * The device picked for the panel: the canvas viewport, or the device tab picked
     * last. Written by the watchers and the setters below; the panel reads it only
     * through the effective scope.
     */
    const pickedDeviceScope = ref<TBricksDeviceKey>(BASE_DEVICE_KEY);

    /** Adaptive properties of the selection: the ones a device can hold a value of */
    const adaptiveProperties = computed<IPropertyDefinition[]>(
        () =>
            store.selectedComponentData?.properties.filter(
                (property) => property.responsive === true && property.type !== 'readonly'
            ) ?? []
    );

    /** Keys of the devices of the set besides the base one */
    const otherDeviceKeys = computed<TBricksDeviceKey[]>(() =>
        canvasStore.devices.map((device) => device.key).filter((key) => key !== BASE_DEVICE_KEY)
    );

    /**
     * Whether the selection can be set per device at all: it adapts something, and the
     * page set has a device besides the base one to differ on.
     */
    const canSetPerDevice = computed<boolean>(
        () => adaptiveProperties.value.length > 0 && otherDeviceKeys.value.length > 0
    );

    /**
     * Whether the selection is set per device: a device of the set holds a value of its
     * own for an adaptive property.
     *
     * Nothing else counts. A schema keeps the overrides of a property the block does not
     * adapt (the panel once wrote them for ANY property) and of one it no longer declares
     * at all; no render reads either, and a block would open in the per-device mode over
     * values nobody can see, offer to restore them and write them into the base on the
     * way out.
     */
    const isPerDeviceEnabled = computed<boolean>(
        () =>
            canSetPerDevice.value &&
            otherDeviceKeys.value.some(
                (key) => Object.keys(pickAdaptiveOverrides(readDeviceOverrides(key))).length > 0
            )
    );

    /**
     * The scope the panel actually edits under: the picked device while the selection is
     * set per device, the base device otherwise.
     *
     * Every reader of the scope (the write handler, the media pick, the keys of the
     * editors) goes through this value, so the rule cannot be honored in one of them and
     * missed in another. Outside the per-device mode the picked device is the canvas
     * viewport and has no tab to leave it by: a scope taken from it scoped the edits to a
     * device the person never chose.
     */
    const layoutDeviceScope = computed<TBricksDeviceKey>(() =>
        isPerDeviceEnabled.value ? pickedDeviceScope.value : BASE_DEVICE_KEY
    );

    /**
     * Whether the active device holds a value that differs from the base device. The
     * panel offers to bring such a device back to the base values; a device equal to the
     * base has nothing to bring back.
     */
    const isScopeDifferentFromBase = computed<boolean>(() => {
        const scope = layoutDeviceScope.value;
        if (scope === BASE_DEVICE_KEY) {
            return false;
        }

        const baseValues = readBaseValues();

        return Object.entries(pickAdaptiveOverrides(readDeviceOverrides(scope))).some(
            ([name, value]) => JSON.stringify(value) !== JSON.stringify(baseValues[name])
        );
    });

    const selectedComponentDataForVariants = computed(() => {
        const selected = store.selectedComponentData;
        if (!selected) {
            return null;
        }

        const scope = layoutDeviceScope.value;
        if (scope === BASE_DEVICE_KEY) {
            return selected;
        }

        const mergedProps = {
            ...(selected.component.props as Record<string, unknown>),
            ...pickAdaptiveOverrides(readDeviceOverrides(scope)),
        };

        delete (mergedProps as Record<string, unknown>).responsive;

        return {
            ...selected,
            component: {
                ...selected.component,
                props: mergedProps,
            },
        };
    });

    /**
     * When another component is selected, the pick follows the canvas viewport — in
     * Figma mode, the base device.
     */
    watch(
        () => store.selectedComponentData?.id,
        () => {
            pickedDeviceScope.value = canvasStore.isFigmaMode
                ? BASE_DEVICE_KEY
                : canvasStore.viewport;
        }
    );

    /**
     * Syncs the picked device with the canvas viewport whenever the viewport switches.
     * In Figma mode the currently picked scope is kept.
     */
    watch(
        () => canvasStore.viewport,
        (newViewport) => {
            if (!canvasStore.isFigmaMode) {
                pickedDeviceScope.value = newViewport;
            }
        }
    );

    /**
     * Returns the scope to the base device when the active one leaves the set.
     *
     * The tab keeps a state of its own and survives an edit of the set: without the
     * reset a deleted `laptop` would stay picked, and the panel would go on writing
     * overrides into a key the page set no longer has.
     */
    watch(
        () => canvasStore.devices,
        (devices) => {
            if (devices.length > 0 && !devices.some((d) => d.key === pickedDeviceScope.value)) {
                pickedDeviceScope.value = BASE_DEVICE_KEY;
            }
        },
        { deep: true }
    );

    /**
     * Reads the overrides one device holds, as they are stored.
     *
     * @param device - Device key of the set.
     * @returns The overrides, or an empty object when the device has none.
     */
    function readDeviceOverrides(device: TBricksDeviceKey): Record<string, unknown> {
        const props = (store.selectedComponentData?.component.props ?? {}) as Record<
            string,
            unknown
        >;
        const responsive = readOwnKey(props, 'responsive');

        if (!responsive || typeof responsive !== 'object') {
            return {};
        }

        const overrides = readOwnKey(responsive as Record<string, unknown>, device);

        return overrides && typeof overrides === 'object'
            ? (overrides as Record<string, unknown>)
            : {};
    }

    /**
     * Keeps the overrides of adaptive properties, the only ones a render honors.
     *
     * @param overrides - Overrides of one device.
     * @returns The overrides worth showing, comparing and keeping.
     */
    function pickAdaptiveOverrides(
        overrides: Record<string, unknown>
    ): Record<string, TBrickPropValue> {
        return Object.fromEntries(
            Object.entries(overrides).filter(([name]) =>
                adaptiveProperties.value.some((property) => property.name === name)
            )
        ) as Record<string, TBrickPropValue>;
    }

    /**
     * Reads the stored base value of an adaptive property.
     *
     * The declared default does not stand in for a missing value. A render folds a missing
     * value on its own terms — a Grid without `columns` draws one column against the
     * default of four — so a copy of the default would change the page at the mere switch
     * of the mode, and a device holding it would count as one that differs from the base.
     *
     * @param property - Adaptive property of the selection.
     * @returns The value, or undefined when the block never stored one.
     */
    function readBaseValue(property: IPropertyDefinition): TBrickPropValue | undefined {
        const props = (store.selectedComponentData?.component.props ?? {}) as Record<
            string,
            unknown
        >;

        return readOwnKey(props, property.name) as TBrickPropValue | undefined;
    }

    /**
     * Reads the stored base values of every adaptive property.
     *
     * @returns Base values keyed by property name.
     */
    function readBaseValues(): Record<string, TBrickPropValue> {
        const values: Record<string, TBrickPropValue> = {};

        for (const property of adaptiveProperties.value) {
            const value = readBaseValue(property);

            if (value !== undefined) {
                values[property.name] = value;
            }
        }

        return values;
    }

    /**
     * Sets the active device tab the responsive overrides are edited under.
     *
     * @param scope - Device key, one of the keys of the page set.
     */
    function handleSetLayoutDeviceScope(scope: TBricksDeviceKey): void {
        pickedDeviceScope.value = scope;
    }

    /**
     * Switches per-device editing of the selection on or off.
     *
     * On, every device of the set gets a copy of the current values and the tab of the
     * canvas device opens — in Figma mode, of the sheet the block was picked on — and not
     * the one picked the last time the mode was on. Off, the values of the active tab
     * become the values of every device: whatever the person looks at is what stays.
     *
     * @param enabled - New state of the mode.
     */
    function handleTogglePerDevice(enabled: boolean): void {
        const selected = store.selectedComponentData;
        if (!selected || !canSetPerDevice.value || enabled === isPerDeviceEnabled.value) {
            return;
        }

        if (enabled) {
            const values = readBaseValues();

            // Nothing to copy switches nothing on: the devices would get empty objects,
            // the mode would stay off, and every click would still cost a history step
            if (Object.keys(values).length === 0) {
                return;
            }

            pickedDeviceScope.value = canvasStore.isFigmaMode
                ? (canvasStore.activeViewport ?? BASE_DEVICE_KEY)
                : canvasStore.viewport;

            store.spreadComponentPropsToDevices(selected.id, otherDeviceKeys.value, values);
            return;
        }

        const scope = layoutDeviceScope.value;
        const values =
            scope === BASE_DEVICE_KEY ? {} : pickAdaptiveOverrides(readDeviceOverrides(scope));

        store.collapseComponentResponsiveProps(selected.id, values, otherDeviceKeys.value);
    }

    /**
     * Gives every device without its own copy of a property the current base value, right
     * before the base value changes.
     *
     * Switching the mode on copies the values, but a key can still be missing: a device
     * added to the set later, a schema saved before the mode existed. A device without the
     * key follows the base, so an edit on the base tab would move a device the person
     * never touched.
     *
     * A value the base never stored has nothing to pin, and its first edit on the base tab
     * reaches every device without a value of its own. Pinning the default instead would
     * move those devices just the same: a render folds a missing value its own way, not
     * into the default.
     *
     * @param property - Property about to be written into the base props.
     */
    function handlePinBaseValueToDevices(property: IPropertyDefinition): void {
        const selected = store.selectedComponentData;
        if (
            !selected ||
            !isPerDeviceEnabled.value ||
            layoutDeviceScope.value !== BASE_DEVICE_KEY ||
            property.responsive !== true
        ) {
            return;
        }

        const value = readBaseValue(property);
        const devices = otherDeviceKeys.value.filter(
            (key) => !hasOwnKey(readDeviceOverrides(key), property.name)
        );

        if (value === undefined || devices.length === 0) {
            return;
        }

        store.fillComponentDeviceProp(selected.id, devices, property.name, value);
    }

    /**
     * Brings the active device back to the values of the base device. It stays set per
     * device: the copy is fresh, not a link to the base. A base with no stored values
     * leaves the device with none of its own.
     */
    function handleResetLayoutDeviceScopeOverrides(): void {
        const selected = store.selectedComponentData;
        const scope = layoutDeviceScope.value;

        if (!selected || scope === BASE_DEVICE_KEY) {
            return;
        }

        store.spreadComponentPropsToDevices(selected.id, [scope], readBaseValues());
    }

    return {
        canSetPerDevice,
        isPerDeviceEnabled,
        layoutDeviceScope,
        isScopeDifferentFromBase,
        selectedComponentDataForVariants,
        handleSetLayoutDeviceScope,
        handleTogglePerDevice,
        handlePinBaseValueToDevices,
        handleResetLayoutDeviceScopeOverrides,
    };
}
