# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/chuanhenf-cmyk/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/chuanhenf-cmyk/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A calibrated radar ranking 178 pre-token protocols by implied launch value, with an offline dashboard and a costed farm plan for every row.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

---

A radar for protocols that have **no token yet**, built for make.fun's `token-radar-01` bounty.
It reads the sealed DefiLlama snapshot, ranks pre-token protocols by a calibrated implied launch
value, and gives every row a concrete, costed farm plan. The dashboard is a static page that
renders with no network.

## The model (calibrated-2)

No universal multiple is invented. The snapshot itself contains protocols whose token already
trades, so their market-cap / TVL ratios are the market's own pricing of "a token on top of this
much TVL".

```
ratio      = exp( w·ln(category median mcap/TVL) + (1−w)·ln(global median) ),  w = n/(n+6)
momentum   = 1 + 0.0025 · clamp(change_7d, −50, 80)          → 0.875–1.20×
maturity   = 0.75 + 0.25 · min(age_days, 730)/730            → 0.75–1.00× (unknown age: 0.875)
breadth    = 1 + 0.02 · min(chains−1, 9)                     → 1.00–1.18×
implied    = TVL × ratio × momentum × maturity × breadth
```

- Live ratios are winsorised to `[0.005, 3]` before medians, so one outlier token cannot set a
  category's price. Thin categories shrink toward the global median; a category with no live
  peers uses the global median and says so on the row.
- Every input is a snapshot field (TVL, 7-day change, listed date, chains, category). No protocol
  name is special-cased.
- Each row carries a **confidence** label from peer sample size, known age, and non-extreme
  momentum — thin evidence is labelled, not hidden.
- The board covers the whole 40-protocol watchlist plus early pre-token protocols below the
  $50M floor (178 rows on this snapshot). Wrapped/staked/bridged products, versioned pools and
  exchanges are excluded from the early rows. Live-token protocols are shown separately as
  calibration peers and are never ranked.

**Implied value is a what-if, not a prediction.** It prices a hypothetical token at peer medians
today. It does not say a protocol will issue a token, run points, or airdrop anything.

## Farm plans

Each row has 7 steps derived from its own category, chains, TVL and age: official-links-only
research, a fresh wallet, a category-specific core action with a capital tier ($50–$250) and gas
estimate, weekly genuine activity (not sybil bursts), a holding period, a farm log, and a safe
claim step — *never pay to claim, never enter a seed phrase*.

## Dashboard

`dashboard/` is plain HTML/CSS/JS (no framework, no network requests, no external URLs). It shows
snapshot stats, the method, a searchable/filterable/sortable board (category, chain, min TVL,
confidence, watchlist-only), a detail view per protocol with model inputs and the full farm plan,
the live-token calibration peers, the category medians actually used, and a plain risk footer.
Deep links: `?detail=<slug>`, `?category=…&chain=…&q=…&watch=1&sort=…`.

## Run

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json
```

Requires Node 22.18+. `main.ts` reads `--input <snapshot.json|dir>` (default `/input`), writes
`board.json`, `data.js`, copies `dashboard/` and `screenshots/`, self-checks the board against
the gate shape (watchlist coverage, ranks 1..N, descending implied value, farm-step lengths,
≥100 rows), and writes `dossier.json` last with `vendor/makefun-board.ts` (make.fun's library,
copied verbatim).

## Limits and risk

- One frozen snapshot: TVL, momentum and peer pricing move after `as_of`; the board does not.
- Category medians are crude: two protocols in one category can deserve very different multiples,
  and TVL quality (real deposits vs. mercenary or circular TVL) is invisible in the snapshot.
- Most protocols never issue a token. Farming costs real capital and gas, positions can lose
  money, and a launch can price far below peer medians. Information only, not financial advice.

## License

MIT — see `LICENSE`.

<sub>Entered on [make.fun](https://make.fun/?ref=wf4newrp&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
