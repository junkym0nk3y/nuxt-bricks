/**
 * @vitest-environment happy-dom
 *
 * The rights of a role in the media library. Both layers are checked, because they
 * close different paths: the hidden controls are what a person sees, and the checks in
 * the handlers are what stays reachable from code (the file receiver over the whole
 * grid, a way into the gallery from places yet to come).
 *
 * The border of the roles is the same for every folder action: creating, renaming and
 * deleting are all writes (`editor` and up), and a viewer gets none of them. A mistake of
 * one step is not seen by the eye, but it either hides the actions from an editor or turns
 * the folder cards of a viewer into a row of refusals of the server.
 */

// #region Imports
// Vitest
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Types
import type { TBricksUserRole } from '../../src/runtime/modules/common/types/auth';
import type { IMediaItem } from '../../src/runtime/modules/common/types/media';

// Constants
import { MEDIA_ALT_MAX_LENGTH } from '../../src/runtime/modules/common/constants/mediaFields';

// Vue
import { defineComponent, effectScope, h } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
// #endregion

// #region Mocks
const { requestContext, categoriesStoreMock } = vi.hoisted(() => ({
    requestContext: { role: 'admin' as TBricksUserRole },
    categoriesStoreMock: {
        categories: [] as unknown[],
        createCategory: vi.fn(),
        deleteCategory: vi.fn(() => Promise.resolve({ clearedCount: 0, trashedCount: 0 })),
    },
}));

// Роль приходит из контекста запроса — так её ставит auth-middleware
// HTML-странице билдера (см. useBuilderPermissions)
vi.mock('#imports', async (importOriginal) => {
    const actual = await importOriginal<Record<string, unknown>>();

    return {
        ...actual,
        useRuntimeConfig: () => ({ public: { bricksAuthMode: 'database' } }),
        useRequestEvent: () => ({ context: { bricksUser: { role: requestContext.role } } }),
    };
});

vi.mock('vue-i18n', () => ({
    useI18n: () => ({
        t: (key: string, params?: Record<string, unknown>) => `${key}:${params?.name ?? ''}`,
    }),
}));

vi.mock('../../src/runtime/modules/builder/media/stores/mediaCategories', () => ({
    useMediaCategoriesStore: () => categoriesStoreMock,
}));
// #endregion

import BuilderMediaGalleryFolderCard from '../../src/runtime/modules/builder/media/components/BuilderMediaGalleryFolderCard.vue';
import BuilderMediaGalleryToolbar from '../../src/runtime/modules/builder/media/components/BuilderMediaGalleryToolbar.vue';
import BuilderMediaGalleryGrid from '../../src/runtime/modules/builder/media/components/BuilderMediaGalleryGrid.vue';
import BuilderMediaGalleryMetaPanel from '../../src/runtime/modules/builder/media/components/BuilderMediaGalleryMetaPanel.vue';
import { useMediaCategoryActions } from '../../src/runtime/modules/builder/media/composables/useMediaCategoryActions';
import { resetNuxtStateStub } from '../stubs/nuxt-imports';

// #region Helpers
/** BricksIcon приходит из auto-import Nuxt — вне приложения его нужно подменить. */
const BricksIconStub = defineComponent({
    name: 'BricksIcon',
    props: { icon: { type: String, default: '' } },
    setup: (props) => () => h('i', { 'data-icon': props.icon }),
});

/** Кнопка кита: тест ищет её по `aria-label`. */
const BricksButtonStub = defineComponent({
    name: 'BricksButton',
    props: { ariaLabel: { type: String, default: '' } },
    setup:
        (props, { slots }) =>
        () =>
            h('button', { 'aria-label': props.ariaLabel }, slots.default?.()),
});

/** Тултип кита рендерит активатор слотом — без него кнопки не попадут в DOM. */
const BricksTooltipStub = defineComponent({
    name: 'BricksTooltip',
    setup:
        (_, { slots }) =>
        () =>
            h('span', slots.activator?.()),
});

