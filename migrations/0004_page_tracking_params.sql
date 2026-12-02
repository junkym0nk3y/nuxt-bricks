-- 0004_page_tracking_params: passing the tracking parameters of the address into the links
-- of a published page.
--
-- A forward migration rather than an edit of an applied file, for the reason 0002 gives: the
-- registry keeps the checksum of every applied file, and any edit of one, comments included,
-- stops every later `bricks-migrate migrate` on drift.
--
-- Every statement is idempotent, like in 0001-0003: the file is applied both through the CLI
-- and directly by the docker-compose initdb on an empty volume, and the CLI runs it again
-- after initdb, which records nothing in the registry.

-- The published page appends the tracking parameters of its own address (utm_*, yclid,
-- gclid and the like) to the links it holds when a visitor follows one. On by default: a
-- page made before the column existed gets it too.
ALTER TABLE bricks_pages ADD COLUMN IF NOT EXISTS pass_tracking_params BOOLEAN NOT NULL DEFAULT true;

-- The domains, besides the ones the installation sets, whose links get the parameters:
-- hostnames joined by ", ", the shape the keywords of a page are kept in. A domain covers
-- its subdomains as well.
ALTER TABLE bricks_pages ADD COLUMN IF NOT EXISTS tracking_domains TEXT NOT NULL DEFAULT '';
