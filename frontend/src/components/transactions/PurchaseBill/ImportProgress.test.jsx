import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ImportProgress from './ImportProgress';
import { VERBS, verbAt } from './importLines';

afterEach(() => vi.useRealTimers());

describe('Import PDF progress', () => {
  it('changes the verb every few seconds and goes round the list', () => {
    expect(verbAt(0)).toBe(VERBS[0]);
    expect(verbAt(3)).toBe(VERBS[1]);
    expect(verbAt(3 * VERBS.length)).toBe(VERBS[0]);
  });

  it('shows the file, counts the seconds up and can be cancelled', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onCancel = vi.fn();
    render(<ImportProgress fileName="bill.pdf" onCancel={onCancel} />);
    expect(screen.getByRole('status')).toHaveTextContent('Reading the bill');
    expect(screen.getByRole('status')).toHaveTextContent('bill.pdf');
    act(() => { vi.advanceTimersByTime(4000); });
    expect(screen.getByRole('status')).toHaveTextContent('Finding the item lines');
    expect(screen.getByRole('status')).toHaveTextContent('(4s');
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
  });
});
