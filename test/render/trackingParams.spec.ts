/**
 * @vitest-environment happy-dom
 *
 * Passing the tracking parameters of the address into the links of a published page: the
 * pure rules (which parameters, which hosts, how the link is extended) and the document
 * listener of the render page that applies them when a visitor follows a link.
 */

// #region Imports
// Vitest
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Vue
import { KeepAlive, computed, defineComponent, h, nextTick, ref } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';

// Types
import type { RouteLocationNormalized } from 'vue-router';
import type { IPublishedPage } from '../../src/runtime/modules/common/types/bricks-api';

// Fixtures
import { createPageBuilder } from '../helpers/publishFixtures';
// #endregion

type TGuard = (to: RouteLocationNormalized, from: RouteLocationNormalized) => unknown;

const { runtimeConfigMock, routerMock } = vi.hoisted(() => {
    const guards: TGuard[] = [];

    return {
        runtimeConfigMock: vi.fn(),
        routerMock: {
            guards,
            currentRoute: { value: { path: '/promo' } as { path: string } },
            beforeEach(guard: TGuard): () => void {
                guards.push(guard);

                return () => guards.splice(guards.indexOf(guard), 1);
            },
        },
    };
});

vi.mock('#imports', () => ({ useRuntimeConfig: runtimeConfigMock, useRouter: () => routerMock }));

import {
    DEFAULT_TRACKING_PARAMS,
    isTrackingDomain,
    normalizeTrackingDomain,
    resolveTrackingParamsConfig,
} from '../../src/runtime/modules/common/utils/trackingParams';
import {
    addTrackingQuery,
    appendTrackingParams,
    pickTrackingParams,
} from '../../src/runtime/modules/render/utils/trackingLinks';
import { applyBricksRuntimeConfig } from '../../src/module-runtime-config';
import { DEFAULT_BRICKS_ROUTE_PREFIXES } from '../../src/runtime/modules/common/utils/bricks/routePaths';
import { DEFAULT_BRICKS_DEVICES } from '../../src/runtime/modules/common/constants/devices';
import { useRendererTrackingParams } from '../../src/runtime/modules/render/composables/useRendererTrackingParams';

const buildPage = createPageBuilder();

const BASE = 'https://lp.example.org/promo?utm_source=ya';
const PARAMS = [
    { name: 'utm_source', pair: 'utm_source=ya%20direct' },
    { name: 'yclid', pair: 'yclid=7' },
];

describe('pickTrackingParams', () => {
    it('keeps the tracking pairs as written and skips the rest of the query', () => {
        const picked = pickTrackingParams(
            '?utm_source=ya%20direct&page=2&yclid=7&utm_source=dup&_gl=1*abc&from=direct',
            DEFAULT_TRACKING_PARAMS
        );

        expect(picked).toEqual(PARAMS);
    });

    it('matches a prefix pattern and nothing that merely starts like it', () => {
        const picked = pickTrackingParams('calltouch_tm=1&calltouch=2&utm=3', ['calltouch_*']);

        expect(picked.map((param) => param.name)).toEqual(['calltouch_tm']);
    });

    it('never passes _gl, even when a pattern of the option matches it', () => {
        const picked = pickTrackingParams('_gl=1*abc&_ym=2', ['_*']);

        expect(picked.map((param) => param.name)).toEqual(['_ym']);
    });
});

