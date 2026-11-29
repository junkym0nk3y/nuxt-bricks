// #region Imports
// Vue
import { toRaw } from 'vue';
// #endregion

/**
 * The identity of a Pinia store instance, for the per-instance state kept outside the store
 * state (a request in flight, a pending timer).
 *
 * It is the raw store rather than the `this` of an action: with the Pinia devtools on (any
 * dev build, and a production one built with `__VUE_PROD_DEVTOOLS__`) every action call of
 * an options store gets a fresh proxy around the store as `this`. Keyed by it, no two calls
 * ever met — parallel reads were not folded into one request, and a timer scheduled by one
 * action was never found by another. Unit tests run without the devtools and do not show
 * it. `toRaw` sees through such a proxy (Vue unwraps a user proxy of a reactive object), so
 * the store and every wrapper of it give the same key.
 *
 * @param store - The store, or the `this` of one of its actions.
 * @returns The key that stays the same across every call made on the instance.
 */
export function toStoreInstanceKey<T extends object>(store: T): T {
    return toRaw(store);
}
