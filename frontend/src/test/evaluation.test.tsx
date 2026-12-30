// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import labelResults from '../../../evals/results.json'
import photoResults from '../../../evals/photos/photo-results.json'
import pairsRun from '../../../evals/photo-pairs/photo-pairs-run.json'
import pairsSame from '../../../evals/photo-pairs/same-place.json'
import pairsTruth from '../../../evals/photo-pairs/truth.json'
import App from '../App'
import { inspection } from './inspection'

let answers: Record<string, unknown> = {}

beforeEach(() => {
  window.location.hash = '#/evaluation'
  answers = {
    '/api/evaluation': { results: labelResults },
    '/api/evaluation/photos': { results: photoResults },
    '/api/evaluation/photo-pairs': { results: null, truth: null, samePlace: null },
  }
  vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(answers[url] ?? inspection([]))))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.location.hash = ''
})
const section = async () => (await screen.findByRole('heading', { name: 'Photo check' })).parentElement!
const text = (e: HTMLElement) => e.textContent!.replace(/\s+/g, ' ')

test('the photo test is told in words and numbers from its file, above the official items', async () => {
  render(<App />)
  await screen.findByText(/marked first/)
  const said = text(await section())
  expect(said).toContain('On 18 photos that a person had marked first, it found 25 of 29 marked places.')
  expect(said).toContain('It pointed to 39 places. 21 of them matched a mark and 18 did not.')
  expect(said).toContain('On the 4 photos with nothing marked, it still pointed to something every time.')
  expect(said).not.toContain('demo pair')
  const names = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
  expect(names.indexOf('Photo check')).toBe(names.indexOf('Used while building the tool') - 1)
})

test.each([[null, 'doesn’t exist'], [{ photos: 18, all: { counts: { spots: { count: 25 } } } }, 'so nothing is shown']])(
  'without a usable photo result it says so and shows no number', async (results, why) => {
    answers['/api/evaluation/photos'] = { results }
    render(<App />)
    await screen.findByText(new RegExp(why))
    expect(text(await section())).not.toMatch(/\d/)
  })

test('the pairs are counted from the run, and an incomplete run shows no number', async () => {
  const run = (views: Record<number, string>) => ({ items: Object.entries(views).map(([item, view]) => ({ item: Number(item), status: 'ok', view })) })
  const [truth, samePlace] = [{ different_places: [4, 5, 6] }, { same_place: [1, 3] }]
  const views = { 1: 'different_spot', 3: 'same_spot', 4: 'different_spot', 5: 'same_spot', 6: 'readings_differ', 10: 'same_spot' }
  answers['/api/evaluation/photo-pairs'] = { truth, samePlace, results: run(views) }
  render(<App />)
  const said = (await screen.findByText(/demo pairs/)).parentElement!.textContent!.replace(/\s+/g, ' ')
  expect(said).toContain('In 3 demo pairs, the two photos show different places. The check called 1 of them the same spot.')
  expect(said).toContain('In 2 other pairs, both photos show the same place, though some show different parts of it. The check called 1 of them the same spot')
  for (const incomplete of [
    { truth, samePlace, results: run({ 1: 'same_spot', 3: 'same_spot', 4: 'same_spot', 5: 'same_spot' }) },
    { truth, samePlace: null, results: run(views) },
  ]) {
    cleanup()
    answers['/api/evaluation/photo-pairs'] = incomplete
    render(<App />)
    await screen.findByText(/don’t hold a result for every pair/)
    expect(screen.queryByText(/demo pairs/)).toBeNull()
  }
})

test('the saved run gives the numbers in the README', async () => {
  answers['/api/evaluation/photo-pairs'] = { results: pairsRun, truth: pairsTruth, samePlace: pairsSame }
  render(<App />)
  const said = (await screen.findByText(/demo pairs/)).parentElement!.textContent!.replace(/\s+/g, ' ')
  expect(said).toContain('In 10 demo pairs, the two photos show different places. The check called 0 of them the same spot.')
  expect(said).toContain('In 13 other pairs, both photos show the same place, though some show different parts of it. The check called 3 of them')
})
