/**
 * @vitest-environment happy-dom
 *
 * Catching a duplicate when a folder of the media library is created (a folder is a
 * category).
 *
 * The server counts uniqueness by the slug rather than by the caption, so comparing
 * captions let through pairs like "Ёлка"/"Елка" and "Promo"/"Promo!": the POST answered
 * with the existing category as a success, the field closed, no new folder appeared and
 * the person saw no error.
 */

// #region Imports
// Vitest
import { describe, expect, it, vi } from 'vitest';

// Types
import type { IMediaCategory } from '../../src/runtime/modules/common/types/media';

// Vue
import { defineComponent, h } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
// #endregion

// #region Mocks
vi.mock('vue-i18n', () => ({
    useI18n: () => ({
        t: (key: string, params?: Record<string, unknown>) => `${key}:${params?.name ?? ''}`,
    }),
}));
// #endregion

import BuilderMediaGalleryFolderNameField from '../../src/runtime/modules/builder/media/components/BuilderMediaGalleryFolderNameField.vue';

// #region Helpers
/** BricksIcon приходит из auto-import Nuxt — вне приложения его нужно подменить. */
const BricksIconStub = defineComponent({
    name: 'BricksIcon',
    props: { icon: { type: String, default: '' } },
    setup: (props) => () => h('i', { 'data-icon': props.icon }),
});

/** Кнопка кита: важен только клик и `aria-label`, по которому её ищет тест. */
const BricksButtonStub = defineComponent({
    name: 'BricksButton',
    props: {
        ariaLabel: { type: String, default: '' },
        disabled: { type: Boolean, default: false },
    },
    emits: ['click'],
    setup:
        (props, { slots, emit }) =>
        () =>
            h(
                'button',
                {
                    'aria-label': props.ariaLabel,
                    disabled: props.disabled,
                    onClick: () => emit('click'),
                },
                slots.default?.()
            ),
});

/** Тултип кита рендерит активатор через слот — без него кнопки не попадут в DOM. */
const BricksTooltipStub = defineComponent({
    name: 'BricksTooltip',
    setup:
        (_, { slots }) =>
        () =>
            h('span', slots.activator?.()),
});

/** Поле кита: наружу отдаётся введённое, внутрь — текст ошибки в `data-error`. */
const BricksInputStub = defineComponent({
    name: 'BricksInput',
    props: {
        value: { type: String, default: '' },
        errorMessage: { type: String, default: '' },
    },
    emits: ['update:value'],
    setup:
        (props, { emit }) =>
        () =>
            h('input', {
                'data-error': props.errorMessage ?? '',
                value: props.value,
                onInput: (event: Event) =>
                    emit('update:value', (event.target as HTMLInputElement).value),
            }),
});

/**
 * Mounts the name field of a folder: of a new one, or of the one being renamed.
 *
 * @param categories - The folders already there.
 * @param folder - The folder being renamed; null — a new folder.
 * @returns The wrapper of the component.
 */
async function mountWithCreateOpen(
    categories: IMediaCategory[],
    folder: IMediaCategory | null = null
): Promise<VueWrapper> {
    return mount(BuilderMediaGalleryFolderNameField, {
        props: {
            categories,
            isSaving: false,
            layout: 'card',
            folder,
        },
        global: {
            // BricksIcon приходит auto-import'ом — его подменяет `components`.
            // Остальные кит-компоненты SFC импортирует явно, и такой импорт
            // перебивается только через `stubs`.
            components: { BricksIcon: BricksIconStub },
            stubs: {
                BricksButton: BricksButtonStub,
                BricksTooltip: BricksTooltipStub,
                BricksInput: BricksInputStub,
                BricksTooltipHint: true,
            },
        },
    });
}

/**
 * Вводит подпись в поле создания и возвращает текст ошибки поля.
 *
 * @param wrapper - Смонтированная дорожка.
 * @param label - Вводимая подпись.
 * @returns Сообщение об ошибке или пустая строка.
 */
async function typeLabel(wrapper: VueWrapper, label: string): Promise<string> {
    const input = wrapper.find('input');
    await input.setValue(label);

    return wrapper.find('input').attributes('data-error') ?? '';
}

/**
 * Собирает категорию для пропа.
 *
 * @param id - Идентификатор.
 * @param slug - Slug категории.
 * @param label - Подпись категории.
 * @returns Категория медиатеки.
 */
function createCategory(id: number, slug: string, label: string): IMediaCategory {
    return { id, slug, label, description: '', sortOrder: id * 10 };
}
// #endregion

