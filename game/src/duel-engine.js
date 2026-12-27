// BotArena duel engine — the sealed-bid rules, exactly:
//   * A sequence is exactly 30 delivery orders. Each order needs capacity
//     1-5 and has an integer price ceiling of 8-28 points.
//   * Each bot starts each playing with 24 capacity.
//   * Per order both bots submit a hidden integer bid or pass. A bid is
//     valid only when bid > cost (cost = 3 points x capacity), bid <=
//     ceiling, and the bot has enough capacity for the order.
//   * The lowest valid bid wins; Seat 1 priority on ties. The winner pays
//     the order's capacity and scores bid - cost. Loser / pass / invalid
//     pays nothing and scores 0. No valid bid: nobody wins the order.
//   * The sequence is played twice: playing 1 has bot A in Seat 1 vs bot
//     B in Seat 2, playing 2 swaps the seats over the identical order
//     sequence, capacity reset to 24. Totals decide the duel; equal is a
//     draw. Everything is deterministic from the seed.
import { visibleStateFor, validateBid } from './bot-interface.js';
import { duelLogHash } from './duel-log-export-import.js';

export const ORDERS_PER_SEQUENCE = 30;
export const START_CAPACITY = 24;
export const COST_PER_CAPACITY = 3;

export function hashSeedString(text) {
  let h = 0x811c9dc5;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// mulberry32: small deterministic PRNG; the only randomness in the arena,
// always seeded, never unseeded.
export function seededRandom(seedText) {
  let a = hashSeedString(seedText);
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateOrders(seed) {
  const random = seededRandom(`botarena-orders:${seed}`);
  const orders = [];
  for (let index = 0; index < ORDERS_PER_SEQUENCE; index++) {
    const capacity = 1 + Math.floor(random() * 5); // 1-5
    const ceiling = 8 + Math.floor(random() * 21); // 8-28
    orders.push({ index, capacity, ceiling, cost: COST_PER_CAPACITY * capacity });
  }
  return orders;
}

// Resolve one order from the two sealed bids. Pure: same inputs, same result.
export function resolveOrder(order, rawBidSeat1, rawBidSeat2, capacitySeat1, capacitySeat2) {
  const seat1 = validateBid(rawBidSeat1, order, capacitySeat1);
  const seat2 = validateBid(rawBidSeat2, order, capacitySeat2);
  let winnerSeat = null;
  let outcome;
  if (seat1.valid && seat2.valid) {
    if (seat1.bid < seat2.bid) { winnerSeat = 1; outcome = 'Seat 1 wins — lower valid bid'; }
    else if (seat2.bid < seat1.bid) { winnerSeat = 2; outcome = 'Seat 2 wins — lower valid bid'; }
    else { winnerSeat = 1; outcome = 'Tie — Seat 1 priority on ties'; }
  } else if (seat1.valid) {
    winnerSeat = 1; outcome = 'Seat 1 wins — only valid bid';
  } else if (seat2.valid) {
    winnerSeat = 2; outcome = 'Seat 2 wins — only valid bid';
  } else {
    outcome = 'No valid bid — order goes to nobody';
  }
  return {
    winnerSeat,
    outcome,
    seat1: { ...seat1, score: winnerSeat === 1 ? seat1.bid - order.cost : 0 },
    seat2: { ...seat2, score: winnerSeat === 2 ? seat2.bid - order.cost : 0 },
  };
}

function askBot(bot, state) {
  try {
    return bot.decide(state);
  } catch {
    return null; // a throwing bot passes; the duel never crashes
  }
}

function runPlaying(orders, botSeat1, botSeat2, seed, playing) {
  let capacity1 = START_CAPACITY;
  let capacity2 = START_CAPACITY;
  let score1 = 0;
  let score2 = 0;
  const history1 = [];
  const history2 = [];
  const events = [];
  for (const order of orders) {
    const ordersLeft = ORDERS_PER_SEQUENCE - order.index;
    const raw1 = askBot(botSeat1, visibleStateFor({
      order, seat: 1, playing, seed, myCapacity: capacity1, oppCapacity: capacity2,
      myScore: score1, oppScore: score2, ordersLeft, history: history1,
    }));
    const raw2 = askBot(botSeat2, visibleStateFor({
      order, seat: 2, playing, seed, myCapacity: capacity2, oppCapacity: capacity1,
      myScore: score2, oppScore: score1, ordersLeft, history: history2,
    }));
    const capacityBefore1 = capacity1;
    const capacityBefore2 = capacity2;
    const r = resolveOrder(order, raw1, raw2, capacity1, capacity2);
    if (r.winnerSeat === 1) capacity1 -= order.capacity;
    if (r.winnerSeat === 2) capacity2 -= order.capacity;
    score1 += r.seat1.score;
    score2 += r.seat2.score;
    events.push({
      playing, index: order.index, capacity: order.capacity, ceiling: order.ceiling, cost: order.cost,
      bidSeat1: r.seat1.bid, bidSeat2: r.seat2.bid,
      validSeat1: r.seat1.valid, validSeat2: r.seat2.valid,
      reasonSeat1: r.seat1.reason, reasonSeat2: r.seat2.reason,
      winnerSeat: r.winnerSeat,
      winnerBot: r.winnerSeat === 1 ? botSeat1.name : r.winnerSeat === 2 ? botSeat2.name : null,
      outcome: r.outcome,
      scoreSeat1: r.seat1.score, scoreSeat2: r.seat2.score,
      capacitySeat1Before: capacityBefore1, capacitySeat2Before: capacityBefore2,
      capacitySeat1After: capacity1, capacitySeat2After: capacity2,
      runningScoreSeat1: score1, runningScoreSeat2: score2,
    });
    history1.push({
      index: order.index, capacity: order.capacity, ceiling: order.ceiling, cost: order.cost,
      myBid: r.seat1.bid, oppBid: r.seat2.bid, winnerSeat: r.winnerSeat,
      myScore: r.seat1.score, oppScore: r.seat2.score,
    });
    history2.push({
      index: order.index, capacity: order.capacity, ceiling: order.ceiling, cost: order.cost,
      myBid: r.seat2.bid, oppBid: r.seat1.bid, winnerSeat: r.winnerSeat,
      myScore: r.seat2.score, oppScore: r.seat1.score,
    });
  }
  return {
    playing, seat1Bot: botSeat1.name, seat2Bot: botSeat2.name,
    scoreSeat1: score1, scoreSeat2: score2, events,
  };
}

// Run the full duel: playing 1 (A in Seat 1), playing 2 (seats swapped,
// identical orders, capacity reset). Returns the complete duel log.
export function runDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const playing1 = runPlaying(orders, botA, botB, seed, 1);
  const playing2 = runPlaying(orders, botB, botA, seed, 2);
  const totalA = playing1.scoreSeat1 + playing2.scoreSeat2;
  const totalB = playing1.scoreSeat2 + playing2.scoreSeat1;
  const log = {
    format: 'botarena-duel-log/1',
    seed: String(seed),
    bots: { A: botA.name, B: botB.name },
    rules: '30 orders, capacity 1-5, ceiling 8-28, cost 3x capacity, '
      + '24 capacity per playing, lowest valid bid wins, Seat 1 priority on ties, '
      + 'two playings with seats swapped',
    orders,
    playings: [playing1, playing2],
    totals: { A: totalA, B: totalB },
    winner: totalA > totalB ? botA.name : totalB > totalA ? botB.name : null,
  };
  log.hash = duelLogHash(log);
  return log;
}

// Round-robin league over a roster: every pair duels once (two playings).
export function runLeaderboard(bots, seed) {
  const rows = new Map(bots.map((b) => [b.name, {
    bot: b.name, played: 0, won: 0, drawn: 0, lost: 0, totalScore: 0,
  }]));
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      const log = runDuel(bots[i], bots[j], seed);
      const a = rows.get(bots[i].name);
      const b = rows.get(bots[j].name);
      a.played++; b.played++;
      a.totalScore += log.totals.A;
      b.totalScore += log.totals.B;
      if (log.totals.A > log.totals.B) { a.won++; b.lost++; }
      else if (log.totals.B > log.totals.A) { b.won++; a.lost++; }
      else { a.drawn++; b.drawn++; }
    }
  }
  return [...rows.values()]
    .map((r) => ({
      ...r,
      leaguePoints: 3 * r.won + r.drawn,
      averageScore: r.played ? r.totalScore / r.played : 0,
    }))
    .sort((x, y) => y.leaguePoints - x.leaguePoints
      || y.averageScore - x.averageScore || x.bot.localeCompare(y.bot));
}

