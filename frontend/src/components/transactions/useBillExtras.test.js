// A bill's designer-added header fields start with the designer's default; typed and saved values win over it.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useBillExtras } from './useBillExtras';

const fields = [{ key: 'TEST', label: 'test', type: 'text', extra: true, default: 'Purchase', useDefault: true }];
vi.mock('../../hooks/useScreenFields', () => ({ useScreenFields: () => ({ fields, screen: null, version: '' }) }));

describe('useBillExtras defaults', () => {
  it('starts with the default, keeps a cleared box clear, and starts again for the next bill', () => {
    const { result } = renderHook(() => useBillExtras('TrnHdrPB', 'pb'));
    expect(result.current.body()).toEqual({ TEST: 'Purchase' });
    act(() => result.current.setForm({ extras: { TEST: '' } }));
    expect(result.current.body()).toEqual({ TEST: '' });
    act(() => result.current.refresh());
    expect(result.current.form.extras.TEST).toBe('Purchase');
  });

  it('shows what a saved bill holds instead of the default', () => {
    const { result } = renderHook(() => useBillExtras('TrnHdrPB', 'pb'));
    act(() => result.current.load({ test: 'Return' }));
    expect(result.current.form.extras.TEST).toBe('Return');
    act(() => result.current.load({}));
    expect(result.current.form.extras.TEST).toBe('');
  });
});
