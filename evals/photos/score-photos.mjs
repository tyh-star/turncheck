// Run with node score-photos.mjs. Only the two JSON inputs beside this file are read.
import { readFileSync, writeFileSync } from 'node:fs';

const ids = Array.from({length: 18}, (_, i) => 'P' + String(i + 1).padStart(2, '0'));
const local = name => new URL(name, import.meta.url);
const padding = 0.03;

function requireValue(ok, message) {
  if (!ok) throw new Error(message);
}
function readRows(name) {
  let rows;
  try {
    rows = JSON.parse(readFileSync(local(name), 'utf8').replace(/^\uFEFF/, ''));
  } catch (err) {
    throw new Error(name + ' — ' + err.message);
  }
  requireValue(Array.isArray(rows), name + ' must contain an array.');
  const byId = new Map();
  for (const [i, row] of rows.entries()) {
    const at = name + ', row ' + (i + 1);
    requireValue(typeof row?.id === 'string' && row.id.length, at + ' is missing an ID.');
    requireValue(ids.includes(row.id), at + ' has unknown ID ' + JSON.stringify(row.id) + '. Expected P01 to P18.');
    requireValue(!byId.has(row.id), name + ' has duplicate ID ' + row.id + '.');
    byId.set(row.id, row);
  }
  const missing = ids.filter(id => !byId.has(id));
  requireValue(!missing.length, name + ' is missing IDs ' + missing.join(', ') + '.');
  return byId;
}
function fraction(n, where) {
  requireValue(Number.isFinite(n) && n >= 0 && n <= 1, where + ' must be a number from 0 to 1.');
}

// Compare the decimal values without floating-point drift at an inclusive edge.
// 324 decimal places cover even the smallest positive finite JavaScript number.
function units(n) {
  const [mantissa, exponent = '0'] = String(n).split('e');
  const [integer, decimals = ''] = mantissa.split('.');
  return BigInt(integer + decimals) * 10n ** BigInt(324 + Number(exponent) - decimals.length);
}
const pad = units(padding);
function prepare(id, label, prediction) {
  const l = 'photo-labels.json ' + id;
  const p = 'photo-predictions.json ' + id;
  requireValue(Array.isArray(label.spots), l + ' needs a spots array.');
  const spots = label.spots.map((spot, i) => {
    const where = l + ', spot ' + (i + 1);
    requireValue(Array.isArray(spot) && spot.length === 2, where + ' must be [x, y].');
    fraction(spot[0], where + ' x');
    fraction(spot[1], where + ' y');
    return {index: i + 1, spot, x: units(spot[0]), y: units(spot[1])};
  });
  const failed = prediction.status === 'failed';
  requireValue(failed || prediction.status === 'ok', p + ' needs status "ok" or "failed".');
  const raw = failed && prediction.findings == null ? [] : prediction.findings;
  requireValue(Array.isArray(raw), p + ' needs a findings array.');
  const findings = raw.map((f, i) => {
    const where = p + ', finding ' + (i + 1);
    for (const key of ['x','y','w','h']) fraction(f?.box?.[key], where + ' box.' + key);
    requireValue(f.readings === 1 || f.readings === 2, where + ' readings must be 1 or 2.');
    const {x, y, w, h} = f.box;
    const left = units(x), top = units(y), right = left + units(w), bottom = top + units(h);
    requireValue(right <= units(1) && bottom <= units(1), where + ' extends outside the photo (x + w or y + h exceeds 1).');
    const hits = spots.filter(s => s.x >= left - pad && s.x <= right + pad &&
                                   s.y >= top - pad && s.y <= bottom + pad).map(s => s.index);
    return {index: i + 1, box: {x, y, w, h}, readings: f.readings, seen: f.seen, check: f.check, hits};
  });
  return {id, failed, spots, findings: failed ? [] : findings};
}

