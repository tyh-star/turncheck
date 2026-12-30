// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from '../App'
import type { Item, PhotoCredit } from '../types'
import { checked, decided, finding, inspection, item, photo } from './inspection'

/** Stands in for the server: it keeps the saved items and answers like the real one. */
let saved: Item[] = []

beforeEach(() => {
  window.scrollTo = () => {}
  vi.stubGlobal('fetch', async (url: string, options: RequestInit = {}) => {
    const entry = url.match(/^\/api\/items\/(\d+)\/move-out$/)
    if (entry && options.method === 'PUT') {
      const { rating, note } = JSON.parse(options.body as string)
      saved = saved.map((i) => (i.id === Number(entry[1]) ? item(i.number, i.room, i.name, { ...i, outRating: rating, outNote: note }) : i))
    }
    return new Response(JSON.stringify(inspection(saved)))
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.location.hash = ''
})

const room = () => (screen.getByRole('combobox') as HTMLSelectElement).value
const textOf = (element: HTMLElement) => element.textContent!.replace(/\s+/g, ' ')

test('phone entry stays in the room when its last rating is set', async () => {
  saved = [item(1, 'Hallway', 'Coat shelf'), item(2, 'Office', 'Desk')]
  window.location.hash = '#/move-out'
  render(<App />)
  const user = userEvent.setup()

  await user.click(await screen.findByRole('button', { name: /^3/ }))
  await waitFor(() => expect(saved[0].outRating).toBe(3))
  await screen.findByText('Hallway is complete.')
  expect(room()).toBe('Hallway')
  await user.type(screen.getByRole('textbox', { name: 'Note' }), 'Shelf leans')
  await waitFor(() => expect(saved[0].outNote).toBe('Shelf leans'), { timeout: 2000 })
  expect(room()).toBe('Hallway')

  await user.click(screen.getByRole('button', { name: 'Next: Office' }))
  await waitFor(() => expect(room()).toBe('Office'))
})

test.each(['review', 'report'])('%s shows what was saved elsewhere since this tab was opened', async (page) => {
  saved = [item(1, 'Hallway', 'Coat shelf')]
  window.location.hash = '#/move-in'
  render(<App />)
  await screen.findByRole('heading', { name: 'Move-in record' })

  saved = [item(1, 'Hallway', 'Coat shelf', { outRating: 2, outNote: 'Bracket hangs loose' })]
  window.location.hash = `#/${page}`
  expect(await screen.findByText('Bracket hangs loose')).toBeTruthy()

  // The same goes for a second visit.
  window.location.hash = '#/move-in'
  await screen.findByRole('heading', { name: 'Move-in record' })
  saved = [item(1, 'Hallway', 'Coat shelf', { outRating: 2, outNote: 'Bracket is gone' })]
  window.location.hash = `#/${page}`
  expect(await screen.findByText('Bracket is gone')).toBeTruthy()
})

test('the report explains why more items have a label than got worse', async () => {
  saved = [
    item(1, 'Hallway', 'Coat shelf', { outRating: 2, outNote: 'Bent', decision: decided('DAMAGE') }),
    item(2, 'Hallway', 'Lamp', { outRating: 3, outNote: 'Dim', decision: decided('MAINTENANCE') }),
    item(3, 'Office', 'Mirror', { outRating: 4, outNote: 'Corner chipped', decision: decided('DAMAGE') }),
    item(4, 'Office', 'Desk', { outRating: 4, outNote: 'Same scratch', decision: decided('NO_NEW_ISSUE') }),
  ]
  window.location.hash = '#/report'
  render(<App />)
  const summary = (await screen.findByRole('heading', { name: 'Summary' })).parentElement!
  expect(textOf(summary)).toContain('3 items have a label: the 2 that got worse and 1 with the same rating (Office, Mirror).')
})

test('an unchanged item shows both notes in the report', async () => {
  saved = [item(1, 'Hallway', 'Coat shelf', {
    inNote: 'Small chip on the edge', outRating: 4, outNote: 'Chip on the edge, as before', decision: decided('NO_NEW_ISSUE'),
  })]
  window.location.hash = '#/report'
  render(<App />)
  const section = (await screen.findByRole('heading', { name: 'No change' })).parentElement!
  expect(within(section).getByText('Small chip on the edge')).toBeTruthy()
  expect(within(section).getByText('Chip on the edge, as before')).toBeTruthy()
})

test('a missing photo is only pointed out where it matters', async () => {
  const worse = { outRating: 2, outNote: 'Bent' }
  saved = [
    item(1, 'Hallway', 'Coat shelf', worse),
    item(2, 'Hallway', 'Lamp', { ...worse, outPhotos: [photo('a')] }),
    item(3, 'Hallway', 'Mirror', { ...worse, inPhotos: [photo('b')], outPhotos: [photo('c')] }),
  ]
  for (const page of ['review', 'report', 'move-out/Hallway']) {
    window.location.hash = `#/${page}`
    render(<App />)
    await screen.findAllByRole('img')
    expect(screen.getAllByText(/No photos/), page).toHaveLength(1)
    expect(screen.getAllByText('No move-in photo, so the photo can’t show whether this is new.'), page).toHaveLength(1)
    cleanup()
  }
})

const credit = (file: string, more: Partial<PhotoCredit> = {}): PhotoCredit => ({
  file, photographer: 'Ada Example', photographerLink: null, licence: 'CC BY 2.0', licenceLink: 'https://licence.example/by',
  source: `https://photos.example/${file}`, cropped: false, ...more,
})

test('the report credits each photographer in it, and links nowhere else', async () => {
  const old = { photographer: 'zoe', photographerLink: 'https://zoe.example/', licence: 'Public domain', licenceLink: 'https://licence.example/pd' }
  saved = [
    item(1, 'Hallway', 'Coat shelf', { inPhotos: [photo('n', { standIn: credit('n', { photographer: 'Not Shown' }) })] }),
    item(2, 'Hallway', 'Lamp', { outRating: 2, outNote: 'Bent', inPhotos: [photo('a', { standIn: credit('a', old) })], outPhotos: [photo('b', { standIn: credit('b', { cropped: true }) })] }),
    item(3, 'Office', 'Desk', { outRating: 2, outNote: 'Bent', inPhotos: [photo('c', { standIn: credit('c') })], outPhotos: [photo('d', { standIn: credit('d') })] }),
    item(4, 'Office', 'Door', { outRating: 2, outNote: 'Bent', inPhotos: [photo('e')], outPhotos: [photo('f', { standIn: credit('f', { licence: 'CC BY 4.0', cropped: true }) })] }),
  ]
  window.location.hash = '#/report'
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'What got worse or is new' })).toBeTruthy()
  const credits = within((await screen.findByRole('heading', { name: 'Photo credits' })).parentElement!)
  expect(credits.getAllByRole('listitem').map(textOf)).toEqual([
    'Ada Example, CC BY 2.0: items 2, 3. Some are cropped.',
    'Ada Example, CC BY 4.0: item 4. Cropped.',
    'zoe, Public domain: item 2.',
  ])
  expect(credits.getByText('They stand in for the made-up apartment. What each pair really shows: demo/photos/SOURCES.md in the code.')).toBeTruthy()
  const links = within(screen.getByRole('main')).getAllByRole('link').map((a) => a.getAttribute('href'))
  expect(links).toEqual([
    'https://licence.example/by', 'https://photos.example/b', 'https://photos.example/c',
    'https://licence.example/by', 'https://photos.example/f',
    'https://zoe.example/', 'https://licence.example/pd', 'https://photos.example/a',
  ])
})

