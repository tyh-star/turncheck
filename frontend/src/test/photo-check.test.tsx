// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from '../App'
import { onlyAddsWords, placeTags } from '../parts/PhotoCheck'
import type { Inspection, Item } from '../types'
import { checked, finding, inspection, item, photo } from './inspection'

let saved: Item[] = []
let more: Partial<Inspection> = {}
let sent: { method: string; url: string; body: any }[] = []

beforeEach(() => {
  window.scrollTo = () => {}
  Element.prototype.scrollIntoView = () => {}
  sent = []
  more = {}
  vi.stubGlobal('fetch', async (url: string, options: RequestInit = {}) => {
    const { method = 'GET' } = options
    const body = options.body ? JSON.parse(options.body as string) : undefined
    if (method !== 'GET') sent.push({ method, url, body })
    const [, id, rest] = url.match(/^\/api\/items\/(\d+)\/(.+)$/) ?? []
    const change = (next: (i: Item) => Partial<Item>) => {
      saved = saved.map((i) => (i.id === Number(id) ? item(i.number, i.room, i.name, { ...i, ...next(i) }) : i))
    }
    if (rest === 'move-out') {
      change((i) => ({
        outRating: body.rating, outNote: body.note,
        photoCheck: i.photoCheck && onlyAddsWords(i.outNote, body.note)
          ? { ...i.photoCheck, findings: i.photoCheck.findings.map((f) => (body.addedFindings.includes(f.id) ? { ...f, state: 'ADDED' } : f)) } : null,
        outNoteFromPhotoCheck: i.outNoteFromPhotoCheck || body.addedFindings.length > 0,
      }))
    }
    const close = rest?.match(/^findings\/(\d+)\/close$/)
    if (close) {
      change((i) => ({ photoCheck: { ...i.photoCheck!, findings: i.photoCheck!.findings.map((f) => (f.id === Number(close[1]) ? { ...f, state: 'CLOSED' } : f)) } }))
    }
    return new Response(JSON.stringify(inspection(saved, more)))
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.location.hash = ''
})

const open = (page: string) => {
  window.location.hash = `#/${page}`
  render(<App />)
  return userEvent.setup()
}
const outlines = () => [...document.querySelectorAll<HTMLElement>('[data-outline]')]
const findingTexts = () => within(screen.getByRole('region', { name: 'Photo check of Coat shelf' })).getAllByRole('listitem').map((li) => li.textContent!)
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

test('nothing is sent to the AI before the button is pressed', async () => {
  saved = [item(1, 'Hallway', 'Coat shelf', { outRating: 4, outPhotos: [photo('a')] })]
  const user = open('move-out/Hallway')
  const button = await screen.findByRole('button', { name: 'Check photo of Coat shelf with AI' })
  expect(screen.getByText(/The photos and notes are sent to the AI\./)).toBeTruthy()
  expect(sent).toEqual([])
  await user.click(button)
  await waitFor(() => expect(sent.map((s) => s.url)).toEqual(['/api/items/1/photo-check']))
})

test('on the phone, an added finding waits in the note until the person saves it', async () => {
  saved = [item(1, 'Hallway', 'Coat shelf', {
    outRating: 4, outNote: 'Dusty', outPhotos: [photo('a')],
    photoCheck: checked([finding(1, 'a', 'Bracket hangs down'), finding(2, 'a', 'Dark smudge')]),
  })]
  const user = open('move-out/Hallway')
  await user.click(await screen.findByRole('button', { name: 'Add finding 1 of Coat shelf to the note' }))
  const note = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Note' })
  expect(note.value).toBe('Dusty. Bracket hangs down')
  await user.type(note, ' on the left')
  await user.tab()
  await wait(900)
  expect(sent).toEqual([])
  expect(screen.queryByText(/Saving also clears/)).toBeNull()
  const [first, second] = findingTexts()
  expect(first).toContain('In the note, not saved yet.')
  expect(first).not.toContain('Not in the note')
  expect(second).toContain('Not in the note')

  await user.click(screen.getByRole('button', { name: 'Save note' }))
  await waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0].body).toMatchObject({ rating: 4, note: 'Dusty. Bracket hangs down on the left', addedFindings: [1] })
  await waitFor(() => expect(findingTexts()[0]).toContain('Added to the note.'))
  expect(outlines().map((o) => o.dataset.outline)).toEqual(['2'])

  await user.click(screen.getByRole('button', { name: 'Add finding 2 of Coat shelf to the note' }))
  await user.click(screen.getByRole('button', { name: 'Save note' }))
  await waitFor(() => expect(sent).toHaveLength(2))
  expect(sent[1].body).toMatchObject({ note: 'Dusty. Bracket hangs down on the left. Dark smudge', addedFindings: [2] })
  expect(await screen.findByText('Every finding is added or closed.')).toBeTruthy()
  expect(outlines()).toEqual([])
})

