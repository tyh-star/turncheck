#!/usr/bin/env node
// Offline Project 2 scorer. Run "node score.mjs" beside the six input files,
// or pass a directory as the only argument. No model or network access.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FROZEN = 'f37a12cc810916d853acc388a31c0c739ccb6fc6d7a8157243b5aa2d1d03e0cd';
const CASE_IDS = Array.from({ length: 30 }, (_, i) => 'C' + String(i + 1).padStart(2, '0'));
const OFFICIAL_IDS = [2,3,4,5,6,7,8,9,11,13,14,15,16,17,18,19,20,23,24,25].map(n => 'O' + n);
const IDS = [...OFFICIAL_IDS, ...CASE_IDS];
const COLUMNS = 'id,room,item,age_at_move_in,move_in_rating,move_in_note,move_out_rating,move_out_note';
const ANSWERS = {
  label: ['normal wear', 'damage', 'maintenance'],
  new_problem: ['new problem', 'no change']
};
const LIMITS = [
  'The inspections are made up. They do not establish performance on real tenancies.',
  'One human reviewer supplied all reference answers. Other reviewers may disagree.',
  'The sample is small, especially the two official equal-rating items and the unsure subsets.',
  'An AI assistant wrote the synthetic cases after writing the keyword rules. This design can bias the comparison.',
  'The official workbook informed the keyword rules, so the official rows are development examples.'
];

function check(ok, message) {
  if (!ok) throw new Error(message);
}
function decode(bytes, file) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw new Error(file + ' must be UTF-8.'); }
}
function json(text, file) {
  try { return JSON.parse(text); }
  catch (err) { throw new Error(file + ' is invalid JSON. ' + err.message); }
}

// Read quoted fields, doubled quotes, embedded newlines and CRLF without changing note text.
function csv(text, file, columns) {
  const header = columns.split(',');
  const records = [];
  let pos = 0, seenHeader = false;
  while (pos < text.length) {
    if (/[\r\n]/.test(text[pos])) { pos++; continue; }
    const row = [];
    const where = file + ' record ' + (records.length + (seenHeader ? 2 : 1));
    for (;;) {
      let value = '';
      if (text[pos] === '"') {
        pos++;
        for (;;) {
          const end = text.indexOf('"', pos);
          check(end >= 0, where + ' has an unterminated quoted field.');
          value += text.slice(pos, end);
          pos = end + 1;
          if (text[pos] !== '"') break;
          value += '"';
          pos++;
        }
        check(pos === text.length || /[,\r\n]/.test(text[pos]), where + ' has text after a closing quote.');
      } else {
        const start = pos;
        while (pos < text.length && !/[,\r\n]/.test(text[pos])) pos++;
        value = text.slice(start, pos);
        check(!value.includes('"'), where + ' has an unescaped quote.');
      }
      row.push(value);
      if (text[pos] !== ',') break;
      pos++;
    }
    if (!seenHeader) {
      const names = row.map(s => s.trim());
      check(new Set(names).size === names.length, file + ' has a duplicate column name.');
      check(names.join(',') === columns && names.length === header.length, file + ' must have columns ' + columns);
      seenHeader = true;
    } else {
      check(row.length === header.length, where + ' expected ' + header.length + ' fields, got ' + row.length + '.');
      records.push(Object.fromEntries(header.map((k, i) => [k, k.endsWith('_note') ? row[i] : row[i].trim()])));
    }
  }
  check(seenHeader, file + ' is missing a header.');
  return records;
}

function indexById(rows, ids, file) {
  check(Array.isArray(rows), file + ' must contain an array.');
  const map = new Map();
  for (const [i, row] of rows.entries()) {
    const id = row?.id;
    check(typeof id === 'string' && id.trim(), file + ' entry ' + (i + 1) + ' has a missing or invalid ID.');
    check(ids.includes(id), file + ' has unknown ID ' + JSON.stringify(id) + '.');
    check(!map.has(id), file + ' has duplicate ID ' + id + '. Supply exactly one row per ID.');
    map.set(id, row);
  }
  const missing = ids.filter(id => !map.has(id));
  check(!missing.length, file + ' is missing IDs ' + missing.join(', ') + '.');
  return map;
}
function checkAnswer(value, task, where) {
  check(typeof value === 'string' && value.trim(), where + ' is missing a label.');
  check(ANSWERS[task].includes(value), where + ' has unknown label ' + JSON.stringify(value)
    + '. Expected one of ' + ANSWERS[task].join(', ') + '.');
}

