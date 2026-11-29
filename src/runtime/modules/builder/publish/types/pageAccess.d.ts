/**
 * Types of the access of a page on the client: the access section of the details
 * panel, its pickers, the notice of a closed page and the composable behind them.
 */
import type { ComputedRef, Ref } from 'vue';
import type { TPublishedPageSummary } from '../../../common/types/bricks-api';
import type {
    IPageAccess,
    IPageAccessFields,
    IPageAccessUser,
} from '../../../common/types/pageAccess';

/** How the author of a page is named in a row of the list */
export type TPageAuthorKind = 'self' | 'other' | 'none';

/** Where the notice of a closed page stands: the details panel or under the builder toolbar */
export type TPageAccessNoticePlacement = 'panel' | 'builder';

export interface IPublishPageAccessNoticeProps {
    placement: TPageAccessNoticePlacement;
    /** The name of the author of the page; null — the page has none */
    authorName: string | null;
}

/** What a person row of the access shows at its end */
export type TPageEditorRowTrailing = 'remove' | 'badge' | 'check' | 'none';

export interface IPublishPageEditorRowProps {
    user: IPageAccessUser;
    /** The second line: the login and what the person is to the page */
    caption: string;
    trailing?: TPageEditorRowTrailing;
    /** The caption of the badge for `trailing: 'badge'` */
    badgeLabel?: string;
    /** The row is a button of a picker rather than a line of a list */
    interactive?: boolean;
    disabled?: boolean;
}

export interface IPublishPageEditorRowEmits {
    /** The cross of a listed editor */
    remove: [user: IPageAccessUser];
    /** A click on a row of a picker */
    select: [user: IPageAccessUser];
}

/**
 * What a picker of people is for: letting editors in (a click toggles a person and the
 * list is written at once) or naming the author (a click picks, a button confirms).
 */
export type TPageAccessPickerMode = 'editors' | 'author';

export interface IPublishPageAccessPickerProps {
    mode: TPageAccessPickerMode;
    candidates: IPageAccessUser[];
    isLoading: boolean;
    /** The people already chosen: the listed editors, or the current author */
    chosenIds: number[];
    /** The caption of the confirm button of the author mode */
    confirmLabel?: string;
    /** A write is running: the rows and the button wait */
    isBusy?: boolean;
}

export interface IPublishPageAccessPickerEmits {
    /** Editors mode: a person to let in or to take off */
    toggle: [user: IPageAccessUser];
    /** Author mode: the person picked as the author */
    confirm: [user: IPageAccessUser];
    cancel: [];
}

export interface IPublishPageAccessSectionProps {
    page: TPublishedPageSummary;
}

export interface IPublishPageAccessListProps {
    access: IPageAccess | null;
    isLoading: boolean;
}

/** The refused writes of the access of one page, as the sections of the page see them */
export interface IPageAccessRefusal {
    /** The author the row named when the last refusal came; null — none */
    authorId: number | null;
    /** How many refusals came */
    count: number;
}

/** Options of the usePublishPageAccess composable */
export interface IPublishPageAccessOptions {
    /** The page whose access is shown; null — none is open */
    page: () => TPublishedPageSummary | null;
}

/** The access of one page: what is known, what may be done and the writes */
export interface IPublishPageAccess {
    /** The access fields of the page as the list holds them, defaults filled in */
    fields: ComputedRef<IPageAccessFields>;
    /** The full access (the people behind the ids); null — not read yet */
    access: Ref<IPageAccess | null>;
    isLoading: Ref<boolean>;
    candidates: Ref<IPageAccessUser[]>;
    isCandidatesLoading: Ref<boolean>;
    /** A write of the access of the selected page is running */
    isSaving: ComputedRef<boolean>;
    /** Accounts exist in this build — without them there is nobody to be an author */
    isAvailable: ComputedRef<boolean>;
    canEdit: ComputedRef<boolean>;
    canManage: ComputedRef<boolean>;
    canChangeAuthor: ComputedRef<boolean>;
    loadAccess: () => Promise<void>;
    loadCandidates: () => Promise<void>;
    setRestricted: (value: boolean) => Promise<void>;
    addEditor: (user: IPageAccessUser) => Promise<void>;
    removeEditor: (user: IPageAccessUser) => Promise<void>;
    changeAuthor: (user: IPageAccessUser) => Promise<void>;
}
