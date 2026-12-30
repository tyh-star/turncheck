#!/usr/bin/env node
// Fills a TurnCheck inspection for recording a demo. The Entrance room stays empty, and no label is suggested
// or decided. It uses the same HTTP endpoints as the app's screens and never opens the database.
//
//   node scripts/demo-setup.mjs "path/to/workbook.xlsx" [--port 8080]
//     Starts the app on a new folder in demo-data, imports the workbook, fills it and leaves the app running.
//
//   node scripts/demo-setup.mjs "path/to/workbook.xlsx" --after-import [--port 8080]
//     Fills the app that is already running, right after the same workbook was imported by hand.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, openSync, readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateRawSync } from 'node:zlib'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PHOTOS = join(ROOT, 'demo', 'photos')
const LEFT_EMPTY = 'Entrance'
const started = Date.now()
let app = null
let dataDir = ''

class Problem extends Error {}
const check = (ok, message) => { if (!ok) throw new Problem(message) }

// ---- the workbook ----

/** Reads the files inside an .xlsx, which is a zip archive. */
function unzip(bytes) {
  const end = bytes.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'))
  check(end >= 0, 'This is not an .xlsx workbook.')
  const files = new Map()
  let at = bytes.readUInt32LE(end + 16)
  for (let n = bytes.readUInt16LE(end + 10); n > 0; n--) {
    const [method, size] = [bytes.readUInt16LE(at + 10), bytes.readUInt32LE(at + 20)]
    const [name, extra, comment] = [28, 30, 32].map((o) => bytes.readUInt16LE(at + o))
    const local = bytes.readUInt32LE(at + 42)
    const from = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28)
    const data = bytes.subarray(from, from + size)
    files.set(bytes.toString('utf8', at + 46, at + 46 + name), () => (method === 0 ? data : inflateRawSync(data)).toString('utf8'))
    at += 46 + name + extra + comment
  }
  return files
}

const plain = (xml) => xml.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(lt|gt|quot|apos|amp));/gi, (_, hex, dec, name) =>
  hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec))
    : { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[name.toLowerCase()])
const texts = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => plain(m[1])).join('')
const attribute = (tag, name) => plain(tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? '')

/** The Move-out tab as rows, found by its name and column headings. */
function moveOutRows(file) {
  const files = unzip(readFileSync(file))
  const read = (name) => { check(files.has(name), `The workbook has no ${name}.`); return files.get(name)() }
  const sheet = [...read('xl/workbook.xml').matchAll(/<sheet\s[^>]*>/g)].map((m) => m[0]).find((t) => attribute(t, 'name') === 'Move-out')
  check(sheet, 'The workbook has no Move-out tab.')
  const link = [...read('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\s[^>]*>/g)].map((m) => m[0])
    .find((t) => attribute(t, 'Id') === attribute(sheet, 'r:id'))
  const target = attribute(link, 'Target')
  const xml = read(target.startsWith('/') ? target.slice(1) : 'xl/' + target)
  const shared = files.has('xl/sharedStrings.xml')
    ? [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1])) : []
  const rows = [...xml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)].map((row) => {
    const cells = {}
    for (const [, tag, inside = ''] of row[1].matchAll(/<c(\s[^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const value = plain(inside.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? '')
      const type = attribute(tag, 't')
      cells[attribute(tag, 'r').replace(/\d+/g, '')] = type === 's' ? shared[Number(value)] : type === 'inlineStr' ? texts(inside) : value
    }
    return cells
  })
  const [headings, ...body] = rows
  const column = (start) => {
    const found = Object.keys(headings ?? {}).find((c) => headings[c].trim().toLowerCase().startsWith(start))
    check(found, `The Move-out tab has no column named "${start}".`)
    return found
  }
  const [number, room, name, rating, note] = ['item', 'room', 'what to check', 'rating', 'note'].map(column)
  return body.filter((r) => r[number]).map((r) => {
    check(/^[1-5]?$/.test(r[rating] ?? ''), `Item ${r[number]} has the move-out rating "${r[rating]}". Expected 1 to 5, or nothing.`)
    return { number: Number(r[number]), room: r[room], name: r[name], rating: r[rating] ? Number(r[rating]) : null, note: r[note] ?? '' }
  })
}

// ---- the app ----

function start(port, dataDir) {
  const options = `--server.port=${port} --turncheck.data-dir=${dataDir}`
  const log = openSync(join(ROOT, dataDir, 'app.log'), 'a')
  const stdio = ['ignore', log, log]
  // start.cmd finds Java and builds the app when it hasn't been built yet.
  app = process.platform === 'win32'
    ? spawn('cmd.exe', ['/d', '/s', '/c', `".\\start.cmd ${options}"`], { cwd: ROOT, stdio, windowsVerbatimArguments: true })
    : spawn('java', ['-jar', 'target/turncheck.jar', ...options.split(' ')], { cwd: ROOT, stdio })
  app.on('error', () => {})
}

function stop() {
  if (!app || app.exitCode !== null) return
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(app.pid), '/t', '/f'], { stdio: 'ignore' })
  else app.kill()
}

