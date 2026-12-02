// #region Imports
// Vitest
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Vue
import { nextTick, ref } from 'vue';

// Types
import type { IPublishedPage } from '../../src/runtime/modules/common/types/bricks-api';
import type { IPageAccessViewer } from '../../src/runtime/modules/common/types/pageAccess';

// Composables
import { usePublishDashboard } from '../../src/runtime/modules/builder/publish/composables/usePublishDashboard';
// #endregion

/**
 * Собирает страницу для списка дашборда с переопределениями.
 *
 * @param overrides - Переопределяемые поля.
 * @returns Полная структура IPublishedPage.
 */
function buildPage(overrides: Partial<IPublishedPage>): IPublishedPage {
    return {
        id: 1,
        pagename: 'home',
        title: 'Home',
        description: 'Landing page',
        keywords: 'landing',
        backgroundColor: '#ffffff',
        headCode: null,
        bodyEndCode: null,
        noindex: false,
        passTrackingParams: true,
        trackingDomains: '',
        layout: 'default',
        socialImage: null,
        urlPrefix: null,
        subdomain: null,
        thumbnailUrl: null,
        viewportConfig: null,
        schema: { components: [] },
        published: true,
        createdAt: '2026-06-01T10:00:00Z',
        updatedAt: '2026-06-30T10:00:00Z',
        ...overrides,
    };
}

const PAGES: IPublishedPage[] = [
    buildPage({ id: 1, pagename: 'home', title: 'Home', published: true }),
    buildPage({ id: 2, pagename: 'about', title: 'About us', published: true }),
    buildPage({
        id: 3,
        pagename: 'promo-draft',
        title: 'Promo',
        description: 'Черновик акции',
        published: false,
    }),
];

/** An editor with an account: the "Mine" filter is counted from them */
const VIEWER = ref<IPageAccessViewer>({ userId: 7, role: 'editor' });

describe('usePublishDashboard: поиск и фильтры списка страниц', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('считает счётчики фильтров и отдаёт весь список без поиска', () => {
        const { filterCounts, filteredPages, hasAnyPages } = usePublishDashboard(
            ref(PAGES),
            VIEWER
        );

        expect(filterCounts.value).toEqual({ all: 3, mine: 0, published: 2, drafts: 1 });
        expect(filteredPages.value).toHaveLength(3);
        expect(hasAnyPages.value).toBe(true);
    });

    it('сегмент-фильтр отбирает опубликованные и черновики', () => {
        const { activeFilter, filteredPages } = usePublishDashboard(ref(PAGES), VIEWER);

        activeFilter.value = 'published';
        expect(filteredPages.value.map((page) => page.pagename)).toEqual(['home', 'about']);

        activeFilter.value = 'drafts';
        expect(filteredPages.value.map((page) => page.pagename)).toEqual(['promo-draft']);
    });

    it('поиск применяется с debounce 300мс по title/адресу/description', async () => {
        const { searchQuery, filteredPages } = usePublishDashboard(ref(PAGES), VIEWER);

        searchQuery.value = 'about';
        await nextTick();

        // До истечения debounce список не отфильтрован
        expect(filteredPages.value).toHaveLength(3);

        vi.advanceTimersByTime(301);
        expect(filteredPages.value.map((page) => page.pagename)).toEqual(['about']);
    });

    it('поиск регистронезависим и ищет по description', async () => {
        const { searchQuery, filteredPages } = usePublishDashboard(ref(PAGES), VIEWER);

        searchQuery.value = 'ЧЕРНОВИК';
        await nextTick();
        vi.advanceTimersByTime(301);

        expect(filteredPages.value.map((page) => page.pagename)).toEqual(['promo-draft']);
    });

    it('счётчики фильтров считаются от результатов поиска', async () => {
        const { searchQuery, filterCounts } = usePublishDashboard(ref(PAGES), VIEWER);

        searchQuery.value = 'promo';
        await nextTick();
        vi.advanceTimersByTime(301);

        expect(filterCounts.value).toEqual({ all: 1, mine: 0, published: 0, drafts: 1 });
    });

    it('поиск находит страницу по префиксу её адреса', async () => {
        const addressed = [
            buildPage({ id: 4, pagename: 'post', title: 'Пост блога', urlPrefix: 'blog' }),
            buildPage({ id: 5, pagename: 'post', title: 'Пост новостей', urlPrefix: 'news' }),
        ];
        const { searchQuery, filteredPages } = usePublishDashboard(ref(addressed), VIEWER);

        // Строка списка показывает `/news/post`, значит и найтись страница должна
        // по этому же адресу: после появления одноимённых страниц префикс —
        // единственная различающая часть
        searchQuery.value = 'news/post';
        await nextTick();
        vi.advanceTimersByTime(301);

        expect(filteredPages.value.map((page) => page.id)).toEqual([5]);

        searchQuery.value = 'blog';
        await nextTick();
        vi.advanceTimersByTime(301);

        expect(filteredPages.value.map((page) => page.id)).toEqual([4]);
    });

    it('фильтр «Мои» оставляет страницы, где я автор или в списке редакторов', () => {
        const pages = [
            buildPage({ id: 1, authorId: 7, authorName: 'Я' }),
            buildPage({ id: 2, authorId: 3, accessRestricted: true, editorIds: [7] }),
            buildPage({ id: 3, authorId: 3, editorIds: [9] }),
            buildPage({ id: 4, authorId: null }),
        ];
        const { activeFilter, filteredPages, filterCounts } = usePublishDashboard(
            ref(pages),
            VIEWER
        );

        activeFilter.value = 'mine';

        expect(filteredPages.value.map((page) => page.id)).toEqual([1, 2]);
        expect(filterCounts.value.mine).toBe(2);

        // Without accounts (the basic mode) the viewer has no id, and a page with no
        // author must not match them by null
        const basic = usePublishDashboard(ref(pages), ref({ userId: null, role: 'admin' }));

        expect(basic.filterCounts.value.mine).toBe(0);
    });

    it('hasAnyPages false только при полностью пустом списке', () => {
        const { hasAnyPages } = usePublishDashboard(ref<IPublishedPage[]>([]), VIEWER);

        expect(hasAnyPages.value).toBe(false);
    });
});
