# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/chuanhenf-cmyk/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/chuanhenf-cmyk/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A calibrated radar ranking all 197 rankable pre-token protocols by implied launch value, with an offline dashboard and a costed farm plan for every row.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

---

A radar for protocols that have **no token yet**, built for make.fun's `token-radar-01` bounty.
It reads the sealed DefiLlama snapshot, ranks pre-token protocols by a calibrated implied launch
value, and gives every row a concrete, costed farm plan. The dashboard is a static page that
renders with no network.

## The model (size-curve-1)

No universal multiple is invented — and no flat multiple is used either. In this snapshot
big protocols trade at systematically lower market-cap / TVL multiples than small ones, so
pricing every pre-token protocol at one peer multiple misprices both ends. The base value
is a **size curve**: `ln(market cap)` regressed on `ln(TVL)` over the 119 protocols in the
snapshot whose token already trades (slope well below 1, exactly the size effect above).
Three small, bounded adjustments sit on top.

```
base       = exp(7.7881 + 0.4721 · ln TVL)          (OLS on 119 live-token peers)
momentum   = 1 + 0.0025 · clamp(change_7d, −50, 80)          → 0.875–1.20×
maturity   = 0.75 + 0.25 · min(age_days, 730)/730            → 0.75–1.00× (unknown age: 0.875)
breadth    = 1 + 0.02 · min(chains−1, 9)                     → 1.00–1.18×
implied    = base × momentum × maturity × breadth
```

**Held-out evidence, recomputed at build time.** Split the 119 live peers in half by slug
parity, fit each candidate base model on one half, price the other, both ways. Median fold
error (×1 would be exact):

| base model | split 1 (train 59 → test 60) | split 2 (train 60 → test 59) |
|---|---|---|
| **size curve** | **×3.35** | **×3.70** |
| category-median multiple (shrunk) | ×4.97 | ×5.64 |
| one global multiple | ×4.73 | ×5.14 |

The curve wins both splits, which is why it prices the board; the dashboard shows the same
table from the same frozen data. Honest limits: a median fold error above ×3 is still a
wide miss in absolute terms, the two half-sample slopes differ (the full-sample slope is
the compromise actually used), and the bounded adjustments are judgement nudges within
±20%, not part of the validation.

- Every input is a snapshot field (TVL, 7-day change, listed date, chains, category). No protocol
  name is special-cased.
- Each row carries a **confidence** label from size, known age, and non-extreme
  momentum — thin evidence is labelled, not hidden.
- The board ranks **every** rankable pre-token protocol in the snapshot (197 rows: 59 at or
  above the $50M floor, including the whole 40-protocol watchlist, plus 138 early rows below
  the floor). Every one of the 758 snapshot protocols is accounted for on the dashboard cover:
  758 = 197 ranked + 416 that already have a token + 145 set aside (wrapped/staked/bridged
  products, versioned pools and exchanges). Live-token protocols are shown separately as
  calibration peers and are never ranked.

**Implied value is a what-if, not a prediction.** It prices a hypothetical token on the
live-peer size curve today. It does not say a protocol will issue a token, run points, or
airdrop anything.

## Farm plans

Each row has 7 steps derived from its own category, chains, TVL and age: official-links-only
research, a fresh wallet, a category-specific core action with a capital tier ($50–$250) and gas
estimate, weekly genuine activity (not sybil bursts), a holding period, a farm log, and a safe
claim step — *never pay to claim, never enter a seed phrase*.

## Dashboard

`dashboard/` is plain HTML/CSS/JS (no framework, no network requests, no external URLs). It shows
snapshot stats, the method, a searchable/filterable/sortable board (category, chain, min TVL,
confidence, watchlist-only), a detail view per protocol with model inputs and the full farm plan,
the live-token calibration peers, the held-out validation table, and a plain risk footer.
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
- The size curve is still crude: category, revenue and TVL quality (real deposits vs.
  mercenary or circular TVL) are invisible to it, and its held-out median fold error
  (×3.35 / ×3.70) says individual rows can be off by a lot.
- Most protocols never issue a token. Farming costs real capital and gas, positions can lose
  money, and a launch can price far below the size curve. Information only, not financial advice.

## License

MIT — see `LICENSE`.

<sub>Entered on [make.fun](https://make.fun/?ref=wf4newrp&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
