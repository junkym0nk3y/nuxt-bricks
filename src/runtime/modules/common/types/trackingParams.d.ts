/**
 * Passing the tracking parameters of the address (utm_*, yclid, gclid and the like) into
 * the links of a published page.
 */

/** The installation settings (`bricks.trackingParams`) after `resolveTrackingParamsConfig` */
export interface IBricksTrackingParamsConfig {
    /**
     * Domains whose links get the parameters on every page, whatever the page sets. The
     * page settings show them as tags that cannot be removed.
     */
    domains: string[];
    /** Names of the parameters passed; a trailing `*` matches every name with that prefix */
    params: string[];
}

/** One tracking parameter of the address, as the address carries it */
export interface ITrackingParam {
    /** Decoded name, to match the patterns and the keys the link already has */
    name: string;
    /** The `name=value` pair as written, so the link gets exactly the encoding the address had */
    pair: string;
}
