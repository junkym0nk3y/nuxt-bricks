// #region Imports
// Vitest
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Pinia
import { createPinia, setActivePinia } from 'pinia';

// Vue
import { nextTick, reactive, ref, type EffectScope } from 'vue';

// Types
import type { IBricksComponent } from '../../src/runtime/modules/common/types/brick';
import type { IBuilderContext, IWindowStub } from '../helpers/types';

// Utils
import {
    AUTOSAVE_DEBOUNCE_MS,
    bareAddress,
    createWindowStub,
    mountBuilderContext,
    TEST_DRAFT_PRINCIPAL,
} from '../helpers/builderSessionHarness';
import { createFormStateBuilder, createPageBuilder } from '../helpers/publishFixtures';
// #endregion

// #region Mocks
/**
 * Мост route/router для стаба `#imports` (см. test/builder/pagenameSession.spec.ts) —
 * тот же паттерн: hoisted-объект читается фабрикой мока лениво.
 */
const { routerBridge, apiFetcherMock } = vi.hoisted(() => ({
    routerBridge: {
        route: { name: '' as string | undefined, params: {} as Record<string, string> },
        replace: vi.fn(),
    },
    apiFetcherMock: vi.fn(),
}));

vi.mock('#imports', async (importOriginal) => {
    const original = await importOriginal<Record<string, unknown>>();
    const stubRouter = (original.useRouter as () => Record<string, unknown>)();
    return {
        ...original,
        useRoute: () => routerBridge.route,
        useRouter: () => ({ ...stubRouter, replace: routerBridge.replace }),
    };
});

vi.mock('vue-i18n', () => ({
    useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../src/runtime/modules/common/composables/useApiClient', () => ({
    useApiClient: () => ({ apiFetcher: apiFetcherMock }),
}));
// #endregion

import {
    getBuilderDraft,
    setBuilderDraft,
} from '../../src/runtime/modules/builder/publish/utils/draftStorage';
import { useComponentsStore } from '../../src/runtime/modules/builder/core/stores/components';
import { useHistoryStore } from '../../src/runtime/modules/builder/core/stores/history';
import { usePublishStore } from '../../src/runtime/modules/builder/publish/stores/publish';

/**
 * Минимальный компонент канваса для проверки правки пропса.
 *
 * @returns Компонент схемы с известным значением `text`.
 */
function buildComponent(): IBricksComponent {
    return {
        id: 'c1',
        type: 'component',
        componentName: 'Text',
        brickPath: '/components/Text.brick.ts',
        zIndex: 1,
        props: { text: 'Исходное значение' },
    };
}

const buildFormState = createFormStateBuilder({
    pagename: 'draft-page',
    title: '',
    description: '',
    keywords: '',
    socialImage: '',
    createdAt: '',
    updatedAt: '',
});

const buildPage = createPageBuilder({
    pagename: 'home',
    title: 'Home',
    description: 'Landing page',
    keywords: 'landing',
    createdAt: '2026-06-01T10:00:00Z',
    updatedAt: '2026-06-30T10:00:00Z',
});

// core/utils/history.ts, clampHistory(limit = 50)
const HISTORY_LIMIT = 50;
// core/stores/actions/historyDebounce.ts, scheduleHistorySave
const PROP_HISTORY_DEBOUNCE_MS = 300;

