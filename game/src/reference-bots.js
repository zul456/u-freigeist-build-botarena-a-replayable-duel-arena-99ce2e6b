// Reference bots for BotArena. All six use the same bot interface:
// decide(visibleState) -> integer bid | null. All are deterministic —
// Zufall-fix draws from a PRNG seeded by seed + seat + playing + order.
import { seededRandom } from './duel-engine.js';

function canBid(state) {
  const { order, myCapacity } = state;
  return myCapacity >= order.capacity && order.ceiling > order.cost;
}
const clampBid = (state, bid) => Math.min(state.order.ceiling, Math.max(state.order.cost + 1, bid));

// Sprint — volume: bids a hair above cost to win many small orders.
export function sprintBot(state) {
  if (!canBid(state)) return null;
  const margin = state.order.capacity <= 2 ? 1 : 2;
  return clampBid(state, state.order.cost + margin);
}

// Sprint v2 — volume with a reserve: skips big orders early, margin +1.
export function sprintV2Bot(state) {
  if (!canBid(state)) return null;
  if (state.order.capacity >= 4 && state.ordersLeft > 12) return null;
  if (state.myCapacity <= 6 && state.order.capacity >= 3 && state.ordersLeft > 6) return null;
  const margin = state.order.capacity <= 2 ? 2 : 3;
  return clampBid(state, state.order.cost + margin);
}

// Marge — margin: only bids when the ceiling leaves real profit, and
// bids well above cost, so each win pays — if it wins at all.
export function margeBot(state) {
  if (!canBid(state)) return null;
  const headroom = state.order.ceiling - state.order.cost;
  if (headroom < 5) return null;
  if (state.order.capacity >= 4 && headroom < 9) return null;
  return clampBid(state, state.order.cost + Math.ceil(headroom * 0.45));
}

// Taktik — adaptive: reads the opponent's revealed bids, undercuts their
// typical margin, and gets picky as its own capacity runs low.
export function taktikBot(state) {
  if (!canBid(state)) return null;
  const { order, history, myCapacity, oppCapacity, ordersLeft } = state;
  const oppMargins = history
    .filter((h) => Number.isInteger(h.oppBid) && h.oppBid > h.cost)
    .map((h) => h.oppBid - h.cost);
  const typical = oppMargins.length
    ? oppMargins.reduce((a, b) => a + b, 0) / oppMargins.length
    : 3;
  // Capacity scarcity: preserve units for cheap small orders late.
  const capacityPerOrder = myCapacity / Math.max(1, ordersLeft);
  if (capacityPerOrder < 0.7 && order.capacity >= 3 && ordersLeft > 5) return null;
  if (oppCapacity < order.capacity) {
    // Opponent cannot serve it: name a healthy margin, uncontested.
    return clampBid(state, order.cost + 4);
  }
  const margin = Math.min(4, Math.max(1, Math.round(typical) - 1));
  return clampBid(state, order.cost + margin);
}

// Taktik v2 — adaptive + seat-aware: Seat 1 wins ties, so it can match
// the predicted opponent bid; Seat 2 must undercut it by one. Prices
// scarcity into the margin instead of only passing.
export function taktikV2Bot(state) {
  if (!canBid(state)) return null;
  const { order, history, myCapacity, oppCapacity, ordersLeft, seat } = state;
  const oppMargins = history
    .filter((h) => Number.isInteger(h.oppBid) && h.oppBid > h.cost && h.oppBid <= h.ceiling)
    .map((h) => h.oppBid - h.cost)
    .sort((a, b) => a - b);
  const median = oppMargins.length ? oppMargins[Math.floor(oppMargins.length / 2)] : 3;
  if (oppCapacity < order.capacity) return clampBid(state, order.cost + 5);
  const scarcity = myCapacity / Math.max(1, ordersLeft);
  if (scarcity < 0.55 && order.capacity >= 4 && ordersLeft > 4) return null;
  let margin = Math.min(5, seat === 1 ? median : median - 1); // tie goes to Seat 1
  if (scarcity > 1.4) margin -= 1; // capacity to burn: bid keener
  if (order.capacity <= 2) margin -= 0; // small orders stay attractive
  return clampBid(state, order.cost + Math.max(1, margin));
}

// Zufall-fix — seeded random: fixed randomness, same seed, same bids.
// Passes about one order in six, else bids uniformly in the valid range.
export function zufallFixBot(state) {
  if (!canBid(state)) return null;
  const random = seededRandom(
    `zufall-fix:${state.seed}:seat${state.seat}:playing${state.playing}:order${state.order.index}`,
  );
  if (random() < 0.16) return null;
  const low = state.order.cost + 1;
  const high = state.order.ceiling;
  return low + Math.floor(random() * (high - low + 1));
}

export const REFERENCE_BOTS = [
  { id: 'sprint', name: 'Sprint', tagline: 'Volume — wins many small orders', description: 'Bids cost+1 or cost+2 to take order after order.', decide: sprintBot },
  { id: 'marge', name: 'Marge', tagline: 'Margin — only profitable ceilings', description: 'Passes unless headroom is real; bids mid-headroom.', decide: margeBot },
  { id: 'taktik', name: 'Taktik', tagline: 'Adaptive — undercuts your habits', description: 'Learns opponent margins from revealed bids; guards capacity.', decide: taktikBot },
  { id: 'zufall-fix', name: 'Zufall-fix', tagline: 'Seeded random — fixed chaos', description: 'Uniform valid bids from a seeded PRNG; fully replayable.', decide: zufallFixBot },
  { id: 'taktik-v2', name: 'Taktik v2', tagline: 'Adaptive, seat-aware', description: 'Median opponent margin; matches on Seat 1, undercuts on Seat 2.', decide: taktikV2Bot },
  { id: 'sprint-v2', name: 'Sprint v2', tagline: 'Volume with a reserve', description: 'Skips big early orders; bids one point richer than Sprint.', decide: sprintV2Bot },
];
