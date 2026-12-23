// @vitest-environment happy-dom
// #region Imports
import { afterEach, it, expect, vi } from 'vitest';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import { ref, defineComponent } from 'vue';
import { createFormStateBuilder, createPageSummaryBuilder } from '../helpers/publishFixtures';
import { useComponentLibraryDrag } from '../../src/runtime/modules/builder/app/composables/useDraggableComponent';
import { useBuilderTemplateSave } from '../../src/runtime/modules/builder/app/composables/useBuilderTemplateSave';
import Draft from '../../src/runtime/modules/builder/app/components/TheBuilderDraftRestoreModal.vue';
import SessionError from '../../src/runtime/modules/builder/app/components/TheBuilderSessionError.vue';
import type { TBricksComponentsStore } from '../../src/runtime/modules/builder/core/stores/components';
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
const canvas = { startCanvasDrag: vi.fn(), finishCanvasDrag: vi.fn() };
const components = {
    exportSchema: vi.fn(() => ({ components: [{ id: 'one' }] })),
    getComponentById: vi.fn(() => ({ id: 'one' })),
    moveComponentToRoot: vi.fn(),
    saveToHistory: vi.fn(),
    addComponent: vi.fn(() => 'new'),
};
const publish = {
    editingPageId: null as number | null,
    currentFormState: createFormStateBuilder()({ title: 'Landing', pagename: 'home' }),
    getPageById: vi.fn(() => createPageSummaryBuilder()({ thumbnailUrl: '/old.png' })),
};
vi.mock('../../src/runtime/modules/builder/core/stores/canvas', () => ({
    useCanvasStore: () => canvas,
}));
vi.mock('../../src/runtime/modules/builder/core/stores/components', () => ({
    useComponentsStore: () => components,
}));
vi.mock('../../src/runtime/modules/builder/core/utils/dragVisuals', () => ({
    setSkeletonDragImage: vi.fn(),
}));
vi.mock('../../src/runtime/modules/builder/publish/stores/publish', () => ({
    usePublishStore: () => publish,
}));
// #endregion

it('copies a library item but moves an existing item with one undo step per drop', () => {
    const store = components as unknown as TBricksComponentsStore;
    const w = mount(defineComponent({ setup: useComponentLibraryDrag, template: '<div/>' }));
    const target = document.createElement('div');
    const values = new Map<string, string>();
    const transfer = {
        types: ['application/json'],
        setData: (k: string, v: string) => values.set(k, v),
        getData: (k: string) => values.get(k),
        dropEffect: '',
    };
    const event = {
        target,
        currentTarget: target,
        dataTransfer: transfer,
        preventDefault: vi.fn(),
    } as unknown as DragEvent;
    const card = { name: 'Hero', category: 'Offers', brickPath: 'Hero' };
    const size = { width: 400, height: 200, isFullWidth: false };
    w.vm.startDrag(card, event, size);
    expect(JSON.parse(values.get('application/json')!)).toEqual(card);
    w.vm.handleDragOver(event);
    expect(transfer.dropEffect).toBe('copy');
    w.vm.handleDrop(event, store, { rootTargetIndex: 0 });
    expect(components.moveComponentToRoot).toHaveBeenCalledWith('new', 0, { skipHistory: true });
    expect(components.saveToHistory).toHaveBeenCalledOnce();
    transfer.types = ['component-id'];
    values.set('component-id', 'one');
    w.vm.handleDragOver(event);
    expect(transfer.dropEffect).toBe('move');
    target.dataset.slotDropZone = 'true';
    w.vm.handleDrop(event, store);
    delete target.dataset.slotDropZone;
    target.dataset.layoutDropZone = 'true';
    for (const id of ['one', 'other']) {
        target.dataset.layoutId = id;
        w.vm.handleDrop(event, store);
    }
    expect(components.saveToHistory).toHaveBeenCalledOnce();
    delete target.dataset.layoutDropZone;
    w.vm.handleDrop(event, store);
    expect(components.moveComponentToRoot).toHaveBeenLastCalledWith('one', null, {
        skipHistory: true,
    });
    expect(components.saveToHistory).toHaveBeenCalledTimes(2);
    expect(components.addComponent).toHaveBeenCalledOnce();
    expect(canvas.finishCanvasDrag).toHaveBeenCalledTimes(2);
});
it('does not save a blank canvas before session readiness and reopens with the current page thumbnail', () => {
    const showToast = vi.fn();
    const isSessionReady = ref(false);
    const save = useBuilderTemplateSave({ showToast, isSessionReady });
    save.requestFromCanvas();
    expect(showToast).toHaveBeenCalledWith(expect.anything(), 'error');
    expect(save.shouldMountModal.value).toBe(false);
    isSessionReady.value = true;
    save.requestFromCanvas();
    expect(save.source.value).toMatchObject({
        suggestedName: 'Landing',
        thumbnailSourceUrl: null,
        blocksCount: 1,
    });
    save.close();
    expect(save.isModalOpen.value).toBe(false);
    publish.currentFormState.title = '';
    publish.editingPageId = 1;
    save.requestFromCanvas();
    expect(save.source.value).toMatchObject({
        suggestedName: 'home',
        thumbnailSourceUrl: '/old.png',
    });
    expect(save.isModalOpen.value).toBe(true);
});
it('distinguishes restoring a dated draft, discarding it and dismissing the prompt', async () => {
    const w = mount(Draft, {
        props: { isOpen: true },
        global: {
            stubs: {
                ...controls,
                BricksModalFooter: { template: '<footer><slot name="leading"/><slot/></footer>' },
            },
        },
    });
    expect(w.text()).toContain('restoreDescription');
    await w.setProps({ updatedAt: '2026-01-02T03:04:05Z' });
    expect(w.text()).toContain('restoreDescriptionDated');
    await w.get('[variant=primary]').trigger('click');
    await w.get('[variant=ghost]').trigger('click');
    w.getComponent({ name: 'BricksModalHeader' }).vm.$emit('close');
    for (const event of ['restore', 'discard', 'close']) {
        expect(w.emitted(event)).toHaveLength(1);
    }
});
it('allows retry or returning to the manager after a session error', async () => {
    const w = mount(SessionError, { props: { message: 'Offline' }, global: { stubs: controls } });
    expect(w.text()).toContain('Offline');
    await w.get('[variant=primary]').trigger('click');
    await w.setProps({ isRetrying: true, isTemplate: true });
    await w.get('[variant=primary]').trigger('click');
    await w.get('[variant=quiet]').trigger('click');
    expect(w.emitted('retry')).toHaveLength(1);
    expect(w.emitted('openPagesManager')).toHaveLength(1);
});
