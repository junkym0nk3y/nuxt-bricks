// @vitest-environment happy-dom
// #region Imports
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { ref, nextTick, defineComponent } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import Section from '../../src/runtime/modules/builder/media/components/TheBuilderMediaSection.vue';
import Preview from '../../src/runtime/modules/builder/media/components/BuilderMediaGalleryPreviewLightbox.vue';
import Options from '../../src/runtime/modules/builder/media/components/BuilderMediaGalleryUploadOptionsPopover.vue';
import { useMediaFolderDropTargets } from '../../src/runtime/modules/builder/media/composables/useMediaFolderDropTargets';
import { startMediaItemDrag } from '../../src/runtime/modules/builder/media/utils/mediaItemDrag';
// #endregion

// #region Fixtures
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: ref('en') }) }));
enableAutoUnmount(afterEach);
const canEdit = ref(true);
const folder = { id: 1, slug: 'shots', label: 'Shots', description: 'Original', sortOrder: 0 };
const item = {
    id: 42,
    url: '/photo.webp',
    filename: 'photo.webp',
    size: 256,
    alt: '',
    mimeType: 'image/webp',
    category: null,
};
const media = {
    items: [item],
    hasLoadedItemsSnapshot: true,
    isUploading: false,
    updateItemCategory: vi.fn(),
};
const folders = {
    categories: [folder],
    loadCategories: vi.fn(),
    hasLoadedCategoriesSnapshot: true,
    createCategory: vi.fn(),
    updateCategory: vi.fn(),
    deleteCategory: vi.fn(),
};
const trash = {
    hasLoadedTrashSnapshot: true,
    items: [],
    totalSize: 0,
    reloadTrashDetached: vi.fn(),
};
const action = vi.fn();
const hide = vi.fn();
vi.mock('../../src/runtime/modules/builder/core/composables/useBuilderPermissions', () => ({
    useBuilderPermissions: () => ({ canEdit }),
}));
vi.mock('../../src/runtime/modules/builder/core/composables/useBuilderToast', () => ({
    useBuilderToast: () => ({ showActionToast: action, hideToast: hide }),
}));
vi.mock('../../src/runtime/modules/builder/media/stores/mediaCategories', () => ({
    useMediaCategoriesStore: () => folders,
}));
vi.mock('../../src/runtime/modules/builder/media/stores/mediaTrash', () => ({
    useMediaTrashStore: () => trash,
}));
vi.mock('../../src/runtime/modules/builder/media/stores/media', () => ({
    useMediaStore: () => media,
}));
const optimization = { format: 'webp' as const, quality: 80, maxWidth: 1600 };
const props = {
    searchQuery: '',
    categoryFilter: 'all',
    selectedItemId: null,
    maxImageSizeMb: 5,
    maxVideoSizeMb: 50,
    maxDocumentSizeMb: 10,
    uploadOptimization: optimization,
    configuredMaxWidth: 1920,
    isTrashOpen: false,
};
const stubs = {
    BricksButton: { template: '<button><slot/></button>' },
    BricksIcon: true,
    BricksEmptyState: { template: '<div><slot/></div>' },
    BuilderMediaGalleryToolbar: {
        name: 'BuilderMediaGalleryToolbar',
        template: '<nav><slot name="actions"/></nav>',
    },
    BuilderMediaGalleryBrowser: true,
    BuilderMediaGalleryFolderDescription: true,
    BuilderMediaGalleryUploadOptionsPopover: true,
    BuilderMediaGalleryTrash: true,
    BuilderMediaGalleryFolderDeleteModal: true,
};
beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    folders.hasLoadedCategoriesSnapshot = true;
    canEdit.value = true;
    trash.hasLoadedTrashSnapshot = true;
    folders.categories = [folder];
    media.items = [item];
});
/** Mounts the section with live view, filter, folder and trash composables. */
function open() {
    const w = mount(Section, { props, global: { stubs } });
    const child = (name: string) => w.getComponent({ name: 'BuilderMediaGallery' + name });
    return { w, child };
}
// #endregion

it('shows the empty library without upload hints to a viewer', async () => {
    media.items = [];
    folders.categories = [];
    canEdit.value = false;
    const { w } = open();
    const empty = w.get('[icon="ta:outline-photo"]');
    expect(empty.attributes('description')).toBe('');
    expect(w.text()).not.toContain('dropSectionHint');
    canEdit.value = true;
    await nextTick();
    expect(empty.attributes('description')).toContain('emptyNoUploadsSectionHint');
    expect(w.text()).toContain('dropSectionHint');
});

