// #region Imports
// Types
import type {
    IUseBuilderSchemaImportOptions,
    IUseBuilderSchemaImportReturn,
} from '../types/composables';
import type { IParsedSchemaFile, IResolvedImportedSchema } from '../../publish/types/composables';

// Utils
import { collectOrphanDeviceKeys } from '../../publish/utils/deviceImpact';

// Vue
import { watch } from 'vue';
import { useI18n } from 'vue-i18n';

// Pinia
import { useCanvasStore } from '../../core/stores/canvas';
import { useComponentsStore } from '../../core/stores/components';
import { usePublishStore } from '../../publish/stores/publish';
// #endregion

/**
 * A schema file picked in the publish settings of the editor, applied to the canvas of the
 * open page.
 *
 * The file goes through the image resolver of the page (`schemaImport`, shared with the
 * creation of a page), and only then onto the canvas — as an ordinary edit: nothing reaches
 * the server before "Save", and the replaced canvas stays one undo step behind, overrides
 * of every device included.
 *
 * The device set of the file travels with the schema: the keys of `props.responsive` in
 * the file refer to its own set. It goes through the store action rather than into the
 * form object: the saved snapshot of the session keeps a copy of the form, and a write
 * into a field of a shared object would have changed the saved state along with the
 * current one. The set is not part of the history, so undo brings the former blocks back
 * under the set of the file. A file that says nothing about a set leaves the page its
 * own — the same three-state rule as the import of the dashboard.
 *
 * @param options - The coordinator of the page, the session guards and the toasts.
 * @returns The handler of a picked file.
 */
export function useBuilderSchemaImport(
    options: IUseBuilderSchemaImportOptions
): IUseBuilderSchemaImportReturn {
    const { schemaImport, sessionToken, isSessionReady, canEdit, showToast } = options;

    // #region Data
    const { t } = useI18n();
    const canvasStore = useCanvasStore();
    const componentsStore = useComponentsStore();
    const publishStore = usePublishStore();

    // Whether a canvas import is waiting for the resolver. The coordinator also serves
    // the creation of a page, which outlives a move onto another page on purpose (it
    // reports the created page with a toast), so only an import of this composable is
    // put out by a change of session
    let isImportPending = false;
    // #endregion

    // #region Methods
    /**
     * Resolves the images of the file and puts it onto the canvas with one toast about the
     * outcome.
     *
     * @param file - The parsed schema file.
     */
    async function handleImportSchema(file: IParsedSchemaFile): Promise<void> {
        if (!isSessionReady.value || !canEdit.value) {
            return;
        }

        const startedIn = sessionToken.capture();

        let result: IResolvedImportedSchema | null;

        isImportPending = true;
        try {
            result = await schemaImport.resolveSchemaForCanvas(file.schema);
        } finally {
            isImportPending = false;
        }

        // The wait outlives a move onto another page (the media library is read before
        // the resolver opens) and a lock taking the editing right away: the file was
        // picked for the canvas that was open then
        if (!result || !sessionToken.isCurrent(startedIn)) {
            return;
        }

        if (!isSessionReady.value || !canEdit.value) {
            return;
        }

        // A save in flight commits the form it finds on return as the saved one: an
        // imported device set landing under it would be declared saved without having
        // reached the server
        if (publishStore.isSubmitting) {
            showToast(t('bricks.publish.schemaTransfer.saveInProgress'), 'error');
            return;
        }

        // An edit made just before is still waiting for its history entry; captured
        // after the replacement, it would be lost to the undo of the import
        componentsStore.flushPendingHistory();

        if (file.viewportConfig !== undefined) {
            publishStore.setCurrentFormField('viewportConfig', file.viewportConfig);
        }

        componentsStore.loadSchema(result.schema);
        componentsStore.saveToHistory();

        // One toast per outcome: the toast is a singleton, and a success message would
        // overwrite a warning at once
        if (result.isComparisonSkipped) {
            showToast(t('bricks.media.resolver.importedWithoutComparison'), 'error');
            return;
        }

        // The set of the canvas has already followed the form — the workspace watcher
        // runs synchronously
        const orphanKeys = collectOrphanDeviceKeys(
            result.schema.components,
            canvasStore.devices.map((device) => device.key)
        );

        if (orphanKeys.length > 0) {
            showToast(
                t('bricks.schema.importedWithOrphanDevices', { keys: orphanKeys.join(', ') }),
                'error'
            );
            return;
        }

        showToast(t('bricks.publish.toasts.schemaImported'), 'success');
    }
    // #endregion

    // #region Watchers
    // The resolver window is teleported out of the page and outlives a change of session:
    // left open, it would ask about the images of the former page over the new one and
    // hold the coordinator busy for every import there
    watch(sessionToken.token, () => {
        if (isImportPending) {
            schemaImport.cancelImport();
        }
    });
    // #endregion

    return {
        handleImportSchema,
    };
}