const metrics = {
  most_important: 'Photos with the first spot found / photos with spots',
  spots: 'Spots found / marked spots',
  findings: 'Findings hitting a spot / findings counted',
  empty: 'Photos with no findings / photos with no marked spots'
};
function score(photos, twoOnly) {
  const counts = Object.fromEntries(Object.keys(metrics).map(k => [k, {count: 0, total: 0}]));
  const missed_spots = [], unmatched_findings = [];
  let areaSum = 0, largest = 0;
  for (const {id, spots, findings} of photos) {
    const selected = findings.filter(f => !twoOnly || f.readings === 2);
    const found = new Set();
    for (const {hits, ...f} of selected) {
      const area = f.box.w * f.box.h;
      areaSum += area;
      largest = Math.max(largest, area);
      counts.findings.total++;
      if (hits.length) counts.findings.count++;
      else unmatched_findings.push({id, ...f});
      for (const index of hits) found.add(index);
    }
    if (spots.length) {
      counts.most_important.total++;
      if (found.has(1)) counts.most_important.count++;
    } else {
      counts.empty.total++;
      if (!selected.length) counts.empty.count++;
    }
    counts.spots.total += spots.length;
    counts.spots.count += found.size;
    for (const {index, spot} of spots) {
      if (!found.has(index)) missed_spots.push({id, index, spot});
    }
  }
  const n = counts.findings.total;
  return {counts, box_area_share: {average: n ? areaSum / n : null, largest: n ? largest : null},
          missed_spots, unmatched_findings};
}
function markdown(result) {
  const {failed_ids, all, readings_2} = result;
  const ratio = m => m.count + ' / ' + m.total;
  const area = n => n === null ? 'No boxes' : Number((n * 100).toPrecision(8)) + '%';
  const out = [
    '# Blind photo check', '',
    'Failed photos — ' + failed_ids.length + ' / 18' + (failed_ids.length ? ' (' + failed_ids.join(', ') + ')' : '') + '.',
    'Failures count as no findings, including on photos with no spots. Both columns include all 18 photos.', '',
    '| Measure | All findings | Two readings only |', '|---|---:|---:|'
  ];
  for (const [key, text] of Object.entries(metrics)) {
    out.push('| ' + text + ' | ' + ratio(all.counts[key]) + ' | ' + ratio(readings_2.counts[key]) + ' |');
  }
  for (const [key, title] of [['average','Average'],['largest','Largest']]) {
    out.push('| ' + title + ' box as a share of the photo | ' + area(all.box_area_share[key]) +
             ' | ' + area(readings_2.box_area_share[key]) + ' |');
  }
  out.push('', 'Each box expands by 0.03 on each side for matching. Points on the boundary count. Area uses the original width × height.',
    'A box can hit several spots. Each spot and each finding counts at most once in its own measure. A denominator of zero means there was nothing to score.',
    'Spot and finding numbers start at 1 and follow the input order. Spot 1 is the most important. Boxes use x, y, width, height.', '');
  for (const [heading, group] of [['All findings', all], ['Two readings only', readings_2]]) {
    out.push('## ' + heading, '', '### Missed spots', '');
    if (!group.missed_spots.length) out.push('None.');
    for (const s of group.missed_spots) out.push('- ' + s.id + ' · spot ' + s.index + ' · [' + s.spot.join(', ') + ']');
    out.push('', '### Findings that hit nothing', '');
    if (!group.unmatched_findings.length) out.push('None.');
    for (const f of group.unmatched_findings) {
      const {x,y,w,h} = f.box;
      out.push('- ' + f.id + ' · finding ' + f.index + ' · [' + [x,y,w,h].join(', ') + '] · readings ' + f.readings);
    }
    out.push('');
  }
  return out.join('\n');
}

try {
  const labels = readRows('photo-labels.json');
  const predictions = readRows('photo-predictions.json');
  const photos = ids.map(id => prepare(id, labels.get(id), predictions.get(id)));
  const failed_ids = photos.filter(p => p.failed).map(p => p.id);
  const result = {photos: photos.length, padding, failed_photos: failed_ids.length, failed_ids,
                  all: score(photos, false), readings_2: score(photos, true)};
  const json = JSON.stringify(result, null, 2) + '\n';
  const md = markdown(result);
  writeFileSync(local('photo-results.json'), json, 'utf8');
  writeFileSync(local('photo-results.md'), md, 'utf8');
  console.log('Wrote photo-results.json and photo-results.md for 18 photos.');
} catch (error) {
  console.error('Photo scoring stopped. ' + error.message);
  process.exitCode = 1;
}