it('offers a file drop only in an editable library, outside the trash', async () => {
    const { w } = open();
    const transfer = new DataTransfer();
    const file = new File(['photo'], 'header.webp', { type: 'image/webp' });
    transfer.items.add(file);
    await w.trigger('dragenter', { dataTransfer: transfer });
    await w.trigger('dragover', { dataTransfer: transfer });
    await w.trigger('drop', { dataTransfer: transfer });
    expect(w.emitted('upload')).toEqual([[[file]]]);
    await w.setProps({ isTrashOpen: true });
    await w.trigger('drop', { dataTransfer: transfer });
    expect(w.emitted('upload')).toHaveLength(1);
});

it('opens folders and trash, switches views and forwards selection, upload and preview separately', async () => {
    const { w, child } = open();
    const browser = child('Browser');
    const toolbar = child('Toolbar');
    expect(folders.loadCategories).not.toHaveBeenCalled();
    browser.vm.$emit('select', item);
    browser.vm.$emit('preview', item);
    browser.vm.$emit('upload');
    browser.vm.$emit('open-folder', 'shots');
    expect(w.emitted('select')).toEqual([[item]]);
    expect(w.emitted('preview')).toEqual([[item]]);
    expect(w.emitted('request-upload')).toHaveLength(1);
    expect(w.emitted('update:categoryFilter')).toEqual([['shots']]);
    toolbar.vm.$emit('update:view', 'list');
    toolbar.vm.$emit('update:sort', 'name');
    await nextTick();
    expect(child('Browser').props('view')).toBe('list');
    toolbar.vm.$emit('update:view', 'invalid');
    toolbar.vm.$emit('update:sort', 'invalid');
    await nextTick();
    expect(child('Browser').props('view')).toBe('list');
    child('Browser').vm.$emit('move-item', 42, 'shots');
    await flushPromises();
    expect(media.updateItemCategory).toHaveBeenCalledWith(42, 'shots');
    child('UploadOptionsPopover').vm.$emit('update:optimization', optimization);
    expect(w.emitted('update:uploadOptimization')).toEqual([[optimization]]);
    toolbar.vm.$emit('open-trash');
    expect(w.emitted('update:isTrashOpen')).toEqual([[true]]);
    await w.setProps({ isTrashOpen: true });
    child('Trash').vm.$emit('open-root');
    expect(w.emitted('update:isTrashOpen')?.at(-1)).toEqual([false]);
    expect(w.emitted('update:categoryFilter')?.at(-1)).toEqual(['all']);
});
it('keeps the active folder when clearing an unsuccessful search and reports load failures', async () => {
    folders.hasLoadedCategoriesSnapshot = false;
    folders.loadCategories.mockRejectedValueOnce(new Error('offline'));
    trash.hasLoadedTrashSnapshot = false;
    const { w, child } = open();
    await flushPromises();
    expect(trash.reloadTrashDetached).toHaveBeenCalledOnce();
    expect(w.emitted('notify')).toContainEqual(['offline', 'error']);
    await w.setProps({ categoryFilter: 'shots' });
    child('FolderDescription').vm.$emit('error', 'description');
    expect(w.emitted('notify')).toContainEqual(['description', 'error']);
    await w.setProps({ searchQuery: 'no results' });
    await w.get('button').trigger('click');
    expect(w.emitted('reset-filters')).toHaveLength(1);
    expect(w.emitted('update:categoryFilter')).toBeUndefined();
    child('Toolbar').vm.$emit('open-root');
    expect(w.emitted('update:categoryFilter')).toEqual([['all']]);
});
it('opens trash from the deletion notice only when files actually went there', async () => {
    const { w, child } = open();
    child('Toolbar').vm.$emit('request-folder-create');
    await nextTick();
    child('Browser').vm.$emit('create-folder', 'Plans');
    await flushPromises();
    expect(folders.createCategory).toHaveBeenCalledWith('Plans');
    child('Browser').vm.$emit('rename-folder', 'shots');
    await nextTick();
    child('Browser').vm.$emit('submit-folder-rename', 'Photos');
    await flushPromises();
    expect(folders.updateCategory).toHaveBeenCalled();
    for (const mode of ['root', 'trash']) {
        folders.deleteCategory.mockResolvedValueOnce({
            clearedCount: mode === 'root' ? 1 : 0,
            trashedCount: mode === 'trash' ? 1 : 0,
        });
        child('Browser').vm.$emit('delete-folder', 'shots');
        await nextTick();
        child('FolderDeleteModal').vm.$emit('confirm', mode);
        await flushPromises();
        expect(folders.deleteCategory).toHaveBeenCalledWith('shots', mode);
    }
    expect(w.emitted('notify')).toContainEqual([expect.stringContaining('toRoot'), 'success']);
    expect(action).toHaveBeenCalledOnce();
    action.mock.calls[0][0].onAction();
    expect(hide).toHaveBeenCalledOnce();
    expect(w.emitted('update:isTrashOpen')).toEqual([[true]]);
});
it('accepts a single internal drag over nested folder elements and ignores other drops', () => {
    const move = vi.fn();
    const w = mount(
        defineComponent({
            setup: () => useMediaFolderDropTargets({ onDropItem: move }),
            template: '<div/>',
        })
    );
    const target = w.vm.bindTarget('shots');
    const values = new Map<string, string>();
    const dataTransfer = {
        get types() {
            return [...values.keys()];
        },
        dropEffect: 'none',
        setData: (k: string, v: string) => values.set(k, v),
        getData: (k: string) => values.get(k),
    };
    const e = { dataTransfer, preventDefault: vi.fn() } as unknown as DragEvent;
    target.dragenter(e);
    target.dragover(e);
    target.drop(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
    startMediaItemDrag(e, 42);
    target.dragenter(e);
    target.dragenter(e);
    target.dragover(e);
    expect(dataTransfer.dropEffect).toBe('move');
    target.dragleave(e);
    expect(w.vm.isDropTarget('shots')).toBe(true);
    target.drop(e);
    expect(w.vm.isDropTarget('shots')).toBe(false);
    expect(move).toHaveBeenCalledWith(42, 'shots');
    startMediaItemDrag(e, -1);
    target.dragenter(e);
    target.dragleave(e);
    target.drop(e);
    expect(move).toHaveBeenCalledOnce();
});
it('returns focus from the video preview and cycles between its controls', async () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const w = mount(Preview, {
        attachTo: document.body,
        props: { item: null },
        global: { stubs: { BricksIcon: true, BricksImage: true } },
    });
    await w.setProps({ item: { ...item, mimeType: 'video/mp4', url: '/clip.mp4' } });
    await nextTick();
    const dialog = w.get('[role=dialog]');
    expect(dialog.attributes('aria-label')).toBe('photo.webp');
    expect(document.activeElement).toBe(w.get('button').element);
    await dialog.trigger('keydown', { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(w.get('video').element);
    await dialog.trigger('keydown', { key: 'Tab' });
    await dialog.trigger('keydown', { key: 'Escape' });
    expect(w.emitted('close')).toHaveLength(1);
    await w.setProps({ item: null });
    expect(document.activeElement).toBe(opener);
    opener.remove();
    await w.setProps({ item });
    expect(w.find('video').exists()).toBe(false);
});
it('opens upload options and returns focus to their trigger on dismissal', async () => {
    const slot = { template: '<div><slot/></div>' };
    const w = mount(Options, {
        attachTo: document.body,
        props: { optimization, configuredMaxWidth: 1920 },
        global: {
            stubs: {
                PopoverRoot: slot,
                PopoverContent: { ...slot, name: 'PopoverContent' },
                PopoverAnchor: slot,
                PopoverPortal: slot,
                BricksPopoverSurface: slot,
                BricksIconButton: { template: '<button/>' },
                BuilderMediaGalleryUploadOptions: true,
            },
        },
    });
    const button = w.get('button');
    await button.trigger('click');
    expect(button.attributes('expanded')).toBe('true');
    w.getComponent({ name: 'BuilderMediaGalleryUploadOptions' }).vm.$emit(
        'update:optimization',
        optimization
    );
    expect(w.emitted('update:optimization')).toEqual([[optimization]]);
    const content = w.getComponent({ name: 'PopoverContent' });
    const preventDefault = vi.fn();
    content.vm.$emit('interactOutside', {
        detail: { originalEvent: { target: button.element } },
        preventDefault,
    });
    expect(preventDefault).toHaveBeenCalledOnce();
    content.vm.$emit('closeAutoFocus', new Event('close'));
    await nextTick();
    expect(document.activeElement).toBe(button.element);
});
