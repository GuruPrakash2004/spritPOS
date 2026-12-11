import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ImportFlow from './ImportFlow';

const api = vi.hoisted(() => ({
  inspectPurchasePdf: vi.fn(), parsePurchasePdf: vi.fn(), getPurchaseImportBalance: vi.fn(), getPurchaseImportResults: vi.fn(), getPurchaseImportResult: vi.fn(),
}));
vi.mock('../../../lib/api', async (orig) => ({ ...(await orig()), ...api, canDo: () => true, errorText: e => e.message }));
vi.mock('../../../data/stockData', () => ({ loadStockItems: vi.fn() }));

const parsed = {
  header: { supplier: { code: 'KSBCL', name: 'KSBCL' }, supplier_name_on_bill: 'KSBCL', supplier_inv_no: 'INV-1', supplier_inv_date: '1/1/26', supplier_inv_value: 1000, tcs: 0, cess: 0 },
  lines: [{ sl_no: 1, description: 'OLD MONK', pack_ml: 750, cases: 1, bottles: 0, bottles_per_case: 12, rate_per_case: 1000, amount: 1000, qty: 12, rate: 83.33,
    match: { item_code: 'OM-750', status: 'auto', candidates: [{ code: 'OM-750', name: 'Old Monk', pack: 750, score: 0.9 }] } }],
  warnings: [], cost: 0.01, pages: 2, model: 'm',
};
const items = [{ code: 'OM-750', name: 'Old Monk', pkg: '750', bottlesPerCase: 12 }];
const pdf = () => new File(['%PDF-1.4 x'], 'bill.pdf', { type: 'application/pdf' });

beforeEach(() => {
  Object.values(api).forEach(f => f.mockReset());
  api.getPurchaseImportBalance.mockResolvedValue({ configured: true, remaining: 2.5, usage: 1, error: '', rate: 90 });
  api.getPurchaseImportResults.mockResolvedValue([]);
  api.inspectPurchasePdf.mockResolvedValue({ pages: 2, read_pages: 2, scan: false });
});

/** Choose a file on slide 1. */
async function choose() {
  fireEvent.change(screen.getByLabelText('PDF files'), { target: { files: [pdf()] } });
  await screen.findByText('2 pages');
}

describe('ImportFlow (one page)', () => {
  it('reads only after Read with AI is pressed, shows the reading below and adds it to the screen', async () => {
    api.parsePurchasePdf.mockResolvedValue(parsed);
    const onApply = vi.fn(); const onFileRead = vi.fn();
    render(<ImportFlow items={items} onApply={onApply} onFileRead={onFileRead} onClose={() => {}} />);
    expect(await screen.findByText('AI balance ₹225.00')).toBeTruthy();   // $2.50 at 90
    expect(screen.queryByRole('button', { name: /Next/ })).toBeNull();
    expect(screen.queryByText(/classic/i)).toBeNull();   // the old one-file importer is gone
    await choose();
    expect(api.parsePurchasePdf).not.toHaveBeenCalled();   // choosing a file reads nothing
    fireEvent.click(screen.getByRole('button', { name: /Read with AI/ }));
    await waitFor(() => expect(api.parsePurchasePdf).toHaveBeenCalledTimes(1));
    await screen.findByText(/Read · ₹0\.90/);
    fireEvent.click(await screen.findByRole('button', { name: 'Add to Purchase Bill' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply.mock.calls[0][0].lines[0].code).toBe('OM-750');
    expect(onFileRead).toHaveBeenCalledWith(expect.objectContaining({ file_name: 'bill.pdf' }));
  });

  it('does not read anything and says why when the AI account has no balance', async () => {
    api.getPurchaseImportBalance.mockResolvedValue({ configured: true, remaining: 0, usage: 5, error: '', rate: 90 });
    render(<ImportFlow items={items} onApply={() => {}} onFileRead={() => {}} onClose={() => {}} />);
    await choose();
    expect((await screen.findAllByText(/no balance left/)).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Read with AI/ })).toBeDisabled();
    expect(api.parsePurchasePdf).not.toHaveBeenCalled();
  });

  it('shows a read failure beside the file with Retry, and Retry reads the file again', async () => {
    api.parsePurchasePdf.mockRejectedValueOnce(new Error('The AI service is busy (rate limit). Try again in a minute')).mockResolvedValueOnce(parsed);
    render(<ImportFlow items={items} onApply={() => {}} onFileRead={() => {}} onClose={() => {}} />);
    await choose();
    fireEvent.click(screen.getByRole('button', { name: /Read with AI/ }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/rate limit/);
    fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
    await screen.findByRole('button', { name: 'Add to Purchase Bill' });
    expect(api.parsePurchasePdf).toHaveBeenCalledTimes(2);
  });

  it('shows the loader animation while a file is being read', async () => {
    api.parsePurchasePdf.mockReturnValue(new Promise(() => {}));
    render(<ImportFlow items={items} onApply={() => {}} onFileRead={() => {}} onClose={() => {}} />);
    await choose();
    fireEvent.click(screen.getByRole('button', { name: /Read with AI/ }));
    expect((await screen.findAllByRole('status')).some(n => /Reading the bill|nothing is saved yet/.test(n.textContent))).toBe(true);
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
  });

  it('reopens an earlier result without reading anything', async () => {
    api.getPurchaseImportResults.mockResolvedValue([{ id: 'r1', saved: '2026-12-10T10:00:00', file_name: 'old.pdf', supplier: 'KSBCL', invoice_no: 'INV-9', value: 1, lines: 1 }]);
    api.getPurchaseImportResult.mockResolvedValue({ ...parsed, result_id: 'r1', file_name: 'old.pdf' });
    render(<ImportFlow items={items} onApply={() => {}} onFileRead={() => {}} onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /Use the 1 earlier bill/ }));
    expect(await screen.findByRole('button', { name: 'Add to Purchase Bill' })).toBeTruthy();
    expect(api.parsePurchasePdf).not.toHaveBeenCalled();
  });
});
