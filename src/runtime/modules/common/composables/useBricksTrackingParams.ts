// #region Imports
// Types
import type { IBricksTrackingParamsConfig } from '../types/trackingParams';

// Utils
import { resolveTrackingParamsConfig } from '../utils/trackingParams';

// Nuxt
import { useRuntimeConfig } from '#imports';
// #endregion

/**
 * The tracking parameters settings of the installation (`bricks.trackingParams`): the
 * domains every page passes the parameters to and the names of the parameters. The
 * renderer reads both, the page settings show the domains as tags that cannot be removed.
 *
 * @returns The resolved settings.
 */
export function useBricksTrackingParams(): IBricksTrackingParamsConfig {
    const config = useRuntimeConfig();

    return resolveTrackingParamsConfig(config.public?.bricksTrackingParams);
}