describe('appendTrackingParams', () => {
    it('extends a relative link as written and keeps the fragment last', () => {
        expect(appendTrackingParams('/flats?type=1#plans', BASE, PARAMS, ['lp.example.org'])).toBe(
            '/flats?type=1&utm_source=ya%20direct&yclid=7#plans'
        );
    });

    it('leaves a parameter the link already has to the author', () => {
        expect(
            appendTrackingParams('https://glorax.com/?utm_source=site', BASE, PARAMS, [
                'glorax.com',
            ])
        ).toBe('https://glorax.com/?utm_source=site&yclid=7');
    });

    it('reaches a subdomain of a tracked domain but not a lookalike host', () => {
        expect(appendTrackingParams('https://spb.glorax.com', BASE, PARAMS, ['glorax.com'])).toBe(
            'https://spb.glorax.com?utm_source=ya%20direct&yclid=7'
        );
        expect(
            appendTrackingParams('https://notglorax.com/', BASE, PARAMS, ['glorax.com'])
        ).toBeNull();
    });

    it('takes the first ? for the start of the query, not one inside a value', () => {
        expect(
            appendTrackingParams('/flats?return=/catalog?', BASE, PARAMS, ['lp.example.org'])
        ).toBe('/flats?return=/catalog?&utm_source=ya%20direct&yclid=7');
    });

    it('keeps the query a fragment link takes from the base address', () => {
        expect(
            appendTrackingParams('#plan', 'https://glorax.com/catalog?project=x', PARAMS, [
                'glorax.com',
            ])
        ).toBe('https://glorax.com/catalog?project=x&utm_source=ya%20direct&yclid=7#plan');
    });

    it('leaves links that are not http(s) alone', () => {
        expect(
            appendTrackingParams('mailto:sales@glorax.com', BASE, PARAMS, ['glorax.com'])
        ).toBeNull();
        expect(
            appendTrackingParams('tel:+78000000000', BASE, PARAMS, ['lp.example.org'])
        ).toBeNull();
    });
});

describe('addTrackingQuery', () => {
    it('adds nothing for a name a plain object cannot hold as its own key', () => {
        expect(addTrackingQuery({}, [{ name: '__proto__', pair: '__proto__=x' }])).toBeNull();
    });
});

