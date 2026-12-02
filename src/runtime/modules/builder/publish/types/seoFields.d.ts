/**
 * The shared sections of the page settings — the SEO fields, the tracking parameters and
 * the page code: the sidebar of the builder and the details panel of the dashboard draw
 * them with one component each but own the form each in their own way (the vee-validate
 * `<Form>` against `useForm`), so the values and the errors arrive as props. The switches
 * of the optional sections (`usePublishPageSections`) live here too.
 */

import type { TPublishFormErrors } from './dashboard';

export interface IPublishSeoFieldsProps {
    title: string;
    pagename: string;
    description: string;
    /** The keywords as a string — exactly the shape they are stored in */
    keywords: string;
    /** The page asks search engines not to index it */
    noindex: boolean;
    errors: TPublishFormErrors;
    /** The form is busy writing — the fields are blocked whole */
    disabled?: boolean;
}

export interface IPublishSeoFieldsEmits {
    'update:title': [value: string];
    'update:pagename': [value: string];
    'update:description': [value: string];
    'update:keywords': [value: string];
    'update:noindex': [value: boolean];
}

/** The page code section: the same hosts, the same ownership of the form */
export interface IPublishPageCodeFieldsProps {
    /** Third-party HTML put at the end of `<head>` of the published page */
    headCode: string;
    /** Third-party HTML put at the end of `<body>` of the published page */
    bodyEndCode: string;
    errors: Pick<TPublishFormErrors, 'headCode' | 'bodyEndCode'>;
    /** The form is busy writing — the fields are blocked whole */
    disabled?: boolean;
}

export interface IPublishPageCodeFieldsEmits {
    'update:headCode': [value: string];
    'update:bodyEndCode': [value: string];
}

/** The tracking parameters section: the same hosts, the same ownership of the form */
export interface IPublishTrackingFieldsProps {
    /** The published page passes the tracking parameters of its address into its links */
    passTrackingParams: boolean;
    /** The extra tracking domains as a string — exactly the shape they are stored in */
    trackingDomains: string;
    errors: Pick<TPublishFormErrors, 'trackingDomains'>;
    /** The form is busy writing — the fields are blocked whole */
    disabled?: boolean;
}

export interface IPublishTrackingFieldsEmits {
    'update:passTrackingParams': [value: boolean];
    'update:trackingDomains': [value: string];
}

// #region usePublishPageSections
/**
 * The optional sections of the page settings as the public runtime config carries them;
 * an env override delivers a string rather than a boolean.
 */
export interface IPublishPageSectionsConfig {
    routing?: boolean | string;
    navigation?: boolean | string;
}

/** The return value of `usePublishPageSections` */
export interface IUsePublishPageSectionsReturn {
    /** The URL prefix and the subdomain of a page are shown */
    isRoutingEnabled: boolean;
    /** The navigation items editor of the builder settings is shown */
    isNavigationEnabled: boolean;
}
// #endregion