test('changing the old note clears the findings, and the page says so first', async () => {
  saved = [item(1, 'Hallway', 'Coat shelf', {
    outRating: 4, outNote: 'Dusty', outPhotos: [photo('a')], photoCheck: checked([finding(1, 'a', 'Bracket hangs down'), finding(2, 'a', 'Dark smudge')]),
  })]
  const user = open('move-out/Hallway')
  await user.click(await screen.findByRole('button', { name: 'Add finding 1 of Coat shelf to the note' }))
  const note = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Note' })
  await user.clear(note)
  await user.type(note, 'Clean. Bracket hangs down')
  expect(screen.getByText(/Saving also clears the finding you haven’t used, because the old note changed/)).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Save note' }))
  await waitFor(() => expect(outlines()).toEqual([]))
  expect(saved[0].photoCheck).toBeNull()
})

test('in Review, a finding that quotes the old note stays when another one is added', async () => {
  saved = [item(1, 'Hallway', 'Coat shelf', {
    outRating: 3, outNote: 'Bracket bent', outPhotos: [photo('a')],
    photoCheck: checked([finding(1, 'a', 'Bent bracket', { noteQuote: 'Bracket bent' }), finding(2, 'a', 'Dark smudge')]),
  })]
  const user = open('review')
  await user.click(await screen.findByRole('button', { name: 'Add finding 2 of Coat shelf to the note' }))
  expect(screen.queryByText(/Saving also clears/)).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Save note' }))
  await waitFor(() => expect(saved[0].outNote).toBe('Bracket bent. Dark smudge'))
  await waitFor(() => expect(findingTexts()[1]).toContain('Added to the note.'))
  expect(findingTexts()[0]).toContain('Already in the note: “Bracket bent”')
  expect(outlines().map((o) => o.dataset.outline)).toEqual(['1'])
})

test('only whole words count as the old note', () => {
  for (const after of ['Dust', 'Dust.', 'Dust, and a dent', 'Dent. Dust', 'Old Dust everywhere']) expect(onlyAddsWords('Dust', after), after).toBe(true)
  for (const after of ['Dusty', 'Sawdust', 'Dirt', '', 'Dust-free']) expect(onlyAddsWords('Dust', after), after).toBe(false)
  expect(onlyAddsWords('2 cm', '12 cm')).toBe(false)
  expect(onlyAddsWords('', 'Dust')).toBe(true)
})

test('on the phone, cancelling keeps the old note and the findings', async () => {
  saved = [item(1, 'Hallway', 'Coat shelf', { outRating: 4, outPhotos: [photo('a')], photoCheck: checked([finding(1, 'a', 'Bracket hangs down')]) })]
  const user = open('move-out/Hallway')
  await user.click(await screen.findByRole('button', { name: /^Add finding 1/ }))
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Note' }).value).toBe('')
  expect(await screen.findByRole('button', { name: /^Add finding 1/ })).toBeTruthy()
  expect(saved[0].outNote).toBe('')
})