describe('Создание категории: дубликат по slug’у', () => {
    it('подпись, отличающаяся только «ё», ловится как дубликат', async () => {
        const wrapper = await mountWithCreateOpen([createCategory(1, 'elka', 'Ёлка')]);

        expect(await typeLabel(wrapper, 'Елка')).toBe('bricks.media.categoryDuplicate:Ёлка');
    });

    it('подпись, отличающаяся только знаком препинания, ловится как дубликат', async () => {
        const wrapper = await mountWithCreateOpen([createCategory(1, 'promo', 'Promo')]);

        expect(await typeLabel(wrapper, 'Promo!')).toBe('bricks.media.categoryDuplicate:Promo');
    });

    it('расширяющая транслитерация упирается в потолок slug’а и склеивает разные подписи', async () => {
        // «щ» даёт три символа slug'а, поэтому 17 и 20 букв — это 51 и 60
        // символов, обрезаемых колонкой до одних и тех же 50. Обе подписи
        // короче потолка подписи в 50 символов, то есть сервер их примет и
        // упрётся в конфликт по slug'у уже на вставке
        const existingLabel = 'щ'.repeat(17);
        const existingSlug = 'sch'.repeat(16) + 'sc';
        const wrapper = await mountWithCreateOpen([createCategory(1, existingSlug, existingLabel)]);

        expect(await typeLabel(wrapper, 'щ'.repeat(20))).toBe(
            `bricks.media.categoryDuplicate:${existingLabel}`
        );
    });

    it('в сообщении стоит подпись существующей категории, а не введённая', async () => {
        const wrapper = await mountWithCreateOpen([createCategory(1, 'elka', 'Ёлка')]);

        expect(await typeLabel(wrapper, 'ЕЛКА')).not.toContain('ЕЛКА');
    });

    it('новая подпись дубликатом не считается', async () => {
        const wrapper = await mountWithCreateOpen([createCategory(1, 'elka', 'Ёлка')]);

        expect(await typeLabel(wrapper, 'Промо')).toBe('');
    });
});

describe('Создание категории: дубликат по подписи', () => {
    it('совпадение подписи ловится даже при чужом slug’е', async () => {
        // A label and a slug are tied only at the moment of creation: for a category
        // made otherwise once they parted, and the server takes such a pair — the grid
        // would get two folder cards no one could tell apart
        const wrapper = await mountWithCreateOpen([createCategory(1, 'icons', 'Иконки')]);

        expect(await typeLabel(wrapper, 'Иконки')).toBe('bricks.media.categoryDuplicate:Иконки');
    });

    it('совпадение подписи регистронезависимо', async () => {
        const wrapper = await mountWithCreateOpen([createCategory(1, 'icons', 'Иконки')]);

        expect(await typeLabel(wrapper, 'иконки')).toBe('bricks.media.categoryDuplicate:Иконки');
    });

    it('подпись без букв и цифр сверяется как есть: slug у неё пуст, но текст различим', async () => {
        const wrapper = await mountWithCreateOpen([createCategory(1, 'elka', 'Ёлка')]);

        expect(await typeLabel(wrapper, '!!!')).toBe('');
    });

    it('пустой slug не склеивает подписи из одних символов', async () => {
        const wrapper = await mountWithCreateOpen([createCategory(1, '', '!!!')]);

        expect(await typeLabel(wrapper, '???')).toBe('');
    });
});

describe('Создание категории: дубликат не отправляется', () => {
    it('Enter на дубликате не эмитит создание', async () => {
        const wrapper = await mountWithCreateOpen([createCategory(1, 'elka', 'Ёлка')]);

        await wrapper.find('input').setValue('Елка');
        await wrapper.find('input').trigger('keydown.enter');

        expect(wrapper.emitted('submit')).toBeUndefined();
    });

    it('Enter на новой подписи создание эмитит', async () => {
        const wrapper = await mountWithCreateOpen([createCategory(1, 'elka', 'Ёлка')]);

        await wrapper.find('input').setValue('Промо');
        await wrapper.find('input').trigger('keydown.enter');

        expect(wrapper.emitted('submit')).toEqual([['Промо']]);
    });
});

describe('Переименование папки', () => {
    it('папка не дубликат самой себе: смена регистра подписи уходит как переименование', async () => {
        const icons = createCategory(1, 'icons', 'Иконки');
        const wrapper = await mountWithCreateOpen([icons], icons);

        await wrapper.find('input').setValue('ИКОНКИ');
        await wrapper.find('input').trigger('keydown.enter');

        expect(wrapper.emitted('submit')).toEqual([['ИКОНКИ']]);
    });

    it('slug другой папки не мешает: переименование slug не меняет', async () => {
        // The first folder was renamed from «Фото» to «Архив» and kept the slug `foto`
        const archive = createCategory(1, 'foto', 'Архив');
        const video = createCategory(2, 'video', 'Видео');
        const wrapper = await mountWithCreateOpen([archive, video], video);

        expect(await typeLabel(wrapper, 'Фото')).toBe('');
    });

    it('прежняя подпись ничего не отправляет и закрывает поле', async () => {
        const icons = createCategory(1, 'icons', 'Иконки');
        const wrapper = await mountWithCreateOpen([icons], icons);

        await wrapper.find('input').trigger('keydown.enter');

        expect(wrapper.emitted('submit')).toBeUndefined();
        expect(wrapper.emitted('cancel')).toHaveLength(1);
    });
});