describe('tracking domains', () => {
    it('brings typed input to a bare domain', () => {
        expect(normalizeTrackingDomain(' https://Glorax.com/flats?x=1 ')).toBe('glorax.com');
        expect(normalizeTrackingDomain('*.glorax.com')).toBe('glorax.com');
        expect(normalizeTrackingDomain('глоракс.рф')).toBe('xn--80afwcpmj.xn--p1ai');
    });

    it('leaves an address without a host as typed, for the validation to report', () => {
        expect(normalizeTrackingDomain('file:///tmp/site.ru')).toBe('file:///tmp/site.ru');
    });

    it('restores the spaces of a host the browser percent-encoded instead of rejecting it', () => {
        // Chrome parses `https://not a domain` into the host `not%20a%20domain`, where
        // Node throws; the stub reproduces the browser
        vi.stubGlobal(
            'URL',
            class {
                hostname = 'not%20a%20domain';
            }
        );

        try {
            expect(normalizeTrackingDomain('Not a domain')).toBe('not a domain');
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('restores no escape but an inner space', () => {
        expect(normalizeTrackingDomain('custom://site%2eexample/')).toBe('site%2eexample');
        expect(normalizeTrackingDomain('custom://site.example%2cother.example/')).toBe(
            'site.example%2cother.example'
        );
        expect(normalizeTrackingDomain('custom://site.ru%e2%80%8b/')).toBe('site.ru%e2%80%8b');
        expect(normalizeTrackingDomain('custom://bob%3apass%40site.ru/')).toBe(
            'bob%3apass%40site.ru'
        );
        expect(normalizeTrackingDomain('custom://site.example%20/')).toBe('site.example%20');
    });

    it('keeps only the host of a pasted link whose host is not a domain', () => {
        expect(normalizeTrackingDomain('https://alice:demo-pass@localhost:8443/catalog')).toBe(
            'localhost'
        );
    });

    it('rejects a domain that a link could never have as its host', () => {
        expect(isTrackingDomain('glorax.com')).toBe(true);
        expect(isTrackingDomain('shop.123')).toBe(false);
    });

    it('drops a broken domain of the option and keeps the default parameters', () => {
        expect(
            resolveTrackingParamsConfig({ domains: 'glorax.com, not a domain', params: [] })
        ).toEqual({ domains: ['glorax.com'], params: [...DEFAULT_TRACKING_PARAMS] });
    });

    it('lets a list of the runtime config replace the one of the option', () => {
        const runtimeConfig: Record<string, unknown> = {
            public: { bricksTrackingParams: { domains: ['new.example'] } },
        };

        applyBricksRuntimeConfig(
            runtimeConfig,
            { trackingParams: { domains: ['old.example'], params: ['utm_*'] } },
            DEFAULT_BRICKS_ROUTE_PREFIXES,
            true,
            DEFAULT_BRICKS_DEVICES
        );

        expect((runtimeConfig.public as Record<string, unknown>).bricksTrackingParams).toEqual({
            domains: ['new.example'],
            params: ['utm_*'],
        });
    });
});

describe('useRendererTrackingParams', () => {
    let wrapper: VueWrapper | null = null;
    const FROM = {
        path: '/promo',
        fullPath: '/promo',
        query: {},
        hash: '',
    } as unknown as RouteLocationNormalized;

    /**
     * Builds a destination of a router navigation.
     *
     * @param path - The path.
     * @param query - The query.
     * @param redirectedFrom - The first location of the redirect chain.
     * @returns The route.
     */
    function route(
        path: string,
        query = {},
        redirectedFrom?: RouteLocationNormalized
    ): RouteLocationNormalized {
        return {
            path,
            fullPath: path,
            query,
            hash: '#top',
            redirectedFrom,
        } as unknown as RouteLocationNormalized;
    }

    const pageRef = ref<IPublishedPage | null>(null);

    /**
     * Mounts a host of the composable over a page with two links.
     *
     * @param page - The page the render page holds.
     * @param isPreview - Whether this is the preview surface.
     * @returns The links: to a tracked domain and to a foreign one.
     */
    function mountPage(page: IPublishedPage, isPreview = false): HTMLAnchorElement[] {
        pageRef.value = page;
        const Host = defineComponent({
            setup() {
                useRendererTrackingParams({ page: computed(() => pageRef.value), isPreview });

                return () =>
                    h('div', [
                        h('a', { href: 'https://glorax.com/flats' }, [h('span', 'Flats')]),
                        h('a', { href: 'https://example.com/' }, 'Elsewhere'),
                    ]);
            },
        });

        wrapper = mount(Host, { attachTo: document.body });

        return [...wrapper.element.querySelectorAll('a')];
    }

    /**
     * Presses a pointer on an element, the way the browser starts following a link.
     *
     * @param target - The pressed element.
     */
    function press(target: Element): void {
        target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    }

    beforeEach(() => {
        runtimeConfigMock.mockReturnValue({
            public: { bricksTrackingParams: { domains: ['glorax.com'] } },
        });
        window.history.replaceState(null, '', '/promo?utm_source=ya&yclid=7');
        routerMock.currentRoute.value = FROM;
    });

    afterEach(() => {
        wrapper?.unmount();
        wrapper = null;
    });

    it('passes the parameters into a link to a tracked domain, pressed on its child', () => {
        const [tracked, foreign] = mountPage(buildPage());

        press(tracked.querySelector('span') as Element);
        press(foreign);

        expect(tracked.getAttribute('href')).toBe('https://glorax.com/flats?utm_source=ya&yclid=7');
        expect(foreign.getAttribute('href')).toBe('https://example.com/');
    });

    it('takes an extra domain of the page', () => {
        const [, foreign] = mountPage(buildPage({ trackingDomains: 'example.com' }));

        press(foreign);

        expect(foreign.getAttribute('href')).toBe('https://example.com/?utm_source=ya&yclid=7');
    });

    it('does nothing on a page that turned the parameters off', () => {
        const [tracked] = mountPage(buildPage({ passTrackingParams: false }));

        press(tracked);

        expect(tracked.getAttribute('href')).toBe('https://glorax.com/flats');
    });

    it('does nothing in the preview', () => {
        const [tracked] = mountPage(buildPage(), true);

        press(tracked);

        expect(tracked.getAttribute('href')).toBe('https://glorax.com/flats');
    });

    it('stops listening once the page unmounts', () => {
        const [tracked] = mountPage(buildPage());
        const detached = tracked.cloneNode(true) as HTMLAnchorElement;

        wrapper?.unmount();
        wrapper = null;
        document.body.append(detached);
        press(detached);

        expect(detached.getAttribute('href')).toBe('https://glorax.com/flats');
        expect(routerMock.guards).toHaveLength(0);
        detached.remove();
    });

    it('starts a second press from the authored link, not from the stale parameters', () => {
        const [tracked] = mountPage(buildPage());

        press(tracked);
        window.history.replaceState(null, '', '/promo?utm_source=vk');
        press(tracked);

        expect(tracked.getAttribute('href')).toBe('https://glorax.com/flats?utm_source=vk');

        pageRef.value = buildPage({ passTrackingParams: false });
        press(tracked);

        expect(tracked.getAttribute('href')).toBe('https://glorax.com/flats');
    });

    it('reaches a link inside an open shadow root', () => {
        mountPage(buildPage());
        const host = document.createElement('div');
        const link = document.createElement('a');

        link.setAttribute('href', 'https://glorax.com/widget');
        host.attachShadow({ mode: 'open' }).append(link);
        document.body.append(host);
        link.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, composed: true }));

        expect(link.getAttribute('href')).toBe('https://glorax.com/widget?utm_source=ya&yclid=7');
        host.remove();
    });

    it('carries the parameters into a router navigation that leaves the page', () => {
        mountPage(buildPage());
        const [guard] = routerMock.guards;

        expect(guard(route('/flats', { type: '1', yclid: '9' }), FROM)).toEqual({
            path: '/flats',
            query: { type: '1', yclid: '9', utm_source: 'ya' },
            hash: '#top',
        });
        expect(guard(route('/promo'), FROM)).toBe(true);

        window.history.replaceState(null, '', '/promo?utm_source=%E0%A4%A');

        expect(guard(route('/flats'), FROM)).toBe(true);

        window.history.replaceState(null, '', '/promo?utm_source=ya');
        pageRef.value = buildPage({ passTrackingParams: false });

        expect(guard(route('/flats'), FROM)).toBe(true);
    });

    it('carries the parameters once per redirect chain', () => {
        mountPage(buildPage());
        const [guard] = routerMock.guards;
        const first = route('/catalog');

        expect(guard(first, FROM)).not.toBe(true);
        expect(guard(route('/catalog', {}, first), FROM)).toBe(true);
        expect(guard(route('/other', {}, first), FROM)).toBe(true);
        expect(guard(route('/catalog'), FROM)).not.toBe(true);
    });

    it('gives a link its authored href back and lets navigations be once the route moves on', () => {
        const [tracked] = mountPage(buildPage());
        const [guard] = routerMock.guards;

        const next = { ...FROM, path: '/next' } as RouteLocationNormalized;

        press(tracked);
        routerMock.currentRoute.value = next;
        press(tracked);

        expect(tracked.getAttribute('href')).toBe('https://glorax.com/flats');
        expect(guard(route('/flats'), next)).toBe(true);
    });

    it('lets be a navigation another one on the same path has overtaken', () => {
        mountPage(buildPage());
        const [guard] = routerMock.guards;

        routerMock.currentRoute.value = { ...FROM };

        expect(guard(route('/flats'), FROM)).toBe(true);
    });

    it('gives a link gone from the document its authored href back', () => {
        const [tracked, other] = mountPage(buildPage({ trackingDomains: 'example.com' }));

        press(tracked);
        tracked.remove();
        press(other);

        expect(tracked.getAttribute('href')).toBe('https://glorax.com/flats');
    });

    it('gives the links their authored href back once the page goes', () => {
        const [tracked] = mountPage(buildPage());

        press(tracked);
        wrapper?.unmount();
        wrapper = null;

        expect(tracked.getAttribute('href')).toBe('https://glorax.com/flats');
        expect(routerMock.guards).toHaveLength(0);
    });

    it('stops while a keepalive keeps the page aside', async () => {
        const shown = ref(true);
        const Host = defineComponent({
            setup() {
                useRendererTrackingParams({ page: computed(() => buildPage()), isPreview: false });

                return () => h('a', { href: 'https://glorax.com/flats' }, 'Flats');
            },
        });
        const Other = defineComponent({ render: () => h('div') });
        const Root = defineComponent({
            setup: () => () => h(KeepAlive, null, [shown.value ? h(Host) : h(Other)]),
        });

        wrapper = mount(Root, { attachTo: document.body });
        const link = wrapper.find<HTMLAnchorElement>('a').element;

        press(link);
        shown.value = false;
        await nextTick();

        expect(routerMock.guards).toHaveLength(0);
        expect(link.getAttribute('href')).toBe('https://glorax.com/flats');

        shown.value = true;
        await nextTick();

        expect(routerMock.guards).toHaveLength(1);
    });
});