// Accept common spellings for the two fields inside each rejected_attempts entry.
// Leave the raw value untouched, even for malformed model text or a later successful retry.
function rejectedAttempt(attempt, i, where) {
  const at = where + ' rejected_attempts[' + i + ']';
  check(attempt && typeof attempt === 'object' && !Array.isArray(attempt), at + ' must be an object.');
  const get = keys => {
    const key = keys.find(k => Object.hasOwn(attempt, k));
    check(key, at + ' is missing ' + keys[0] + '.');
    return attempt[key];
  };
  const name = get(['check', 'failed_check', 'check_name', 'failedCheck', 'checkName', 'failed_check_name', 'check_failed']);
  check(typeof name === 'string' && name.trim(), at + ' needs a nonempty check name.');
  return { attempt: i + 1, check: name, raw_output: get(['raw_output', 'raw', 'rawOutput', 'output', 'raw_response', 'rawResponse']) };
}
function validateAI(p, task) {
  const where = 'predictions_ai.json ' + p.id;
  check(p.task === task, where + ' expected task ' + task + '.');
  check(['ok', 'no_suggestion'].includes(p.status), where + ' status must be ok or no_suggestion.');
  if (p.status === 'ok' || (p.prediction != null && p.prediction !== '')) {
    checkAnswer(p.prediction, task, where + ' prediction');
  }
  check(typeof p.reason === 'string' || (p.status === 'no_suggestion' && p.reason == null),
    where + ' reason must be text for a suggestion.');
  check(Object.hasOwn(p, 'evidence') || p.status === 'no_suggestion', where + ' is missing evidence.');
  check(Array.isArray(p.rejected_attempts), where + ' rejected_attempts must be an array.');
  return p.rejected_attempts.map((a, i) => rejectedAttempt(a, i, where));
}

function loadInputs(dir) {
  const read = file => readFileSync(join(dir, file));
  const readCsv = (file, columns, ids) => indexById(csv(decode(read(file), file), file, columns), ids, file);
  const bytes = read('keyword-rules.json');
  const digest = createHash('sha256').update(bytes).digest('hex');
  check(digest === FROZEN, 'keyword-rules.json SHA-256 checksum mismatch. Expected ' + FROZEN + ', got ' + digest + '.');
  const spec = json(decode(bytes, 'keyword-rules.json'), 'keyword-rules.json');
  const labels = readCsv('labels.csv', 'id,task,label,unsure', IDS);
  const aiFile = 'predictions_ai.json';
  const predictions = indexById(json(decode(read(aiFile), aiFile), aiFile), IDS, aiFile);
  const official = readCsv('official.csv', COLUMNS, OFFICIAL_IDS);
  const cases = readCsv('cases.csv', COLUMNS, CASE_IDS);
  const groups = readCsv('case-groups.csv', 'id,group', CASE_IDS);
  const sizes = { ordinary: 10, hard: 12, unchanged: 8 };
  const items = IDS.map(id => {
    const isOfficial = official.has(id);
    const row = isOfficial ? official.get(id) : cases.get(id);
    const group = isOfficial ? 'official' : groups.get(id).group;
    if (!isOfficial) check(Object.hasOwn(sizes, group), 'case-groups.csv ' + id + ' has unknown group ' + JSON.stringify(group) + '.');
    const where = (isOfficial ? 'official.csv ' : 'cases.csv ') + id;
    const [before, after] = spec.rating_gate.fields.map(field => {
      check(/^[1-5]$/.test(row[field]), where + ' requires ' + field + ' from 1 to 5.');
      return Number(row[field]);
    });
    check(after <= before, where + ' is improved and outside these two tasks.');
    const task = after === before ? 'new_problem' : 'label';
    const expectedEqual = isOfficial ? ['O8', 'O16'].includes(id) : group === 'unchanged';
    check((task === 'new_problem') === expectedEqual, where + ' ratings conflict with the expected group.');
    const human = labels.get(id);
    check(human.task === task, 'labels.csv ' + id + ' expected task ' + task + '.');
    checkAnswer(human.label, task, 'labels.csv ' + id);
    check(/^(true|false)$/i.test(human.unsure), 'labels.csv ' + id + ' unsure must be true or false.');
    const ai = predictions.get(id);
    const rejected = validateAI(ai, task);
    return { id, row, task, group, human: human.label, unsure: human.unsure.toLowerCase() === 'true', ai, rejected };
  });
  for (const [group, size] of Object.entries(sizes)) {
    const actual = items.filter(x => x.group === group).length;
    check(actual === size, 'case-groups.csv expected ' + size + ' ' + group + ' rows, got ' + actual + '.');
  }
  return { spec, items };
}

