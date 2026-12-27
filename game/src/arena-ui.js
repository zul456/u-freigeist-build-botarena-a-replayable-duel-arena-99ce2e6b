// BotArena UI: five screens (Arena, Replay, Leaderboard, Version compare,
// Developer), all driven by the real duel engine — no hard-coded results.
import { runDuel, runLeaderboard, compareVersions, generateOrders, resolveOrder } from './duel-engine.js';
import { REFERENCE_BOTS } from './reference-bots.js';
import { registerCustomBot, BOT_INTERFACE_EXAMPLE } from './bot-interface.js';
import { exportDuelLogJSON, importDuelLogJSON, duelLogHash } from './duel-log-export-import.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const bots = [...REFERENCE_BOTS];
let log = null;
let cursor = 0; // orders revealed in Arena, 0..60
let replayCursor = 44; // 1..60 in Replay
let timer = null;
let seedCounter = 0;

const botByName = (name) => bots.find((b) => b.name === name) || bots[0];
const flatEvents = () => log.playings.flatMap((p) => p.events);

function fillSelect(select, selected) {
  const keep = selected || select.value;
  select.innerHTML = bots.map((b) => `<option value="${esc(b.name)}">${esc(b.name)}</option>`).join('');
  if (bots.some((b) => b.name === keep)) select.value = keep;
}
function fillAllSelects() {
  fillSelect($('bot-a'), $('bot-a').value || 'Taktik');
  fillSelect($('bot-b'), $('bot-b').value || 'Marge');
  fillSelect($('cmp-x'), $('cmp-x').value || 'Taktik');
  fillSelect($('cmp-y'), $('cmp-y').value || 'Taktik v2');
  fillSelect($('cmp-o1'), $('cmp-o1').value || 'Sprint');
  fillSelect($('cmp-o2'), $('cmp-o2').value || 'Marge');
  fillSelect($('cmp-o3'), $('cmp-o3').value || 'Zufall-fix');
  $('roster-note').textContent = `Roster (${bots.length}): ${bots.map((b) => b.name).join(' · ')}`;
}

function botCard(seat, name, event, revealed) {
  const bot = bots.find((b) => b.name === name);
  const bid = seat === 1 ? event.bidSeat1 : event.bidSeat2;
  const valid = seat === 1 ? event.validSeat1 : event.validSeat2;
  const reason = seat === 1 ? event.reasonSeat1 : event.reasonSeat2;
  const score = seat === 1 ? event.scoreSeat1 : event.scoreSeat2;
  const running = seat === 1 ? event.runningScoreSeat1 : event.runningScoreSeat2;
  const capacity = seat === 1 ? event.capacitySeat1After : event.capacitySeat2After;
  const isWinner = revealed && event.winnerSeat === seat;
  const bidText = !revealed ? '•••' : bid === null ? 'PASS' : bid;
  const reasonText = !revealed ? 'sealed bid — step to reveal'
    : isWinner ? `wins +${score} pts (bid − cost)` : reason;
  const reasonClass = !revealed ? '' : isWinner || valid ? 'good' : 'bad';
  return `<div class="botcard seat${seat}${isWinner ? ' winner' : ''}">
    <div class="seat-tag">SEAT ${seat}${seat === 1 ? ' · WINS TIES' : ''}</div>
    <div class="botname">${esc(name)}</div>
    <div class="tagline">${esc(bot ? bot.tagline : 'Imported log')}</div>
    <div class="bidlabel">SEALED BID</div>
    <div class="bid">${bidText}${revealed && bid !== null ? ' <small>pts</small>' : ''}</div>
    <div class="reason ${reasonClass}">${esc(reasonText)}</div>
    <div class="caprow"><span>Capacity</span><span>${capacity} / 24</span></div>
    <div class="capbar"><div class="capfill" style="width:${(capacity / 24) * 100}%"></div></div>
    <div class="caprow"><span class="score">${running} <small>pts this playing</small></span>
    <span>${isWinner ? '★ ORDER WON' : ''}</span></div>
  </div>`;
}

