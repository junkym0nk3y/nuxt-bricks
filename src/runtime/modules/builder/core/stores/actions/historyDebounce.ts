import type { IComponentsStore } from '../types';

// Utils
import { toStoreInstanceKey } from '../../../../common/utils/storeInstanceKey';

/**
 * Quiet period of a history entry: the entry is captured this long after the last edit, so
 * a fast run of value changes — the plus and minus buttons of a stepper, typing into a
 * field — does not serialize the schema dozens of times.
 */
const HISTORY_SAVE_DEBOUNCE_MS = 300;

/**
 * One pending timer per store instance (`toStoreInstanceKey`).
 *
 * A single module-level timer would be worse than the two schedulers it replaced: it
 * would mix different Pinia instances and different SSR requests, so one render would
 * cancel the timer of another. A field of the store is worse too — in an options store it
 * becomes part of the serialized state.
 *
 * A plain timer rather than `useDebounceFn`: the entry has to be capturable ahead of time
 * and droppable (`flushHistorySave`, `cancelHistorySave`), and a debounced function gives
 * no handle on its pending call.
 */
const pendingTimers = new WeakMap<IComponentsStore, ReturnType<typeof setTimeout>>();

/**
 * Schedules a debounced history entry for the store.
 *
 * Every action that edits a prop shares the one window, so an edit of a property and an
 * edit of `htmlId` made inside it land in a single entry instead of two.
 *
 * @param store - Components store the entry is captured from.
 */
export function scheduleHistorySave(store: IComponentsStore): void {
    const key = toStoreInstanceKey(store);

    cancelHistorySave(store);

    pendingTimers.set(
        key,
        setTimeout(() => {
            pendingTimers.delete(key);
            store.saveToHistory();
        }, HISTORY_SAVE_DEBOUNCE_MS)
    );
}

/**
 * Drops the scheduled history entry without capturing it.
 *
 * For a capture that already holds the pending edit (any `saveToHistory`) and for a
 * history that is being reset: fired later, the timer would add a step equal to the
 * current one — over a newly opened canvas, one that reads as the first edit there.
 *
 * @param store - Components store the entry was scheduled for.
 * @returns Whether an entry was waiting.
 */
export function cancelHistorySave(store: IComponentsStore): boolean {
    const key = toStoreInstanceKey(store);
    const pending = pendingTimers.get(key);

    if (pending === undefined) {
        return false;
    }

    clearTimeout(pending);
    pendingTimers.delete(key);

    return true;
}

/**
 * Captures a scheduled history entry right away, if one is waiting.
 *
 * For every move through the history and every replacement of the canvas from outside the
 * edit flow (undo, redo, a file put onto the canvas, a rewrite by the device set): the
 * move would otherwise land before the entry of the last edit, the timer would then
 * capture the moved canvas, and the edit would be lost along with the redo branch.
 *
 * @param store - Components store the entry is captured from.
 */
export function flushHistorySave(store: IComponentsStore): void {
    if (cancelHistorySave(store)) {
        store.saveToHistory();
    }
}
