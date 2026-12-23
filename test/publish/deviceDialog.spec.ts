// @vitest-environment happy-dom
// #region Imports
import { afterEach, it, expect, vi } from 'vitest';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import { ref, nextTick } from 'vue';
import Dialog from '../../src/runtime/modules/builder/publish/components/BuilderPublishDevicesModal.vue';
import Row from '../../src/runtime/modules/builder/publish/components/BuilderPublishDeviceRow.vue';
// #endregion

// #region Fixtures
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: ref('en') }) }));
enableAutoUnmount(afterEach);
const controls = {
    BricksIcon: true,
    BricksImage: true,
    BricksButton: { template: '<button type="button"><slot/></button>' },
    BricksIconButton: { template: '<button type="button" />' },
    BricksModal: { template: '<section><slot/></section>' },
    BricksModalHeader: true,
    BricksModalFooter: { template: '<footer><slot/></footer>' },
    BricksCloseButton: true,
    BricksConfirmModal: true,
    BricksEmptyState: true,
};
/** Opens a clean per-page device configuration. */
function open() {
    const projectDevices = ['mobile', 'tablet', 'desktop'].map((key, i) => ({
        key,
        label: key,
        icon: 'device-' + key,
        width: [375, 768, 1600][i],
        aside: 1,
        remBase: '10px',
        canvasHeight: 1080,
    }));
    return mount(Dialog, {
        props: {
            isOpen: true,
            projectDevices,
            viewportConfig: null,
            activeDeviceKey: 'tablet',
            schemaComponents: [],
        },
        global: {
            stubs: {
                ...controls,
                BricksInput: true,
                BuilderPublishDeviceIconPopover: true,
                BuilderPublishDeviceAddMenu: true,
            },
        },
    });
}
// #endregion

it('validates page overrides, including the optional content bounds, before saving', async () => {
    const w = open();
    await w.get('[role=switch]').trigger('click');
    const rows = w.findAllComponents(Row);
    expect(rows).toHaveLength(3);
    const row = rows.find((r) => r.props('row').key === 'tablet')!;
    const edit = async (key: string, value: string) => {
        row.findAllComponents({ name: 'BricksInput' })
            .find((input) => input.props('ariaLabel') === 'bricks.devices.columns.' + key)!
            .vm.$emit('update:value', value);
        await nextTick();
    };
    await edit('width', '0');
    expect(row.props('row').widthError).toBeTruthy();
    await edit('width', '800');
    await edit('device', 'Medium');
    await edit('aside', '1.5');
    expect(w.get('button[variant=primary]').attributes('disabled')).toBeDefined();
    await edit('aside', '1.6');
    await edit('maxWidth', '');
    await edit('minWidth', '');
    await edit('remBase', '12px');
    expect(row.props('row')).toMatchObject({
        width: 800,
        label: 'Medium',
        aside: 1.6,
        remBase: '12px',
    });
    await w.get('button[variant=primary]').trigger('click');
    expect(w.emitted('save')?.[0][0]).toEqual(
        expect.arrayContaining([expect.objectContaining({ key: 'tablet', width: 800 })])
    );
    expect(w.emitted('close')).toHaveLength(1);
});
it('asks before removing an optional device or reverting all local changes', async () => {
    const w = open();
    const toggle = w.get('[role=switch]');
    await toggle.trigger('click');
    const remove = w.get('button[icon="ta:outline-x"]');
    await remove.trigger('click');
    const [deletion, revert] = w.findAllComponents({ name: 'BricksConfirmModal' });
    deletion.vm.$emit('close');
    await nextTick();
    expect(w.findAllComponents(Row)).toHaveLength(3);
    await remove.trigger('click');
    deletion.vm.$emit('confirm');
    await nextTick();
    expect(w.findAllComponents(Row)).toHaveLength(2);
    await toggle.trigger('click');
    revert.vm.$emit('close');
    await nextTick();
    expect(toggle.attributes('aria-checked')).toBe('true');
    await toggle.trigger('click');
    revert.vm.$emit('confirm');
    await nextTick();
    expect(toggle.attributes('aria-checked')).toBe('false');
    expect(w.findAllComponents(Row)).toHaveLength(3);
});