// Version comparison: bot X and bot Y each duel the same opponents on the
// same seed; report per-opponent scores and every order whose outcome
// changed between the two versions.
export function compareVersions(botX, botY, opponents, seed) {
  const perOpponent = [];
  const changedOrders = [];
  for (const opponent of opponents) {
    const logX = runDuel(botX, opponent, seed);
    const logY = runDuel(botY, opponent, seed);
    perOpponent.push({
      opponent: opponent.name,
      scoreX: logX.totals.A, scoreY: logY.totals.A,
      opponentVsX: logX.totals.B, opponentVsY: logY.totals.B,
      diff: logX.totals.A - logY.totals.A,
    });
    for (let p = 0; p < 2; p++) {
      for (let i = 0; i < ORDERS_PER_SEQUENCE; i++) {
        const ex = logX.playings[p].events[i];
        const ey = logY.playings[p].events[i];
        const sideX = ex.winnerBot === botX.name ? 'version' : ex.winnerBot === opponent.name ? 'opponent' : 'nobody';
        const sideY = ey.winnerBot === botY.name ? 'version' : ey.winnerBot === opponent.name ? 'opponent' : 'nobody';
        const versionScoreX = ex.winnerBot === botX.name ? Math.max(ex.scoreSeat1, ex.scoreSeat2) : 0;
        const versionScoreY = ey.winnerBot === botY.name ? Math.max(ey.scoreSeat1, ey.scoreSeat2) : 0;
        if (sideX !== sideY || versionScoreX !== versionScoreY) {
          changedOrders.push({
            opponent: opponent.name, playing: p + 1, index: i,
            before: `${sideX === 'version' ? botX.name : sideX} (+${versionScoreX})`,
            after: `${sideY === 'version' ? botY.name : sideY} (+${versionScoreY})`,
          });
        }
      }
    }
  }
  return {
    botX: botX.name, botY: botY.name, seed: String(seed), perOpponent, changedOrders,
    totalDiff: perOpponent.reduce((sum, r) => sum + r.diff, 0),
  };
}
