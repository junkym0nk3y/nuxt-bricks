// #region Imports
// Vitest
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Types
import type { TBricksUserRole } from '../../src/runtime/modules/common/types/auth';
// #endregion

// #region Mocks
/**
 * Публичная конфигурация и контекст запроса, которые подменяет тест. Роль в
 * приложении приходит из `event.context.bricksUser` — её ставит auth-middleware
 * для самой HTML-страницы билдера.
 */
const { runtimePublicConfig, requestContext } = vi.hoisted(() => ({
    runtimePublicConfig: {} as Record<string, unknown>,
    requestContext: { role: null as TBricksUserRole | null },
}));

vi.mock('#imports', async (importOriginal) => {
    const actual = await importOriginal<Record<string, unknown>>();

    return {
        ...actual,
        useRuntimeConfig: () => ({ public: runtimePublicConfig }),
        useRequestEvent: () =>
            requestContext.role === null
                ? undefined
                : { context: { bricksUser: { role: requestContext.role } } },
    };
});

const { useBuilderPermissions } =
    await import('../../src/runtime/modules/builder/core/composables/useBuilderPermissions');
const { resetNuxtStateStub } = await import('../stubs/nuxt-imports');
// #endregion

/**
 * Права билдера считаются по роли сессии. Проверяем источник роли (контекст
 * запроса, досылка ручкой, basic-режим), направление умолчания и флаг раздела
 * учёток.
 */
describe('useBuilderPermissions: права по роли сессии', () => {
    beforeEach(() => {
        resetNuxtStateStub();
        runtimePublicConfig.bricksAuthMode = 'database';
        runtimePublicConfig.bricksAuthAllowUserManagement = true;
        runtimePublicConfig.bricksAuthAllowPasswordChange = true;
        requestContext.role = null;
    });

    it('берёт роль из контекста запроса и не зовёт загрузчик', async () => {
        requestContext.role = 'editor';

        const { canEdit, canDeleteTemplates, isRoleKnown, ensureRole } = useBuilderPermissions();
        const fetchRole = vi.fn();

        await ensureRole(fetchRole);

        expect(isRoleKnown.value).toBe(true);
        expect(canEdit.value).toBe(true);
        // Удаление шаблонов остаётся администратору
        expect(canDeleteTemplates.value).toBe(false);
        expect(fetchRole).not.toHaveBeenCalled();
    });

    it('без контекста запроса держит самое узкое право до ответа ручки', async () => {
        const { canEdit, isRoleKnown, ensureRole } = useBuilderPermissions();

        // Клиентский рендер (`ssr: false`): роль ещё не выяснена, и показать
        // действия правки «пока не выяснили» значило бы тут же их отобрать
        expect(isRoleKnown.value).toBe(false);
        expect(canEdit.value).toBe(false);

        await ensureRole(async () => ({ role: 'admin', id: 1 }));

        expect(canEdit.value).toBe(true);
    });

    it('не роняет экран отказом ручки — остаётся режим просмотра', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const { canEdit, isRoleKnown, ensureRole } = useBuilderPermissions();

        await expect(
            ensureRole(async () => {
                throw new Error('network');
            })
        ).resolves.toBeUndefined();

        expect(isRoleKnown.value).toBe(false);
        expect(canEdit.value).toBe(false);
        consoleError.mockRestore();
    });

    it('в basic-режиме даёт полные права без запроса: учёток там нет вовсе', async () => {
        runtimePublicConfig.bricksAuthMode = 'basic';

        const { canDeleteTemplates, isRoleKnown, ensureRole } = useBuilderPermissions();
        const fetchRole = vi.fn();

        await ensureRole(fetchRole);

        expect(isRoleKnown.value).toBe(true);
        expect(canDeleteTemplates.value).toBe(true);
        expect(fetchRole).not.toHaveBeenCalled();
    });

    it('прячет раздел учёток при выключенной опции даже у администратора', () => {
        requestContext.role = 'admin';
        runtimePublicConfig.bricksAuthAllowUserManagement = false;

        const { canDeleteTemplates, canManageUsers } = useBuilderPermissions();

        expect(canDeleteTemplates.value).toBe(true);
        expect(canManageUsers.value).toBe(false);
    });

    it('не прячет раздел учёток от пустой строки в публичном флаге', () => {
        // Так выглядит `NUXT_PUBLIC_BRICKS_AUTH_ALLOW_USER_MANAGEMENT=`: Nitro
        // накрывает собранное значение пустой строкой, минуя build-time
        // нормализацию, — интерфейс не должен считать это выключением
        requestContext.role = 'admin';
        runtimePublicConfig.bricksAuthAllowUserManagement = '';

        expect(useBuilderPermissions().canManageUsers.value).toBe(true);
    });

    it('в basic-режиме раздел учёток недоступен: управлять нечем', () => {
        runtimePublicConfig.bricksAuthMode = 'basic';

        expect(useBuilderPermissions().canManageUsers.value).toBe(false);
    });

    it('разрешает смену пароля любой роли, включая наблюдателя', () => {
        // Свой пароль — не редакторское действие: наблюдателю профиль доступен
        // целиком, и роль в этом флаге не участвует
        requestContext.role = 'viewer';

        const { canEdit, canChangePassword } = useBuilderPermissions();

        expect(canEdit.value).toBe(false);
        expect(canChangePassword.value).toBe(true);
    });

    it('скрывает формы пароля при выключенной опции и вне database-режима', () => {
        requestContext.role = 'admin';
        runtimePublicConfig.bricksAuthAllowPasswordChange = false;

        expect(useBuilderPermissions().canChangePassword.value).toBe(false);

        resetNuxtStateStub();
        runtimePublicConfig.bricksAuthAllowPasswordChange = true;
        runtimePublicConfig.bricksAuthMode = 'basic';

        expect(useBuilderPermissions().canChangePassword.value).toBe(false);
    });

    it('не считает пустую строку публичного флага выключением', () => {
        // `NUXT_PUBLIC_BRICKS_AUTH_ALLOW_PASSWORD_CHANGE=` доезжает как `''`
        requestContext.role = 'editor';
        runtimePublicConfig.bricksAuthAllowPasswordChange = '';

        expect(useBuilderPermissions().canChangePassword.value).toBe(true);
    });
});
