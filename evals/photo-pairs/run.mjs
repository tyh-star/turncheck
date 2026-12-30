#!/usr/bin/env node
// Runs the app's photo check once on every item that has a photo from both dates, and saves what came back.
// It presses the same button as a person does and changes nothing. The list of pairs that show different places
// is in truth.json. It was committed before this script ran.
//
//   node evals/photo-pairs/run.mjs [--port 8081]
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = join(HERE, 'photo-pairs-run.json')
const at = process.argv.indexOf('--port')
const url = `http://localhost:${at >= 0 ? process.argv[at + 1] : 8081}/api`
const git = (...args) => execFileSync('git', args, { cwd: HERE, encoding: 'utf8' }).trim()
const call = async (method, path) => {
  const response = await fetch(url + path, { method })
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`)
  return response.json()
}
const itemsNow = async () => (await call('GET', '/inspection')).rooms.flatMap((r) => r.items)
const wait = (ms) => new Promise((done) => setTimeout(done, ms))

if (existsSync(OUT)) throw new Error('There is already a result. This is run once.')
const pairs = (await itemsNow()).filter((i) => i.inPhotos.length > 0 && i.outPhotos.length > 0)
const missing = JSON.parse(readFileSync(join(HERE, 'truth.json'), 'utf8')).different_places.filter((n) => !pairs.some((i) => i.number === n))
if (missing.length > 0) throw new Error(`These items have no photo from both dates: ${missing.join(', ')}`)
if (pairs.some((i) => i.photoCheck)) throw new Error('Some of these photos were checked before. Use a new inspection.')

const attempts = async (item) => (await call('GET', '/ai-log'))
  .filter((a) => a.task === 'PHOTO_CHECK' && a.itemNumber === item.number)

/** One check of one item: two readings, each with at most one retry after a rejected answer. */
async function check(item) {
  const started = Date.now()
  await call('POST', `/items/${item.id}/photo-check`)
  for (;;) {
    await wait(300)
    const now = (await itemsNow()).find((i) => i.id === item.id)
    if (!now.checkingPhotos) return { now, seconds: Math.round((Date.now() - started) / 100) / 10 }
  }
}

async function measure(item) {
  let { now, seconds } = await check(item)
  // Only a call that failed for a technical reason is repeated, and only once.
  const retried = (await attempts(item)).some((a) => a.outcome === 'CALL_FAILED')
  if (retried) ({ now, seconds } = await check(item))
  const result = now.photoCheck
  const log = (await attempts(item)).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.reading - b.reading || a.number - b.number)
  return {
    item: item.number, room: item.room, name: item.name, move_in_note: item.inNote, move_out_note: item.outNote,
    status: result && result.status !== 'FAILED' ? 'ok' : 'failed',
    readings: result?.status ?? null,
    view: !result || result.status === 'FAILED' ? null : result.view?.toLowerCase() ?? 'readings_differ',
    message: result?.message ?? null, seconds, retried_after_failed_call: retried,
    findings: (result?.findings ?? []).map((f) => ({
      number: f.number, seen: f.seen, check: f.check, note_quote: f.noteQuote, seen_by_readings: f.readings, box: f.box,
    })),
    answers: log.map((a) => ({
      reading: a.reading, answer: a.number, outcome: a.outcome.toLowerCase(), used: a.current,
      failed_checks: a.failures.map((f) => f.detail), raw_output: a.rawOutput, stop_reason: a.stopReason, model: a.model,
    })),
  }
}

const started = new Date()
const results = []
const waiting = [...pairs]
await Promise.all(Array.from({ length: 4 }, async () => {
  while (waiting.length > 0) {
    const item = waiting.shift()
    results.push(await measure(item))
    console.log(`${results.length} of ${pairs.length}: item ${item.number} took ${results.at(-1).seconds} s`)
  }
}))
const finished = new Date()
writeFileSync(OUT, JSON.stringify({
  what: 'The photo check of the app, run once on every demo item with a photo from both dates. Four items at a time.',
  started_at: started.toISOString(), finished_at: finished.toISOString(), seconds: Math.round((finished - started) / 100) / 10,
  code_commit: git('rev-parse', 'HEAD'),
  photo_check_unchanged_since: git('diff', 'photo-freeze', '--', ':/src/main/java/app/turncheck/ai') === '' ? 'photo-freeze' : 'CHANGED',
  items: results.sort((a, b) => a.item - b.item),
}, null, 2) + '\n')
console.log(`Saved ${results.length} results after ${Math.round((finished - started) / 1000)} seconds.`)
