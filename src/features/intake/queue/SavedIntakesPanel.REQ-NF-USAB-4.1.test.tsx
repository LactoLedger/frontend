import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderApp, seedSession } from '../../../test/renderApp'
import { queue } from './queueStore'
import { makeRecord } from './queueTestUtils'

// 1 failed record (the OLDEST) plus `extraSynced` sent ones (11 gives 12 in total).
async function seed(extraSynced = 11) {
  await queue.enqueue(
    makeRecord({
      status: 'failed',
      farmerLabel: '0001',
      lastError: { code: 404, message: 'Farmer not found or consent not recorded.' },
    }),
  )
  for (let i = 0; i < extraSynced; i += 1) {
    await queue.enqueue(
      makeRecord({ status: 'synced', farmerLabel: String(1000 + i), result: { nf: 1, snf: 2, payoutAmount: 3 } }),
    )
  }
  await seedSession()
  renderApp('/intake/new')
  return userEvent.setup()
}

const panel = async () => within(await screen.findByRole('region', { name: 'Saved Intakes' }))

describe('Saved Intakes pagination (REQ-NF-USAB-4.1)', () => {
  it('REQ-NF-USAB-4.1 shows 5 of 12 records, "Page 1 of 3" and "12 in total"', async () => {
    await seed()
    const p = await panel()
    expect(await p.findByText('Page 1 of 3')).toBeInTheDocument()
    expect(p.getByText('12 in total')).toBeInTheDocument()
    expect(p.getAllByRole('listitem')).toHaveLength(5)
  })

  it('REQ-NF-USAB-4.1 puts the oldest failed record on page 1, before sent ones', async () => {
    await seed()
    const p = await panel()
    const items = await p.findAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Farmer …0001')
    expect(items[0]).toHaveTextContent('Needs attention')
    expect(within(items[0]).getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('REQ-NF-USAB-4.1 Next shows the next records and Previous returns', async () => {
    const user = await seed()
    const p = await panel()
    await p.findByText('Page 1 of 3')
    await user.click(p.getByRole('button', { name: 'Next' }))
    expect(p.getByText('Page 2 of 3')).toBeInTheDocument()
    expect(p.queryByText(/Farmer …0001/)).not.toBeInTheDocument()
    await user.click(p.getByRole('button', { name: 'Next' }))
    expect(p.getAllByRole('listitem')).toHaveLength(2)
    await user.click(p.getByRole('button', { name: 'Previous' }))
    expect(p.getByText('Page 2 of 3')).toBeInTheDocument()
  })

  it('REQ-NF-USAB-4.1 changing the page size goes back to page 1', async () => {
    const user = await seed()
    const p = await panel()
    await p.findByText('Page 1 of 3')
    await user.click(p.getByRole('button', { name: 'Next' }))
    expect(p.getByText('Page 2 of 3')).toBeInTheDocument()
    await user.selectOptions(p.getByLabelText('Per page'), '10')
    expect(p.getByText('Page 1 of 2')).toBeInTheDocument()
    expect(p.getAllByRole('listitem')).toHaveLength(10)
    const options = Array.from((p.getByLabelText('Per page') as HTMLSelectElement).options).map((o) => o.value)
    expect(options).toEqual(['5', '10', '20'])
  })

  it('REQ-NF-USAB-4.1 hides the paging controls when 5 or fewer records exist', async () => {
    await seed(4)
    const p = await panel()
    expect(await p.findAllByRole('listitem')).toHaveLength(5)
    expect(p.queryByRole('navigation', { name: 'Pages' })).not.toBeInTheDocument()
  })

  it('REQ-NF-USAB-4.1 server values are shown as received', async () => {
    await seed(1)
    const p = await panel()
    expect(await p.findByText(/NF 1, SNF 2, Payout amount 3/)).toBeInTheDocument()
  })
})