/** Shared kit stubs for the toolbar and the folder card */
const FOLDER_CONTROL_STUBS = {
    components: { BricksIcon: BricksIconStub },
    stubs: {
        BricksButton: BricksButtonStub,
        BricksTooltip: BricksTooltipStub,
        BricksTooltipHint: true,
        BricksTabBar: true,
        BuilderMediaGalleryBreadcrumbs: true,
    },
};

/**
 * Mounts the toolbar of the library root and a folder card under the given role.
 *
 * @param role - The role of the session.
 * @returns The wrappers of the toolbar and the card.
 */
function mountFolderControls(role: TBricksUserRole): VueWrapper[] {
    requestContext.role = role;

    return [
        mount(BuilderMediaGalleryToolbar, {
            props: { currentFolder: null, isSearching: false, view: 'grid', sort: 'recent' },
            global: FOLDER_CONTROL_STUBS,
        }),
        mount(BuilderMediaGalleryFolderCard, {
            props: {
                folder: {
                    slug: 'promo',
                    label: 'Промо',
                    description: '',
                    count: 0,
                    matchCount: 0,
                    searchState: 'none',
                },
                isDropTarget: false,
            },
            global: FOLDER_CONTROL_STUBS,
        }),
    ];
}

/**
 * Collects the `aria-label` of the buttons of the toolbar and the card.
 *
 * @param wrappers - The mounted components.
 * @returns The labels of the visible buttons.
 */
function buttonLabels(wrappers: VueWrapper[]): string[] {
    return wrappers.flatMap((wrapper) =>
        wrapper.findAll('button').map((button) => button.attributes('aria-label') ?? '')
    );
}

/**
 * Выполняет создание и удаление категории под заданной ролью.
 *
 * @param role - Роль сессии.
 */
async function runCategoryActions(role: TBricksUserRole): Promise<void> {
    requestContext.role = role;

    const scope = effectScope();

    await scope.run(async () => {
        const actions = useMediaCategoryActions({
            resolveCategoryCount: () => 0,
            onCategoryDeleted: vi.fn(),
            onError: vi.fn(),
        });

        await actions.handleCreateCategory('Промо');
        actions.handleRequestCategoryDelete('promo');
        await actions.handleConfirmCategoryDelete('root');
    });

    scope.stop();
}
// #endregion

describe('медиатека: контролы по роли', () => {
    beforeEach(() => {
        resetNuxtStateStub();
        vi.clearAllMocks();
    });

    it('наблюдателю не показывает ни создание папки, ни её удаление', () => {
        const labels = buttonLabels(mountFolderControls('viewer'));

        expect(labels).not.toContain('bricks.media.categoryCreate:');
        expect(labels).not.toContain('bricks.media.categoryDelete:Промо');
    });

    it('редактору даёт и создание, и удаление папки', () => {
        const labels = buttonLabels(mountFolderControls('editor'));

        expect(labels).toContain('bricks.media.categoryCreate:');
        expect(labels).toContain('bricks.media.categoryDelete:Промо');
    });
});

/**
 * Монтирует сетку медиатеки под заданной ролью.
 *
 * @param role - Роль сессии.
 * @returns Обёртка компонента.
 */
function mountGrid(role: TBricksUserRole): VueWrapper {
    requestContext.role = role;

    return mount(BuilderMediaGalleryGrid, {
        props: {
            items: [],
            selectedItemId: null,
            showSkeleton: false,
            showUploadTile: true,
        },
        global: {
            components: { BricksIcon: BricksIconStub },
            stubs: {
                BricksButton: true,
                BricksImage: true,
                BricksBadge: true,
                BricksSkeleton: true,
            },
        },
    });
}

// Плитка-приёмник — вход в загрузку: у роли без права записи она открывала бы
// системный выбор файлов, который ничем не заканчивается (скрытый input живёт в
// контролах загрузки, а их этой роли уже не показывают)
describe('медиатека: плитка-приёмник по роли', () => {
    beforeEach(() => {
        requestContext.role = 'admin';
        resetNuxtStateStub();
    });

    it('редактор плитку получает', () => {
        const wrapper = mountGrid('editor');

        expect(wrapper.text()).toContain('bricks.media.tileUpload');
    });

    it('наблюдателю плитки нет', () => {
        const wrapper = mountGrid('viewer');

        expect(wrapper.text()).not.toContain('bricks.media.tileUpload');
    });
});

