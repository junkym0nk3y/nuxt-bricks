/**
 * The schema import of the editor settings: a picked file goes through the image resolver
 * and onto the canvas.
 *
 * What is guarded here:
 *
 * 1. The device set of the file goes in through the store action, never into the form
 *    object: the saved snapshot keeps a copy of the form, and a write into the shared
 *    object would have marked the imported set as saved.
 * 2. A save in flight commits the form it finds on return as the saved state, so an
 *    import landing under it is refused rather than declared saved.
 * 3. A file picked for one page does not land on the canvas of another, and a move away
 *    puts a resolver still waiting out — but only one waiting for a canvas import.
 * 4. An edit still waiting for its history entry is captured before the replacement, so
 *    the undo of the import brings it back.
 */

// #region Imports
// Vitest
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Vue
import { computed, nextTick, ref } from 'vue';

// Types
import type { IBricksSchema } from '../../src/runtime/modules/common/types/brick';
import type { IBuilderSessionToken } from '../../src/runtime/modules/builder/app/types/session';
import type {
    IParsedSchemaFile,
    IUsePublishSchemaImportReturn,
} from '../../src/runtime/modules/builder/publish/types/composables';
import type { TBricksPageDeviceSet } from '../../src/runtime/modules/common/types/devices';
// #endregion

// #region Mocks
const { calls, publishState } = vi.hoisted(() => ({
    calls: [] as string[],
    publishState: { isSubmitting: false, viewportConfig: null as unknown },
}));

vi.mock('vue-i18n', () => ({
    useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../src/runtime/modules/builder/publish/stores/publish', () => ({
    usePublishStore: () => ({
        get isSubmitting() {
            return publishState.isSubmitting;
        },
        // Frozen: a write into a field of the form object throws in strict mode
        currentFormState: Object.freeze({ viewportConfig: null }),
        setCurrentFormField: (field: string, value: unknown) => {
            calls.push(`set-${field}`);
            publishState.viewportConfig = value;
        },
    }),
}));

vi.mock('../../src/runtime/modules/builder/core/stores/components', () => ({
    useComponentsStore: () => ({
        flushPendingHistory: () => calls.push('flush-history'),
        loadSchema: () => calls.push('load-schema'),
        saveToHistory: () => calls.push('save-history'),
    }),
}));

vi.mock('../../src/runtime/modules/builder/core/stores/canvas', () => ({
    useCanvasStore: () => ({ devices: [{ key: 'mobile' }, { key: 'desktop' }] }),
}));
// #endregion

import { useBuilderSchemaImport } from '../../src/runtime/modules/builder/app/composables/useBuilderSchemaImport';

const SCHEMA: IBricksSchema = { components: [] } as unknown as IBricksSchema;
const FILE_DEVICES = { kind: 'custom' } as unknown as TBricksPageDeviceSet;

/**
 * Builds the handler over a resolver that answers with the schema it got.
 *
 * @param resolve - Optional replacement of the resolver.
 * @returns The handler, the toasts, the coordinator and the "open another page" switch.
 */
function setup(resolve?: () => Promise<unknown>) {
    const toasts: Array<[string, string]> = [];
    const current = ref(1);
    const sessionToken = {
        token: computed(() => current.value),
        capture: () => current.value,
        isCurrent: (captured: number) => captured === current.value,
    } as unknown as IBuilderSessionToken;
    const cancelImport = vi.fn();
    const schemaImport = {
        resolveSchemaForCanvas: vi.fn(
            resolve ?? (async () => ({ schema: SCHEMA, isComparisonSkipped: false }))
        ),
        cancelImport,
    } as unknown as IUsePublishSchemaImportReturn;

    const { handleImportSchema } = useBuilderSchemaImport({
        schemaImport,
        sessionToken,
        isSessionReady: ref(true),
        canEdit: computed(() => true),
        showToast: (message: string, variant?: string) => {
            toasts.push([message, variant ?? '']);
        },
    });

    return {
        handleImportSchema,
        toasts,
        cancelImport,
        moveToAnotherPage: () => {
            current.value += 1;
        },
    };
}

/**
 * A parsed file with the given device set.
 *
 * @param viewportConfig - The set of the file; `undefined` — the file says nothing.
 * @returns The parsed file.
 */
function buildFile(viewportConfig: TBricksPageDeviceSet | null | undefined): IParsedSchemaFile {
    return { schema: SCHEMA, viewportConfig, filename: 'page.json' } as IParsedSchemaFile;
}

describe('useBuilderSchemaImport', () => {
    beforeEach(() => {
        calls.length = 0;
        publishState.isSubmitting = false;
        publishState.viewportConfig = null;
    });

    it('applies the device set of the file through the store action', async () => {
        const { handleImportSchema, toasts } = setup();

        await handleImportSchema(buildFile(FILE_DEVICES));

        expect(calls).toEqual([
            'flush-history',
            'set-viewportConfig',
            'load-schema',
            'save-history',
        ]);
        expect(publishState.viewportConfig).toBe(FILE_DEVICES);
        expect(toasts).toEqual([['bricks.publish.toasts.schemaImported', 'success']]);
    });

    it('leaves the page its own set when the file says nothing about one', async () => {
        const { handleImportSchema } = setup();

        await handleImportSchema(buildFile(undefined));

        expect(calls).toEqual(['flush-history', 'load-schema', 'save-history']);
    });

    it('refuses the import while a save is in flight', async () => {
        const { handleImportSchema, toasts } = setup();
        publishState.isSubmitting = true;

        await handleImportSchema(buildFile(FILE_DEVICES));

        expect(calls).toEqual([]);
        expect(toasts).toEqual([['bricks.publish.schemaTransfer.saveInProgress', 'error']]);
    });

    it('drops a file whose page was left while the resolver waited', async () => {
        let moveAway: () => void = () => undefined;
        const { handleImportSchema, toasts, moveToAnotherPage } = setup(async () => {
            moveAway();
            return { schema: SCHEMA, isComparisonSkipped: false };
        });
        moveAway = moveToAnotherPage;

        await handleImportSchema(buildFile(FILE_DEVICES));

        expect(calls).toEqual([]);
        expect(toasts).toEqual([]);
    });

    it('puts out a resolver still waiting for the canvas of the page left', async () => {
        let finishResolver: (value: unknown) => void = () => undefined;
        const { handleImportSchema, cancelImport, moveToAnotherPage } = setup(
            () =>
                new Promise((resolve) => {
                    finishResolver = resolve;
                })
        );

        const importing = handleImportSchema(buildFile(FILE_DEVICES));
        moveToAnotherPage();
        await nextTick();

        expect(cancelImport).toHaveBeenCalledTimes(1);

        // A canceled resolver answers the coordinator with nothing
        finishResolver(null);
        await importing;

        expect(calls).toEqual([]);
    });

    it('leaves the coordinator alone when no canvas import waits', async () => {
        const { cancelImport, moveToAnotherPage } = setup();

        // The coordinator may be busy with the creation of a page, which outlives a move
        moveToAnotherPage();
        await nextTick();

        expect(cancelImport).not.toHaveBeenCalled();
    });
});
