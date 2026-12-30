// Party records window: the column headings stay table cells, so each one sits above its own column.
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PartyRecords from './PartyRecords'

afterEach(() => vi.unstubAllGlobals())

describe('PartyRecords', () => {
  it('shows the headings in one row above the columns', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ columns: [{ key: 'CName' }, { key: 'CDesig' }], rows: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } })))
    render(<PartyRecords party="suppliers" code="S1" name="Supplier" canEdit onClose={() => {}} />)
    const name = await screen.findByRole('columnheader', { name: 'Name' })
    expect(name).not.toHaveClass('block')
    expect(name.parentElement).toContainElement(screen.getByRole('columnheader', { name: 'Designation' }))
  })
})