describe('медиатека: обработчики категорий по роли', () => {
    beforeEach(() => {
        resetNuxtStateStub();
        vi.clearAllMocks();
    });

    it('наблюдателя не пускает ни в создание, ни в удаление', async () => {
        await runCategoryActions('viewer');

        expect(categoriesStoreMock.createCategory).not.toHaveBeenCalled();
        expect(categoriesStoreMock.deleteCategory).not.toHaveBeenCalled();
    });

    it('редактору разрешает обе операции', async () => {
        await runCategoryActions('editor');

        expect(categoriesStoreMock.createCategory).toHaveBeenCalledWith('Промо');
        expect(categoriesStoreMock.deleteCategory).toHaveBeenCalledWith('promo', 'root');
    });
});

/**
 * A media file of the given type.
 *
 * @param mimeType - MIME type of the file.
 * @returns The media record.
 */
function makeItem(mimeType: string): IMediaItem {
    return {
        id: 1,
        url: 'https://cdn.example.com/a.webp',
        filename: 'a.webp',
        alt: '',
        size: 100,
        uploadedAt: '2026-01-01T00:00:00.000Z',
        mimeType,
        category: null,
        svgContent: null,
        width: 800,
        height: 600,
        previewUrl: null,
        mockUrl: null,
    };
}

/**
 * Pulls the alt and the URL fields out of the meta panel, each by a sign of its own:
 * the alt by its length limit, the URL by being read-only. The placeholder is not such
 * a sign: a disabled alt with a hint of its own would slip past it.
 *
 * @param role - Role of the session.
 * @param mimeType - MIME type of the selected file.
 * @returns Props of each field, or null where the row has no such field.
 */
function metaPanelTextFields(
    role: TBricksUserRole,
    mimeType: string
): Record<'alt' | 'url', Record<string, unknown> | null> {
    requestContext.role = role;

    const wrapper = mount(BuilderMediaGalleryMetaPanel, {
        props: {
            selectedItem: makeItem(mimeType),
            categories: [],
            showPickerActions: false,
        },
        global: {
            components: { BricksIcon: BricksIconStub },
            stubs: { BricksInput: true, BricksSelect: true, BricksImage: true },
        },
    });
    const inputs = wrapper.findAllComponents({ name: 'BricksInput' }).map((input) => input.props());

    return {
        alt: inputs.find((input) => input.maxLength === MEDIA_ALT_MAX_LENGTH) ?? null,
        url: inputs.find((input) => input.readonly === true) ?? null,
    };
}

// The alt of a video or a document is read by no renderer, so the row has no such field
// and shows the read-only URL in its place; a picture keeps the alt and has no URL field.
// The right to edit is a separate matter: it disables the alt of a picture, never hides it
describe('медиатека: поле alt или URL по типу файла и роли', () => {
    beforeEach(() => {
        requestContext.role = 'admin';
        resetNuxtStateStub();
    });

    it('у видео и документа вместо alt — URL только для чтения', () => {
        for (const mimeType of ['video/mp4', 'application/pdf']) {
            const fields = metaPanelTextFields('editor', mimeType);

            expect(fields.alt).toBeNull();
            expect(fields.url?.value).toBe('https://cdn.example.com/a.webp');
        }
    });

    it('у картинки редактору поле alt открыто, а поля URL нет', () => {
        const fields = metaPanelTextFields('editor', 'image/webp');

        expect(fields.alt?.disabled).toBe(false);
        expect(fields.url).toBeNull();
    });

    it('наблюдателю поле alt картинки закрыто, но не спрятано', () => {
        const fields = metaPanelTextFields('viewer', 'image/webp');

        expect(fields.alt?.disabled).toBe(true);
        expect(fields.url).toBeNull();
    });
});
