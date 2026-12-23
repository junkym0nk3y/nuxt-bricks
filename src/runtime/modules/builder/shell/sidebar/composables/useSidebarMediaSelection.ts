// Types
import type { IMediaGalleryPickFilter, IMediaItem } from '../../../../common/types/media';
import type { IGalleryItem } from '../../../../common/types/content';
import type { IPropertyDefinition } from '../../../../common/types/brick';
import type { TInlineGalleryPayload, TMediaContext } from '../types/sidebarProperties';
import type {
    IUseSidebarMediaSelectionOptions,
    IUseSidebarMediaSelectionReturn,
} from '../types/composables';

// Utils
import { readRepeaterFields, readRepeaterItems } from '../utils/itemFields';
import {
    isMediaDocumentExtension,
    normalizeAcceptedExtension,
    resolveMediaKind,
} from '../../../../common/utils/mediaKind';
import {
    MEDIA_PICK_FILTER_ANY,
    MEDIA_PICK_FILTER_DOCUMENTS,
    MEDIA_PICK_FILTER_VISUAL,
} from '../../../../common/constants/mediaDocuments';

// Vue
import { ref } from 'vue';

// Pinia
import { useComponentsStore } from '../../../core/stores/components';

/**
 * The files the gallery offers for a property.
 *
 * A `file` property takes documents, or exactly the extensions it lists; every other
 * media property puts the file into an `<img>` or a `<video>`, so a document there
 * would end up as a broken picture. A list of document extensions alone keeps the
 * gallery to documents: offering the kind select its "Images" and "Video" would hand
 * the person two options that are empty by definition.
 *
 * @param property - Property whose media is being edited.
 * @returns The pick filter of the gallery.
 */
function resolvePropertyPickFilter(property: IPropertyDefinition): IMediaGalleryPickFilter {
    if (property.type !== 'file') {
        return MEDIA_PICK_FILTER_VISUAL;
    }

    if (!property.accept?.length) {
        return MEDIA_PICK_FILTER_DOCUMENTS;
    }

    const isDocumentsOnly = property.accept.every((extension) =>
        isMediaDocumentExtension(normalizeAcceptedExtension(extension))
    );

    return {
        kinds: isDocumentsOnly ? MEDIA_PICK_FILTER_DOCUMENTS.kinds : MEDIA_PICK_FILTER_ANY.kinds,
        extensions: property.accept,
    };
}

/**
 * Picking media from the gallery for the properties panel: the context of the request
 * (an ordinary property or an image gallery) and the application of the picked item to
 * the property it belongs to.
 */
