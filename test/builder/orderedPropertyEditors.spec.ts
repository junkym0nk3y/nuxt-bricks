// @vitest-environment happy-dom
// #region Imports
import { afterEach, it, expect, vi } from 'vitest';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import { ref } from 'vue';
import Repeater from '../../src/runtime/modules/builder/shell/sidebar/components/property-editors/BuilderShellSidebarPropertyRepeaterEditor.vue';
import Accordion from '../../src/runtime/modules/builder/shell/sidebar/components/property-editors/BuilderShellSidebarPropertyAccordionItemsEditor.vue';
// #endregion

// #region Fixtures
vi.mock('../../src/runtime/modules/text-editor/components/TextEditorArea.vue', () => ({
    default: { name: 'TextEditorArea', template: '<textarea/>' },
}));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: ref('en') }) }));
enableAutoUnmount(afterEach);
const global = {
    stubs: {
        BricksButton: { template: '<button type="button"><slot/></button>' },
        BricksDisclosure: {
            name: 'BricksDisclosure',
            template: '<section><slot name="actions"/><slot/></section>',
        },
        BricksIcon: true,
        BricksInput: true,
        BricksTextarea: true,
        TextEditorArea: true,
        BuilderShellSidebarPropertyMediaPicker: true,
    },
};
// #endregion

it('keeps per-slide routing and images with the right record across duplicate, reorder and removal', async () => {
    const first = {
        id: 'a',
        routeKey: 'one',
        title: '<p><strong>Offer</strong></p>',
        plan: '/a.png',
    };
    const fields = {
        plan: { type: 'image' as const, desc: 'Plan' },
        title: { type: 'textarea' as const, desc: 'Title', default: 'New' },
        routeKey: { type: 'input' as const, desc: 'Route' },
    };
    const w = mount(Repeater, { global, props: { modelValue: [first], label: 'Slide', fields } });
    const latest = () => w.emitted<[(typeof first)[]]>('update:modelValue')!.at(-1)![0];
    const action = (name: string) => w.get('button[aria-label$=".' + name + '"]');
    expect(w.get('section').attributes('label')).toBe('1. Offer');
    expect(action('moveUp').attributes('disabled')).toBeDefined();
    await action('duplicate').trigger('click');
    const duplicate = latest()[1];
    expect(duplicate.id).not.toBe(first.id);
    expect(duplicate).toEqual({ ...first, id: duplicate.id });
    await w.setProps({ modelValue: latest() });
    const inputs = w.findAllComponents({ name: 'BricksInput' });
    inputs[1].vm.$emit('update:value', 'two');
    await w.setProps({ modelValue: latest() });
    w.findAllComponents({ name: 'TextEditorArea' })[1].vm.$emit('update:value', 'Second');
    await w.setProps({ modelValue: latest() });
    const media = w.findAllComponents({ name: 'BuilderShellSidebarPropertyMediaPicker' })[1];
    media.vm.$emit('openGallery');
    expect(w.emitted('openGallery')).toEqual([
        [{ action: 'field', itemId: duplicate.id, field: 'plan' }],
    ]);
    media.vm.$emit('update:modelValue', '/b.png');
    await w.setProps({ modelValue: latest() });
    await action('moveDown').trigger('click');
    expect(latest()).toEqual([
        { id: duplicate.id, title: 'Second', routeKey: 'two', plan: '/b.png' },
        first,
    ]);
    await w.setProps({ modelValue: latest() });
    await w.get('button[aria-label$=".moveUp"]:not(:disabled)').trigger('click');
    await w.setProps({ modelValue: latest() });
    await action('delete').trigger('click');
    expect(latest().map((x) => x.routeKey)).toEqual(['two']);
    await w.setProps({ modelValue: latest() });
    await w.get('button').trigger('click');
    expect(latest()[1]).toMatchObject({ title: 'New', plan: '', routeKey: '' });
    expect(first.routeKey).toBe('one');
});
it('uses the fallback label for image-only cards and reflects the disclosure state', async () => {
    const w = mount(Repeater, {
        global,
        props: {
            modelValue: [{ id: 'one', photo: '' }],
            fields: { photo: { type: 'image', desc: 'Photo' } },
            label: 'Slide',
        },
    });
    const section = w.getComponent({ name: 'BricksDisclosure' });
    expect(section.attributes('label')).toBe('1. Slide');
    section.vm.$emit('update:value', true);
    await w.setProps({ disabled: true });
    expect(section.attributes('value')).toBe('true');
    expect(w.findAll('button').every((b) => b.attributes('disabled') !== undefined)).toBe(true);
    section.vm.$emit('update:value', false);
});
it('uses the configured accordion editors and keeps a copy independent of the original', async () => {
    const w = mount(Accordion, {
        global,
        props: { modelValue: [], fields: { title: 'input', content: 'textarea' } },
    });
    const latest = () =>
        w.emitted<[{ title: string; content: string }[]]>('update:modelValue')!.at(-1)![0];
    const add = () => w.get('button[variant=primary]').trigger('click');
    await add();
    expect(latest()[0].content).not.toContain('<p>');
    await w.setProps({ modelValue: latest() });
    w.getComponent({ name: 'BricksInput' }).vm.$emit('update:value', 'Title');
    await w.setProps({ modelValue: latest() });
    w.getComponent({ name: 'BricksTextarea' }).vm.$emit('update:value', 'Copy');
    await w.setProps({ modelValue: latest() });
    await add();
    expect(latest()[1].title).toContain('Title');
    expect(latest()[1].content).toBe('Copy');
    await w.setProps({ modelValue: latest() });
    const buttons = w.findAll('button');
    await buttons[2].trigger('click');
    expect(latest()[1].title).toBe('Title');
    await w.setProps({ modelValue: latest() });
    await buttons[3].trigger('click');
    expect(latest()).toEqual([{ title: 'Title', content: 'Copy' }]);
    await w.setProps({ modelValue: [], fields: { title: 'rich', content: 'rich' } });
    await add();
    expect(latest()[0].content).toContain('<p>');
    await w.setProps({ modelValue: latest() });
    w.findAllComponents({ name: 'TextEditorArea' })[0].vm.$emit('update:value', '<em>Heading</em>');
    expect(latest()[0].title).toBe('<em>Heading</em>');
});
