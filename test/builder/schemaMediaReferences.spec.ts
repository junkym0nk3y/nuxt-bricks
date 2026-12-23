// #region Imports
import { it, expect } from 'vitest';
import type { IBricksSchema } from '../../src/runtime/modules/common/types/brick';
import {
    extractSchemaImageUrls,
    replaceSchemaImageUrls,
    getPlaceholderImageUrl,
} from '../../src/runtime/modules/builder/media/utils/schemaImageExtractor';
// #endregion

it('deduplicates imported assets, preserves untouched content and rewrites all references immutably', () => {
    const placeholder = getPlaceholderImageUrl('/site/');
    const props = {
        cover: '/a.jpg',
        empty: '',
        invalid: 'some text.jpg',
        relative: 'file.png',
        placeholder,
        data: 'data:image/png;base64,abc',
        text: 'abc',
        url: 'https://test.example/doc.pdf',
        gallery: [
            { id: 'one', url: '/a.jpg' },
            { id: 'two', url: '/b.webp?v=2' },
            { id: 'no', url: '' },
        ],
        segments: [
            { kind: 'image', url: '/a.jpg' },
            { kind: 'svg', url: '/logo.svg' },
            { kind: 'text', text: 'Hi' },
            { kind: 'image', url: placeholder },
        ],
        html: '<img src="/a.jpg"><img src="/c.jpg"><img src="data:image/jpeg;base64,abc">',
        list: [],
        nested: { url: '/ignore.png' },
        tags: ['hi'],
        unknown: null,
    };
    const schema: IBricksSchema = {
        components: [
            {
                id: 'hero',
                type: 'component',
                componentName: 'Hero',
                brickPath: 'Hero',
                zIndex: 0,
                props,
            },
            {
                id: 'title',
                type: 'component',
                componentName: 'Title',
                brickPath: 'Title',
                zIndex: 1,
                props: { title: 'Title' },
            },
        ],
    };
    expect(extractSchemaImageUrls(schema)).toEqual(
        ['/a.jpg', '/b.webp?v=2', '/logo.svg', '/c.jpg'].map((url) => ({
            url,
            componentName: 'Hero',
        }))
    );
    expect(replaceSchemaImageUrls(schema, new Map())).toBe(schema);
    const updated = replaceSchemaImageUrls(schema, new Map([['/a.jpg', '/new.jpg']]));
    expect(updated.components[0].props).toMatchObject({
        cover: '/new.jpg',
        html: props.html.replace('/a.jpg', '/new.jpg'),
        gallery: [{ id: 'one', url: '/new.jpg' }, ...props.gallery.slice(1)],
        segments: [{ kind: 'image', url: '/new.jpg' }, ...props.segments.slice(1)],
    });
    expect(updated.components[1]).toBe(schema.components[1]);
    expect(props.gallery[0].url).toBe('/a.jpg');
});