export function useSidebarMediaSelection(
    options: IUseSidebarMediaSelectionOptions
): IUseSidebarMediaSelectionReturn {
    const store = useComponentsStore();
    const currentMediaContext = ref<TMediaContext | null>(null);

    /**
     * Opens the media gallery for a property: either an ordinary one, or an image
     * gallery, where the pick also carries the place it lands in.
     *
     * @param property - Property whose media is being edited.
     * @param inlinePayload - Where the picked item goes inside an image gallery.
     */
    function handleOpenMediaGallery(
        property: IPropertyDefinition,
        inlinePayload?: TInlineGalleryPayload
    ): void {
        if (inlinePayload?.action === 'field') {
            const selected = store.selectedComponentData;
            if (!selected || property.type !== 'repeater') {
                return;
            }

            currentMediaContext.value = {
                kind: 'repeater',
                componentId: selected.id,
                property,
                ...inlinePayload,
            };
            options.onOpenMediaGallery({ kinds: ['image'] });
            return;
        }

        if (property.type === 'image-gallery' && inlinePayload) {
            currentMediaContext.value = {
                kind: 'image-gallery',
                property,
                ...inlinePayload,
            };
        } else {
            currentMediaContext.value = {
                kind: 'property',
                property,
            };
        }

        options.onOpenMediaGallery(resolvePropertyPickFilter(property));
    }

    /**
     * Handles the pick of a media file and updates the property it belongs to.
     *
     * @param item - Picked media object.
     */
    function handleMediaSelect(item: IMediaItem): void {
        const context = currentMediaContext.value;
        const selected = store.selectedComponentData;

        if (!context || !selected) {
            return;
        }

        if (context.kind === 'repeater') {
            currentMediaContext.value = null;
            const { property, field, itemId, componentId } = context;
            if (
                componentId !== selected.id ||
                readRepeaterFields(property.fields)[field]?.type !== 'image'
            ) {
                return;
            }

            const value = readRepeaterItems(options.readScopedValue(property), property.default);
            if (!value.some((row) => row.id === itemId)) {
                return;
            }

            options.onWriteScopedValue(
                property,
                value.map((row) => (row.id === itemId ? { ...row, [field]: item.url } : row))
            );
            return;
        }

        if (context.kind === 'property') {
            // The address of the file and its companions go as ONE change, past the
            // per-device scope of the panel: why an identity write is indivisible is
            // spelled out at `updateComponentIdentityProps`. Empty values are part of
            // the patch too — for a file with no variants or no dimensions (an SVG, a
            // video, an upload before they appear) the previous ones would otherwise
            // stay behind from the previous picture.
            const patch: Record<string, string | number> = {
                [context.property.name]: item.url,
            };
            const companions: Array<[string | undefined, string | number]> = [
                [context.property.svgContentProperty, item.svgContent || ''],
                [context.property.previewUrlProperty, item.previewUrl || ''],
                [context.property.mockUrlProperty, item.mockUrl || ''],
                [context.property.naturalWidthProperty, item.width ?? 0],
                [context.property.naturalHeightProperty, item.height ?? 0],
                // The kind of the file is read off its MIME type instead of being asked
                // of the person: the gallery already knows whether this is a video, and
                // a picture picked while the block still said `video` reaches the page
                // inside a `<video>` — that is, as an empty frame, silently
                [context.property.mediaTypeProperty, resolveMediaKind(item.mimeType)],
            ];

            for (const [propertyName, value] of companions) {
                if (propertyName) {
                    patch[propertyName] = value;
                }
            }

            // A property the blocks adapt takes the ordinary route, into the scope the
            // panel is showing: the background of a Section differs per device, and an
            // identity write would put it into the base props and wipe the overrides of
            // the others.
            //
            // Companions rule that out, and deliberately: the address of a file, its
            // scaled variants and its pixel size are one fact, and the store writes
            // them as one change — split per device, the mobile picture would keep the
            // preview and the ratio of the desktop one. A property declaring both is a
            // contradiction in its definition, and the indivisible write is the safer
            // half of it
            const hasCompanions = companions.some(([propertyName]) => Boolean(propertyName));

            if (context.property.responsive === true && !hasCompanions) {
                options.onWriteScopedValue(context.property, item.url);
                currentMediaContext.value = null;
                return;
            }

            store.updateComponentIdentityProps(selected.id, patch);

            currentMediaContext.value = null;
            return;
        }

        handleImageGalleryMediaSelect(context, selected, item);
    }

    /**
     * Handles the pick of media for the image gallery editor.
     *
     * @param context - Media context, carrying the action to perform.
     * @param selected - Selected component.
     * @param item - Picked media item.
     */
    function handleImageGalleryMediaSelect(
        context: TMediaContext & { kind: 'image-gallery' },
        selected: NonNullable<typeof store.selectedComponentData>,
        item: IMediaItem
    ): void {
        const property = context.property;
        // The value as the panel shows it: for an adaptive property that is the base
        // array with the overrides of the active device merged in. Reading the base one
        // instead would rebuild the gallery of the device out of somebody else's items.
        // A gallery never stored shows its non-empty default, the same as the editor
        // does: started from an empty array, the replace of a shown picture would find
        // nothing at its index and write an empty gallery
        const currentValue = options.readScopedValue(property);
        const fallbackItems =
            Array.isArray(property.default) && property.default.length > 0
                ? (property.default as IGalleryItem[])
                : [];
        const currentItems = Array.isArray(currentValue)
            ? (currentValue as IGalleryItem[])
            : fallbackItems;

        const items = currentItems.map((galleryItem) => ({ ...galleryItem }));

        const newGalleryItem: IGalleryItem = {
            id: `gallery_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
            url: item.url,
            title: item.filename || '',
            alt: item.filename || '',
            svgContent: item.svgContent || undefined,
            mimeType: item.mimeType || undefined,
        };

        if (context.action === 'replace' && typeof context.itemIndex === 'number') {
            const targetIndex = context.itemIndex;
            if (items[targetIndex]) {
                items[targetIndex] = {
                    ...items[targetIndex],
                    url: item.url,
                    svgContent: item.svgContent || undefined,
                    mimeType: item.mimeType || undefined,
                };
            }
        } else {
            const insertionIndex =
                typeof context.insertIndex === 'number' ? context.insertIndex : items.length;
            items.splice(insertionIndex, 0, newGalleryItem);
        }

        // A gallery of an adaptive property belongs to the device the panel is showing,
        // the same as any other adaptive value; the base write below is for the
        // ordinary case, and for the base scope itself
        if (property.responsive === true) {
            options.onWriteScopedValue(property, items);
        } else {
            store.updateComponentProp(selected.id, property.name, items);
        }

        currentMediaContext.value = null;
    }

    return { currentMediaContext, handleOpenMediaGallery, handleMediaSelect };
}