test('photos are called stand-ins only when they are', async () => {
  const said = 'The photos are stand-ins from other places. They don’t show this apartment.'
  for (const standIn of [credit('a'), null]) {
    saved = [item(1, 'Hallway', 'Coat shelf', { outRating: 2, outNote: 'Bent', inPhotos: [photo('a', { standIn })] })]
    for (const page of ['move-in', 'review']) {
      window.location.hash = `#/${page}`
      render(<App />)
      await screen.findByRole('img')
      expect(screen.queryAllByText(said), page).toHaveLength(standIn ? 1 : 0)
      cleanup()
    }
    window.location.hash = '#/report'
    render(<App />)
    await screen.findByRole('img')
    expect(screen.queryAllByRole('heading', { name: 'Photo credits' })).toHaveLength(standIn ? 1 : 0)
    cleanup()
  }
})

test('a decided item is one line in Review until it is shown again or has an open finding', async () => {
  const look = { outRating: 2, outNote: 'Bent', outPhotos: [photo('a')] }
  saved = [
    item(1, 'Hallway', 'Coat shelf', { ...look, decision: decided('DAMAGE') }),
    item(2, 'Hallway', 'Lamp', look),
    item(3, 'Office', 'Desk', { ...look, decision: decided('DAMAGE'), photoCheck: checked([finding(1, 'a', 'Dark smudge')]) }),
  ]
  window.location.hash = '#/review'
  render(<App />)
  const user = userEvent.setup()
  const heading = (await screen.findByRole('heading', { name: 'Hallway, Coat shelf' })).parentElement!
  expect(textOf(heading)).toBe('Hallway, Coat shelfDamageShow')
  expect(screen.getAllByRole('article').map((a) => a.querySelector('h3')!.textContent)).toEqual(['Lamp', 'Desk'])

  await user.click(screen.getByRole('button', { name: 'Show Hallway, Coat shelf' }))
  expect(within(screen.getByRole('article', { name: 'Coat shelf' })).getByText('Bent')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Hide Hallway, Coat shelf' }))
  expect(screen.queryByRole('article', { name: 'Coat shelf' })).toBeNull()
})

test('the review page has one row of links to its sections, with their counts', async () => {
  saved = [
    item(1, 'Hallway', 'Smoke alarm', { outRating: 1, outNote: 'Gone' }),
    item(2, 'Hallway', 'Coat shelf', { outRating: 2, outNote: 'Bent' }),
    item(3, 'Hallway', 'Lamp', { outRating: 3, outNote: 'Dim' }),
    item(4, 'Office', 'Mirror', { outRating: 4, outNote: 'Chipped' }),
  ]
  window.location.hash = '#/review'
  render(<App />)
  const row = await screen.findByRole('navigation', { name: 'Sections' })
  expect(within(row).getAllByRole('link').map(textOf)).toEqual(['Unsafe 1', 'Got worse 2', 'Same rating 1'])
  let shown = ''
  Element.prototype.scrollIntoView = function () { shown = this.querySelector('h2')!.textContent! }
  await userEvent.click(within(row).getByRole('link', { name: 'Got worse 2' }))
  expect(shown).toBe('Got worse (2)')
  expect(window.location.hash).toBe('#/review')
})
