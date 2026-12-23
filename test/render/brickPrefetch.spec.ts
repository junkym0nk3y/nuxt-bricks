// #region Imports
import { it, expect, vi } from 'vitest';
import { useRendererBricks } from '../../src/runtime/modules/render/composables/useRendererBricks';
// #endregion

it('prefetches only importable consumer bricks and reuses their resolved component', async () => {
    const component = { name: 'PrefetchCard' };
    const load = vi.fn().mockResolvedValue({ Component: component });
    const findImportModule = vi.fn((path: string) =>
        path === 'bricks/PrefetchCard' ? load : undefined
    );
    const resolver = useRendererBricks({ findImportModule });
    await resolver.prefetchBrickComponent('');
    await resolver.prefetchBrickComponent('layout/grid');
    expect(findImportModule).not.toHaveBeenCalled();
    await resolver.prefetchBrickComponent('absent');
    expect(load).not.toHaveBeenCalled();
    await resolver.prefetchBrickComponent('bricks/PrefetchCard');
    await resolver.prefetchBrickComponent('bricks/PrefetchCard');
    expect(load).toHaveBeenCalledOnce();
    expect(resolver.resolveBrickComponent('bricks/PrefetchCard')).toBe(component);
});
