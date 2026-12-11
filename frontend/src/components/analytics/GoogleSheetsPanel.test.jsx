// The Google Sheets tab, built into the app: Transfer and the sheet Settings, with the module API mocked.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const call = vi.fn();
vi.mock('./analyticsApi', () => ({ analyticsCall: (...a) => call(...a), analyticsMe: vi.fn() }));
import { GoogleSheetsPanel } from './GoogleSheetsPanel';

const STATE = { Error_: '', Database: 'Shop', Instance: 'main', Setup: { Problems: [], CanManage: true }, LastRun: '', SheetUrl: '', Job: null };
const SETTINGS = { Database: 'Shop', CacheMinutes: 10, HeaderColor: '#b45309', DailyAt: '', Model: {},
  Sheet: { SpreadsheetId: '', Encrypt: true, Problems: [], ServiceAccountEmail: 'bot@example.iam', CanCreateKey: false } };

describe('Google Sheets tab', () => {
  beforeEach(() => {
    call.mockReset();
    call.mockImplementation(async (route) => (route === 'transfer/state' ? STATE : route === 'settings/get' ? SETTINGS : { Ok: true, Message: 'ok' }));
  });

  it('shows only the sheet settings, not the transfer box', async () => {
    render(<GoogleSheetsPanel />);
    expect(await screen.findByLabelText('Google Sheet link or ID')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Transfer to Google Sheets' })).toBeNull();
  });

  it('opens the sheet settings with the link box ready, and rejects a bad link', async () => {
    render(<GoogleSheetsPanel highlight="sheet" />);
    const box = await screen.findByLabelText('Google Sheet link or ID');
    expect(box).toHaveClass('animate-pulse');
    await userEvent.type(box, 'https://example.com/x');
    expect(screen.getByText(/not a Google Sheet link/)).toBeInTheDocument();
    expect(screen.getByText('bot@example.iam')).toBeInTheDocument();
  });
});
