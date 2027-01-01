// Tests for Sales Invoice: live items (not the old 8 samples), no demo lines, real stock limits,
// rupee rounding, printing the bill the server saved, and billing from the keyboard alone.
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toastStore } from '../common/toastStore'
import SalesInvoice from './SalesInvoice'
import { setAuthRights, todayIso } from '../../lib/api'
import { STOCK_ITEMS } from '../../data/stockData'

// Test data: one real-looking item that is not in the old sample list, with 5 in stock.
const ITEM = {
  code: 'BLND-750', name: 'BLENDERS PRIDE RARE WHISKY', hsn_code: '', group: 'WHISKY', brand: "Blender's Pride",
  liqtype: 'IML', uom: 'BTL', package: '750ml', bottles_per_case: 12, mrp: 1234.6, purchase_rate: 1100, qoh: 5,
  short_name: '', cgst_per: 0, sgst_per: 0, rol: 0, roq: 0, active: true,
}
const CASH = { code: 'CASH', name: 'CASH', mobile: '', loyalty_card_no: '', send_sms: false, points: 0 }

/** Json. */
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

let fetchMock
/** Posts. */
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')

beforeEach(() => {
  STOCK_ITEMS.length = 0
  fetchMock = vi.fn(async (url, init) => {
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body))
      return json({ ...body, doc_no: '26/c10-0083718', status: 'SAVED', totals: { net: 1235, qty: 1 }, lines: [] }, 201)
    }
    if (url.startsWith('/api/masters/items')) return json([ITEM])
    if (url.startsWith('/api/masters/customers')) return json([CASH])
    if (url.startsWith('/api/sales-persons')) return json(['GURU', 'RAVI'])
    return json([])
  })
  vi.stubGlobal('fetch', fetchMock)
  localStorage.setItem('vlqms_si_default_qty', '{"on":true}')   // picked items go straight onto the bill
})

afterEach(() => vi.unstubAllGlobals())

const COUNTER = { code: 'C1', name: 'Front', systemName: 'PC1', prefix: 'c10', inactive: false }
const setup = { counter: COUNTER, invoiceNo: '26/c10-0083718', paymentType: 'CASH' , customer: 'CASH' }

/** Scan. */
async function scan(user, code, qty = '1') {
  const qtyBox = screen.getByLabelText('Qty')
  await user.clear(qtyBox)
  await user.type(qtyBox, qty)
  await user.type(screen.getByLabelText(/scan or search item/i), `${code}{Enter}`)
}

// Actions wait for their popup (toastStore.defer); here it closes at once so the request goes out.
beforeEach(() => { vi.spyOn(toastStore, 'defer').mockResolvedValue(true) })
afterEach(() => vi.restoreAllMocks())

