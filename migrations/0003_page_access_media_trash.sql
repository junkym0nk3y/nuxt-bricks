-- 0003_page_access_media_trash: the author and the closing of a page, the trash of the media
-- library and the description of a folder.
--
-- A forward migration rather than an edit of 0001_init, for the reason 0002 gives: 0001 is
-- applied in a production database of a consumer, and any edit of it, comments included,
-- would stop every later `bricks-migrate migrate` there on drift.
--
-- Every statement is idempotent, like in 0001 and 0002: the file is applied both through the
-- CLI and directly by the docker-compose initdb on an empty volume, and the CLI runs it again
-- after initdb, which records nothing in the registry.
--
-- The roles of bricks_users keep their names, but the comment on the column in 0001 predates
-- this matrix: admin means every page, the deletion of templates, deleting media for good
-- out of the trash and account management; editor means saving, publishing, uploading and
-- importing media, deleting media into the trash, folders and the pages it is the author of;
-- viewer means reading only.

-- A writer that changes a row without editing it sets `bricks.keep_updated_at` to 'on' for
-- its own transaction (SET LOCAL), and the date stays: a change of the author or of the
-- access of a page is not an edit of the page, and the list of pages, sorted by this date,
-- must not throw the page to the top over it. The triggers of 0001 call this function by
-- name, so replacing it is enough.
CREATE OR REPLACE FUNCTION bricks_update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    IF current_setting('bricks.keep_updated_at', true) = 'on' THEN
        RETURN NEW;
    END IF;

    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- The author of a page and the closing of its access.
--
-- The author is the account that created the page (a create, a duplicate, a save as a
-- copy), or the one an admin chose. NULL means none — a page made before there were
-- authors, a page of a deleted account (the reference goes out with the account) or any
-- page of the basic auth mode, which has no accounts; the first write to such a page by an
-- active editor or admin makes that account its author. Recording the author locks
-- nothing: a page is closed only by an explicit access_restricted, and then only its
-- author, the editors on its list and the admins edit it (common/utils/pageAccess.ts). A
-- closed page that lost its author reads as open — the adapter answers
-- `access_restricted AND author_id IS NOT NULL` — so the deletion of an account never
-- locks its pages away from every editor at once. Losing the author is no edit of a page:
-- the deletion of the account keeps `updated_at` of its pages (`bricks.keep_updated_at`).
ALTER TABLE bricks_pages
    ADD COLUMN IF NOT EXISTS author_id INTEGER REFERENCES bricks_users(id) ON DELETE SET NULL;
ALTER TABLE bricks_pages
    ADD COLUMN IF NOT EXISTS access_restricted BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_bricks_pages_author ON bricks_pages(author_id);

-- The editors the author let into a closed page. Kept by the page rather than by the
-- account: the question asked is always "who edits this page". The row of an account
-- demoted to viewer stays and grants nothing — the role is checked on every write, and
-- giving the role back gives the access back.
CREATE TABLE IF NOT EXISTS bricks_page_editors (
    page_id INTEGER NOT NULL REFERENCES bricks_pages(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES bricks_users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (page_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_bricks_page_editors_user ON bricks_page_editors(user_id);

-- A short note on what the folder holds and by which rules, plain text of up to 500
-- characters (the server checks the length). An empty string rather than NULL: "no
-- description" has one spelling, and the client never has to tell two of them apart.
ALTER TABLE bricks_media_categories
    ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';

-- The trash. A deleted file keeps its row and its object in storage and only leaves the
-- library: pages that use it go on showing it until the trash is emptied, and the file
-- comes back with one action. NULL is a live file; only deleting it out of the trash (the
-- one file or the whole trash) removes the row and the object for good.
ALTER TABLE bricks_media ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- Who deleted it and from which folder, as text taken at the moment of deletion rather
-- than as references: the trash must still say it after the account or the folder is gone
-- (a folder deleted together with its files sets `category` to NULL through the foreign
-- key, and the file is restored to the root).
ALTER TABLE bricks_media ADD COLUMN IF NOT EXISTS deleted_by_name TEXT;
ALTER TABLE bricks_media ADD COLUMN IF NOT EXISTS trashed_category_label TEXT;

CREATE INDEX IF NOT EXISTS idx_bricks_media_deleted_at ON bricks_media(deleted_at DESC)
    WHERE deleted_at IS NOT NULL;
