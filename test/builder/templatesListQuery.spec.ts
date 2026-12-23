// #region Imports
import { afterEach, it, expect, vi } from 'vitest';
import { ref, nextTick } from 'vue';
import type { TBricksTemplateSummary } from '../../src/runtime/modules/common/types/templates';
import { useTemplatesList } from '../../src/runtime/modules/builder/templates/composables/useTemplatesList';
// #endregion

afterEach(() => {
    vi.useRealTimers();
});
it('restores a dashboard search immediately and debounces subsequent template queries', async () => {
    vi.useFakeTimers();
    const templates = ref([
        { name: 'Home', description: 'Slider' },
        { name: 'About', description: null },
    ] as TBricksTemplateSummary[]);
    const query = ref(' SLIDER ');
    const list = useTemplatesList(templates, query);
    expect(list.filteredTemplates.value).toEqual([templates.value[0]]);
    expect(list.isSearchEmpty.value).toBe(false);
    query.value = 'no results';
    await nextTick();
    expect(list.filteredTemplates.value).toHaveLength(1);
    await vi.runAllTimersAsync();
    expect(list.isSearchEmpty.value).toBe(true);
    query.value = ' ';
    await nextTick();
    await vi.runAllTimersAsync();
    expect(list.filteredTemplates.value).toEqual(templates.value);
    expect(list.isSearchEmpty.value).toBe(false);
});
