// BotArena bot interface: every bot, reference or custom, is one function.
//   decide(visibleState) -> integer bid | null | 'pass'
// visibleState = {
//   order: { index, capacity, ceiling, cost },   // cost = 3 * capacity
//   seat: 1 | 2, playing: 1 | 2, seed,
//   myCapacity, oppCapacity, myScore, oppScore, ordersLeft,
//   history: [{ index, capacity, ceiling, cost, myBid, oppBid,
//               winnerSeat, myScore, oppScore }]  // revealed past orders
// }
// A bid is valid only when bid > cost, bid <= ceiling, and the bot still
// has at least order.capacity capacity. Lowest valid bid wins the order;
// Seat 1 priority on ties. Winner pays capacity, scores bid - cost.

export function visibleStateFor(context) {
  return {
    order: {
      index: context.order.index,
      capacity: context.order.capacity,
      ceiling: context.order.ceiling,
      cost: context.order.cost,
    },
    seat: context.seat,
    playing: context.playing,
    seed: context.seed,
    myCapacity: context.myCapacity,
    oppCapacity: context.oppCapacity,
    myScore: context.myScore,
    oppScore: context.oppScore,
    ordersLeft: context.ordersLeft,
    history: context.history.map((h) => ({ ...h })),
  };
}

export function validateBid(rawBid, order, myCapacity) {
  if (rawBid === null || rawBid === undefined || rawBid === 'pass') {
    return { bid: null, valid: false, pass: true, reason: 'pass' };
  }
  if (!Number.isInteger(rawBid)) {
    return { bid: rawBid, valid: false, pass: false, reason: `bid ${rawBid} is not an integer — invalid` };
  }
  if (myCapacity < order.capacity) {
    return { bid: rawBid, valid: false, pass: false, reason: `capacity ${myCapacity} < ${order.capacity} — invalid` };
  }
  if (rawBid <= order.cost) {
    return { bid: rawBid, valid: false, pass: false, reason: `bid ${rawBid} <= cost ${order.cost} — invalid` };
  }
  if (rawBid > order.ceiling) {
    return { bid: rawBid, valid: false, pass: false, reason: `bid ${rawBid} > ceiling ${order.ceiling} — invalid` };
  }
  return { bid: rawBid, valid: true, pass: false, reason: 'valid bid' };
}

// Register a custom bot from pasted code: either a function expression
// "(state) => state.order.cost + 2" or a function body using `state`.
// Returns { bot } or { error }; never throws.
export function registerCustomBot(name, code, registry) {
  const cleanName = String(name || '').trim();
  if (!cleanName) return { error: 'Give the bot a name first.' };
  if (registry.some((b) => b.name.toLowerCase() === cleanName.toLowerCase())) {
    return { error: `A bot named "${cleanName}" already exists.` };
  }
  let decide;
  try {
    const asExpression = new Function(`"use strict"; return (${code});`)();
    if (typeof asExpression === 'function') decide = asExpression;
  } catch { /* fall through to body form */ }
  if (!decide) {
    try {
      decide = new Function('state', `"use strict"; ${code}`);
    } catch (err) {
      return { error: `Could not parse bot code: ${err.message}` };
    }
  }
  // Probe once with a legal visible state so broken bots fail here, not mid-duel.
  try {
    const probe = decide(visibleStateFor({
      order: { index: 0, capacity: 2, ceiling: 20, cost: 6 }, seat: 1, playing: 1,
      seed: 'probe', myCapacity: 24, oppCapacity: 24, myScore: 0, oppScore: 0,
      ordersLeft: 30, history: [],
    }));
    if (!(probe === null || probe === 'pass' || Number.isInteger(probe))) {
      return { error: `Bot must return an integer bid, null, or 'pass' — probe returned ${JSON.stringify(probe)}.` };
    }
  } catch (err) {
    return { error: `Bot threw on the probe state: ${err.message}` };
  }
  const bot = {
    id: `custom-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name: cleanName,
    tagline: 'Custom bot',
    description: 'Registered from pasted code in the Developer screen.',
    custom: true,
    decide(state) {
      try { return decide(state); } catch { return null; }
    },
  };
  registry.push(bot);
  return { bot };
}

export const BOT_INTERFACE_EXAMPLE = `// A BotArena bot is one function: visible state in,
// integer bid (or null / 'pass') out. Lowest valid bid wins.
(state) => {
  const { order, myCapacity, ordersLeft } = state;
  if (myCapacity < order.capacity) return null;   // cannot serve it
  if (order.ceiling <= order.cost) return null;   // no valid bid exists
  // Keep capacity for later orders while many remain.
  if (order.capacity >= 4 && ordersLeft > 10) return null;
  return Math.min(order.ceiling, order.cost + 2); // score 2 if it wins
}`;
