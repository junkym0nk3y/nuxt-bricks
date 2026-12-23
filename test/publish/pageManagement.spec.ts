// @vitest-environment happy-dom
// #region Imports
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { ref, nextTick } from 'vue';
import { createPageSummaryBuilder } from '../helpers/publishFixtures';
import type {
    IPageAccess,
    IPageAccessUser,
} from '../../src/runtime/modules/common/types/pageAccess';
import Access from '../../src/runtime/modules/builder/publish/components/BuilderPublishPageAccessSection.vue';
import Picker from '../../src/runtime/modules/builder/publish/components/BuilderPublishPageAccessPicker.vue';
import Pages from '../../src/runtime/modules/builder/publish/components/BuilderPublishPagesList.vue';
import AccessBar from '../../src/runtime/modules/builder/app/components/TheBuilderPageAccessBar.vue';
// #endregion

// #region Fixtures
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: ref('en') }) }));
enableAutoUnmount(afterEach);
const admin: IPageAccessUser = { id: 1, username: 'admin', displayName: 'Owner', role: 'admin' };
const alice: IPageAccessUser = { id: 2, username: 'alice', displayName: null, role: 'editor' };
const bob: IPageAccessUser = { id: 3, username: 'bob', displayName: 'Robert', role: 'editor' };
const makePage = createPageSummaryBuilder();
const page = makePage({
    authorId: 1,
    authorName: 'Owner',
    accessRestricted: true,
    editorIds: [2],
    thumbnailUrl: '/image.jpg',
});
const copy = makePage({ id: 9, title: 'Copy' });
const viewer = ref({ userId: 1, role: 'admin' });
const access = ref<IPageAccess | null>(null);
const fields = ref({ authorId: 1 as number | null, editorIds: [2], accessRestricted: true });
const model = {
    fields,
    access,
    isLoading: ref(false),
    isSaving: ref(false),
    canManage: ref(true),
    canChangeAuthor: ref(true),
    candidates: ref([admin, alice, bob]),
    isCandidatesLoading: ref(false),
    loadAccess: vi.fn().mockResolvedValue(null),
    loadCandidates: vi.fn().mockResolvedValue(null),
    setRestricted: vi.fn().mockResolvedValue(null),
    addEditor: vi.fn(),
    removeEditor: vi.fn(),
    changeAuthor: vi.fn(),
};
const store = { duplicatePage: vi.fn(), getPageById: vi.fn(() => copy) };
const toast = vi.fn();
vi.mock('../../src/runtime/modules/builder/publish/composables/usePublishPageAccess', () => ({
    usePublishPageAccess: () => model,
}));
vi.mock('../../src/runtime/modules/builder/core/composables/useBuilderPermissions', () => ({
    useBuilderPermissions: () => ({ viewer, userId: ref(1), canEdit: ref(true) }),
}));
vi.mock('../../src/runtime/modules/builder/publish/stores/publish', () => ({
    usePublishStore: () => store,
}));
vi.mock('../../src/runtime/modules/builder/core/composables/useBuilderToast', () => ({
    useBuilderToast: () => ({ showToast: toast }),
}));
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
const slot = { template: '<div><slot/></div>' };
const global = {
    stubs: {
        ...controls,
        BricksDisclosure: { ...slot, name: 'BricksDisclosure' },
        BricksSearchInput: true,
        BricksPopoverSurface: slot,
        BricksSurfaceCard: { ...slot, name: 'BricksSurfaceCard' },
        BricksBadge: slot,
        BricksTabBar: true,
        BricksEmptyState: slot,
        PopoverRoot: {
            template:
                '<div><button class="toggle" @click="$emit(\'update:open\',true)"/><slot/></div>',
        },
        PopoverTrigger: slot,
        PopoverContent: slot,
        PopoverPortal: slot,
    },
};
beforeEach(() => {
    vi.clearAllMocks();
    access.value = { author: admin, editors: [alice], accessRestricted: true };
    model.canManage.value = true;
    fields.value = { authorId: 1, editorIds: [2], accessRestricted: true };
    viewer.value = { userId: 1, role: 'admin' };
});
// #endregion

