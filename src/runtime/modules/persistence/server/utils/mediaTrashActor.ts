/**
 * Who moves media to the trash, in the shape the trash keeps it: a name as it is at the
 * moment of deletion.
 */
import type { H3Event } from 'h3';

/**
 * Returns the name the trash shows as the one who deleted: the display name of the
 * session's account, or its login when the profile has none.
 *
 * A name rather than an id: the trash must still say it after the account is deleted, and
 * an external backend has no accounts of ours to resolve an id against.
 *
 * @param event - The request event.
 * @returns The name; null — no accounts (the basic mode).
 */
export function resolveMediaTrashActorName(event: H3Event): string | null {
    const user = event.context.bricksUser;

    if (!user) {
        return null;
    }

    return user.displayName?.trim() || user.username;
}
