import type { IBricksPageRow } from '../../common/types/bricks-api';

/**
 * The public subset of a page's fields (with no editor-only data). The access of a page —
 * its author, its closing, its editors — stays editorial: who edits a page is nobody's
 * business on its public address.
 */
export type TPublicPageProjection = Omit<
    IBricksPageRow,
    'thumbnailUrl' | 'revision' | 'authorId' | 'authorName' | 'accessRestricted' | 'editorIds'
>;
