/**
 * The tracking parameters of a published page: which query parameters of the address count
 * as tracking ones and which domains get them. Shared by the renderer (the links), the
 * builder (the domain field of the page settings) and the server (the validation of that
 * field).
 */

// #region Imports
// Types
import type { IBricksTrackingParamsConfig } from '../types/trackingParams';
// #endregion

// #region Constants
/**
 * Parameters passed by default: the UTM tags, the click ids of the ad networks (Yandex,
 * Google, VK, Meta, Microsoft, TikTok), the Calltouch and Openstat tags and the `erid` of an
 * ad marking. A trailing `*` matches every name with that prefix.
 *
 * `from` is left out though some campaigns send it: the name is generic, and a site that
 * reads it as a filter or a date would open another page than the link promised. `_gl` is
 * never passed at all (`EXCLUDED_TRACKING_PARAMS`).
 */
export const DEFAULT_TRACKING_PARAMS: readonly string[] = [
    'utm_*',
    'calltouch_*',
    'yclid',
    'ymclid',
    'ysclid',
    '_openstat',
    'erid',
    'rb_clickid',
    'gclid',
    'gbraid',
    'wbraid',
    'dclid',
    'fbclid',
    'msclkid',
    'ttclid',
];

/**
 * Parameters never passed, whatever the option lists: a pattern such as `_*` must not
 * bring them back. `_gl` carries a timestamp and goes stale within minutes, and the linker
 * of Google Analytics puts a fresh one on the links itself.
 */
export const EXCLUDED_TRACKING_PARAMS: readonly string[] = ['_gl'];

/**
 * A domain of the field: lowercase labels of letters, digits and hyphens, at least two of
 * them. An internationalized domain is kept in its punycode form, the one `URL` gives a
 * host in, so the comparison with the host of a link holds.
 */
const TRACKING_DOMAIN_PATTERN =
    /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** A scheme at the start of what was typed: `https://glorax.com/flats` */
const URL_SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:\/\//i;
// #endregion

// #region Domains
/**
 * Checks the format of one domain. Strict: the server rejects whatever does not pass,
 * while the form normalizes the input first (`normalizeTrackingDomain`).
 *
 * The pattern alone is not enough: `URL` reads a host whose last label is a number
 * (`shop.123`) as an IPv4 address and rejects it, so no link could ever lead to such a
 * domain. The host has to come out of `URL` unchanged.
 *
 * @param value - A domain.
 * @returns Whether the value is a domain in the canonical form.
 */
export function isTrackingDomain(value: string): boolean {
    if (!TRACKING_DOMAIN_PATTERN.test(value)) {
        return false;
    }

    try {
        return new URL(`https://${value}`).hostname === value;
    } catch {
        return false;
    }
}

/**
 * Brings what a person typed to a bare domain: drops the scheme, the credentials, the path
 * and the port, the `*.` of a wildcard (a domain covers its subdomains anyway) and turns
 * an internationalized domain into punycode. Input that does not parse, or parses to an
 * address without a host (`file:///…`), is returned trimmed and lowercased, for the
 * validation to report: an empty result would drop the tag without a word.
 *
 * Whatever parses yields its host alone, even when the host is not a domain: the tag goes
 * into the local draft of the editor, and the whole input would keep there the password of
 * `https://user:pass@localhost/…`. An encoded host is shown the way it was typed —
 * `readableHost` explains when that is safe.
 *
 * @param value - A domain, an address or a pasted link.
 * @returns The domain in the canonical form, or the input when it is not one.
 */
export function normalizeTrackingDomain(value: string): string {
    const trimmed = value.trim().toLowerCase();
    const withoutWildcard = trimmed.replace(/^\*?\./, '');

    if (!withoutWildcard) {
        return '';
    }

    const address = URL_SCHEME_PATTERN.test(withoutWildcard)
        ? withoutWildcard
        : `https://${withoutWildcard}`;

    try {
        const host = new URL(address).hostname.replace(/\.$/, '');

        return host ? readableHost(host) : trimmed;
    } catch {
        return trimmed;
    }
}

/**
 * A parsed host with its spaces back. Chrome does not reject a space in a host the way the
 * URL standard does but percent-encodes it, so `not a domain` came out as the tag
 * `not%20a%20domain` — something the person never typed.
 *
 * Only the space is restored: a space never makes a domain valid, while full decoding
 * would — under a scheme of its own the parser keeps every escape, and
 * `custom://site%2eexample/` would become the valid `site.example`, `%2c` a comma that
 * splits one tag into two domains, `%e2%80%8b` an invisible character behind a domain that
 * looks valid, and `%3a`/`%40` text shaped like credentials. A space at an edge stays
 * encoded too: reading the field back would trim it away, and the tag would turn into a
 * different one.
 *
 * @param host - A non-empty host out of `URL`.
 * @returns The host with its spaces back when it stays the same tag, otherwise as it is.
 */
function readableHost(host: string): string {
    const typed = host.replace(/%20/g, ' ');
    const [single, ...rest] = parseTrackingDomains(typed);

    return single === typed && rest.length === 0 ? typed : host;
}

/**
 * Splits the domains field of a page: trims, drops the empty and the repeated ones.
 *
 * @param value - The stored field (domains joined by a comma).
 * @returns The domains in their order.
 */
export function parseTrackingDomains(value: string | null | undefined): string[] {
    if (!value) {
        return [];
    }

    const parts = value
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);

    return [...new Set(parts)];
}
// #endregion

// #region Config
/**
 * Reads a list option: an array out of `nuxt.config`, or a comma-separated string out of
 * an env override.
 *
 * @param value - The raw value.
 * @returns The trimmed non-empty strings.
 */
function readListOption(value: unknown): string[] {
    const items = typeof value === 'string' ? value.split(',') : Array.isArray(value) ? value : [];

    return items
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean);
}

/**
 * Resolves the installation settings out of the public runtime config. A domain that is
 * not one after the normalization is dropped rather than failing the page: the option is
 * the developer's, and a typo in it must not take the links of every page down. A missing
 * or empty parameter list keeps the default one.
 *
 * @param raw - `useRuntimeConfig().public.bricksTrackingParams`.
 * @returns The domains and the parameter names.
 */
export function resolveTrackingParamsConfig(raw: unknown): IBricksTrackingParamsConfig {
    const record =
        typeof raw === 'object' && raw !== null && !Array.isArray(raw)
            ? (raw as Record<string, unknown>)
            : {};

    const domains = readListOption(record.domains)
        .map(normalizeTrackingDomain)
        .filter(isTrackingDomain);
    const params = readListOption(record.params);

    return {
        domains: [...new Set(domains)],
        params: params.length > 0 ? params : [...DEFAULT_TRACKING_PARAMS],
    };
}
// #endregion
