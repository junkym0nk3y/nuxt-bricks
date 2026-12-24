/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, enableAutoUnmount } from '@vue/test-utils';
import { nextTick } from 'vue';
import BricksToolbarColorPicker from '../../src/runtime/modules/ui/inputs/BricksToolbarColorPicker.vue';

vi.mock('vue-i18n', () => ({
    useI18n: () => ({ t: (key: string) => key }),
}));

enableAutoUnmount(afterEach);

describe('BricksToolbarColorPicker', () => {
    it('restores a saved RGB color and keeps an incomplete draft out of the native picker', async () => {
        const onChange = vi.fn();
        const item = {
            type: 'color' as const,
            title: 'Text Color',
            value: 'rgb(0, 15, 170)',
            onChange,
        };
        const wrapper = mount(BricksToolbarColorPicker, {
            props: { item },
            attachTo: document.body,
        });
        await wrapper.get('button').trigger('click');
        await nextTick();

        const popup = document.querySelector('[role="dialog"]')!;
        const native = popup.querySelector<HTMLInputElement>('input[type=color]')!;
        const hex = popup.querySelector<HTMLInputElement>('input[type=text]')!;
        expect(hex.value).toBe('#000FAA');
        expect(native.value.toLowerCase()).toBe('#000faa');
        expect(onChange).not.toHaveBeenCalled();

        hex.value = '#abc';
        hex.dispatchEvent(new Event('input'));
        expect(onChange).toHaveBeenCalledWith('#AABBCC');
        await wrapper.setProps({ item: { ...item, value: '#AABBCC' } });
        expect(hex.value).toBe('#abc');

        hex.value = '#abcd';
        hex.dispatchEvent(new Event('input'));
        await nextTick();
        expect(native.value.toLowerCase()).toBe('#aabbcc');
        expect(onChange).toHaveBeenCalledTimes(1);

        await wrapper.setProps({ item: { ...item, value: 'rgb(255, 0, 1)' } });
        expect(hex.value).toBe('#FF0001');
    });
});
