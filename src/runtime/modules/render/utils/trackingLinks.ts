/**
 * Appending the tracking parameters of the address to a link of a published page. Pure:
 * the composable that listens to the clicks hands the address, the link and the domains
 * in.
 */

// #region Imports
// Types
import type { LocationQuery } from 'vue-router';
import type { ITrackingParam } from '../../common/types/trackingParams';

// Utils
import { EXCLUDED_TRACKING_PARAMS } from '../../common/utils/trackingParams';
// #endregion

// #region Methods
/**
 * Checks a parameter name against the patterns: an exact name, or a prefix when the
 * pattern ends with `*`.
 *
 * @param name - Decoded parameter name.
 * @param patterns - Parameter names and prefixes.
 * @returns Whether the name is a tracking one.
 */
function isTrackingParamName(name: string, patterns: readonly string[]): boolean {
    return patterns.some((pattern) =>
        pattern.endsWith('*') ? name.startsWith(pattern.slice(0, -1)) : name === pattern
    );
}

/**
 * Picks the tracking parameters out of a query string. The pairs are kept as written:
 * decoding and encoding them again would change the escaping of a value, and the link
 * would carry not quite what the ad network put into the address. A repeated name keeps
 * its first pair; a pair whose name does not decode is skipped, and so is an excluded one
 * (`EXCLUDED_TRACKING_PARAMS`) whatever pattern matches it.
 *
 * @param search - `location.search`, with or without the leading `?`.
 * @param patterns - Parameter names and prefixes.
 * @returns The tracking parameters in the order of the address.
 */
export function pickTrackingParams(search: string, patterns: readonly string[]): ITrackingParam[] {
    const query = search.startsWith('?') ? search.slice(1) : search;
    const picked = new Map<string, ITrackingParam>();

    for (const pair of query.split('&')) {
        const rawName = pair.split('=', 1)[0];
        let name: string;

        try {
            name = decodeURIComponent(rawName.replace(/\+/g, ' '));
        } catch {
            continue;
        }

        if (
            name &&
            !picked.has(name) &&
            !EXCLUDED_TRACKING_PARAMS.includes(name) &&
            isTrackingParamName(name, patterns)
        ) {
            picked.set(name, { name, pair });
        }
    }

    return [...picked.values()];
}

/**
 * Checks whether a host gets the parameters: it is one of the domains or a subdomain of
 * one. A bare suffix does not count — `notglorax.com` is not `glorax.com`.
 *
 * @param hostname - Host of the link, as `URL` gives it (lowercase, punycode).
 * @param domains - Tracked domains in the canonical form.
 * @returns Whether the host is tracked.
 */
function isTrackedHost(hostname: string, domains: readonly string[]): boolean {
    return domains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
}

/**
 * Appends the tracking parameters to a link that leads to a tracked host over http(s).
 * A parameter the link already has is left alone: the author put it there on purpose.
 *
 * The `href` is extended as written instead of being rebuilt through `URL`: a relative
 * link stays relative, and the rest of its query keeps its escaping. The fragment stays
 * last. The query starts at the first `?`: a later one belongs to a value
 * (`?return=/catalog?`) and must not be taken for an empty query.
 *
 * An empty or fragment-only `href` is the exception: it takes the query of the base
 * address (a `<base>` with a query), and a query appended to it would replace that one.
 * Such a link is written out in full instead.
 *
 * @param href - The `href` attribute of the link.
 * @param baseUrl - The address the link resolves against (`document.baseURI`).
 * @param params - The tracking parameters of the address.
 * @param domains - Tracked domains in the canonical form.
 * @returns The new `href`, or `null` when the link stays as it is.
 */
export function appendTrackingParams(
    href: string,
    baseUrl: string,
    params: readonly ITrackingParam[],
    domains: readonly string[]
): string | null {
    if (params.length === 0) {
        return null;
    }

    const raw = href.trim();
    let url: URL;

    try {
        url = new URL(raw, baseUrl);
    } catch {
        return null;
    }

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return null;
    }

    if (!isTrackedHost(url.hostname, domains)) {
        return null;
    }

    const missing = params.filter((param) => !url.searchParams.has(param.name));

    if (missing.length === 0) {
        return null;
    }

    const written = raw === '' || raw.startsWith('#') ? url.href : raw;
    const hashIndex = written.indexOf('#');
    const beforeHash = hashIndex === -1 ? written : written.slice(0, hashIndex);
    const hash = hashIndex === -1 ? '' : written.slice(hashIndex);
    const queryIndex = beforeHash.indexOf('?');
    const query = queryIndex === -1 ? null : beforeHash.slice(queryIndex + 1);
    const joiner = query === null ? '?' : query === '' || query.endsWith('&') ? '' : '&';

    return `${beforeHash}${joiner}${missing.map((param) => param.pair).join('&')}${hash}`;
}

/**
 * Adds the tracking parameters to the query of a router navigation, for a link the router
 * follows itself (`NuxtLink`, `navigateTo`): it never reads the rewritten `href`. A
 * parameter the destination already has is left alone, as in a link, and so is one whose
 * value does not decode.
 *
 * `null` when nothing was added matters: the navigation guard redirects on any query it
 * gets back, and an unchanged one would send it into an endless redirect. A parameter
 * counts as added only once the query holds it as its own key: a pattern such as `_*`
 * lets `__proto__` through, and assigning a string to it creates nothing.
 *
 * @param query - The query of the destination.
 * @param params - The tracking parameters of the address.
 * @returns The extended query, or `null` when nothing was added.
 */
export function addTrackingQuery(
    query: LocationQuery,
    params: readonly ITrackingParam[]
): LocationQuery | null {
    const next: LocationQuery = { ...query };
    let added = 0;

    for (const param of params) {
        if (Object.hasOwn(query, param.name)) {
            continue;
        }

        const separatorIndex = param.pair.indexOf('=');

        try {
            next[param.name] =
                separatorIndex === -1
                    ? null
                    : decodeURIComponent(param.pair.slice(separatorIndex + 1).replace(/\+/g, ' '));
        } catch {
            continue;
        }

        if (Object.hasOwn(next, param.name)) {
            added += 1;
        }
    }

    return added > 0 ? next : null;
}
// #endregion