describe('SalesInvoice', () => {
  it('opens with an empty bill (no demo items)', async () => {
    render(<SalesInvoice setup={setup} onClose={() => {}} />)

    expect(screen.getByText('No items on this bill')).toBeInTheDocument()
    await waitFor(() => expect(STOCK_ITEMS).toHaveLength(1))
  })

  it('sells a live item and sends a rupee-rounded payment', async () => {
    const user = userEvent.setup()
    render(<SalesInvoice setup={setup} onClose={() => {}} />)
    await waitFor(() => expect(STOCK_ITEMS).toHaveLength(1))

    await scan(user, 'BLND-750')
    await user.click(screen.getByRole('button', { name: /save only/i }))

    await waitFor(() => expect(posts()).toHaveLength(1))
    const body = JSON.parse(String(posts()[0][1].body))
    expect(body.lines).toEqual([{ item_code: 'BLND-750', bottles: 1, rate: 1234.6 }])
    expect(body.payment.cash).toBe(1235)   // 1234.60 rounds to ₹1235, as the backend rounds the bill
    expect(body.salesperson).toBe('GURU')
  })

  it('sends one save key per bill, and a new one for the next bill', async () => {
    const user = userEvent.setup()
    render(<SalesInvoice setup={setup} onClose={() => {}} />)
    await waitFor(() => expect(STOCK_ITEMS).toHaveLength(1))

    await scan(user, 'BLND-750')
    await user.click(screen.getByRole('button', { name: /save only/i }))
    await waitFor(() => expect(posts()).toHaveLength(1))
    await scan(user, 'BLND-750')
    await user.click(screen.getByRole('button', { name: /save only/i }))
    await waitFor(() => expect(posts()).toHaveLength(2))

    const keys = posts().map(([, init]) => init?.headers['Idempotency-Key'])
    expect(keys[0]).toBeTruthy()
    expect(keys[1]).toBeTruthy()
    expect(keys[1]).not.toBe(keys[0])
  })

  it('will not add more than the real stock', async () => {
    const user = userEvent.setup()
    render(<SalesInvoice setup={setup} onClose={() => {}} />)
    await waitFor(() => expect(STOCK_ITEMS).toHaveLength(1))

    await scan(user, 'BLND-750', '6')

    expect(screen.getByText('No items on this bill')).toBeInTheDocument()
  })

  it('does not find the old hard-coded sample items', async () => {
    const user = userEvent.setup()
    render(<SalesInvoice setup={setup} onClose={() => {}} />)
    await waitFor(() => expect(STOCK_ITEMS).toHaveLength(1))

    await scan(user, 'VIN-750')

    expect(screen.getByText('No items on this bill')).toBeInTheDocument()
  })

  it('with Default quantity unticked goes to Qty, adds on Enter and returns to the item box', async () => {
    localStorage.removeItem('vlqms_si_default_qty')
    const user = userEvent.setup()
    render(<SalesInvoice setup={setup} onClose={() => {}} />)
    await waitFor(() => expect(STOCK_ITEMS).toHaveLength(1))

    const box = screen.getByLabelText(/scan or search item/i)
    await user.type(box, 'blenders')
    await user.keyboard('{ArrowDown}{Enter}')
    await waitFor(() => expect(screen.getByLabelText('Qty')).toHaveFocus())
    expect(screen.getByText('No items on this bill')).toBeInTheDocument()

    await user.keyboard('2{Enter}')
    expect(screen.queryByText('No items on this bill')).not.toBeInTheDocument()
    expect(screen.getByLabelText(/^Qty for BLENDERS/)).toHaveValue(2)
    expect(box).toHaveFocus()
  })

  it('adds an item by name from the suggestions with ↓ and Enter', async () => {
    const user = userEvent.setup()
    render(<SalesInvoice setup={setup} onClose={() => {}} />)
    await waitFor(() => expect(STOCK_ITEMS).toHaveLength(1))

    await user.type(screen.getByLabelText(/scan or search item/i), 'blenders')
    expect(screen.getByRole('option', { name: /BLENDERS PRIDE RARE WHISKY/ })).toBeInTheDocument()
    await user.keyboard('{ArrowDown}{Enter}')

    expect(screen.getByText(/BLENDERS PRIDE RARE WHISKY 750ml/)).toBeInTheDocument()
    expect(screen.getByLabelText(/scan or search item/i)).toHaveValue('')
  })

  it('opens the Please Select Item window with ↓, picks with Ok, shows the item beside Qty and clears it after Enter', async () => {
    localStorage.removeItem('vlqms_si_default_qty')   // unticked: the cursor goes to Qty first
    const user = userEvent.setup()
    render(<SalesInvoice setup={setup} onClose={() => {}} />)
    await waitFor(() => expect(STOCK_ITEMS).toHaveLength(1))

    await user.click(screen.getByLabelText(/scan or search item/i))
    expect(screen.queryByRole('dialog', { name: 'Please Select Item' })).not.toBeInTheDocument()   // a click does not open it
    await user.keyboard('{ArrowDown}')
    expect(await screen.findByRole('dialog', { name: 'Please Select Item' })).toBeInTheDocument()
    expect(screen.getByText('Total Records : 1 / 1')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ok' }))

    expect(screen.getByLabelText(/scan or search item/i)).toHaveValue('BLND-750')
    expect(screen.getByText(/BLENDERS PRIDE RARE WHISKY/)).toBeInTheDocument()   // the item beside OK
    await user.keyboard('{Enter}')   // Enter in Qty adds it
    expect(screen.getByLabelText(/scan or search item/i)).toHaveValue('')
    expect(screen.getByLabelText(/qty for blenders/i)).toHaveValue(1)
  })

  it('a quantity typed for an item already on the bill sets the line instead of adding to it', async () => {
    const user = userEvent.setup()
    render(<SalesInvoice setup={setup} onClose={() => {}} />)
    await waitFor(() => expect(STOCK_ITEMS).toHaveLength(1))
    await scan(user, 'BLND-750')
    await scan(user, 'BLND-750', '4')
    expect(screen.getByLabelText(/qty for blenders/i)).toHaveValue(4)
  })

  it('a line that is selected takes the quantity typed in Qty (Enter) as its new quantity', async () => {
    const user = userEvent.setup()
    render(<SalesInvoice setup={setup} onClose={() => {}} />)
    await waitFor(() => expect(STOCK_ITEMS).toHaveLength(1))
    await scan(user, 'BLND-750')
    expect(screen.getByLabelText(/qty for blenders/i)).toHaveValue(1)

    await user.click(screen.getByText('BLENDERS PRIDE RARE WHISKY 750ml'))   // select the line
    const qtyBox = screen.getByLabelText('Qty')
    await user.clear(qtyBox)
    await user.type(qtyBox, '4{Enter}')
    expect(screen.getByLabelText(/qty for blenders/i)).toHaveValue(4)
    expect(qtyBox).toHaveValue(1)   // the box goes back to 1 for the next item

    await user.type(qtyBox, '9{Enter}')   // more than the 5 in stock: refused, the line keeps 4
    expect(screen.getByLabelText(/qty for blenders/i)).toHaveValue(4)
  })

  it('takes "3*" as the quantity, then + / − and Delete on the line', async () => {
    const user = userEvent.setup()
    render(<SalesInvoice setup={setup} onClose={() => {}} />)
    await waitFor(() => expect(STOCK_ITEMS).toHaveLength(1))
    const search = screen.getByLabelText(/scan or search item/i)

    await user.type(search, '3*BLND-750{Enter}')
    const qty = screen.getByLabelText(/qty for blenders/i)
    expect(qty).toHaveValue(3)

    await user.type(search, '++-')
    expect(qty).toHaveValue(4)
    await user.keyboard('{Delete}')
    expect(await screen.findByText(/Are you sure you want to delete the item 'BLENDERS/)).toBeInTheDocument()   // asks first (correction #8)
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(await screen.findByText('No items on this bill')).toBeInTheDocument()
  })

  it('saves with Ctrl+S and with Enter in Cash tendered', async () => {
    const user = userEvent.setup()
    render(<SalesInvoice setup={setup} onClose={() => {}} />)
    await waitFor(() => expect(STOCK_ITEMS).toHaveLength(1))

    await scan(user, 'BLND-750')
    await user.keyboard('{Control>}s{/Control}')
    await waitFor(() => expect(posts()).toHaveLength(1))

    await scan(user, 'BLND-750')
    await user.keyboard('{F9}')
    expect(screen.getByLabelText(/cash tendered/i)).toHaveFocus()
    await user.keyboard('2000{Enter}')
    await waitFor(() => expect(posts()).toHaveLength(2))
  })

  it('keeps the bill locked while it is being saved, so a quick scan is not lost', async () => {
    const user = userEvent.setup()
    /** Answer. */
    let answer = () => {}
    render(<SalesInvoice setup={setup} onClose={() => {}} />)
    await waitFor(() => expect(STOCK_ITEMS).toHaveLength(1))
    fetchMock.mockImplementation(async (url, init) => {
      if (init?.method === 'POST') return new Promise(r => { answer = r })
      if (url.startsWith('/api/masters/items')) return json([ITEM])
      return json([])
    })

    await scan(user, 'BLND-750')
    await user.keyboard('{F10}')
    await waitFor(() => expect(posts()).toHaveLength(1))
    await user.type(screen.getByLabelText(/scan or search item/i), 'BLND-750{Enter}')

    expect(screen.getByLabelText(/qty for blenders/i)).toHaveValue(1)   // not 2: the scan waits
    expect(screen.getByLabelText(/scan or search item/i)).toHaveValue('BLND-750')   // kept to scan again
    await user.keyboard('{F10}')
    expect(posts()).toHaveLength(1)
    answer(json({ doc_no: '26/c10-0083718', status: 'SAVED', totals: { net: 1235, qty: 1 }, lines: [] }, 201))
  })

  it('opens a saved bill from Re-print / Edit to edit it, and saves the change as an update of the same bill', async () => {
    setAuthRights(['*'])
    const saved = { doc_no: '26/c10-0000001', date: todayIso(), time: '10:00:00', counter: 'C1', customer: 'CASH', salesperson: 'GURU', status: 'SAVED', payment_type: 'CASH',
      lines: [{ item_code: 'BLND-750', item_name: ITEM.name, qty: 2, rate: 1234.6, amount: 2469.2 }], totals: { qty: 2, net: 2469, discount: 0, points_redeemed: 0 }, payment: { cash: 2469, card: 0, upi: 0, credit: 0 } }
    const puts = []
    fetchMock.mockImplementation(async (url, init) => {
      if (init?.method === 'PUT') { puts.push([url, JSON.parse(String(init.body))]); return json({ ...saved, totals: { net: 1235, qty: 1 } }) }
      if (url.endsWith('/reprint')) return json({ invoice: saved })
      if (url.startsWith('/api/transactions/sales-invoice') && (!init?.method || init.method === 'GET')) return json([saved])
      if (url.startsWith('/api/masters/items')) return json([ITEM])
      if (url.startsWith('/api/masters/customers')) return json([CASH])
      if (url.startsWith('/api/sales-persons')) return json(['GURU', 'RAVI'])
      return json([])
    })
    const user = userEvent.setup()
    render(<SalesInvoice setup={setup} onClose={() => {}} />)
    await waitFor(() => expect(STOCK_ITEMS).toHaveLength(1))
    await user.click(screen.getByRole('button', { name: /Re-print/ }))
    await user.click((await screen.findAllByText('26/c10-0000001')).at(-1))   // the header's Last bill shows it too
    await user.click(await screen.findByRole('button', { name: 'Edit Bill' }))
    expect(await screen.findByText(/Editing bill 26\/c10-0000001/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Stop editing' })).toBeInTheDocument()
    await user.keyboard('{Control>}s{/Control}')
    await waitFor(() => expect(puts).toHaveLength(1))
    expect(puts[0][0]).toBe('/api/transactions/sales-invoice/26/c10-0000001')
    expect(puts[0][1]).toMatchObject({ date: saved.date, counter: 'C1', hold: false, lines: [{ item_code: 'BLND-750', bottles: 2 }] })
    expect(posts()).toHaveLength(0)   // an edit never creates a second bill
  })

  describe('F12 keys (Invoice Settings → Invoice Print Settings)', () => {
    /** With keys. */
    const withKeys = (keys) => fetchMock.mockImplementation(async (url, init) => {
      if (init?.method === 'POST') return json({ ...JSON.parse(String(init.body)), doc_no: '26/c10-0083718', status: 'SAVED', totals: { net: 1235, qty: 1 }, lines: [] }, 201)
      if (url.startsWith('/api/transactions/invoice-keys')) return json(keys)
      if (url.includes('/print/options')) return json({ designed: false, options: [], files: [], preferred: '', default: '', doc_name: 'Sales Invoice' })
      if (url.startsWith('/api/masters/items')) return json([ITEM])
      if (url.startsWith('/api/masters/customers')) return json([CASH])
      return json([])
    })

    it('F12 set to Save and Preview saves the bill and opens the preview', async () => {
      const user = userEvent.setup()
      withKeys({ f12: 'SPP', ctrl_f12: 'S', alt_f12: 'SP' })
      render(<SalesInvoice setup={setup} onClose={() => {}} />)
      await waitFor(() => expect(STOCK_ITEMS).toHaveLength(1))
      await scan(user, 'BLND-750')

      await user.keyboard('{F12}')

      await waitFor(() => expect(posts()).toHaveLength(1))
      expect(await screen.findByText(/Print .*26\/c10-0083718/)).toBeInTheDocument()
    })

    it('Ctrl+F12 set to Save saves the bill and prints nothing', async () => {
      const user = userEvent.setup()
      withKeys({ f12: 'SPP', ctrl_f12: 'S', alt_f12: 'SP' })
      render(<SalesInvoice setup={setup} onClose={() => {}} />)
      await waitFor(() => expect(STOCK_ITEMS).toHaveLength(1))
      await scan(user, 'BLND-750')

      await user.keyboard('{Control>}{F12}{/Control}')

      await waitFor(() => expect(posts()).toHaveLength(1))
      await new Promise(r => setTimeout(r, 150))
      expect(screen.queryByText(/Print .*26\/c10-0083718/)).toBeNull()
    })
  })
})
