// Duel log export / import: a duel is fully described by its log, and the
// log carries a short hash of its canonical JSON so a replay can prove it
// is showing exactly the duel that was exported. Same seed + same bots
// always produce the same log and the same hash.

export function canonicalDuelLogJSON(log) {
  const { hash, ...rest } = log;
  return JSON.stringify(rest);
}

// FNV-1a (32-bit) over the canonical JSON, as 8 hex characters.
export function duelLogHash(log) {
  const text = canonicalDuelLogJSON(log);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function exportDuelLogJSON(log) {
  return JSON.stringify({ ...log, hash: duelLogHash(log) }, null, 2);
}

// Parse and validate an exported duel log. Returns { log, hashMatches }
// or { error }; never throws.
export function importDuelLogJSON(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch (err) {
    return { error: `Not valid JSON: ${err.message}` };
  }
  const fail = (msg) => ({ error: `Invalid duel log: ${msg}` });
  if (!log || typeof log !== 'object') return fail('top level is not an object');
  if (log.format !== 'botarena-duel-log/1') return fail('format must be "botarena-duel-log/1"');
  if (log.seed === undefined || !log.bots || !log.bots.A || !log.bots.B) return fail('seed or bots missing');
  if (!Array.isArray(log.orders) || log.orders.length !== 30) return fail('orders must be exactly 30');
  for (const [i, o] of log.orders.entries()) {
    if (!Number.isInteger(o.capacity) || o.capacity < 1 || o.capacity > 5) return fail(`order ${i + 1} capacity outside 1-5`);
    if (!Number.isInteger(o.ceiling) || o.ceiling < 8 || o.ceiling > 28) return fail(`order ${i + 1} ceiling outside 8-28`);
    if (o.cost !== 3 * o.capacity) return fail(`order ${i + 1} cost is not 3 x capacity`);
  }
  if (!Array.isArray(log.playings) || log.playings.length !== 2) return fail('playings must be exactly 2');
  for (const p of log.playings) {
    if (!Array.isArray(p.events) || p.events.length !== 30) return fail(`playing ${p.playing} must have 30 events`);
  }
  if (!log.totals || typeof log.totals.A !== 'number' || typeof log.totals.B !== 'number') {
    return fail('totals missing');
  }
  const computedHash = duelLogHash(log);
  return { log, computedHash, hashMatches: log.hash === computedHash };
}