/** The first mode: a new folder, a new app and a fresh import. */
async function startAndImport(url, port, call, upload, workbook) {
  const taken = await fetch(url).then(() => true, () => false)
  check(!taken, `Something is already running at ${url}. Stop it first, or add --port with another number.`)

  const stamp = new Date(started - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace('T', '-').replaceAll(':', '')
  dataDir = `./demo-data/${stamp}`
  mkdirSync(join(ROOT, 'demo-data'), { recursive: true })
  mkdirSync(join(ROOT, dataDir)) // fails when the folder exists, so nothing old is ever reused
  console.log(`New data folder: ${dataDir}\nStarting TurnCheck. The first start also builds it.`)
  start(port, dataDir)
  for (let ready = false; !ready;) {
    check(app.exitCode === null, `TurnCheck stopped before it was ready. See ${dataDir}/app.log.`)
    check(Date.now() - started < 170_000, `TurnCheck did not start within three minutes. See ${dataDir}/app.log.`)
    ready = await fetch(`${url}/api/inspection`).then((r) => r.ok, () => false)
    if (!ready) await new Promise((wait) => setTimeout(wait, 250))
  }
  const view = await call('GET', '/inspection')
  check(!view.loaded, 'The new inspection is not empty.')
  return upload('/inspection/move-in', { replace: 'false' }, workbook)
}

/** The second mode: the app is running, and nothing has been added since the import. */
async function importedByHand(url, call, rows) {
  const running = await fetch(url).then(() => true, () => false)
  check(running, `TurnCheck is not running at ${url}. Start it and import the workbook first.`)
  const view = await call('GET', '/inspection')
  check(view.loaded, 'No move-in record is loaded yet. Import the workbook in the app first.')
  const items = view.rooms.flatMap((r) => r.items)
  check(items.length === rows.length && rows.every((r) => items.some((i) => i.number === r.number && i.room === r.room && i.name === r.name)),
    'The record in the app does not match this workbook. Nothing was changed.')
  check(items.every((i) => i.outStatus === 'NOT_ENTERED' && !i.outNote && !i.inPhotos.length && !i.outPhotos.length),
    'This inspection already has entries or photos. Nothing was changed. Import the workbook again to start over.')
  return view
}

async function main() {
  const afterImport = process.argv.includes('--after-import')
  const args = process.argv.slice(2).filter((a) => a !== '--after-import')
  const at = args.indexOf('--port')
  const port = at >= 0 ? Number(args.splice(at, 2)[1]) : 8080
  check(args.length === 1 && Number.isInteger(port), 'Use: node scripts/demo-setup.mjs "path/to/workbook.xlsx" [--after-import] [--port 8080]')
  const workbook = resolve(args[0])
  check(existsSync(workbook), `There is no file at ${workbook}`)
  const rows = moveOutRows(workbook)
  const photos = readdirSync(PHOTOS).map((f) => ({ file: f, parts: f.match(/^(\d+)-(in|out)\.jpg$/) })).filter((p) => p.parts)
    .map(({ file, parts }) => ({ file, item: Number(parts[1]), date: parts[2] === 'in' ? 'MOVE_IN' : 'MOVE_OUT' }))

  const url = `http://localhost:${port}`
  const call = async (method, path, body) => {
    const form = body instanceof FormData
    const response = await fetch(`${url}/api${path}`, {
      method, body: form ? body : body && JSON.stringify(body), headers: body && !form ? { 'Content-Type': 'application/json' } : undefined,
    })
    const answer = await response.json().catch(() => null)
    check(response.ok, `${method} ${path} failed: ${answer?.message ?? response.status} ${(answer?.details ?? []).join(' ')}`)
    return answer
  }
  const upload = (path, fields, file) => {
    const form = new FormData()
    for (const [name, value] of Object.entries(fields)) form.append(name, value)
    form.append('file', new Blob([readFileSync(file)]), basename(file))
    return call('POST', path, form)
  }

  let view = afterImport ? await importedByHand(url, call, rows) : await startAndImport(url, port, call, upload, workbook)
  const items = new Map(view.rooms.flatMap((r) => r.items).map((i) => [i.number, i]))
  const addPhoto = (p) => upload(`/items/${items.get(p.item).id}/photos`, { date: p.date }, join(PHOTOS, p.file))
  for (const p of photos) check(items.has(p.item), `${p.file} belongs to item ${p.item}, which is not in the workbook.`)
  for (const p of photos.filter((p) => p.date === 'MOVE_IN')) view = await addPhoto(p)

  for (const row of rows.filter((r) => r.room !== LEFT_EMPTY)) {
    const item = items.get(row.number)
    check(item && item.room === row.room && item.name === row.name, `Item ${row.number} differs between the Move-in and Move-out tabs.`)
    view = await call('PUT', `/items/${item.id}/move-out`, { rating: row.rating, note: row.note, couldNotCheck: row.rating === null })
  }
  for (const p of photos.filter((p) => p.date === 'MOVE_OUT' && items.get(p.item).room !== LEFT_EMPTY)) view = await addPhoto(p)

  // Read everything back before saying it is ready.
  const all = view.rooms.flatMap((r) => r.items)
  for (const i of all) {
    const row = rows.find((r) => r.number === i.number)
    const empty = i.room === LEFT_EMPTY
    check(empty ? i.outStatus === 'NOT_ENTERED' && i.outPhotos.length === 0
      : row && i.outRating === row.rating && i.outNote === row.note.trim(), `Item ${i.number} was not saved as expected.`)
    check(!i.suggestion && !i.decision, `Item ${i.number} already has a label.`)
  }
  const list = (key) => all.filter((i) => i[key].length).map((i) => i.number).join(', ')
  console.log(`
Ready in ${((Date.now() - started) / 1000).toFixed(1)} seconds: ${url}
  ${view.counts.entered} of ${view.counts.items} items entered. Left for you: ${all.filter((i) => i.outStatus === 'NOT_ENTERED').map((i) => `${i.number} ${i.name}`).join(', ')}
  Move-in photos: items ${list('inPhotos')}. Move-out photos: items ${list('outPhotos')}
  Photos for the phone entry of ${LEFT_EMPTY}: ${photos.filter((p) => p.date === 'MOVE_OUT' && items.get(p.item).room === LEFT_EMPTY).map((p) => `demo/photos/${p.file}`).join(', ')}
  No label is suggested or decided. ${view.ai.available ? 'AI suggestions are available.' : 'AI suggestions are OFF, because ANTHROPIC_API_KEY is not set in this window.'}
${afterImport ? 'TurnCheck keeps running where you started it.' : `Press Ctrl+C to stop. To open this inspection again later:
  .\\start.cmd --server.port=${port} --turncheck.data-dir=${dataDir}`}`)
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { stop(); process.exit(0) })
main().catch((error) => {
  stop()
  console.error(error instanceof Problem ? error.message : error)
  process.exitCode = 1
})
