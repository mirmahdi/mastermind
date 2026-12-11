/**
 * Project: Mastermind for Words
 * File: scripts/ui/components/info-panel.js
 * Description: Mode B information-theory panel. Updated after each score, off the critical path
 * (setTimeout), so it never counts toward the computer's CPU time.
 */
import { GameState } from '../../game-state.js';
import { ExactComputerPlayer } from '../../game-logic/exact-computer-player.js';

const MAX_COUNT_BOUND = 2e6;   // only try an exact count if the upper bound is below this
const COUNT_LEAVES = 200000;   // give up on the exact count beyond this many words
const ENUM_LIMIT = 20000;      // expected-information needs the full candidate list

let log = [];     // log[r] = numbers after r scores have been entered
let owner = null; // computer instance the log belongs to

export function createInfoPanelHTML() {
  return `
    <details id="info-panel" class="info-panel" open>
      <summary>Information theory</summary>
      <div id="info-panel-body" class="info-panel-body"></div>
    </details>`;
}

/** Call whenever the computer's state is ready to be shown (a guess was displayed, or the game ended). */
export function scheduleInfoUpdate() {
  setTimeout(updateInfo, 0);
}

export function renderInfoPanel() {
  const body = document.getElementById('info-panel-body');
  const c = GameState.computer;
  if (!body || !c || c !== owner || log.length === 0) { if (body) body.textContent = 'Waiting for the first guess…'; return; }
  const cur = log[c.guessHistory.length] ?? log[log.length - 1];
  if (!cur) return;

  const snap = cur.snap, H0 = snap.h0;
  const fmtBits = (x) => x.toFixed(1);
  const fmtNum = (x) => Math.round(x).toLocaleString();
  const progress = Math.max(0, Math.min(100, (1 - cur.h / H0) * 100));
  const letterBits = snap.setCount > 0 ? Math.log2(snap.setCount) : 0;
  const orderBits = Math.max(0, cur.h - letterBits);

  const gains = [];
  for (let r = 1; r < log.length; r++) {
    if (!log[r] || !log[r - 1]) continue;
    gains.push({ r, gain: log[r - 1].h - log[r].h, expected: log[r - 1].expected, approx: !log[r].exact || !log[r - 1].exact });
  }
  const last = gains[gains.length - 1];
  const avg = gains.length ? (H0 - cur.h) / gains.length : 0;
  const forecast = (!snap.solved && cur.h > 0 && gains.length >= 2 && avg > 0) ? Math.ceil(cur.h / avg) : null;

  body.innerHTML = `
    <div class="info-row info-main">
      ${cur.count === 0
        ? `<div><span class="info-big">No match</span> <span class="info-dim">no word fits all the scores entered</span></div>`
        : `<div><span class="info-big">${fmtBits(cur.h)}</span> bits left
        <span class="info-dim">of ${fmtBits(H0)}</span></div>
      <div class="info-bar" title="Share of the initial uncertainty resolved"><div style="width:${progress.toFixed(1)}%"></div></div>
      <div class="info-dim">${progress.toFixed(0)}% resolved${forecast ? ` · about ${forecast} more guess${forecast > 1 ? 'es' : ''}` : ''}</div>`}
    </div>
    <div class="info-stats">
      <div title="Words that match every score so far">Candidates: <strong>${cur.exact ? fmtNum(cur.count) : '≤ ' + fmtNum(snap.candidateBound)}</strong></div>
      <div title="Letter combinations (ignoring order) still possible">Letter sets: <strong>${fmtNum(snap.setCount)}</strong> <span class="info-dim">(${fmtBits(letterBits)} bits)</span></div>
      <div title="Remaining uncertainty about the order of the letters">Order: <strong>${fmtBits(orderBits)}</strong> bits${cur.exact ? '' : ' <span class="info-dim">(≤)</span>'}</div>
      <div title="Dictionary words that match every score. At 0 the computer leaves the dictionary.">Dictionary: <strong>${fmtNum(snap.dictCommon)}</strong> common · <strong>${fmtNum(snap.dictExtended)}</strong> extended</div>
      <div title="How far the letter-combination search has advanced">Search ladder: <strong>${(snap.ladder * 100).toFixed(1)}%</strong></div>
      ${last ? `<div title="Information the last score actually gave, vs what was expected from the candidates">Last guess: <strong>${fmtBits(last.gain)}</strong> bits${last.approx ? '≈' : ''}${last.expected != null ? ` <span class="info-dim">(expected ${fmtBits(last.expected)})</span>` : ''}</div>` : ''}
    </div>
    <div class="info-charts">
      ${remainingChart(H0)}
      ${gainsChart(gains)}
    </div>
    <div class="info-strip" title="Letters: crossed out = ruled out, green = certainly in the word">
      ${snap.letters.map((s, i) => `<span class="info-letter ${s}">${String.fromCharCode(65 + i)}</span>`).join('')}
    </div>
    <div class="info-positions" title="Letters still possible per position">
      ${snap.positionOptions.map((n, i) => `<div><span>${i + 1}</span><div class="info-bar"><div style="width:${(n / 26 * 100).toFixed(0)}%"></div></div><span>${n}</span></div>`).join('')}
    </div>`;
}