describe('Managing page access', () => {
    it('requests the editor list on expansion, restricts the editor picker and handles both directions', async () => {
        access.value = null;
        const w = mount(Access, { props: { page }, global });
        w.getComponent({ name: 'BricksDisclosure' }).vm.$emit('update:value', true);
        await nextTick();
        expect(model.loadAccess).toHaveBeenCalledOnce();
        model.isLoading.value = true;
        await nextTick();
        expect(w.get('[role=status]').text()).toContain('loading');
        model.isLoading.value = false;
        access.value = { author: admin, editors: [alice], accessRestricted: true };
        await nextTick();
        await w.get('[role=switch]').trigger('click');
        expect(model.setRestricted).toHaveBeenCalledWith(false);
        await w.get('.toggle').trigger('click');
        expect(model.loadCandidates).toHaveBeenCalledOnce();
        const [editors, author] = w.findAllComponents(Picker);
        expect(editors.props('candidates')).toEqual([alice, bob]);
        expect(editors.props('chosenIds')).toEqual([2]);
        editors.vm.$emit('toggle', alice);
        editors.vm.$emit('toggle', bob);
        expect(model.removeEditor).toHaveBeenCalledWith(alice);
        expect(model.addEditor).toHaveBeenCalledWith(bob);
        author.vm.$emit('confirm', bob);
        await flushPromises();
        expect(model.changeAuthor).toHaveBeenCalledWith(bob);
    });
    it('does not allow closing a page without an author or changing a restriction as a viewer', async () => {
        fields.value = { authorId: null, accessRestricted: false, editorIds: [] };
        access.value = { author: null, accessRestricted: false, editors: [] };
        const w = mount(Access, { props: { page }, global });
        expect(w.text()).toContain('noAuthorHint');
        expect(w.get('[role=switch]').attributes('disabled')).toBeDefined();
        fields.value.authorId = 1;
        await nextTick();
        expect(w.text()).toContain('openHint');
        model.canManage.value = false;
        await nextTick();
        expect(w.text()).toContain('manageHint');
        expect(w.get('[role=switch]').attributes('disabled')).toBeDefined();
    });
    it('searches by login and display name, toggles editors and confirms only a different author', async () => {
        const w = mount(Picker, {
            global,
            props: {
                mode: 'editors',
                candidates: [admin, alice, bob],
                isLoading: false,
                chosenIds: [1],
            },
        });
        const search = w.getComponent({ name: 'BricksSearchInput' });
        search.vm.$emit('update:value', ' ALICE ');
        await nextTick();
        expect(w.text()).not.toContain('Robert');
        await w.get('button').trigger('click');
        expect(w.emitted('toggle')).toEqual([[alice]]);
        search.vm.$emit('update:value', 'missing');
        await nextTick();
        expect(w.find('button').exists()).toBe(false);
        search.vm.$emit('update:value', 'Rob');
        await w.setProps({ mode: 'author', chosenIds: [1] });
        expect(w.get('button[variant=primary]').attributes('disabled')).toBeDefined();
        await w.get('button').trigger('click');
        await w.get('button[variant=primary]').trigger('click');
        expect(w.emitted('confirm')).toEqual([[bob]]);
        await w.get('button[variant=secondary]').trigger('click');
        expect(w.emitted('cancel')).toHaveLength(1);
        await w.setProps({ isLoading: true });
        expect(w.text()).not.toContain('Robert');
    });
    it('loads access on demand and opens the duplicate only when the source page is still current', async () => {
        access.value = null;
        store.duplicatePage.mockResolvedValue(copy.id);
        const w = mount(AccessBar, { props: { page }, global });
        await w.get('.toggle').trigger('click');
        expect(model.loadAccess).toHaveBeenCalledOnce();
        const button = w.get('button[variant=primary]');
        await button.trigger('click');
        await flushPromises();
        expect(w.emitted('open-page')).toEqual([[copy]]);
        const pending = Promise.withResolvers<number>();
        store.duplicatePage.mockReturnValueOnce(pending.promise);
        await button.trigger('click');
        await w.setProps({ page: copy });
        pending.resolve(copy.id);
        await flushPromises();
        expect(w.emitted('open-page')).toHaveLength(1);
        expect(toast).toHaveBeenCalledWith(expect.anything(), 'success');
        store.duplicatePage.mockRejectedValueOnce(new Error('offline'));
        await button.trigger('click');
        await flushPromises();
        expect(toast).toHaveBeenCalledWith('offline', 'error');
    });
});

describe('Dashboard page selection', () => {
    const props = {
        pages: [page],
        activeFilter: 'all' as const,
        counts: { all: 1, published: 1, mine: 1, drafts: 0 },
        isLoading: false,
        isRefreshing: false,
        hasAnyPages: true,
        duplicatingPageIds: new Set<string>(),
        templateSourcePageId: null,
        selectedPageId: '1',
    };
    it('forwards row actions with the original page and keeps filter and refresh independent', async () => {
        const w = mount(Pages, { props, global });
        for (const [icon, event] of [
            ['ta:outline-pencil', 'edit'],
            ['ph:eye', 'preview'],
            ['ta:outline-copy', 'duplicate'],
            ['ta:outline-package', 'save-as-template'],
            ['ta:outline-trash', 'delete'],
        ]) {
            await w.get('button[icon="' + icon + '"]').trigger('click');
            expect(w.emitted(event)).toEqual([[page]]);
        }
        await w.get('[aria-label$="thumbnailPreview"]').trigger('click');
        expect(w.emitted('preview-thumbnail')).toEqual([[page]]);
        await w.getComponent({ name: 'BricksSurfaceCard' }).trigger('click');
        expect(w.emitted('select')).toContainEqual([page]);
        w.getComponent({ name: 'BricksTabBar' }).vm.$emit('update:modelValue', 'drafts');
        expect(w.emitted('update:activeFilter')).toEqual([['drafts']]);
        await w.get('button').trigger('click');
        expect(w.emitted('refresh')).toHaveLength(1);
    });
    it('offers a closed draft for preview only, then distinguishes missing results from the first page', async () => {
        viewer.value = { userId: 3, role: 'editor' };
        const w = mount(Pages, {
            props: {
                ...props,
                pages: [
                    makePage({
                        published: false,
                        authorId: 1,
                        accessRestricted: true,
                        editorIds: [],
                    }),
                ],
            },
            global,
        });
        expect(w.find('button[icon="ta:outline-pencil"]').exists()).toBe(false);
        expect(w.find('button[icon="ph:eye"]').exists()).toBe(true);
        await w.setProps({ pages: [] });
        expect(w.find('[icon="ta:outline-search"]').exists()).toBe(true);
        await w.setProps({ hasAnyPages: false });
        await w.get('[icon="ta:outline-files"] button').trigger('click');
        expect(w.emitted('create-page')).toHaveLength(1);
        await w.setProps({ isLoading: true });
        expect(w.find('[icon="ta:outline-files"]').exists()).toBe(false);
    });
});
