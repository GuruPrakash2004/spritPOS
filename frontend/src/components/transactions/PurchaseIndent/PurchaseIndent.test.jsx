// The Purchase Indent's flow, as the desktop's: it opens in View mode, New turns the bar into Save and Cancel, Cancel goes back.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../../lib/api';
import PurchaseIndent from './index';

const bar = () => within(screen.getByRole('toolbar', { name: 'Actions' }));

describe('Purchase Indent', () => {
  beforeEach(() => {
    api.setAuthRights(['*']);
    vi.spyOn(api, 'listDocuments').mockResolvedValue([]);
    vi.spyOn(api, 'getSuppliers').mockResolvedValue([{ code: 'KSBCL', name: 'KSBCL', address: 'Bengaluru' }]);
    vi.spyOn(api, 'getItems').mockResolvedValue([]);
    vi.spyOn(api, 'getNextNumber').mockResolvedValue({ doc_no: '26PI00007' });
  });

  it('opens in View mode and offers Save and Cancel only while an indent is entered', async () => {
    const user = userEvent.setup();
    render(<PurchaseIndent />);
    expect(screen.getByLabelText('Supplier', { exact: false })).toBeDisabled();
    expect(bar().queryByRole('button', { name: /^Save/ })).not.toBeInTheDocument();

    await user.click(bar().getByRole('button', { name: /^New/ }));
    expect(await screen.findByDisplayValue('26PI00007')).toBeInTheDocument();
    expect(bar().getByRole('button', { name: /^Save/ })).toBeInTheDocument();
    expect(bar().queryByRole('button', { name: /print/i })).not.toBeInTheDocument();
    await user.type(screen.getByRole('combobox', { name: /Supplier/ }), 'KSBCL');
    expect(screen.getByText('Bengaluru')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Other Amount'), '25.5');
    expect(screen.getAllByDisplayValue('25.50').length).toBe(1);   // the Grand Total

    await user.click(bar().getByRole('button', { name: /^Cancel/ }));
    expect(screen.getByLabelText('Supplier', { exact: false })).toBeDisabled();
    expect(bar().getByRole('button', { name: /^New/ })).toBeInTheDocument();
  });
});