function duelHTML(event, revealed) {
  const playing = log.playings[event.playing - 1];
  return `<div class="duel">
    ${botCard(1, playing.seat1Bot, event, revealed)}
    <div class="ordercard">
      <div class="vs">— VS —</div>
      <div class="ordernum">Order ${event.index + 1}/30</div>
      <div style="font-weight:800;color:var(--dim)">Playing ${event.playing} of 2${event.playing === 2 ? ' · seats swapped' : ''}</div>
      <div class="ordergrid">
        <div><b>${event.capacity}</b><span>CAPACITY NEEDED</span></div>
        <div><b>${event.ceiling}</b><span>CEILING PTS</span></div>
        <div><b>${event.cost}</b><span>COST = 3×CAP</span></div>
      </div>
      <div class="outcome">${revealed ? esc(event.outcome) : 'Sealed bids in — reveal the order'}</div>
      <div class="hashline">seed <b>${esc(log.seed)}</b> · log hash <b>${esc(log.hash)}</b></div>
      <div class="hashline">lowest valid bid wins · Seat 1 priority on ties</div>
    </div>
    ${botCard(2, playing.seat2Bot, event, revealed)}
  </div>`;
}

function totalsUpTo(n) {
  let a = 0; let b = 0;
  flatEvents().slice(0, n).forEach((e) => {
    if (e.playing === 1) { a += e.scoreSeat1; b += e.scoreSeat2; }
    else { b += e.scoreSeat1; a += e.scoreSeat2; }
  });
  return { a, b };
}

function renderArena() {
  const events = flatEvents();
  const revealed = cursor > 0;
  const event = revealed ? events[cursor - 1] : events[0];
  $('arena-duel').innerHTML = duelHTML(event, revealed);
  $('arena-progress').innerHTML = log.playings.map((p, pi) => `
    <div class="prow"><span class="plabel">Playing ${pi + 1}: ${esc(p.seat1Bot)} vs ${esc(p.seat2Bot)}</span>
    ${p.events.map((e, i) => {
      const pos = pi * 30 + i + 1;
      const cls = pos > cursor ? '' : e.winnerSeat === 1 ? 'w1' : e.winnerSeat === 2 ? 'w2' : 'none';
      return `<button class="cell ${cls}${pos === cursor ? ' current' : ''}" data-pos="${pos}"
        title="Playing ${pi + 1} order ${i + 1}${pos <= cursor ? `: ${esc(e.outcome)}` : ''}"></button>`;
    }).join('')}</div>`).join('');
  document.querySelectorAll('#arena-progress .cell').forEach((cell) => {
    cell.addEventListener('click', () => { stopPlay(); cursor = Number(cell.dataset.pos); renderArena(); });
  });
  const t = totalsUpTo(cursor);
  const done = cursor >= 60;
  const verdict = done
    ? (log.winner ? `🏆 ${esc(log.winner)} wins the duel` : '🤝 Draw')
    : `${cursor}/60 orders revealed`;
  $('arena-totals').innerHTML = `
    <span>${esc(log.bots.A)}</span><span class="big" style="color:var(--cyan)">${t.a}</span>
    <span>:</span><span class="big" style="color:var(--magenta)">${t.b}</span><span>${esc(log.bots.B)}</span>
    <span style="color:var(--orange)">${verdict}</span>
    <span class="hashline">final totals ${log.totals.A} : ${log.totals.B} · seed <b>${esc(log.seed)}</b> · hash <b>${esc(log.hash)}</b></span>`;
  $('play-pause').textContent = timer ? 'Pause' : 'Play';
}

function renderReplay() {
  const events = flatEvents();
  replayCursor = Math.min(60, Math.max(1, replayCursor));
  const event = events[replayCursor - 1];
  $('replay-seed').textContent = log.seed;
  $('replay-hash').textContent = log.hash;
  $('replay-match').textContent = `${log.bots.A} vs ${log.bots.B} · ${log.totals.A}:${log.totals.B}`;
  $('replay-slider').value = replayCursor;
  $('replay-pos').textContent = `Playing ${event.playing} · Order ${event.index + 1}/30 (${replayCursor}/60)`;
  $('replay-duel').innerHTML = duelHTML(event, true);
}