describe('черновик билдера: автосейв и сброс при уходе со страницы', () => {
    let activeScopes: EffectScope[] = [];
    let windowStub: IWindowStub;

    beforeEach(() => {
        setActivePinia(createPinia());
        windowStub = createWindowStub();
        vi.stubGlobal('window', windowStub);
        vi.useFakeTimers();

        routerBridge.route = reactive({
            name: 'bricks-builder-pagename',
            params: { pagename: 'draft-page' },
        });
        routerBridge.replace = vi.fn();
        apiFetcherMock.mockReset();
        apiFetcherMock.mockImplementation((url: unknown) => {
            const idMatch = /^\/api\/bricks\/(\d+)\/$/.exec(String(url));

            if (idMatch) {
                return Promise.resolve(buildPage({ id: Number(idMatch[1]) }));
            }

            return Promise.resolve([]);
        });
        activeScopes = [];
    });

    afterEach(() => {
        activeScopes.forEach((scope) => scope.stop());
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    /**
     * Поднимает контекст и регистрирует scope для очистки в afterEach.
     *
     * @param canEdit - Право правки роли (дефолт — есть).
     */
    function mountTracked(canEdit = true): IBuilderContext {
        const context = mountBuilderContext({ canEdit });
        activeScopes.push(context.scope);
        return context;
    }

    it('роль без права правки черновик не читает и не трогает', async () => {
        // Ключ черновика адресный — один на всех, кто откроет страницу в этом
        // браузере. Наблюдателю он показал бы незавершённую работу редактора, а
        // ответ «удалить» в окне восстановления унёс бы её насовсем; автосейв же
        // снял бы запись как совпадающую с сохранённой версией
        setBuilderDraft(TEST_DRAFT_PRINCIPAL, {
            pagename: 'draft-page',
            urlPrefix: null,
            updatedAt: '2026-07-28T10:00:00.000Z',
            mode: 'new',
            draftSnapshot: {
                schema: { components: [buildComponent()] },
                formState: buildFormState({ pagename: 'draft-page', title: 'Чужая работа' }),
            },
        });

        const context = mountTracked(false);
        const publishStore = usePublishStore();

        await context.session.openBuilderSession(bareAddress('draft-page'));
        await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS * 2);
        windowStub.dispatchEvent({ type: 'pagehide' });

        // Черновик не лёг ни на форму, ни на канвас: страница открыта пустой, как
        // её отдал бы сервер. Сверяется именно содержимое формы — совпадающий
        // заголовок означал бы, что чужая работа уже на экране
        expect(publishStore.currentFormState.title).toBe('');
        expect(context.session.isDraftRestorePending.value).toBe(false);
        expect(context.showToastMock).not.toHaveBeenCalledWith(
            'bricks.publish.toasts.unsavedChanges',
            expect.anything(),
            expect.anything()
        );

        // Запись цела целиком, а не только по заголовку: автосейв наблюдателя не
        // перезаписывал её и своим `updatedAt`
        const draft = getBuilderDraft(TEST_DRAFT_PRINCIPAL, bareAddress('draft-page'));
        expect(draft?.updatedAt).toBe('2026-07-28T10:00:00.000Z');
        expect(draft?.draftSnapshot.formState.title).toBe('Чужая работа');
    });

    it('роли без права правки не предлагают восстановить черновик открытой страницы', async () => {
        // Второй вход в тот же гард: у страницы, которая уже сохранена, черновик
        // не применяется молча, а взводит предложение восстановить — и ответ
        // «удалить» унёс бы чужую незавершённую работу насовсем
        const page = buildPage({ id: 5, pagename: 'draft-page' });
        apiFetcherMock.mockImplementation((url: unknown) =>
            Promise.resolve(/^\/api\/bricks\/\d+\/$/.test(String(url)) ? page : [page])
        );

        const publishStore = usePublishStore();
        setBuilderDraft(TEST_DRAFT_PRINCIPAL, {
            pagename: 'draft-page',
            urlPrefix: null,
            updatedAt: '2026-07-28T10:00:00.000Z',
            mode: 'edit',
            pageId: 5,
            draftSnapshot: {
                schema: { components: [buildComponent()] },
                formState: buildFormState({ pagename: 'draft-page', title: 'Чужая работа' }),
            },
        });

        const viewer = mountTracked(false);
        await viewer.session.openBuilderSession(bareAddress('draft-page'));

        expect(viewer.session.isDraftRestorePending.value).toBe(false);
        expect(publishStore.currentFormState.title).toBe('Home');

        // Тому же черновику редактор предложение получает — проверка выше не
        // вырождена: гард снимает именно предложение, а не отсутствие черновика
        const editor = mountTracked();
        await editor.session.openBuilderSession(bareAddress('draft-page'));

        expect(editor.session.isDraftRestorePending.value).toBe(true);
    });

    it('потеря права правки посреди сессии дописывает последнюю правку в черновик', async () => {
        // The page closed by its author in the middle of the work locks the builder before
        // the debounce of the autosave has run. Every write after it is refused by the
        // missing right, so the last edit used to live on the canvas alone
        const page = buildPage({ id: 5, pagename: 'draft-page' });
        apiFetcherMock.mockImplementation((url: unknown) =>
            Promise.resolve(/^\/api\/bricks\/\d+\/$/.test(String(url)) ? page : [page])
        );

        const canEdit = ref(true);
        const context = mountBuilderContext({ canEdit });
        activeScopes.push(context.scope);

        await context.session.openBuilderSession(bareAddress('draft-page'));
        usePublishStore().setCurrentFormField('title', 'Последняя правка');
        canEdit.value = false;
        windowStub.dispatchEvent({ type: 'pagehide' });

        const draft = getBuilderDraft(TEST_DRAFT_PRINCIPAL, bareAddress('draft-page'));
        expect(draft?.draftSnapshot.formState.title).toBe('Последняя правка');
    });

    it('pagehide до истечения debounce: правка попадает в localStorage', async () => {
        const context = mountTracked();
        const publishStore = usePublishStore();

        await context.session.openBuilderSession(bareAddress('draft-page'));
        await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS);

        publishStore.setCurrentFormField('title', 'Правка перед reload');
        await nextTick();

        // Половина окна debounce: таймер ещё тикает, и раньше такая правка гибла
        // вместе со страницей
        await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS / 2);
        expect(
            getBuilderDraft(TEST_DRAFT_PRINCIPAL, bareAddress('draft-page'))?.draftSnapshot
                .formState.title
        ).not.toBe('Правка перед reload');

        windowStub.dispatchEvent({ type: 'pagehide' });
        const flushed = getBuilderDraft(TEST_DRAFT_PRINCIPAL, bareAddress('draft-page'));
        expect(flushed?.draftSnapshot.formState.title).toBe('Правка перед reload');

        // Сброс снял таймер: повторной записи по истечении debounce нет. Сверяем
        // updatedAt, а не title — при повторном сохранении содержимое совпало бы
        await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS);
        expect(getBuilderDraft(TEST_DRAFT_PRINCIPAL, bareAddress('draft-page'))?.updatedAt).toBe(
            flushed?.updatedAt
        );
    });

    it('pagehide в окне debounce истории: правка пропса не теряется', async () => {
        const context = mountTracked();
        const componentsStore = useComponentsStore();

        await context.session.openBuilderSession(bareAddress('draft-page'));
        componentsStore.loadSchema({ components: [buildComponent()] }, { resetHistory: true });
        await nextTick();
        await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS);

        // updateComponentProp меняет компонент синхронно, а saveToHistory вызывает
        // через собственный debounce 300 мс: historyIndex ещё прежний, watch
        // автосейва не срабатывал, таймера нет — но снимок уже другой
        componentsStore.updateComponentProp('c1', 'text', 'Новое значение');
        await nextTick();
        expect(
            getBuilderDraft(TEST_DRAFT_PRINCIPAL, bareAddress('draft-page'))?.draftSnapshot.schema
                .components[0]?.props.text
        ).toBe('Исходное значение');

        windowStub.dispatchEvent({ type: 'pagehide' });
        expect(
            getBuilderDraft(TEST_DRAFT_PRINCIPAL, bareAddress('draft-page'))?.draftSnapshot.schema
                .components[0]?.props.text
        ).toBe('Новое значение');
    });

    it('черновик хранит меню навигации вместе с блоками', async () => {
        const context = mountTracked();
        const componentsStore = useComponentsStore();
        const navigation = { items: [{ id: 'n1', target: '#about', label: 'О нас' }] };

        await context.session.openBuilderSession(bareAddress('draft-page'));
        // The menu lives in the meta of the schema: a snapshot of the components alone
        // lost it on a restore, and the next save erased the menu on the server
        componentsStore.loadSchema({ components: [buildComponent()], meta: { navigation } });
        componentsStore.saveToHistory();
        await nextTick();
        await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS);

        expect(
            getBuilderDraft(TEST_DRAFT_PRINCIPAL, bareAddress('draft-page'))?.draftSnapshot.schema
                .meta?.navigation
        ).toEqual(navigation);
    });

    it('pagehide после сохранения черновик не воскрешает', async () => {
        const context = mountTracked();
        const publishStore = usePublishStore();

        await context.session.openBuilderSession(bareAddress('draft-page'));
        publishStore.setCurrentFormField('title', 'Несохранённое');
        await nextTick();
        await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS);
        expect(getBuilderDraft(TEST_DRAFT_PRINCIPAL, bareAddress('draft-page'))).not.toBeNull();

        // Успешное сохранение: страница появилась на сервере, черновик снят.
        // Фиксацию зовёт сам сохраняющий (useBuilderPage), сверив токен сессии, —
        // здесь воспроизводится этот вызов
        publishStore.publishedPages = [buildPage({ id: 5, pagename: 'draft-page' })];
        publishStore.startEditingPage(5);
        context.session.commitSavedSnapshot(
            context.sessionToken.capture(),
            useComponentsStore().exportSchema()
        );
        await nextTick();
        expect(getBuilderDraft(TEST_DRAFT_PRINCIPAL, bareAddress('draft-page'))).toBeNull();

        // Закрытие вкладки сразу после сохранения: сброс идёт через persistDraftNow,
        // то есть сверяется с savedSnapshot, а не пишет черновик мимо guard'ов
        windowStub.dispatchEvent({ type: 'pagehide' });
        expect(getBuilderDraft(TEST_DRAFT_PRINCIPAL, bareAddress('draft-page'))).toBeNull();
    });

    it('pagehide после ошибки открытия сессии не затирает черновик', async () => {
        // Валидный черновик в localStorage до открытия сессии
        setBuilderDraft(TEST_DRAFT_PRINCIPAL, {
            pagename: 'draft-page',
            urlPrefix: null,
            updatedAt: '2026-07-28T10:00:00.000Z',
            mode: 'new',
            draftSnapshot: {
                schema: { components: [buildComponent()] },
                formState: buildFormState({ pagename: 'draft-page', title: 'Ценная работа' }),
            },
        });

        const context = mountTracked();
        apiFetcherMock.mockRejectedValue(new Error('Network down'));

        // Bootstrap падает на загрузке списка страниц: isSessionLoading снимается
        // в finally, а на канвасе и в форме остаются дефолты
        await context.session.openBuilderSession(bareAddress('draft-page'));
        expect(context.session.isSessionReady.value).toBe(false);

        windowStub.dispatchEvent({ type: 'pagehide' });

        const draft = getBuilderDraft(TEST_DRAFT_PRINCIPAL, bareAddress('draft-page'));
        expect(draft?.updatedAt).toBe('2026-07-28T10:00:00.000Z');
        expect(draft?.draftSnapshot.formState.title).toBe('Ценная работа');
    });

    it('остановка scope (уход из редактора) сохраняет отложенную правку', async () => {
        const context = mountTracked();
        const publishStore = usePublishStore();

        await context.session.openBuilderSession(bareAddress('draft-page'));
        await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS);

        publishStore.setCurrentFormField('title', 'Ушёл на дашборд');
        await nextTick();

        // SPA-навигация: pagehide не приходит, страница размонтируется
        context.scope.stop();

        expect(
            getBuilderDraft(TEST_DRAFT_PRINCIPAL, bareAddress('draft-page'))?.draftSnapshot
                .formState.title
        ).toBe('Ушёл на дашборд');
    });

    it('переход на другую страницу билдера сохраняет правку прежней', async () => {
        const context = mountTracked();
        const publishStore = usePublishStore();

        await context.session.openBuilderSession(bareAddress('draft-page'));
        await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS);

        publishStore.setCurrentFormField('title', 'Правка страницы A');
        await nextTick();

        // Back/forward между страницами билдера: страница не размонтируется
        // (статический page key), поэтому dispose не срабатывает, а сессия
        // переключается на новый pagename вместе с ключом черновика
        routerBridge.route.params.pagename = 'other-page';
        await nextTick();

        expect(
            getBuilderDraft(TEST_DRAFT_PRINCIPAL, bareAddress('draft-page'))?.draftSnapshot
                .formState.title
        ).toBe('Правка страницы A');

        // Отложенный таймер прежней страницы снят: содержимое A в черновик B не уедет
        await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS);
        expect(
            getBuilderDraft(TEST_DRAFT_PRINCIPAL, bareAddress('other-page'))?.draftSnapshot
                .formState.title
        ).not.toBe('Правка страницы A');
    });

    it('автосейв канваса продолжается после заполнения истории', async () => {
        const context = mountTracked();
        const componentsStore = useComponentsStore();
        const historyStore = useHistoryStore();

        await context.session.openBuilderSession(bareAddress('draft-page'));
        componentsStore.loadSchema({ components: [buildComponent()] }, { resetHistory: true });
        await nextTick();
        await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS);

        for (let index = 0; index < HISTORY_LIMIT; index += 1) {
            componentsStore.saveToHistory();
        }
        await nextTick();
        await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS);

        // Лимит достигнут: дальше capture() возвращает индекс на место, и watch,
        // наблюдавший сам индекс, переставал видеть правки канваса
        expect(historyStore.history.length).toBe(HISTORY_LIMIT);
        const indexAtLimit = historyStore.historyIndex;
        componentsStore.saveToHistory();
        expect(historyStore.historyIndex).toBe(indexAtLimit);

        // Даём таймеру от этого capture отработать: иначе правка ниже могла бы уехать
        // в черновик на нём, а не на собственном capture за лимитом
        await nextTick();
        await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS);
        const settledAt = getBuilderDraft(
            TEST_DRAFT_PRINCIPAL,
            bareAddress('draft-page')
        )?.updatedAt;

        componentsStore.updateComponentProp('c1', 'text', 'После лимита');
        await vi.advanceTimersByTimeAsync(PROP_HISTORY_DEBOUNCE_MS);
        await nextTick();
        await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS);

        expect(
            getBuilderDraft(TEST_DRAFT_PRINCIPAL, bareAddress('draft-page'))?.draftSnapshot.schema
                .components[0]?.props.text
        ).toBe('После лимита');
        expect(
            getBuilderDraft(TEST_DRAFT_PRINCIPAL, bareAddress('draft-page'))?.updatedAt
        ).not.toBe(settledAt);
    });

    it('слушатель pagehide снимается вместе со scope страницы', async () => {
        const addSpy = vi.spyOn(windowStub, 'addEventListener');
        const context = mountTracked();

        await context.session.openBuilderSession(bareAddress('draft-page'));

        const registration = addSpy.mock.calls.find(([type]) => type === 'pagehide');
        expect(registration).toBeDefined();

        const removeSpy = vi.spyOn(windowStub, 'removeEventListener');
        context.scope.stop();

        expect(removeSpy).toHaveBeenCalledWith('pagehide', registration?.[1]);
    });
});
