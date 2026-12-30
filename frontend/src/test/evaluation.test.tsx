// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import labelResults from '../../../evals/results.json'
import photoResults from '../../../evals/photos/photo-results.json'
import App from '../App'
import { inspection } from './inspection'

let answers: Record<string, unknown> = {}

beforeEach(() => {
  window.location.hash = '#/evaluation'
  answers = {
    '/api/evaluation': { results: labelResults },
    '/api/evaluation/photos': { results: photoResults },
    '/api/evaluation/photo-pairs': { results: null, truth: null },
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
  const truth = { different_places: [4, 5, 6] }
  answers['/api/evaluation/photo-pairs'] = { truth, results: run({ 3: 'same_spot', 4: 'different_spot', 5: 'same_spot', 6: 'readings_differ' }) }
  render(<App />)
  const said = (await screen.findByText(/demo pairs/)).textContent!.replace(/\s+/g, ' ')
  expect(said).toContain('In 3 demo pairs, the two photos show different places. The check called 1 of them the same spot.')
  cleanup()
  answers['/api/evaluation/photo-pairs'] = { truth, results: run({ 4: 'different_spot', 5: 'same_spot' }) }
  render(<App />)
  await screen.findByText(/don’t hold a result for every pair/)
  expect(screen.queryByText(/demo pairs/)).toBeNull()
})
