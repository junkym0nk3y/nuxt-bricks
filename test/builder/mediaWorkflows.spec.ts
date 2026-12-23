// @vitest-environment happy-dom
// #region Imports
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { ref, nextTick } from 'vue';
import Browser from '../../src/runtime/modules/builder/media/components/BuilderMediaGalleryBrowser.vue';
import Trash from '../../src/runtime/modules/builder/media/components/BuilderMediaGalleryTrash.vue';
import DeleteFolder from '../../src/runtime/modules/builder/media/components/BuilderMediaGalleryFolderDeleteModal.vue';
import Description from '../../src/runtime/modules/builder/media/components/BuilderMediaGalleryFolderDescription.vue';
import Details from '../../src/runtime/modules/builder/media/components/BuilderMediaSectionDetailsPanel.vue';

import Switch from '../../src/runtime/modules/ui/inputs/BricksSwitch.vue';
// #endregion

// #region Fixtures
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: ref('en') }) }));
enableAutoUnmount(afterEach);
const item = {
    id: 42,
    url: '/photo.webp',
    filename: 'photo.webp',
    alt: '',
    size: 256,
    uploadedAt: '2026-01-01T00:00:00Z',
    mimeType: 'image/webp',
    category: null,
    svgContent: null,
    width: 800,
    height: 600,
    previewUrl: null,
    mockUrl: null,
};
const video = { ...item, id: 43, filename: 'clip.mp4', mimeType: 'video/mp4' };
const pdf = { ...item, id: 44, filename: 'brief.pdf', mimeType: 'application/pdf' };
const folder = {
    id: 1,
    slug: 'shots',
    label: 'Shots',
    description: 'Original',
    sortOrder: 0,
    count: 1,
    matchCount: 1,
    searchState: 'none' as const,
};
const deleted = {
    ...item,
    category: 'shots',
    deletedAt: item.uploadedAt,
    deletedByName: null,
    trashedCategoryLabel: null,
};
const trash = {
    loadTrash: vi.fn(),
    restoreItem: vi.fn(),
    purgeItem: vi.fn(),
    emptyTrash: vi.fn(),
    items: [deleted],
    totalSize: 256,
    hasLoadedTrashSnapshot: true,
};
const update = vi.fn();
const canEdit = ref(true);
vi.mock('../../src/runtime/modules/builder/core/composables/useBuilderPermissions', () => ({
    useBuilderPermissions: () => ({ canEdit, canPurgeMediaTrash: canEdit }),
}));
vi.mock('../../src/runtime/modules/builder/media/stores/mediaCategories', () => ({
    useMediaCategoriesStore: () => ({ categories: [folder], updateCategory: update }),
}));
vi.mock('../../src/runtime/modules/builder/media/stores/mediaTrash', () => ({
    useMediaTrashStore: () => trash,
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
const global = {
    stubs: {
        ...controls,
        BricksTextarea: true,
        BricksInput: true,
        BricksSelect: true,
        BuilderMediaGalleryFolderNameField: true,
        BuilderMediaGalleryBreadcrumbs: true,
        RovingFocusGroup: { template: '<div><slot/></div>' },
        RovingFocusItem: { template: '<div><slot/></div>' },
    },
};
beforeEach(() => {
    vi.clearAllMocks();
    canEdit.value = true;
    trash.items = [deleted];
});
const browserProps = {
    items: [item, video, pdf],
    folders: [folder],
    categories: [folder],
    selectedItemId: 42,
    showSkeleton: false,
    uploadFolderLabel: null,
    isFolderCreateOpen: false,
    isCreatingFolder: false,
    renamingFolderSlug: null,
    isRenamingFolder: false,
};
// #endregion

describe('Folder operations', () => {
    it('defaults to moving files to root on every opening and locks destructive controls during deletion', async () => {
        const w = mount(DeleteFolder, {
            global,
            props: { isOpen: true, folderLabel: 'Shots', fileCount: 3, isDeleting: false },
        });
        const confirm = w.get('button[variant=danger]');
        expect(w.get('input[value=root]').element).toHaveProperty('checked', true);
        await w.get('input[value=trash]').setValue();
        await confirm.trigger('click');
        expect(w.emitted('confirm')).toEqual([['trash']]);
        await w.setProps({ isOpen: false });
        await w.setProps({ isOpen: true, isDeleting: true });
        expect(w.get('input[value=root]').element).toHaveProperty('checked', true);
        expect(confirm.attributes('disabled')).toBeDefined();
        await w.setProps({ fileCount: 0, isDeleting: false });
        expect(w.find('input').exists()).toBe(false);
        await confirm.trigger('click');
        expect(w.emitted('confirm')?.at(-1)).toEqual(['root']);
        await w.get('button[variant=secondary]').trigger('click');
        expect(w.emitted('close')).toHaveLength(1);
    });
    it('trims description edits, cancels with Escape and keeps a failed draft for retry', async () => {
        const w = mount(Description, { global, props: { folder } });
        await w.get('button').trigger('click');
        const field = () => w.getComponent({ name: 'BricksTextarea' });
        await field().trigger('keydown', { key: 'Escape' });
        expect(w.text()).toContain('Original');
        await w.get('button').trigger('click');
        await w.get('button').trigger('click');
        expect(update).not.toHaveBeenCalled();
        await w.get('button').trigger('click');
        field().vm.$emit('update:value', '  Edited  ');
        update.mockRejectedValueOnce(new Error('offline'));
        await field().trigger('keydown', { key: 'Enter', ctrlKey: true });
        await flushPromises();
        expect(w.emitted('error')).toEqual([['offline']]);
        await w.get('button').trigger('click');
        await flushPromises();
        expect(update).toHaveBeenLastCalledWith(
            'shots',
            { description: 'Edited' },
            expect.any(String)
        );
        await w.setProps({ folder: { ...folder, description: '' } });
        await w.get('button').trigger('click');
        await w.get('button[variant=secondary]').trigger('click');
        canEdit.value = false;
        await nextTick();
        expect(w.find('button').exists()).toBe(false);
    });
    it.each(['grid', 'list'] as const)(
        'opens, renames and deletes folders in the %s view',
        async (view) => {
            const w = mount(Browser, { global, props: { ...browserProps, view } });
            await w.get('button[icon="ta:outline-pencil"]').trigger('click');
            await w.get('button[icon="ta:outline-trash"]').trigger('click');
            expect(w.emitted('rename-folder')).toEqual([['shots']]);
            expect(w.emitted('delete-folder')).toEqual([['shots']]);
            const open = w.findAll('button').find((button) => button.text().includes('Shots'));
            await open?.trigger('click');
            expect(w.emitted('open-folder')).toEqual([['shots']]);
            await w.setProps({ renamingFolderSlug: 'shots' });
            const field = w.getComponent({ name: 'BuilderMediaGalleryFolderNameField' });
            field.vm.$emit('submit', 'Edited');
            field.vm.$emit('cancel');
            expect(w.emitted('submit-folder-rename')).toEqual([['Edited']]);
            expect(w.emitted('cancel-folder-rename')).toHaveLength(1);
            await w.setProps({ isFolderCreateOpen: true, renamingFolderSlug: null });
            const create = w.getComponent({ name: 'BuilderMediaGalleryFolderNameField' });
            create.vm.$emit('submit', 'New');
            create.vm.$emit('cancel');
            expect(w.emitted('create-folder')).toEqual([['New']]);
            expect(w.emitted('cancel-folder-create')).toHaveLength(1);
        }
    );
    it('keeps preview separate from selection and hides folder actions in read-only mode', async () => {
        const w = mount(Browser, { global, props: { ...browserProps, view: 'list' } });
        expect(w.text()).toContain('brief.pdf');
        const row = w.get('[role=gridcell]');
        await row.trigger('click');
        await w.get('button[icon="ta:outline-search"]').trigger('click');
        expect(w.emitted('select')).toEqual([[item]]);
        expect(w.emitted('preview')).toEqual([[item]]);
        canEdit.value = false;
        await w.setProps({ showSkeleton: true, items: [] });
        expect(w.find('[icon="ta:outline-trash"]').exists()).toBe(false);
        expect(w.find('[role=gridcell]').exists()).toBe(false);
    });
});

describe('Trash controls', () => {
    it('requires confirmation for purging and reports partial failures', async () => {
        const w = mount(Trash, { global });
        await flushPromises();
        expect(trash.loadTrash).toHaveBeenCalledOnce();
        expect(w.text()).toContain('Shots');
        const confirm = w.getComponent({ name: 'BricksConfirmModal' });
        const purge = w.get('button[icon="ta:outline-trash"]');
        await purge.trigger('click');
        expect(trash.purgeItem).not.toHaveBeenCalled();
        confirm.vm.$emit('close');
        await purge.trigger('click');
        confirm.vm.$emit('confirm');
        await flushPromises();
        expect(trash.purgeItem).toHaveBeenCalledWith(42);
        trash.emptyTrash
            .mockResolvedValueOnce({ purgedCount: 2, failedCount: 1 })
            .mockResolvedValueOnce({ purgedCount: 1, failedCount: 0 });
        for (const variant of ['error', 'success']) {
            await w.get('button[variant=danger]').trigger('click');
            confirm.vm.$emit('confirm');
            await flushPromises();
            expect(w.emitted('notify')?.at(-1)?.[1]).toBe(variant);
        }
        w.getComponent({ name: 'BuilderMediaGalleryBreadcrumbs' }).vm.$emit('open-root');
        expect(w.emitted('open-root')).toHaveLength(1);
    });
    it('restores by id and reports failed requests without pretending the file is gone', async () => {
        trash.loadTrash.mockRejectedValueOnce(new Error('load failed'));
        trash.restoreItem.mockRejectedValueOnce(new Error('restore failed'));
        const w = mount(Trash, { global });
        await flushPromises();
        expect(w.emitted('notify')).toContainEqual(['load failed', 'error']);
        const restore = w.get('button[variant=ghost]');
        await restore.trigger('click');
        await flushPromises();
        expect(w.emitted('notify')).toContainEqual(['restore failed', 'error']);
        await restore.trigger('click');
        await flushPromises();
        expect(trash.restoreItem).toHaveBeenCalledWith(42);
        expect(w.emitted('notify')?.at(-1)?.[1]).toBe('success');
        canEdit.value = false;
        await nextTick();
        expect(w.find('button[variant=danger]').exists()).toBe(false);
    });
});

it('edits photo details, disables alternative text for videos and offers documents for download', async () => {
    const w = mount(Details, { global, props: { item, categories: [folder] } });
    const fields = w.findAllComponents({ name: 'BricksInput' });
    fields[0].vm.$emit('update:value', 'banner.webp');
    fields[1].vm.$emit('update:value', 'Banner');
    await fields[1].trigger('focusout');
    expect(w.emitted('update-meta')).toHaveLength(1);
    w.getComponent({ name: 'BricksSelect' }).vm.$emit('update:value', 'shots');
    expect(w.emitted('update-category')).toEqual([['shots']]);
    await w.get('button[icon="ta:outline-trash"]').trigger('click');
    expect(w.emitted('remove')).toHaveLength(1);
    await w.setProps({ item: video });
    expect(w.findAllComponents({ name: 'BricksInput' })[1].attributes('disabled')).toBeDefined();
    await w.setProps({ item: pdf });
    expect(w.text()).toContain('bricks.media.download');
    await w.get('bricks-close-button-stub').trigger('click');
    expect(w.emitted('close')).toHaveLength(1);
});

it('exposes an accessible controlled switch with custom values, safe inside forms', async () => {
    const w = mount(Switch, { props: { value: 'no', falseValue: 'no', trueValue: 'yes' } });
    expect(w.attributes('type')).toBe('button');
    expect(w.attributes('role')).toBe('switch');
    expect(w.attributes('aria-checked')).toBe('false');
    await w.trigger('click');
    await w.setProps({ value: 'yes' });
    expect(w.attributes('aria-checked')).toBe('true');
    await w.trigger('click');
    await w.setProps({ disabled: true });
    await w.trigger('click');
    expect(w.emitted('update:value')).toEqual([['yes'], ['no']]);
});