function runCurrentDuel(revealTo) {
  log = runDuel(botByName($('bot-a').value), botByName($('bot-b').value), $('seed').value.trim() || '20261227');
  cursor = revealTo;
  renderArena();
  renderReplay();
}

function stopPlay() {
  if (timer) { clearInterval(timer); timer = null; }
}

function renderLeague() {
  const seed = $('league-seed').value.trim() || '20261227';
  const rows = runLeaderboard(bots, seed);
  $('league-note').textContent = `${bots.length} bots · ${(bots.length * (bots.length - 1)) / 2} duels · seed ${seed}`;
  $('league-table').innerHTML = `<table><tr><th>#</th><th>Bot</th><th class="num">W</th><th class="num">D</th>
    <th class="num">L</th><th class="num">League pts</th><th class="num">Avg score</th><th class="num">Total</th></tr>
    ${rows.map((r, i) => `<tr class="${i === 0 ? 'top' : ''}"><td>${i + 1}</td><td>${esc(r.bot)}</td>
      <td class="num">${r.won}</td><td class="num">${r.drawn}</td><td class="num">${r.lost}</td>
      <td class="num" style="color:var(--orange)">${r.leaguePoints}</td>
      <td class="num">${r.averageScore.toFixed(1)}</td><td class="num">${r.totalScore}</td></tr>`).join('')}
    </table>`;
  return rows;
}

function renderCompare() {
  const seed = $('cmp-seed').value.trim() || '20261227';
  const result = compareVersions(
    botByName($('cmp-x').value), botByName($('cmp-y').value),
    [botByName($('cmp-o1').value), botByName($('cmp-o2').value), botByName($('cmp-o3').value)], seed,
  );
  $('compare-table').innerHTML = `<table><tr><th>Opponent (same seed ${esc(seed)})</th>
    <th class="num">${esc(result.botX)}</th><th class="num">${esc(result.botY)}</th><th class="num">Diff X−Y</th></tr>
    ${result.perOpponent.map((r) => `<tr><td>${esc(r.opponent)}</td><td class="num">${r.scoreX}</td>
      <td class="num">${r.scoreY}</td><td class="num" style="color:${r.diff >= 0 ? 'var(--green)' : 'var(--red)'}">${r.diff > 0 ? '+' : ''}${r.diff}</td></tr>`).join('')}
    <tr class="top"><td>Total diff (${esc(result.botX)} − ${esc(result.botY)})</td><td class="num"></td><td class="num"></td>
      <td class="num" style="color:var(--orange)">${result.totalDiff > 0 ? '+' : ''}${result.totalDiff}</td></tr></table>`;
  $('changed-title').textContent =
    `Orders whose outcome changed: ${result.changedOrders.length} of 180 (first 8 shown)`;
  $('changed-list').innerHTML = result.changedOrders.slice(0, 8).map((c) => `
    <div>vs ${esc(c.opponent)} · playing ${c.playing} · order ${c.index + 1}: ${esc(c.before)} → ${esc(c.after)}</div>`).join('')
    || '<div>No order changed outcome.</div>';
  return result;
}

