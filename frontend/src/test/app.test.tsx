// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from '../App'
import type { Item, PhotoCredit } from '../types'
import { checked, decided, finding, inspection, item, photo } from './inspection'

/** Stands in for the server: it keeps the saved items and answers like the real one. */
let saved: Item[] = []

beforeEach(() => {
  window.scrollTo = () => {}
  Element.prototype.scrollIntoView = () => {}
  vi.stubGlobal('fetch', async (url: string, options: RequestInit = {}) => {
    const entry = url.match(/^\/api\/items\/(\d+)\/move-out$/)
    if (entry && options.method === 'PUT') {
      const { rating, note } = JSON.parse(options.body as string)
      saved = saved.map((i) => (i.id === Number(entry[1]) ? item(i.number, i.room, i.name, { ...i, outRating: rating, outNote: note }) : i))
    }
    const decision = url.match(/^\/api\/items\/(\d+)\/decision$/)
    if (decision) saved = saved.map((i) => (i.id === Number(decision[1]) ? { ...i, decision: decided(JSON.parse(options.body as string).label) } : i))
    return new Response(JSON.stringify(inspection(saved)))
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.location.hash = ''
})

const room = () => (screen.getByRole('combobox') as HTMLSelectElement).value
/** Review shows one item. All of them are in the list. */
const list = () => within(screen.getByRole('navigation', { name: 'Items' }))
/** The buttons of the items. The names of the rooms are buttons too. */
const itemsIn = (part: HTMLElement) => within(part).getAllByRole('button').filter((b) => b.title)
const pick = (name: RegExp) => userEvent.click(list().getByRole('button', { name }))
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
  const noMoveIn = 'No move-in photo, so the photo can’t show whether this is new.'
  for (const page of ['report', 'move-out/Hallway']) {
    window.location.hash = `#/${page}`
    render(<App />)
    await screen.findAllByRole('img')
    expect(screen.getAllByText(/No photos/), page).toHaveLength(1)
    expect(screen.getAllByText(noMoveIn), page).toHaveLength(1)
    cleanup()
  }
  window.location.hash = '#/review'
  render(<App />)
  await screen.findByRole('article', { name: 'Coat shelf' })
  const said = () => [screen.queryAllByText(/No photos/).length, screen.queryAllByText(noMoveIn).length]
  expect(said()).toEqual([1, 0])
  await pick(/Lamp/)
  expect(said()).toEqual([0, 1])
  await pick(/Mirror/)
  expect(said()).toEqual([0, 0])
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

test('Review starts with the first open item, and a decision leads to the next one', async () => {
  const look = { outRating: 2, outNote: 'Bent', outPhotos: [photo('a')] }
  saved = [
    item(1, 'Hallway', 'Coat shelf', { ...look, decision: decided('DAMAGE') }),
    item(2, 'Hallway', 'Lamp', look),
    item(3, 'Office', 'Desk', { ...look, outNote: 'Scratched', decision: decided('NORMAL_WEAR'), photoCheck: checked([finding(1, 'a', 'Dark smudge')]) }),
  ]
  window.location.hash = '#/review'
  render(<App />)
  expect((await screen.findByRole('article')).querySelector('h2')!.textContent).toBe('Lamp')
  expect(screen.getByRole('status').textContent).toBe('2 of 3 decided')
  expect(itemsIn(screen.getByRole('navigation', { name: 'Items' })).map((b) => [b.getAttribute('aria-label'), b.getAttribute('aria-current')])).toEqual([
    ['Hallway, Coat shelf, Damage', 'false'], ['Hallway, Lamp, not decided', 'true'], ['Office, Desk, Normal wear, 1 place to look at', 'false'],
  ])

  await pick(/Desk/)
  const desk = within(screen.getByRole('article', { name: 'Desk' }))
  expect(desk.getByText('Scratched')).toBeTruthy()
  expect(desk.getByText('Final label').nextElementSibling!.textContent).toBe('Normal wear')
  expect(desk.getByText('Dark smudge')).toBeTruthy()
  await userEvent.click(desk.getByRole('button', { name: 'Next: Lamp' }))
  expect(screen.getByRole('article', { name: 'Lamp' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: /^Next/ })).toBeNull()
})

test('with the keyboard, the focus goes from a decision to Next and then to the name of the next item', async () => {
  saved = [item(1, 'Hallway', 'Coat shelf', { outRating: 2 }), item(2, 'Office', 'Desk', { outRating: 2 })]
  window.location.hash = '#/review'
  render(<App />)
  const user = userEvent.setup()
  const damage = await screen.findByRole('button', { name: /^Damage/ })
  expect(document.activeElement).toBe(document.body)
  damage.focus()
  await user.keyboard('{Enter}')
  const next = await screen.findByRole('button', { name: 'Next: Desk' })
  await waitFor(() => expect(document.activeElement).toBe(next))
  await user.keyboard('{Enter}')
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Desk' }))
  // Enter again must not decide anything.
  await user.keyboard('{Enter}')
  expect(saved.map((i) => i.decision?.finalLabel)).toEqual(['DAMAGE', undefined])
})

test('the list in Review holds every item: unsafe ones first, then room by room, with those that need a label on top', async () => {
  saved = [
    item(1, 'Hallway', 'Door'),
    item(2, 'Hallway', 'Coat shelf', { outRating: 2, outNote: 'Bent' }),
    item(3, 'Hallway', 'Smoke alarm', { outRating: 1, outNote: 'Gone' }),
    item(4, 'Hallway', 'Lamp', { outRating: 3, outNote: 'Dim' }),
    item(5, 'Office', 'Mirror', { outRating: 4, outNote: 'Chipped' }),
    item(6, 'Office', 'Desk', { outRating: 4 }),
    item(7, 'Office', 'Window', { outRating: 5 }),
    item(8, 'Office', 'Walls', { inRating: null, outRating: 3 }),
    item(9, 'Cellar', 'Shelf'),
    item(10, 'Cellar', 'Lamp', { outRating: 4 }),
    item(11, 'Attic', 'Hatch', { outRating: 4 }),
  ]
  window.location.hash = '#/review'
  render(<App />)
  await screen.findByRole('article')
  expect(list().getAllByRole('region').map((group) => [
    textOf(within(group).getByRole('heading')), itemsIn(group).map((b) => b.title).join('; '),
  ])).toEqual([
    ['Unsafe 0 of 1 decided', 'Hallway, Smoke alarm'],
    ['Hallway 0 of 2 decided', 'Hallway, Coat shelf; Hallway, Lamp; Hallway, Door'],
    ['Office 0 of 1 decided', 'Office, Mirror; Office, Desk; Office, Window; Office, Walls'],
    ['Cellar 1 not entered', 'Cellar, Shelf; Cellar, Lamp'],
    ['Attic nothing to decide', 'Attic, Hatch'],
  ])
  expect(itemsIn(list().getByRole('region', { name: 'Office' })).slice(1).map(textOf)).toEqual(['Deskno change', 'Windowgot better', 'Wallscan’t compare'])

  // A room's name leads to its first item without a decision.
  await userEvent.click(list().getByRole('button', { name: /^Office 0 of 1/ }))
  expect(within(screen.getByRole('article')).getByRole('heading', { level: 2 }).textContent).toBe('Mirror')
})

test('the place for a move-out photo is there until a photo is added, by click or by drop', async () => {
  const sent: FormData[] = []
  const answer = fetch
  vi.stubGlobal('fetch', async (url: string, options: RequestInit = {}) => {
    if (url === '/api/items/1/photos') {
      sent.push(options.body as FormData)
      saved = [item(1, 'Hallway', 'Coat shelf', { outPhotos: [photo('a')] })]
    }
    return answer(url, options)
  })
  saved = [item(1, 'Hallway', 'Coat shelf')]
  window.location.hash = '#/move-out/Hallway'
  render(<App />)
  const place = await screen.findByRole('button', { name: 'Add move-out photo of Coat shelf' })
  expect(place.textContent).toContain('Add photo')
  expect(screen.queryByRole('button', { name: /with AI$/ })).toBeNull()

  fireEvent.drop(place, { dataTransfer: { files: [new File(['x'], 'shelf.jpg', { type: 'image/jpeg' })] } })
  await screen.findByRole('img', { name: 'Coat shelf, move-out photo 1' })
  expect(sent).toHaveLength(1)
  expect((sent[0].get('file') as File).name).toBe('shelf.jpg')
  expect(screen.getByRole('button', { name: 'Add move-out photo of Coat shelf' }).textContent).toBe('Add another photo')
  expect(screen.getByRole('button', { name: 'Check photo of Coat shelf with AI' })).toBeTruthy()
})

test('an enlarged photo stays on the page, leads to the other date and closes', async () => {
  // The test browser has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }
  saved = [item(1, 'Hallway', 'Coat shelf', { inPhotos: [photo('a')], outPhotos: [photo('b')] })]
  window.location.hash = '#/move-out/Hallway'
  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: 'Coat shelf, move-out photo 1' }))
  const large = within(screen.getByRole('dialog', { name: 'Coat shelf, enlarged photo' }))
  expect(large.getByRole('img', { name: 'Coat shelf, Move-out' }).getAttribute('src')).toContain('/b')
  fireEvent.click(large.getByRole('button', { name: 'Move-in' }))
  expect(large.getByRole('img', { name: 'Coat shelf, Move-in' }).getAttribute('src')).toContain('/a')
  fireEvent.click(large.getByRole('button', { name: 'Close' }))
  expect(screen.queryByRole('dialog')).toBeNull()
})