test('a note typed while the photo is being read waits, so it does not throw the result away', async () => {
  saved = [item(1, 'Hallway', 'Coat shelf', { outRating: 4, outPhotos: [photo('a')], checkingPhotos: true })]
  const user = open('move-out/Hallway')
  await user.type(await screen.findByRole('textbox', { name: 'Note' }), 'Dusty')
  await wait(900)
  expect(sent).toEqual([])
  saved = [item(1, 'Hallway', 'Coat shelf', { ...saved[0], checkingPhotos: false, photoCheck: checked([]) })]
  await waitFor(() => expect(saved[0].outNote).toBe('Dusty'), { timeout: 3000 })
})

test('Review shows where to look, what to check and what the note already says', async () => {
  saved = [item(1, 'Hallway', 'Coat shelf', {
    outRating: 3, outNote: 'Bracket bent', inPhotos: [photo('in')], outPhotos: [photo('a'), photo('b')],
    photoCheck: checked([
      finding(1, 'b', 'Bent bracket on the left', { noteQuote: 'Bracket bent' }),
      finding(2, 'a', 'Dark smudge', { readings: 1 }),
    ], { view: 'DIFFERENT_SPOT' }),
  })]
  const user = open('review')
  const check = within(await screen.findByRole('region', { name: 'Photo check of Coat shelf' }))
  const [first, second] = check.getAllByRole('listitem').map((li) => li.textContent!)
  expect(first).toContain('Photo 2: Bent bracket on the left')
  expect(first).toContain('Check: Feel the edge')
  expect(first).toContain('Already in the note: “Bracket bent”')
  expect(first).not.toContain('Only one reading saw this')
  expect(second).toContain('Not in the note')
  expect(second).toContain('Only one reading saw this')
  expect(check.getByText('The AI can’t tell that both photos show the same spot, so it doesn’t say what is new.')).toBeTruthy()

  expect(outlines().map((o) => [o.dataset.outline, o.style.left, o.style.top, o.style.width, o.style.height, o.parentElement!.querySelector('img')!.alt]))
    .toEqual([['2', '25%', '50%', '10%', '20%', 'Coat shelf, move-out photo 1'], ['1', '25%', '50%', '10%', '20%', 'Coat shelf, move-out photo 2']])

  await user.click(check.getByRole('button', { name: 'Nothing to add for finding 2 of Coat shelf' }))
  await waitFor(() => expect(outlines()).toHaveLength(1))
  expect(saved[0].outNote).toBe('Bracket bent')
})

