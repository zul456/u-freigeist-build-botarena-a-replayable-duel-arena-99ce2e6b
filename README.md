# u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/zul456/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/zul456/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena — a replayable duel arena for autonomous bots.** Two bots duel over 30 seeded
delivery orders with sealed bids, twice with seats swapped. Screens: live Arena (play / pause /
step), Replay with seed + duel-log hash, round-robin Leaderboard, Version comparison against the
same opponents, and a Developer screen with the bot interface, custom-bot registration, and
duel-log JSON export/import. Six deterministic reference bots: Sprint, Marge, Taktik, Zufall-fix,
Taktik v2, Sprint v2. No build step, no network requests, no external fonts or scripts.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

The app is plain static files under `game/` (ES modules, so serve it over HTTP — Chrome does not
load ES modules from `file://`). Any static server works, e.g. `python3 -m http.server -d game`.

## Duel rules

- Exactly 30 delivery orders per sequence; each needs capacity 1–5 and has an integer price
  ceiling of 8–28 points. Cost = 3 points × capacity.
- Each bot starts each playing with 24 capacity.
- Per order, both bots submit a hidden integer bid or pass. A bid is valid only when
  `bid > cost`, `bid <= ceiling`, and the bot has enough capacity for the order; invalid bids
  are shown with their reason in the replay.
- The lowest valid bid wins; **Seat 1 priority on ties**. The winner pays the order's capacity
  and scores `bid − cost`. Loser, pass, and invalid bids pay nothing and score 0. An order with
  no valid bid goes to nobody.
- The sequence is played twice: playing 1 has bot A in Seat 1 vs bot B in Seat 2; playing 2
  swaps the seats over the identical order sequence with capacity reset to 24. Totals decide
  the duel; equal totals are a draw.
- Deterministic: the seed generates the order sequence (seeded PRNG, mulberry32), every bot is
  deterministic (Zufall-fix draws from a PRNG seeded by seed + seat + playing + order), so the
  same seed and bots always produce the identical duel log and FNV-1a log hash, shown in the
  arena and replay.

## Bot interface

A bot is one function — visible state in, sealed bid out (`game/src/bot-interface.js`):

```js
(state) => {
  const { order, myCapacity, ordersLeft } = state;
  if (myCapacity < order.capacity) return null;   // pass
  if (order.ceiling <= order.cost) return null;   // no valid bid exists
  return Math.min(order.ceiling, order.cost + 2); // integer bid
}
```

`state` is `{ order: { index, capacity, ceiling, cost }, seat, playing, seed, myCapacity,
oppCapacity, myScore, oppScore, ordersLeft, history }`, where `history` holds the revealed past
orders (`myBid`, `oppBid`, winner, scores). Return an integer bid, or `null` / `'pass'`.
Add your own bot in the Developer screen (name + function code); it joins the roster and can be
picked in the Arena, Leaderboard, and Version comparison. Reference bots live in
`game/src/reference-bots.js`, the engine in `game/src/duel-engine.js` (`runDuel`,
`generateOrders`, `resolveOrder`), and log export/import in
`game/src/duel-log-export-import.js` (`exportDuelLogJSON`, `importDuelLogJSON`, `duelLogHash`).

## License

MIT — see [LICENSE](LICENSE).

---

<sub>Entered on [make.fun](https://make.fun/?ref=kz2xm0e8&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
