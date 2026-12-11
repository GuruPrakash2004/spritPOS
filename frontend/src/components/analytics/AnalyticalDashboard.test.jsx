// The Analytical Dashboard screen (built into the app): with nothing linked or nothing in the sheet it shows a guide card whose button
// opens the right setup screen; with data it draws the cards and charts the server sent. The module API is mocked.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const call = vi.fn();
const setup = vi.fn();
vi.mock('./analyticsApi', () => ({ analyticsCall: (...a) => call(...a), analyticsMe: () => Promise.resolve({ IsAdmin: call.admin !== false }) }));
vi.mock('../../lib/nav', async (importOriginal) => ({ ...(await importOriginal()), openSheetSetup: (...a) => setup(...a) }));
import { AnalyticalDashboard } from './AnalyticalDashboard';

const SCREEN = { Error_: '', View: 'sales', Views: [], Filters: [], Title: 'Sales', Subtitle: 'This year', AsOf: '01-12-2026', NumberStyle: 'indian',
  Cards: [{ Label: 'Revenue', Value: '1,200', Note: 'so far' }], Charts: [], Grids: [], Notes: [], Winners: [], Summary: [], CanRefresh: true };

describe('Analytical Dashboard screen', () => {
  beforeEach(() => { call.mockReset(); setup.mockReset(); call.admin = true; });

  it('says the sheet is not linked and opens the sheet settings from the card', async () => {
    call.mockResolvedValue({ Error_: 'No sheet', Setup: 'no_sheet' });
    render(<AnalyticalDashboard />);
    expect(await screen.findByText('Google Sheet is not linked')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open sheet settings' }));
    expect(setup).toHaveBeenCalledWith('settings');
  });

  it('points at Transfer when the sheet has no data, and gives no button to a user who cannot manage it', async () => {
    call.mockResolvedValue({ Error_: 'No data', Setup: 'no_data' });
    call.admin = false;
    render(<AnalyticalDashboard />);
    expect(await screen.findByText('Data is not there')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Transfer/ })).toBeNull();
    expect(screen.getByText('Ask your administrator to do this for you.')).toBeInTheDocument();
  });

  it('draws the cards the server sent', async () => {
    call.mockResolvedValue(SCREEN);
    render(<AnalyticalDashboard />);
    await waitFor(() => expect(screen.getByText('Revenue')).toBeInTheDocument());
    expect(screen.getByText('Data as of 01-12-2026')).toBeInTheDocument();
  });

  it('draws trend, charts and a table without a script error', async () => {
    window.ResizeObserver = class { observe() { /* jsdom has no layout */ } disconnect() { /* nothing to stop */ } };
    const trend = [{ Label: 'Oct', Value: 100, Text: '100' }, { Label: 'Nov', Value: 150, Text: '150' }, { Label: 'Dec', Value: 120, Text: '120' }];
    const pts = [{ Label: 'Whisky', Value: 60, Text: '60', Share: 0.6 }, { Label: 'Rum', Value: 40, Text: '40', Share: 0.4 }];
    call.mockResolvedValue({ ...SCREEN, Cards: [{ ...SCREEN.Cards[0], Trend: trend, TrendTitle: 'Revenue by month' }],
      Charts: [{ Title: 'By month', Kind: 'columns', Points: trend }, { Title: 'Steps', Kind: 'waterfall', Points: [{ Label: 'Start', Value: 100, Text: '100', Move: 'total' }, { Label: 'Up', Value: 20, Text: '+20', Move: 'up' }] },
        { Title: 'By category', Kind: 'bars', Points: pts }],
      Grids: [{ Title: 'Items', Key: 'items', Columns: ['Item', 'Qty'], Numeric: [1], EmpIds: [], Rows: [['Gin', '4']], Confidential: [] }] });
    render(<AnalyticalDashboard />);
    await waitFor(() => expect(screen.getByText('By month')).toBeInTheDocument());
    expect(screen.getByText('Steps')).toBeInTheDocument();
    expect(document.querySelector('.an-msg.bad')?.textContent || '').toBe('');
  });

  it('has Transfer Data to Google Sheets on the page for an administrator, and not for anyone else', async () => {
    call.mockResolvedValue(SCREEN);
    const { unmount } = render(<AnalyticalDashboard />);
    expect(await screen.findByRole('button', { name: 'Transfer to Google Sheets' })).toBeInTheDocument();
    unmount();
    call.admin = false;
    render(<AnalyticalDashboard />);
    await waitFor(() => expect(screen.getByText('Revenue')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Transfer to Google Sheets' })).toBeNull();
  });
});
