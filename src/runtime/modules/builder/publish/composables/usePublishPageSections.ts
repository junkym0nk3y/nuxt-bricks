// #region Imports
// Types
import type { IPublishPageSectionsConfig, IUsePublishPageSectionsReturn } from '../types/seoFields';

// Utils
import { parseBricksBooleanFlag } from '../../../common/utils/main';

// Nuxt
import { useRuntimeConfig } from '#imports';
// #endregion

/**
 * The optional sections of the page settings, as the module options turned them on
 * (`pageSettings.routing`, `pageSettings.navigation`). Both are off unless the option says
 * otherwise: an installation that never needed a URL prefix, a subdomain or a navigation
 * menu should not show fields nobody fills in.
 *
 * A section that is off hides its fields only. The values a page already holds keep
 * working on the published page — hiding a field must not move a page to another address.
 *
 * The flags go through `parseBricksBooleanFlag`: an env override arrives as a string. An
 * empty one turns the section off rather than leaving the module option in force — Nitro
 * has put the empty string in place of the option by the time it is read here.
 *
 * @returns Whether the routing fields and the navigation editor are shown.
 */
export function usePublishPageSections(): IUsePublishPageSectionsReturn {
    const config = useRuntimeConfig();
    const sections = config.public?.bricksPageSettings as IPublishPageSectionsConfig | undefined;

    return {
        isRoutingEnabled: parseBricksBooleanFlag(sections?.routing, false),
        isNavigationEnabled: parseBricksBooleanFlag(sections?.navigation, false),
    };
}
