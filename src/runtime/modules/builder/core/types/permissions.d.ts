/**
 * Types of the builder permissions derived from the account role
 * (`composables/useBuilderPermissions.ts`).
 */
import type { ComputedRef } from 'vue';
import type { TBricksUserRole } from '../../../common/types/auth';
import type { IPageAccessViewer } from '../../../common/types/pageAccess';

/**
 * Permissions of the current session across the builder and the dashboard.
 *
 * The flags are named after actions, not roles: the endpoints require `editor` for
 * writes and most deletions, `admin` for the rest, and screen code has to ask "may I
 * delete this" rather than "is this an admin" — otherwise every change of the permission
 * matrix would have to be hunted down through role comparisons scattered over components.
 *
 * Deletion has no flag of its own. Media and folders go with `canEdit` — the media library
 * is shared work, and deleting from it is the same right as uploading into it: a deleted
 * file goes to the trash and comes back from it. Only deleting for good has a flag
 * (`canPurgeMediaTrash`). A page
 * answers for itself: `canDeletePage` of `common/utils/pageAccess.ts` against `viewer`
 * (an editor deletes the pages they are the author of).
 */
export interface IBuilderPermissions {
    /** Role of the session; `viewer` while the role is unknown (the narrowest one) */
    role: ComputedRef<TBricksUserRole>;
    /**
     * The role has arrived. False means SSR gave no request context (a client-side
     * render) and the `me` endpoint has not answered yet: the interface stays closed
     * for that moment instead of showing actions it may take away right after.
     */
    isRoleKnown: ComputedRef<boolean>;
    /**
     * The id of the signed-in account; null — no accounts (the basic mode) or not known
     * yet. The page access answers "is this mine" by it.
     */
    userId: ComputedRef<number | null>;
    /** The role and the id together — who asks, in the shape the page access rule takes */
    viewer: ComputedRef<IPageAccessViewer>;
    /**
     * Saving, publishing, media upload, import and deletion, folders, drag and drop, the
     * properties panel. False also while the builder holds a page closed to this editor
     * (`isPageLocked`): the builder then behaves exactly as it does for a viewer.
     */
    canEdit: ComputedRef<boolean>;
    /**
     * The builder holds a page whose access is closed to this account. Set by the session
     * of the builder when it opens such a page, and taken down when it leaves it; the
     * dashboard never sets it — there every row answers for itself.
     */
    isPageLocked: ComputedRef<boolean>;
    /** Deletion of templates: the admin role */
    canDeleteTemplates: ComputedRef<boolean>;
    /**
     * Deleting files of the media trash for good, one by one or all at once: the admin
     * role. The one media action that cannot be undone — an editor restores from the
     * trash but does not empty it.
     */
    canPurgeMediaTrash: ComputedRef<boolean>;
    /** The "Users" section: the admin role AND the module option being on */
    canManageUsers: ComputedRef<boolean>;
    /**
     * The password forms: one's own in the profile, and the "key" that changes
     * someone else's in a row of the account list. There is no role here — anyone
     * signed in changes their own password, a viewer included; someone else's is
     * closed by this flag TOGETHER with `canManageUsers`.
     */
    canChangePassword: ComputedRef<boolean>;
    /**
     * Fetches the role afterwards when the request context did not carry it. The
     * loader is passed in by the composition root: the `me` endpoint lives in the
     * auth domain, which this lower layer cannot see across the module boundaries.
     */
    ensureRole(fetchIdentity: TFetchSessionIdentity): Promise<void>;
    /**
     * Locks or unlocks the page the builder holds.
     *
     * @param value - Whether the page is closed to this account.
     */
    setPageLocked(value: boolean): void;
}

/**
 * Who the session is: the role and the id of the account. The fields carry the names of
 * the profile of the `me` endpoint, so that the composition root hands the profile over
 * as it is.
 */
export interface ISessionIdentity {
    role: TBricksUserRole;
    id: number;
}

/** Loader of the session identity (the `me` endpoint of the auth domain) */
export type TFetchSessionIdentity = () => Promise<ISessionIdentity | null>;