// Match only after every row in every input file has passed validation.
function keywordClassifier(spec) {
  const replacements = spec.replace_all.map(r => [new RegExp(r.pattern, 'g'), r.replacement]);
  const rules = spec.rules.map(r => ({
    label: r.label,
    patterns: r.patterns.map(p => new RegExp(spec.boundary + '(?:' + p + ')' + spec.boundary))
  }));
  return ({ task, row }) => {
    if (task === 'new_problem') return spec.rating_gate.unchanged;
    let note = (row[spec.input] ?? '').toLowerCase();
    for (const [pattern, replacement] of replacements) note = note.replace(pattern, replacement);
    note = note.trim();
    return rules.find(r => r.patterns.some(re => re.test(note)))?.label ?? spec.default;
  };
}

function summarize(rows, task) {
  const totals = { total: rows.length };
  if (task === 'new_problem') {
    totals.new_problems = rows.filter(x => x.human === 'new problem').length;
    totals.no_change = totals.total - totals.new_problems;
  }
  for (const method of ['ai', 'keyword_rules']) {
    const counts = { correct: 0, incorrect: 0, sent_to_person: 0 };
    if (task === 'new_problem') Object.assign(counts, {
      new_problems_found: 0, false_alarms: 0, missed: 0, correct_no_change: 0,
      sent_new_problem: 0, sent_no_change: 0
    });
    for (const x of rows) {
      const answer = x.answers[method];
      const positive = x.human === 'new problem';
      if (answer === null) {
        counts.sent_to_person++;
        if (task === 'new_problem') counts[positive ? 'sent_new_problem' : 'sent_no_change']++;
        continue;
      }
      const right = answer === x.human;
      counts[right ? 'correct' : 'incorrect']++;
      if (task === 'new_problem') {
        if (positive) counts[right ? 'new_problems_found' : 'missed']++;
        else counts[right ? 'correct_no_change' : 'false_alarms']++;
      }
    }
    totals[method] = counts;
  }
  return totals;
}
function breakdown(items) {
  const group = (task, name) => summarize(items.filter(x => x.task === task && x.group === name), task);
  return {
    labels: {
      official: group('label', 'official'),
      ordinary: group('label', 'ordinary'),
      hard: group('label', 'hard')
    },
    unchanged: { cases: group('new_problem', 'unchanged'), official: group('new_problem', 'official') }
  };
}
function score({ spec, items }) {
  const predict = keywordClassifier(spec);
  const disagreements = [], sent_to_person = [], rejected_attempts = [];
  for (const x of items) {
    const { id, task, group, unsure, row, ai, human, rejected } = x;
    const referred = ai.status === 'no_suggestion';
    x.answers = { ai: referred ? null : ai.prediction, keyword_rules: predict(x) };
    const context = { id, task, group, unsure };
    for (const a of rejected) rejected_attempts.push({ ...context, ...a });
    if (referred || ai.prediction !== human) {
      const list = referred ? sent_to_person : disagreements;
      list.push({
        ...context, room: row.room, item: row.item,
        move_in_note: row.move_in_note, move_out_note: row.move_out_note,
        human_label: human, ai_status: ai.status, ai_prediction: x.answers.ai,
        keyword_prediction: x.answers.keyword_rules, reason: ai.reason ?? '', evidence: ai.evidence ?? null
      });
    }
  }
  const unsure = items.filter(x => x.unsure);
  return {
    keyword_rules_sha256: FROZEN,
    counts: {
      rows: items.length, unsure: unsure.length, disagreements: disagreements.length,
      sent_to_person: sent_to_person.length, rejected_attempts: rejected_attempts.length
    },
    all: breakdown(items), unsure: breakdown(unsure),
    sent_to_person, disagreements, rejected_attempts, limits: LIMITS
  };
}

