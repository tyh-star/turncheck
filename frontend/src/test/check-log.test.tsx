// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import App from '../App'
import type { LoggedAttempt } from '../types'
import { inspection, item } from './inspection'

const attempt = (id: number, more: Partial<LoggedAttempt>): LoggedAttempt => ({
  task: 'LABEL', id, itemNumber: id, room: 'Hallway', item: `Lamp ${id}`, reading: 1, number: 1, outcome: 'PASSED', rawOutput: '',
  stopReason: 'end_turn', model: 'test', failures: [], createdAt: '2026-01-02T10:00:00Z', current: true, ...more,
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.location.hash = ''
})

test('each answer is told in plain words, with the raw text behind a click', async () => {
  const label = '{"quotes":["Bent arm","2 years"],"reason":"The arm is bent.","label":"normal_wear"}'
  const places = JSON.stringify({ view: 'different_spot', findings: [{ photo: 'move_out_1', seen: 'Dark smudge', box: {}, check: 'Wipe it', note_quote: 'smudge' }] })
  const log = [
    attempt(1, { rawOutput: label }), attempt(2, { task: 'PHOTO_CHECK', rawOutput: places }),
    attempt(3, { outcome: 'REJECTED', rawOutput: '{"label":"tenant fault"}', failures: [{ check: 'label', detail: 'Not an allowed label.' }] }),
    attempt(4, { outcome: 'REJECTED', rawOutput: '{"quotes":[' }),
  ]
  vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(url.endsWith('ai-log') ? log : inspection([item(1, 'Hallway', 'Lamp')]))))
  window.location.hash = '#/check-log'
  render(<App />)
  await userEvent.click(await screen.findByRole('checkbox'))
  const [first, second, third, fourth] = screen.getAllByRole('article')
  expect(first.textContent).toContain('Label: Normal wearReason: The arm is bent.Quoted words: “Bent arm”, “2 years”')
  expect(second.textContent).toContain('It can’t tell that both photos show the same spot.Dark smudge Check: Wipe it Quoted from the note: “smudge”')
  expect(third.textContent).toContain('Not an allowed label.Label: “tenant fault”')
  expect(fourth.textContent).toContain('This answer doesn’t have the form that was asked for.')
  const raw = within(first).getByText('Show the raw answer').parentElement as HTMLDetailsElement
  expect(raw.open).toBe(false)
  expect(within(raw).getByText(label)).toBeTruthy()
})
