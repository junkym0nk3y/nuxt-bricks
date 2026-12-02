// #region Imports
// Types
import type { RouteLocationNormalized, RouteLocationRaw } from 'vue-router';
import type {
    IRendererTrackingLinkRecord,
    IRendererTrackingParamsOptions,
} from '../types/composables';

// Utils
import { parseTrackingDomains } from '../../common/utils/trackingParams';
import { addTrackingQuery, appendTrackingParams, pickTrackingParams } from '../utils/trackingLinks';

// Vue
import { onActivated, onBeforeUnmount, onDeactivated, onMounted } from 'vue';
import { useRouter } from '#imports';

// Composables
import { useBricksTrackingParams } from '../../common/composables/useBricksTrackingParams';
// #endregion

/**
 * The events a link is followed, opened in a new tab or copied after. `pointerdown`
 * comes before the middle-button open and before the context menu of a mouse and of a
 * long press, `click` covers Enter on a focused link and a click a script dispatches,
 * `contextmenu` covers the menu key of a keyboard. The browser reads `href` after the
 * event, so the link leaves with the parameters.
 */
const LINK_ACTIVATION_EVENTS = ['pointerdown', 'click', 'contextmenu'] as const;

/** Elements whose `href` a browser follows */
const LINK_SELECTOR = 'a[href], area[href]';

/**
 * Finds the link an event came from. The composed path rather than `closest`: a click
 * inside an open shadow root reaches the document retargeted to the host element, and the
 * link inside it is only on the path.
 *
 * @param event - A pointer, click or context menu event.
 * @returns The link, or `null` when the event did not come from one.
 */
function findLink(event: Event): Element | null {
    for (const target of event.composedPath()) {
        if (target instanceof Element && target.matches(LINK_SELECTOR)) {
            return target;
        }
    }

    return null;
}

/**
 * Passes the tracking parameters of the address (utm_*, yclid, gclid and the like) into
 * the links of a published page: the link a visitor follows gets the ones it does not
 * have, if it leads to the host of the page itself, to a domain of the installation
 * (`bricks.trackingParams.domains`) or to an extra domain of the page.
 *
 * One listener on the document at the moment of the click, rather than a pass over the
 * links: it reaches every link — the text, the bricks, the code of the page, the header of
 * the consumer's layout — whenever it appeared, leaves the served HTML and its cache alone
 * and does not disturb the hydration. The address is read at the click as well, so a page
 * opened without parameters touches nothing.
 *
 * A link the router follows itself (`NuxtLink`, `navigateTo`) never reads the `href`, so a
 * navigation guard does the same for it: leaving the page for another path of the app, the
 * destination gets the missing parameters in its query.
 *
 * Both act only while the page is the current one. The listener and the guard are
 * removed when the page unmounts or a `keepalive` deactivates it; before that, while the
 * next page waits for its data under `Suspense`, the route has already moved on, and the
 * switch of this page must not apply to the address of the next one. The next page does
 * not listen in that window either, so a press or a navigation of the shared layout made
 * then leaves without the parameters — the cost of never passing them against a switch.
 *
 * The preview does nothing: its address carries no campaign, and a link checked there
 * must look the way the author wrote it. The server registers nothing either — the mount
 * hook runs on the client alone.
 *
 * @param options - The page and whether this is the preview surface.
 */
