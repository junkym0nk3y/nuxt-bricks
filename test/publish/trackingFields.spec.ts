/**
 * @vitest-environment happy-dom
 *
 * The tracking parameters section of the page settings: the domains of the installation
 * are shown as locked tags and never stored with the page, and what a person types is
 * brought to bare domains before it leaves the section.
 */

// #region Imports
// Vitest
import { describe, expect, it, vi } from 'vitest';

// Vue
import { mount } from '@vue/test-utils';

// Types
import type { IPublishTrackingFieldsProps } from '../../src/runtime/modules/builder/publish/types/seoFields';
// #endregion

vi.mock('vue-i18n', () => ({
    useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('#imports', () => ({
    useRuntimeConfig: () => ({
        public: { bricksTrackingParams: { domains: ['glorax.com'] } },
    }),
}));

import BuilderPublishTrackingFields from '../../src/runtime/modules/builder/publish/components/BuilderPublishTrackingFields.vue';
import BricksTagsEditor from '../../src/runtime/modules/ui/inputs/BricksTagsEditor.vue';
import { TRACKING_DOMAINS_MAX_LENGTH } from '../../src/runtime/modules/common/constants/publish';

/**
 * Mounts the section with the switch on.
 *
 * @param overrides - Props on top of the defaults.
 * @returns The wrapper.
 */
function mountFields(overrides: Partial<IPublishTrackingFieldsProps> = {}) {
    return mount(BuilderPublishTrackingFields, {
        props: { passTrackingParams: true, trackingDomains: '', errors: {}, ...overrides },
        global: { stubs: { BricksIcon: true } },
    });
}

describe('the tracking parameters section', () => {
    it('shows the domains of the installation as locked tags ahead of the page ones', () => {
        const editor = mountFields({ trackingDomains: 'site.ru' }).findComponent(BricksTagsEditor);

        expect(editor.props('lockedTags')).toEqual(['glorax.com']);
        expect(editor.props('modelValue')).toEqual(['site.ru']);
    });

    it('brings a pasted link to a domain and keeps the rest of the paste in the field', async () => {
        const wrapper = mountFields({ trackingDomains: 'site.ru' });
        const input = wrapper.find<HTMLInputElement>('input[type="text"]');

        await input.setValue('https://Shop.Example.com/a, GLORAX.com, other.example');
        const emitted = wrapper.emitted('update:trackingDomains') ?? [];
        await wrapper.setProps({ trackingDomains: emitted[0][0] as string });

        expect(emitted).toEqual([['site.ru, shop.example.com']]);
        expect(input.element.value).toBe('other.example');
    });

    it('shows a stored domain the installation has taken up since once, and keeps it', async () => {
        const wrapper = mountFields({ trackingDomains: 'glorax.com' });
        const editor = wrapper.findComponent(BricksTagsEditor);

        expect(editor.props('modelValue')).toEqual([]);
        expect(editor.props('maxLength')).toBe(TRACKING_DOMAINS_MAX_LENGTH - 'glorax.com, '.length);

        await wrapper.find('input[type="text"]').setValue('site.ru,');

        expect(wrapper.emitted('update:trackingDomains')).toEqual([['glorax.com, site.ru']]);
    });

    it('blocks the domains while the switch is off', () => {
        const editor = mountFields({ passTrackingParams: false }).findComponent(BricksTagsEditor);

        expect(editor.props('disabled')).toBe(true);
    });
});
