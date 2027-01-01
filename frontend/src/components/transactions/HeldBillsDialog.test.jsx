// Held bills window: the day filter and Clear.
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HeldBillsDialog from './HeldBillsDialog'
import * as api from '../../lib/api'

const bill = (no, date) => ({ doc_no: no, date, time: '10:00:00', customer: 'CASH', lines: [], totals: { net: 100 } })

describe('HeldBillsDialog', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.spyOn(api, 'listSalesInvoices').mockResolvedValue([bill('HOLD-0001', '2000-01-01'), bill('HOLD-0002', api.todayIso())])
    vi.spyOn(api, 'deleteSalesInvoice').mockResolvedValue(null)
  })
  afterEach(() => vi.restoreAllMocks())

  it('shows the chosen days only and clears just those, after asking', async () => {
    const user = userEvent.setup()
    render(<HeldBillsDialog onClose={() => undefined} onRecall={() => undefined} />)
    expect(await screen.findByText('HOLD-0001')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Today \(1\)/ }))
    expect(screen.queryByText('HOLD-0001')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(api.deleteSalesInvoice).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(api.deleteSalesInvoice.mock.calls).toEqual([['HOLD-0002']])
  })
})
