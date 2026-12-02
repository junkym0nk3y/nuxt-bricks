/**
 * The page's public projection for the `/api/bricks/public/**` read model.
 *
 * The editorial database row carries editor-only fields (thumbnailUrl — the canvas
 * preview for the dashboard) — only a safe subset is exposed. New editor fields do
 * NOT make it into the public response by default: the projection is assembled by an
 * explicit enumeration rather than by deleting the extras.
 */
import type { IBricksPageRow } from '../../../common/types/bricks-api';
import type { TPublicPageProjection } from '../../types/publicProjection';

/**
 * Assembles the page's public projection.
 *
 * @param page - The page's full row from the adapter.
 * @returns The public subset of the fields.
 */
export function toPublicPageProjection(page: IBricksPageRow): TPublicPageProjection {
    return {
        id: page.id,
        pagename: page.pagename,
        title: page.title,
        description: page.description,
        keywords: page.keywords,
        backgroundColor: page.backgroundColor,
        layout: page.layout,
        socialImage: page.socialImage,
        urlPrefix: page.urlPrefix,
        subdomain: page.subdomain,
        // The device set is part of a published page's layout rather than editor-only
        // data: without it a published page would compute its thresholds by the
        // project's set while the builder shows the page's own set
        viewportConfig: page.viewportConfig,
        schema: page.schema,
        published: page.published,
        // Public on purpose: the renderer writes the code into the HTML of the page, so
        // anyone who opens the page reads it anyway
        headCode: page.headCode,
        bodyEndCode: page.bodyEndCode,
        noindex: page.noindex,
        // The renderer reads both on the client to put the tracking parameters on the
        // links; the domains are no secret, the links of the page show them anyway
        passTrackingParams: page.passTrackingParams,
        trackingDomains: page.trackingDomains,
        createdAt: page.createdAt,
        updatedAt: page.updatedAt,
    };
}
