// The bill's item search: an item with no stock is never listed, and its exact code adds nothing else in its place.
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ItemSearchBox from './ItemSearchBox'
import { STOCK_ITEMS } from '../../data/stockData'

const item = (code, clQty) => ({ code, clQty, brand: '', name: `Item ${code}`, shortName: code, pkg: '', rate: 10, active: true, aliases: [] })

/** The box with its own text. */
function Box(props) {
  const [value, setValue] = useState('')
  return <ItemSearchBox id="s" value={value} onChange={setValue} {...props} />
}

describe('ItemSearchBox with an item out of stock', () => {
  beforeEach(() => STOCK_ITEMS.splice(0, STOCK_ITEMS.length, item('2', 0), item('22', 5)))

  it('leaves it out of the list, and Enter on its exact code picks nothing else', async () => {
    const user = userEvent.setup()
    const onPick = vi.fn(), onEnterNoMatch = vi.fn()
    render(<Box onPick={onPick} onEnterNoMatch={onEnterNoMatch} />)
    await user.type(screen.getByRole('combobox'), '2')
    expect(screen.getAllByRole('option')).toHaveLength(1)
    await user.keyboard('{Enter}')
    expect(onPick).not.toHaveBeenCalled()
    expect(onEnterNoMatch).toHaveBeenCalled()
    await user.keyboard('{ArrowDown}{Enter}')
    expect(onPick.mock.calls[0][0].code).toBe('22')
  })
})