// Render notes as literal text and keep arbitrary raw output inside a safe fence.
function md(text) {
  if (text === '') return '_(blank)_';
  return text.replace(/[&<>\\|*_\x60~[\]#]/g, c => '&#' + c.charCodeAt(0) + ';')
    .replace(/\r\n?|\n/g, '<br>');
}
function block(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  let length = 3;
  for (const [run] of text.matchAll(/~+/g)) length = Math.max(length, run.length + 1);
  const fence = '~'.repeat(length);
  return fence + '\n' + text + '\n' + fence;
}
function report(r) {
  const c = r.counts;
  const out = [
    '# Move-in and move-out inspection · Evaluation',
    '',
    c.rows + ' reviewed items, including ' + c.unsure + ' marked unsure. The AI disagreed on ' +
      c.disagreements + ' and sent ' + c.sent_to_person + ' to a person. Checks rejected ' + c.rejected_attempts + ' attempts.',
    '',
    'The unsure rows are a subset of all rows. Only an accepted suggestion can be correct. Referrals stay in the denominators and count as neither an explicit disagreement nor a false alarm. Rejected attempts never earn credit.',
    '',
    'For equal ratings, found counts use the reviewer’s new problems as the denominator. False alarms use the reviewer’s no-change rows. The keyword rules always return “no change” for equal ratings. A dash means zero eligible rows.',
    ''
  ];
  const fraction = (n, d) => d ? n + '/' + d : '—';
  function tables(title, summary) {
    out.push('## ' + title, '', '### Lower ratings', '',
      '| Group | Rows | AI correct | Keyword rules correct | AI disagreed | Sent to a person |',
      '|---|---:|---:|---:|---:|---:|');
    for (const [key, name] of [['official','Official'], ['ordinary','Ordinary'], ['hard','Hard']]) {
      const {total, ai, keyword_rules: kw} = summary.labels[key];
      out.push('| ' + [name, total, fraction(ai.correct, total), fraction(kw.correct, total),
        ai.incorrect, ai.sent_to_person].join(' | ') + ' |');
    }
    out.push('', '### Equal ratings', '',
      '| Group | Rows | AI found | Rules found | AI false alarms | Rules false alarms | AI correct | Rules correct | Sent to a person |',
      '|---|---:|---:|---:|---:|---:|---:|---:|---:|');
    for (const [key, name] of [['cases','Synthetic'], ['official','Official (O8, O16)']]) {
      const {total, new_problems: pos, no_change: neg, ai, keyword_rules: kw} = summary.unchanged[key];
      out.push('| ' + [name, total, fraction(ai.new_problems_found, pos), fraction(kw.new_problems_found, pos),
        fraction(ai.false_alarms, neg), fraction(kw.false_alarms, neg), fraction(ai.correct, total),
        fraction(kw.correct, total), ai.sent_to_person].join(' | ') + ' |');
    }
    out.push('');
  }
  tables('All rows', r.all);
  tables('Rows marked unsure', r.unsure);

  function details(title, rows) {
    out.push('## ' + title + ' (' + rows.length + ')', '');
    if (!rows.length) out.push('None.', '');
    for (const x of rows) {
      const answer = x.ai_status === 'no_suggestion' ? 'No suggestion' : x.ai_prediction;
      out.push('### ' + x.id + ' · ' + md(x.room) + ' · ' + md(x.item) + (x.unsure ? ' (unsure)' : ''), '',
        '- **Move-in** — ' + md(x.move_in_note),
        '- **Move-out** — ' + md(x.move_out_note),
        '- **Reviewer** — ' + x.human_label,
        '- **AI** — ' + answer,
        '- **AI reason** — ' + md(x.reason), '');
    }
  }
  details('Sent to a person', r.sent_to_person);
  details('AI disagreements with the reviewer', r.disagreements);
  out.push('## Rejected AI outputs (' + c.rejected_attempts + ')', '');
  if (!c.rejected_attempts) out.push('None.', '');
  for (const a of r.rejected_attempts) {
    const name = /^[a-zA-Z0-9][a-zA-Z0-9_. -]*$/.test(a.check) ? a.check : md(a.check);
    out.push('### ' + a.id + ' · Rejection ' + a.attempt + ' · ' + name, '', block(a.raw_output), '');
  }
  out.push('## Limits', '', ...r.limits.map(s => '- ' + s), '',
    '**Verified keyword rules (SHA-256)** — ' + r.keyword_rules_sha256, '');
  return out.join('\n');
}

function publish(dir, results) {
  const reports = [
    ['results.json', JSON.stringify(results, null, 2) + '\n'],
    ['results.md', report(results)]
  ];
  const pending = [];
  try {
    for (const [name, content] of reports) {
      const dest = join(dir, name);
      const tmp = dest + '.' + process.pid + '.tmp';
      writeFileSync(tmp, content, {flag: 'wx'});
      pending.push([tmp, dest]);
    }
    for (const [tmp, dest] of pending) renameSync(tmp, dest);
  } finally {
    for (const [tmp] of pending) rmSync(tmp, {force: true});
  }
}

const args = process.argv.slice(2);
if (args[0] === '--help' || args[0] === '-h') {
  console.log([
    'Usage: node score.mjs [directory]',
    'The default directory is the folder containing score.mjs.',
    'Supply cases.csv, case-groups.csv, official.csv, keyword-rules.json, labels.csv and predictions_ai.json.',
    'Each of the 50 IDs needs one label and one AI record. Use no_suggestion for a referral.',
    'Each rejected attempt needs raw_output and check (raw and failed_check are also accepted).',
    'The scorer writes results.json and results.md in that directory.'
  ].join('\n'));
} else {
  try {
    check(args.length <= 1, 'Usage: node score.mjs [directory]');
    const dir = args.length ? resolve(args[0]) : dirname(fileURLToPath(import.meta.url));
    const results = score(loadInputs(dir));
    publish(dir, results);
    console.log('Scored ' + results.counts.rows + ' rows. Wrote results.json and results.md in ' + dir);
  } catch (error) {
    console.error('Scoring stopped. ' + error.message);
    process.exitCode = 1;
  }
}
