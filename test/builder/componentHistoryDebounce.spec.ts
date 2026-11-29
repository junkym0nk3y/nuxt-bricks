/**
 * Edits of props write into the history through ONE shared waiting window.
 *
 * Each file of actions used to own a window of its own: an edit of a property and an
 * edit of `htmlId` made inside 300 ms produced two history entries instead of one, and
 * the ceiling itself lived as two literals in two files, free to part ways in silence.
 *
 * The scheduler has to belong to the store instance: a single module-level one would mix
 * different Pinia instances and different SSR requests, so one render would start
 * canceling the timer of another.
 *
 * A move through the history captures the waiting entry first, and a reset drops it:
 * otherwise the timer would capture the moved canvas, or the former canvas over a new one.
 */

// #region Imports
// Vitest
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Pinia
import { createPinia, setActivePinia } from 'pinia';

// Types
import type { IBricksComponent } from '../../src/runtime/modules/common/types/brick';

// Stores
import { useComponentsStore } from '../../src/runtime/modules/builder/core/stores/components';
import { useHistoryStore } from '../../src/runtime/modules/builder/core/stores/history';
// #endregion

// #region Data
/** The quiet period from `core/stores/actions/historyDebounce.ts` */
const HISTORY_SAVE_DEBOUNCE_MS = 300;
// #endregion

// #region Helpers
/**
 * Canvas component with empty props.
 *
 * @param id - Id of the component.
 */
function buildComponent(id: string): IBricksComponent {
    return {
        id,
        type: 'layout',
        componentName: 'Grid',
        brickPath: 'layout/grid',
        zIndex: 1,
        props: {},
    };
}
// #endregion

describe('the waiting window of a history entry is shared by every edit of props', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('an edit of a prop and an edit of htmlId inside one window give one entry holding both', () => {
        setActivePinia(createPinia());
        const store = useComponentsStore();
        const historyStore = useHistoryStore();
        store.components = [buildComponent('c1')];

        store.updateComponentProp('c1', 'title', 'Hello');
        vi.advanceTimersByTime(HISTORY_SAVE_DEBOUNCE_MS / 2);
        store.setComponentHtmlId('c1', 'anchor');
        vi.advanceTimersByTime(HISTORY_SAVE_DEBOUNCE_MS);

        expect(historyStore.history).toHaveLength(1);
        expect(historyStore.history[0]?.components[0]).toMatchObject({
            htmlId: 'anchor',
            props: { title: 'Hello' },
        });
    });

    it('a flush captures the waiting entry at once, and the window does not capture it again', () => {
        setActivePinia(createPinia());
        const store = useComponentsStore();
        const historyStore = useHistoryStore();
        store.components = [buildComponent('c1')];

        store.updateComponentProp('c1', 'title', 'Hello');
        store.flushPendingHistory();

        expect(historyStore.history).toHaveLength(1);
        expect(historyStore.history[0]?.components[0]).toMatchObject({ props: { title: 'Hello' } });

        vi.advanceTimersByTime(HISTORY_SAVE_DEBOUNCE_MS);
        expect(historyStore.history).toHaveLength(1);
    });

    it('a flush finds the waiting entry when every action call gets a proxy of its own', () => {
        setActivePinia(createPinia());
        const store = useComponentsStore();
        const historyStore = useHistoryStore();
        store.components = [buildComponent('c1')];

        // What the Pinia devtools do in a dev build: `this` of each call is a new proxy
        store.updateComponentProp.call(new Proxy(store, {}), 'c1', 'title', 'Hello');
        store.flushPendingHistory.call(new Proxy(store, {}));

        expect(historyStore.history).toHaveLength(1);

        vi.advanceTimersByTime(HISTORY_SAVE_DEBOUNCE_MS);
        expect(historyStore.history).toHaveLength(1);
    });

    it('undo right after an edit takes back that edit, and redo brings it back', () => {
        setActivePinia(createPinia());
        const store = useComponentsStore();
        store.components = [buildComponent('c1')];
        store.saveToHistory();
        store.updateComponentProp('c1', 'title', 'B');
        vi.advanceTimersByTime(HISTORY_SAVE_DEBOUNCE_MS);

        store.updateComponentProp('c1', 'title', 'C');
        store.undo();
        expect(store.components[0]?.props.title).toBe('B');

        vi.advanceTimersByTime(HISTORY_SAVE_DEBOUNCE_MS);
        store.redo();
        expect(store.components[0]?.props.title).toBe('C');
    });

    it('a capture made inside the window leaves no second entry behind', () => {
        setActivePinia(createPinia());
        const store = useComponentsStore();
        const historyStore = useHistoryStore();
        store.components = [buildComponent('c1')];

        store.updateComponentProp('c1', 'title', 'Hello');
        // A capture of its own inside the window: the canvas it reads holds the edit
        store.saveToHistory();
        vi.advanceTimersByTime(HISTORY_SAVE_DEBOUNCE_MS);

        expect(historyStore.history).toHaveLength(1);
    });

    it('opening another canvas drops the entry the former one was waiting for', () => {
        setActivePinia(createPinia());
        const store = useComponentsStore();
        const historyStore = useHistoryStore();
        store.components = [buildComponent('c1')];

        store.updateComponentProp('c1', 'title', 'Hello');
        store.loadSchema({ components: [] }, { resetHistory: true });
        vi.advanceTimersByTime(HISTORY_SAVE_DEBOUNCE_MS);

        expect(historyStore.history).toHaveLength(1);
        expect(historyStore.history[0]?.components).toEqual([]);
    });

    it('two Pinia instances schedule their entries independently of each other', () => {
        const piniaA = createPinia();
        const piniaB = createPinia();

        setActivePinia(piniaA);
        const storeA = useComponentsStore();
        const historyA = useHistoryStore();
        storeA.components = [buildComponent('a1')];

        setActivePinia(piniaB);
        const storeB = useComponentsStore();
        const historyB = useHistoryStore();
        storeB.components = [buildComponent('b1')];

        storeA.updateComponentProp('a1', 'title', 'A');
        storeB.updateComponentProp('b1', 'title', 'B');
        vi.advanceTimersByTime(HISTORY_SAVE_DEBOUNCE_MS);

        expect(historyA.history).toHaveLength(1);
        expect(historyB.history).toHaveLength(1);
    });
});