function showTab(name) {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('section.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${name}`));
  if (name === 'replay') renderReplay();
  if (name === 'leaderboard') renderLeague();
  if (name === 'compare') renderCompare();
}

// ---- wiring ----
document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
$('run-duel').addEventListener('click', () => { stopPlay(); runCurrentDuel(60); });
$('reset-duel').addEventListener('click', () => { stopPlay(); runCurrentDuel(0); });
$('step-fwd').addEventListener('click', () => { stopPlay(); cursor = Math.min(60, cursor + 1); renderArena(); });
$('step-back').addEventListener('click', () => { stopPlay(); cursor = Math.max(0, cursor - 1); renderArena(); });
$('play-pause').addEventListener('click', () => {
  if (timer) { stopPlay(); renderArena(); return; }
  if (cursor >= 60) cursor = 0;
  timer = setInterval(() => {
    cursor = Math.min(60, cursor + 1);
    if (cursor >= 60) stopPlay();
    renderArena();
  }, 650);
  renderArena();
});
$('preset-seed').addEventListener('click', () => { $('seed').value = 'arena-7'; stopPlay(); runCurrentDuel(11); });
$('new-seed').addEventListener('click', () => {
  seedCounter += 1;
  $('seed').value = `duel-${(seedCounter * 7919) % 100000}`;
  stopPlay(); runCurrentDuel(11);
});
['bot-a', 'bot-b', 'seed'].forEach((id) => $(id).addEventListener('change', () => { stopPlay(); runCurrentDuel(11); }));
$('replay-slider').addEventListener('input', (e) => { replayCursor = Number(e.target.value); renderReplay(); });
$('replay-back').addEventListener('click', () => { replayCursor -= 1; renderReplay(); });
$('replay-fwd').addEventListener('click', () => { replayCursor += 1; renderReplay(); });
$('run-league').addEventListener('click', renderLeague);
$('run-compare').addEventListener('click', renderCompare);
$('interface-example').textContent = BOT_INTERFACE_EXAMPLE;

$('add-custom').addEventListener('click', () => {
  const result = registerCustomBot($('custom-name').value, $('custom-code').value, bots);
  const msg = $('custom-msg');
  if (result.error) { msg.className = 'msg err'; msg.textContent = result.error; return; }
  msg.className = 'msg ok';
  msg.textContent = `✓ ${result.bot.name} added — pick it in the Arena.`;
  fillAllSelects();
  $('bot-b').value = result.bot.name;
  runCurrentDuel(11);
});

$('export-log').addEventListener('click', () => {
  $('log-text').value = exportDuelLogJSON(log);
  const msg = $('import-msg');
  msg.className = 'msg ok';
  msg.textContent = `Exported ${log.bots.A} vs ${log.bots.B}, seed ${log.seed}, hash ${log.hash}.`;
});
$('copy-log').addEventListener('click', async () => {
  if (!$('log-text').value) $('log-text').value = exportDuelLogJSON(log);
  try { await navigator.clipboard.writeText($('log-text').value); } catch { $('log-text').select(); }
});
$('download-log').addEventListener('click', () => {
  const blob = new Blob([exportDuelLogJSON(log)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `botarena-${log.bots.A}-vs-${log.bots.B}-seed-${log.seed}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});

function importFromText(text) {
  const result = importDuelLogJSON(text);
  const msg = $('import-msg');
  if (result.error) { msg.className = 'msg err'; msg.textContent = result.error; return false; }
  log = result.log;
  cursor = 60;
  replayCursor = 1;
  renderArena();
  renderReplay();
  msg.className = `msg ${result.hashMatches ? 'ok' : 'err'}`;
  msg.textContent = result.hashMatches
    ? `✓ Imported. Hash in log ${log.hash} = recomputed hash ${result.computedHash}. Replaying it now.`
    : `⚠ Imported, but hash mismatch: log says ${log.hash}, recomputed ${result.computedHash}.`;
  showTab('replay');
  return true;
}
$('import-log').addEventListener('click', () => importFromText($('log-text').value));
$('import-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (file) importFromText(await file.text());
});

// ---- deterministic screenshot staging: ?shot=arena|replay|leaderboard|compare
const params = new URLSearchParams(location.search);
fillAllSelects();
runCurrentDuel(11);
const shot = params.get('shot');
if (shot === 'replay') { replayCursor = 44; showTab('replay'); }
else if (shot === 'leaderboard') showTab('leaderboard');
else if (shot === 'compare') showTab('compare');
else showTab('arena');

window.__botarena = {
  runDuel, runLeaderboard, compareVersions, generateOrders, resolveOrder,
  exportDuelLogJSON, importDuelLogJSON, duelLogHash, registerCustomBot,
  bots, getLog: () => log, getCursor: () => cursor,
};