export function useRendererTrackingParams(options: IRendererTrackingParamsOptions): void {
    const { page, isPreview } = options;

    if (isPreview) {
        return;
    }

    const config = useBricksTrackingParams();
    const router = useRouter();
    /** The path of this page, as the route stands when its setup reaches this call */
    const ownPath = router.currentRoute.value.path;
    /**
     * The links rewritten so far. The next press starts from the authored `href` while the
     * link still holds what was written: a press that did not lead anywhere (a closed
     * context menu, a drag) leaves the parameters in place, and without the record the
     * next press would take them for the author's own — a changed address would not reach
     * the link, and the switch turned off would not take them away. The authored `href`
     * comes back when the page goes, since a link of the consumer's layout outlives it, and
     * as soon as the route has left the page, for a press that comes before that.
     */
    const rewrittenLinks = new Map<Element, IRendererTrackingLinkRecord>();
    /**
     * The redirect chains the guard has carried the parameters into, each told by its first
     * location: the router hands the very same object to every step of a chain as
     * `redirectedFrom`, and a new navigation starts with a new one.
     */
    const carriedChains = new WeakSet<object>();
    /** Removers of the listeners and the router hook; empty while the page does not listen */
    let removers: Array<() => void> = [];

    /**
     * Tells whether the route is still this page. It moves on before the page goes: the
     * next page waits for its data under `Suspense` with the route already its own.
     *
     * @returns Whether the current route is this page.
     */
    function isCurrentPage(): boolean {
        return router.currentRoute.value.path === ownPath;
    }

    /**
     * Drops the record of the links gone from the document: a list re-rendered with new
     * nodes would otherwise keep every link pressed in it until the page goes. A link gets
     * its authored `href` back first — a node the layout keeps aside and puts back later
     * would otherwise return with parameters that pass for the author's own.
     */
    function forgetDetachedLinks(): void {
        for (const [link, record] of rewrittenLinks) {
            if (link.isConnected) {
                continue;
            }

            if (link.getAttribute('href') === record.written) {
                link.setAttribute('href', record.authored);
            }

            rewrittenLinks.delete(link);
        }
    }

    /**
     * Appends the parameters to the link the event came from, starting from the `href` the
     * author wrote; with the switch off, no parameters in the address or the route gone
     * from the page the link gets that `href` back.
     *
     * @param event - A pointer, click or context menu event.
     */
    function onLinkActivation(event: Event): void {
        const link = findLink(event);
        const href = link?.getAttribute('href');

        if (!link || href === null || href === undefined) {
            return;
        }

        const record = rewrittenLinks.get(link);
        const authored = record?.written === href ? record.authored : href;
        const current = isCurrentPage() ? page.value : null;
        const next = current?.passTrackingParams
            ? appendTrackingParams(
                  authored,
                  document.baseURI,
                  pickTrackingParams(window.location.search, config.params),
                  [
                      window.location.hostname,
                      ...config.domains,
                      ...parseTrackingDomains(current.trackingDomains),
                  ]
              )
            : null;
        const target = next ?? authored;

        if (target !== href) {
            link.setAttribute('href', target);
        }

        if (next === null) {
            rewrittenLinks.delete(link);
        } else {
            forgetDetachedLinks();
            rewrittenLinks.set(link, { authored, written: next });
        }
    }

    /**
     * Carries the parameters into a navigation of the router that leaves the page. A
     * navigation within the same path (a hash, a query of the page) is left alone: a script
     * that cleans the address must not be fought.
     *
     * A redirect chain gets them once. Its middleware may drop them on the way — clean the
     * address, send it to another path — and that is left to stand: carrying them again
     * would send the router round the chain for good, even with two paths taking turns.
     *
     * A navigation another one has overtaken is left alone too. It can still reach this
     * guard out of the queue it built earlier, and a redirect returned to it would start
     * it over and take the visitor away. The router hands the guards its current route as
     * `from` and replaces that object on every navigation it completes, so a `from` that
     * is no longer the current route belongs to such a navigation — the path alone would
     * miss one overtaken by a change of the query.
     *
     * @param to - The destination.
     * @param from - The route the navigation started from.
     * @returns `true` to go on, or the destination with the parameters added.
     */
    function onNavigation(
        to: RouteLocationNormalized,
        from: RouteLocationNormalized
    ): RouteLocationRaw | true {
        if (
            !page.value?.passTrackingParams ||
            from !== router.currentRoute.value ||
            !isCurrentPage() ||
            to.path === ownPath
        ) {
            return true;
        }

        const chain = to.redirectedFrom ?? to;

        if (carriedChains.has(chain)) {
            return true;
        }

        const query = addTrackingQuery(
            to.query,
            pickTrackingParams(window.location.search, config.params)
        );

        if (!query) {
            return true;
        }

        carriedChains.add(chain);

        return { path: to.path, query, hash: to.hash };
    }

    /** Starts listening; a second call (mount and activation of a kept-alive page) is a no-op */
    function start(): void {
        if (removers.length > 0) {
            return;
        }

        for (const type of LINK_ACTIVATION_EVENTS) {
            document.addEventListener(type, onLinkActivation, true);
            removers.push(() => document.removeEventListener(type, onLinkActivation, true));
        }

        removers.push(router.beforeEach(onNavigation));
    }

    /** Stops listening and gives the rewritten links their authored `href` back */
    function stop(): void {
        for (const remove of removers) {
            remove();
        }

        removers = [];

        for (const [link, record] of rewrittenLinks) {
            if (link.getAttribute('href') === record.written) {
                link.setAttribute('href', record.authored);
            }
        }

        rewrittenLinks.clear();
    }

    onMounted(start);
    onActivated(start);
    onDeactivated(stop);
    onBeforeUnmount(stop);
}
