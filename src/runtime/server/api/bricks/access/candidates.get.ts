import { defineEventHandler } from 'h3';
import { useRuntimeConfig } from 'nitropack/runtime';
import { BRICKS_ROLE_RANK } from '../../../../modules/common/constants/auth';
import { useBricksAuthAdapter } from '../../../../modules/persistence/server/registry';
import { toHttpError } from '../../../../modules/persistence/server/utils/handlerHelpers';
import type { IPageAccessUser } from '../../../../modules/common/types/pageAccess';

/**
 * GET /api/bricks/access/candidates — the accounts that may be let into a page or made its
 * author: the active editors and admins.
 *
 * A viewer cannot edit at all, so it is never offered. An admin is offered too, but only
 * the author picker takes them: an admin edits every page without being named on its list,
 * and the client leaves admins out of the list picker itself. The accounts are read from
 * the auth adapter rather than the storage one: they live there whatever stores the pages.
 * Without accounts (the basic mode) the list is empty.
 *
 * Editor and up (see `PATH_ACCESS_OVERRIDES` in `rolePolicy.ts`): the list is a tool of
 * the one who lets people in, and a viewer has nobody to let in. The answer carries no
 * more than the access list itself shows — the login, the display name and the role.
 */
export default defineEventHandler(async (event) => {
    try {
        if (useRuntimeConfig(event).bricksAuthMode !== 'database') {
            return { users: [] };
        }

        const users = await useBricksAuthAdapter().listUsers();

        return {
            users: users
                .filter(
                    (user) =>
                        user.isActive && BRICKS_ROLE_RANK[user.role] >= BRICKS_ROLE_RANK.editor
                )
                .map(
                    (user): IPageAccessUser => ({
                        id: user.id,
                        username: user.username,
                        displayName: user.displayName,
                        role: user.role,
                    })
                ),
        };
    } catch (error: unknown) {
        toHttpError(error, 'Failed to list page access candidates');
    }
});