// ───────────── computation ─────────────

function updateInfo() {
  const c = GameState.computer;
  if (GameState.mode !== 'modeB' || !c || typeof c.getInfoSnapshot !== 'function') return;
  if (c !== owner) { owner = c; log = []; }

  const r = c.guessHistory.length;
  const sig = c.guessHistory.map(e => `${e.guess}:${e.a}${e.b}`).join('|');
  log.length = Math.min(log.length, r + 1); // an edited score invalidates later rounds
  if (!log[r] || log[r].sig !== sig) log[r] = computeEntry(c, sig);
  renderInfoPanel();
}

function computeEntry(c, sig) {
  const snap = c.getInfoSnapshot();
  let count = null;
  if (snap.round === 0) count = snap.candidateBound;
  else if (snap.solved) count = 1;
  else if (snap.candidateBound <= MAX_COUNT_BOUND) count = c.countCandidates(COUNT_LEAVES);

  const exact = count !== null;
  const h = exact ? (count > 0 ? Math.log2(count) : 0) : Math.log2(Math.max(snap.candidateBound, 1));

  let expected = null;
  const guess = GameState.currentComputerGuess;
  if (exact && !snap.solved && count > 1 && count <= ENUM_LIMIT && guess) {
    const candidates = c.enumerateCandidates(ENUM_LIMIT);
    if (candidates) expected = ExactComputerPlayer.outcomeEntropy(guess, candidates);
  }
  return { sig, snap, count, exact, h, expected };
}

// ───────────── tiny SVG charts ─────────────

const W = 330, HT = 110, PAD_L = 28, PAD_R = 8, PAD_T = 8, PAD_B = 16;

function frame(title, yMax) {
  return `<text x="${PAD_L}" y="7" class="info-svg-title">${title}</text>
    <line x1="${PAD_L}" y1="${PAD_T}" x2="${PAD_L}" y2="${HT - PAD_B}" class="info-axis"/>
    <line x1="${PAD_L}" y1="${HT - PAD_B}" x2="${W - PAD_R}" y2="${HT - PAD_B}" class="info-axis"/>
    <text x="${PAD_L - 3}" y="${PAD_T + 4}" class="info-svg-label" text-anchor="end">${yMax.toFixed(0)}</text>
    <text x="${PAD_L - 3}" y="${HT - PAD_B}" class="info-svg-label" text-anchor="end">0</text>`;
}

function remainingChart(H0) {
  const pts = log.map((e, r) => e ? { r, h: e.h, exact: e.exact } : null).filter(Boolean);
  const nx = Math.max(pts.length - 1, 6);
  const x = r => PAD_L + (r / nx) * (W - PAD_L - PAD_R);
  const y = h => PAD_T + (1 - h / H0) * (HT - PAD_T - PAD_B);
  const line = pts.map(p => `${x(p.r).toFixed(1)},${y(p.h).toFixed(1)}`).join(' ');
  const dots = pts.map(p => `<circle cx="${x(p.r).toFixed(1)}" cy="${y(p.h).toFixed(1)}" r="3" class="info-dot ${p.exact ? '' : 'approx'}"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${HT}" class="info-svg" role="img" aria-label="Bits remaining after each score">
    ${frame('Bits remaining', H0)}<polyline points="${line}" class="info-line"/>${dots}
    <text x="${W - PAD_R}" y="${HT - 3}" class="info-svg-label" text-anchor="end">scores entered →</text></svg>`;
}

function gainsChart(gains) {
  const yMax = Math.max(5, ...gains.map(g => g.gain), ...gains.map(g => g.expected ?? 0));
  const nx = Math.max(gains.length, 6);
  const slot = (W - PAD_L - PAD_R) / nx;
  const y = v => PAD_T + (1 - v / yMax) * (HT - PAD_T - PAD_B);
  const bars = gains.map((g, i) => {
    const bx = PAD_L + i * slot + slot * 0.15, bw = slot * 0.7;
    const top = y(Math.max(g.gain, 0));
    const tick = g.expected != null ? `<line x1="${bx - 1}" x2="${bx + bw + 1}" y1="${y(g.expected).toFixed(1)}" y2="${y(g.expected).toFixed(1)}" class="info-expected"/>` : '';
    return `<rect x="${bx.toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${(HT - PAD_B - top).toFixed(1)}" class="info-bar-rect ${g.approx ? 'approx' : ''}"/>${tick}`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${HT}" class="info-svg" role="img" aria-label="Bits gained per guess">
    ${frame('Bits gained per guess (tick = expected)', yMax)}${bars}</svg>`;
}
