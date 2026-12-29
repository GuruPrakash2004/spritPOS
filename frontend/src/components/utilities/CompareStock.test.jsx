// Tests for Compare Stock: comparing without both sheets is shown inline (no popup), and two .xlsx sheets are
// compared after the waiting popup with the desktop statuses.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toastStore } from '../common/toastStore'
import CompareStock from './CompareStock'
import { xlsxFile } from '../../test/xlsxFile'

beforeEach(() => { vi.spyOn(toastStore, 'defer').mockResolvedValue(true) })
afterEach(() => vi.restoreAllMocks())

/** Sheet. */
const sheet = (name, ...lines) => xlsxFile(['Item Code,Item Name,Closing Qty,Value', ...lines], name)

describe('CompareStock', () => {
  it('asks for both sheets inline', async () => {
    const user = userEvent.setup()
    render(<CompareStock />)
    await user.click(screen.getByRole('button', { name: /compare stocks/i }))
    expect(screen.getByText('Pick the Old stock sheet')).toBeInTheDocument()
    expect(screen.getByText('Pick the New stock sheet')).toBeInTheDocument()
    expect(toastStore.defer).not.toHaveBeenCalled()
  })

  it('compares two sheets', async () => {
    const user = userEvent.setup()
    render(<CompareStock />)
    fireEvent.change(screen.getByLabelText('Import Old stock sheet'), { target: { files: [sheet('old.xlsx', 'A,Alpha,5,50', 'B,Beta,2,20')] } })
    fireEvent.change(screen.getByLabelText('Import New stock sheet'), { target: { files: [sheet('new.xlsx', 'A,Alpha,5,50', 'B,Beta,3,30', 'C,Gamma,1,1')] } })
    await screen.findByText('new.xlsx')
    await user.click(screen.getByRole('button', { name: /compare stocks/i }))
    expect(await screen.findByText('Qty Mismatch Value Mismatch')).toBeInTheDocument()
    expect(screen.getByText('Item Not found (Old)')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('Alpha')).not.toBeInTheDocument())   // matching items hidden
  })
})
