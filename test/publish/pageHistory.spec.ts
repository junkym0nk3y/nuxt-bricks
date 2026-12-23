// @vitest-environment happy-dom
// #region Imports
import { afterEach, it, expect, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { ref, nextTick, defineComponent } from 'vue';
import { createPageSummaryBuilder } from '../helpers/publishFixtures';
import Versions from '../../src/runtime/modules/builder/publish/components/BuilderPublishDetailsPanelVersions.vue';
import Routing from '../../src/runtime/modules/builder/publish/components/BuilderPublishDetailsPanelRouting.vue';
import { usePublishDetailsUrl } from '../../src/runtime/modules/builder/publish/composables/usePublishDetailsUrl';
// #endregion

// #region Fixtures
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: ref('en') }) }));
enableAutoUnmount(afterEach);
const version = {
    id: 10,
    pageId: 1,
    thumbnailUrl: '/old.png',
    pageUpdatedAt: null,
    createdAt: '2026-03-01T00:00:00Z',
};
const history = {
    versions: ref<(typeof version)[]>([]),
    isLoading: ref(false),
    loadVersions: vi.fn(),
    previewVersion: vi.fn(),
    resetVersions: vi.fn(),
};
vi.mock('../../src/runtime/modules/builder/publish/composables/usePublishPageVersions', () => ({
    usePublishPageVersions: () => history,
}));
vi.mock('../../src/runtime/modules/builder/core/composables/useBuilderPermissions', () => ({
    useBuilderPermissions: () => ({ canEdit: ref(true) }),
}));
vi.mock('../../src/runtime/modules/common/composables/useBricksRoutePaths', () => ({
    useBricksRoutePaths: () => ({ withBase: (path: string) => '/site' + path }),
}));
const makePage = createPageSummaryBuilder();
const page = makePage({ revision: 2 });
const global = {
    stubs: {
        BricksDisclosure: { name: 'BricksDisclosure', template: '<div><slot/></div>' },
        BricksInput: true,
        BricksIcon: true,
        BricksSkeleton: true,
        BricksIconButton: { template: '<button/>' },
        BricksBadge: true,
    },
};
// #endregion

it('reloads history on revision changes while open, and gates restoration independently of preview', async () => {
    const w = mount(Versions, { props: { page }, global });
    const section = w.getComponent({ name: 'BricksDisclosure' });
    history.loadVersions.mockRejectedValueOnce(new Error('offline'));
    section.vm.$emit('update:value', true);
    await flushPromises();
    expect(w.emitted('notify')?.[0][1]).toBe('error');
    expect(w.findAll('li')).toHaveLength(0);
    history.isLoading.value = true;
    await nextTick();
    expect(w.find('bricks-skeleton-stub').exists()).toBe(true);
    history.isLoading.value = false;
    history.versions.value = [version];
    await w.setProps({ page: { ...page, revision: 3 } });
    expect(history.loadVersions).toHaveBeenCalledTimes(2);
    expect(w.findAll('li')).toHaveLength(2);
    await w.get('[icon="ta:outline-arrow-back-up"]').trigger('click');
    expect(w.emitted('restore')).toEqual([[version]]);
    await w.setProps({ isReadOnly: true });
    expect(w.find('[icon="ta:outline-arrow-back-up"]').exists()).toBe(false);
    history.previewVersion.mockReturnValueOnce(false).mockReturnValueOnce(true);
    await w.get('button').trigger('click');
    await w.get('button').trigger('click');
    expect(history.previewVersion).toHaveBeenLastCalledWith(expect.objectContaining({ id: 1 }), 10);
    expect(w.emitted('notify')).toHaveLength(2);
    section.vm.$emit('update:value', false);
    await w.setProps({ page: makePage({ id: 2 }) });
    expect(history.resetVersions).toHaveBeenCalled();
    expect(history.loadVersions).toHaveBeenCalledTimes(2);
});
it('shows existing routing fields and sends edits to the correct page settings', async () => {
    const w = mount(Routing, {
        global,
        props: {
            page: makePage({ urlPrefix: 'offers' }),
            urlPrefix: 'offers',
            subdomain: '',
            isDisabled: false,
            errors: {},
        },
    });
    const disclosure = w.getComponent({ name: 'BricksDisclosure' });
    expect(disclosure.attributes('value')).toBe('true');
    const [prefix, subdomain] = w.findAllComponents({ name: 'BricksInput' });
    prefix.vm.$emit('update:value', 'sale');
    subdomain.vm.$emit('update:value', 'city');
    expect(w.emitted('update:urlPrefix')).toEqual([['sale']]);
    expect(w.emitted('update:subdomain')).toEqual([['city']]);
    await w.setProps({ page: makePage({ id: 2 }) });
    expect(disclosure.attributes('value')).toBe('false');
});
it('copies a live address including the subdomain, prefix and base, never a placeholder', async () => {
    const fields = { pagename: ref(''), urlPrefix: ref('offers'), subdomain: ref('city') };
    const w = mount(
        defineComponent({ setup: () => usePublishDetailsUrl(fields), template: '<div/>' })
    );
    expect(await w.vm.copyLiveUrl()).toBe(false);
    fields.pagename.value = 'sale';
    await nextTick();
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    try {
        expect(await w.vm.copyLiveUrl()).toBe(true);
        expect(write).toHaveBeenCalledWith(
            window.location.protocol + '//city.' + window.location.host + '/site/offers/sale'
        );
        fields.subdomain.value = '';
        expect(w.vm.liveUrl).toBe(window.location.host + '/site/offers/sale');
        write.mockRejectedValueOnce(new Error('denied'));
        expect(await w.vm.copyLiveUrl()).toBe(false);
    } finally {
        write.mockRestore();
    }
});
