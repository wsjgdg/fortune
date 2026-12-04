// Build an SRT from the narration script and the segment clock.
//
// There is no forced alignment available, so cue timing inside a segment is apportioned by
// character count. Segment boundaries are exact (same clock the visuals were cut against); within a
// segment the drift is bounded by one cue.
//
// The first version wrapped each cue to two lines with `slice(0, 2)` and silently dropped whatever
// did not fit — caption text lost, invisibly. So the order here is: break the text into lines of at
// most MAX_LINE characters, group lines two at a time into cues, and only then apportion time. Text
// is never truncated, because nothing is ever asked to fit a fixed box.
import { readFileSync, writeFileSync } from 'node:fs';

const DIR = 'C:/Users/sibop/Desktop/self-earn-test/codegeist/video';
const narration = JSON.parse(readFileSync(`${DIR}/narration.json`, 'utf8'));
const timeline = JSON.parse(readFileSync(`${DIR}/timeline.json`, 'utf8'));

const MAX_LINE = 42;
const MIN_CUE = 0.7; // below this a cue is a flicker, not a caption

function toLines(text) {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if (`${cur} ${w}`.length <= MAX_LINE) cur = `${cur} ${w}`;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// A cue is at most two lines; a long sentence therefore becomes several cues, all of its words kept.
function toCues(text) {
  const lines = toLines(text);
  const cues = [];
  for (let i = 0; i < lines.length; i += 2) {
    cues.push(lines.slice(i, i + 2).join('\n'));
  }
  return cues;
}

const ts = (sec) => {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = String(Math.floor(ms / 3600000)).padStart(2, '0');
  const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0');
  const s = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
  const milli = String(ms % 1000).padStart(3, '0');
  return `${h}:${m}:${s},${milli}`;
};

const cues = [];
for (const seg of timeline.segments) {
  const script = narration.find((n) => n.name === seg.name);
  if (!script) throw new Error(`no narration for ${seg.name}`);

  const sentences = script.text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);

  // Flatten to cues with a weight, so time can be shared by how much there is to read.
  const atoms = [];
  for (const s of sentences) {
    for (const c of toCues(s)) atoms.push({ text: c, weight: c.replace(/\n/g, ' ').length });
  }

  const totalWeight = atoms.reduce((n, a) => n + a.weight, 0);
  const bounds = [];
  let acc = 0;
  for (const a of atoms) {
    bounds.push(seg.start + (acc / totalWeight) * seg.dur);
    acc += a.weight;
  }
  bounds.push(seg.start + seg.dur);

  // No merging. An earlier version absorbed cues shorter than MIN_CUE into the previous one by
  // extending its end time — and dropped the text, so a word vanished from the captions. A short
  // cue showing one trailing word is correct: it is on screen while that word is spoken.
  for (let i = 0; i < atoms.length; i += 1) {
    cues.push({ start: bounds[i], end: bounds[i + 1], text: atoms[i].text });
  }
}

// A trailing single word ("fixed.") can land on 0.37 s, which reads as a flicker. Borrow time from
// the previous cue's end — the boundary moves, so nothing overlaps and no text moves.
for (let i = 1; i < cues.length; i += 1) {
  const dur = cues[i].end - cues[i].start;
  if (dur >= 0.6) continue;
  const prev = cues[i - 1];
  const room = prev.end - prev.start - 1.0;
  const need = Math.min(0.6 - dur, room);
  if (need > 0) {
    prev.end -= need;
    cues[i].start -= need;
  }
}

const srt = cues
  .map((c, i) => `${i + 1}\n${ts(c.start)} --> ${ts(c.end)}\n${c.text}\n`)
  .join('\n');

writeFileSync(`${DIR}/demo.srt`, srt);

// Checks that would make the file useless: overlap, non-monotonic order, text lost.
let prevEnd = 0;
let overlaps = 0;
let short = 0;
let minDur = Infinity;
for (const c of cues) {
  if (c.start < prevEnd - 0.001) overlaps += 1;
  const d = c.end - c.start;
  if (d < MIN_CUE) short += 1;
  if (d < minDur) minDur = d;
  prevEnd = c.end;
}

const srtWords = srt.replace(/\n\d+\n/g, ' ').replace(/-->.*/g, ' ');
const scriptWords = narration.map((n) => n.text).join(' ');
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
const missing = norm(scriptWords).filter((w) => !norm(srtWords).includes(w));

console.log(`cues: ${cues.length}`);
console.log(`span: ${cues[0].start.toFixed(2)}s -> ${cues[cues.length - 1].end.toFixed(2)}s`);
console.log(`overlaps: ${overlaps} | cues under ${MIN_CUE}s: ${short} | shortest: ${minDur.toFixed(2)}s`);
console.log(`script words missing from captions: ${missing.length}${missing.length ? ` -> ${missing.slice(0, 8).join(', ')}` : ''}`);