test('in Review, an added finding becomes a note and the item gets a label like any other', async () => {
  saved = [item(1, 'Hallway', 'Coat shelf', { outRating: 4, outPhotos: [photo('a')], photoCheck: checked([finding(1, 'a', 'Bracket hangs down')]) })]
  const user = open('review')
  await screen.findByRole('heading', { name: /^No change/ })
  await user.click(screen.getByRole('button', { name: 'Add finding 1 of Coat shelf to the note' }))
  expect(sent).toEqual([])
  await user.click(screen.getByRole('button', { name: 'Save note' }))
  await screen.findByRole('heading', { name: /^Same rating, new note/ })
  expect(sent[0].body).toEqual({ rating: 4, note: 'Bracket hangs down', couldNotCheck: false, addedFindings: [1] })
  expect(screen.getByText('Words were added to this note after a photo check.')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Suggest a label for Coat shelf' })).toBeTruthy()
})

test('the report never shows a finding, only how many are open, and can still be finalized', async () => {
  saved = [item(1, 'Hallway', 'Coat shelf', { outRating: 4, outPhotos: [photo('a')], photoCheck: checked([finding(1, 'a', 'Bracket hangs down'), finding(2, 'a', 'Dark smudge')]) })]
  open('report')
  expect(await screen.findByText(/2 photo findings still open/)).toBeTruthy()
  expect(outlines()).toEqual([])
  expect(document.body.textContent).not.toMatch(/Bracket hangs down|Dark smudge|Feel the edge/)
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Finalize report' }).disabled).toBe(false)
})

test('Review says what the underlined words are once there are any', async () => {
  const reading = (number: number) => ({ number, status: 'LABELLED', label: 'DAMAGE', reason: 'It is bent.', quotes: ['Bent'], message: null, rejectedAnswers: 0 })
  const suggestion = { id: 1, status: 'SUGGESTED', label: 'DAMAGE', message: null, model: 'test', createdAt: '2026-01-02T10:00:00Z', readings: [reading(1), reading(2)] } as unknown as Item['suggestion']
  const said = 'Underlined words are the first reading’s evidence.'
  saved = [item(1, 'Hallway', 'Lamp', { outRating: 2, outNote: 'Bent' })]
  open('review')
  await screen.findByRole('heading', { name: /^Got worse/ })
  expect(screen.queryByText(said)).toBeNull()
  cleanup()
  saved = saved.map((i) => ({ ...i, suggestion }))
  open('review')
  expect(await screen.findByText('Two readings agree.')).toBeTruthy()
  expect(screen.getByText(said)).toBeTruthy()
  expect([...document.querySelectorAll('mark')].map((m) => m.textContent)).toEqual(['Bent'])
})

test('a missing reading, a failed check and a missing key are all said plainly', async () => {
  const photos = { outRating: 3, outNote: 'Bent', outPhotos: [photo('a')] }
  saved = [
    item(1, 'Hallway', 'Coat shelf', { ...photos, photoCheck: checked([finding(1, 'a', 'Dent', { readings: 1 })], { status: 'ONE_READING', message: 'The AI did not answer in time.' }) }),
    item(2, 'Hallway', 'Lamp', { ...photos, photoCheck: checked([], { status: 'FAILED', view: null, message: 'The API could not be reached.' }) }),
    item(3, 'Hallway', 'Door', { ...photos, photoCheck: checked([]) }),
  ]
  let user = open('review')
  const region = async (name: string) => {
    await user.click(await screen.findByRole('button', { name: new RegExp(`^Hallway, ${name}`) }))
    return screen.getByRole('region', { name: `Photo check of ${name}` }).textContent!
  }
  expect(await region('Coat shelf')).toContain('Only one of the two readings gave a result. The other one: The AI did not answer in time.')
  expect(await region('Coat shelf')).not.toContain('Only one reading saw this')
  expect(await region('Lamp')).toContain('The photo check failed: there is no result.The API could not be reached.Try again')
  expect(await region('Door')).toContain('The AI saw nothing to look at more closely. It can miss things.')

  cleanup()
  saved = [item(1, 'Hallway', 'Coat shelf', photos)]
  more = { ai: { available: false, model: '', running: false, done: 0, total: 0, waiting: 0 } }
  user = open('review')
  expect(await region('Coat shelf')).toBe('The photo check is unavailable because no API key is set.')
})

test('the numbers on a photo never cover each other, also on a narrow photo', () => {
  const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  const large = { x: 0.37, y: 0.26, w: 0.6, h: 0.55 }
  const sets = [
    [large, { x: 0.18, y: 0.05, w: 0.25, h: 0.19 }, { x: 0.38, y: 0.32, w: 0.08, h: 0.04 }],
    [large, large, large],
    [{ x: 0, y: 0, w: 1, h: 0.5 }, { x: 0, y: 0.5, w: 1, h: 0.5 }, { x: 0.4, y: 0.4, w: 0.1, h: 0.1 }],
  ]
  for (const shape of [0.46, 1, 1.78]) {
    for (const boxes of sets) {
      const [a, b, c] = placeTags(boxes, shape).map((t) => t.tag)
      expect([overlap(a, b), overlap(a, c), overlap(b, c)], `${shape} ${JSON.stringify(boxes)}`).toEqual([false, false, false])
    }
  }
})
