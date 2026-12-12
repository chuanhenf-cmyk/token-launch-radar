# Build report — token-radar-01 local entry

Built 2026-12-12, local only. Nothing submitted, no account/wallet created, no repository
published, $0 spent.

## Kit verification (done before building)

- Official kit at `../token-radar-01-kit/`; `kit.json` sha256 matches the official API
  (`2a703f…`), all 20 files hash/size-verified by the parent agent.
- `vendor/makefun-board.ts` copied verbatim from `starter/vendor/` (sha256
  `9ca51b6e…` identical). All other code written fresh in this session; the starter model and
  dashboard were read for gate shape only, not copied.
- Snapshot: `as_of 2026-11-14`, 758 protocols, watchlist 40, floor $50M.

## What was built

- `lib/model.ts` — calibrated model (`calibrated-2`): category median live mcap/TVL shrunk
  toward the global median (0.246× from 119 live peers), winsorised ratios, bounded
  momentum/maturity/breadth multipliers, per-row confidence, 7-step costed farm plans.
- `main.ts` — reads `--input` snapshot or `/input`, gate self-check, writes `board.json`,
  `data.js`, copies `dashboard/` + `screenshots/`, writes `dossier.json` last via vendor lib.
- `dashboard/` — static offline page (22,623 bytes total, under the 64 KB dossier text cap):
  stats, method, search/category/chain/min-TVL/confidence/watchlist filters, 5 sorts, ranked
  board, per-protocol detail with model inputs + farm plan, live-peer calibration table,
  category medians, risk footer. No network references (`grep http/fetch` clean).
- `screenshots/` — `1-board.png`, `2-detail.png`, `3-filtered.png`, each 1440×900, 174–226 KB
  (gate: long side ≤1440, short side ≥800, ≤512 KiB each).
  **Caveat:** this VM's Chromium refuses to start (WebGL domain policy) and no other browser is
  installed, so the three images were rendered locally with PIL from the same board data and the
  same visual design. They agree with the data and layout, but re-shooting from a real browser
  (`out/dashboard/index.html`, `?detail=steakhouse-financial`,
  `?category=Risk%20Curators&watch=1&scroll=board`) before submitting is recommended.

## Verification (local run, Node v24.22.1)

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json
→ snapshot 2026-11-14, 758 protocols, watchlist 40 covered, board 178 rows (138 early),
  calibration global mcap/TVL 0.246 from 119 live peers
```

- Board: 178 rows, slugs unique, watchlist missing: none, ranks exactly 1..178,
  implied value strictly descending $1,062,346,512 → $853,549.
- Farm steps: 7 per row, 196–280 characters each (gate 3–12 steps, 20–600 chars).
- Dossier: 809,975 bytes (< 1.5 MiB), rebuild with `buildDossier(out,{text_max_bytes:65536})`
  byte-identical; text 22,890 bytes (whole dashboard source fits).
- `dashboard/app.js` passes `node --check`; dashboard has no http/https/fetch references.

## Top 10

| # | Protocol | Category | TVL | Implied | Confidence |
|---|----------|----------|-----|---------|------------|
| 1 | Steakhouse Financial | Risk Curators | $2.75B | $1,062.3M | medium |
| 2 | Gauntlet | Risk Curators | $1.58B | $620.6M | medium |
| 3 | USDD | CDP | $1.06B | $226.9M | medium |
| 4 | Veda | Onchain Capital Allocator | $1.56B | $203.9M | medium |
| 5 | Nonce Capital | Risk Curators | $513.8M | $137.4M | medium |
| 6 | RockawayX | Risk Curators | $292.5M | $99.9M | medium |
| 7 | Bittensor dTAO | Dexs | $376.0M | $86.7M | high |
| 8 | Hyperithm | Risk Curators | $221.6M | $85.0M | medium |
| 9 | K3 Capital | Risk Curators | $207.7M | $77.4M | medium |
| 10 | OnRe | RWA | $308.9M | $74.5M | high |

Note: Risk Curators has only n=1 live peer, so its ratio (0.3512×) is mostly the global median
with a pull from that single peer — rows say so and confidence stays medium.

## Still needed before submission (Sterling's decisions)

1. Approve creating a make.fun account + Solana payout wallet (0-cost, but identity/KYC at claim).
2. Approve publishing this as a public GitHub repository (created after competition open;
   or use the kit's source-bundle route) and commit the final SHA.
3. Re-shoot the 3 screenshots in a real browser (see caveat above), then re-run `main.ts`.
4. Bundle agent transcripts with the kit CLI (`bundle`, redacting personal details) and run the
   kit's pre-submit `check`.
5. Final submission approval. Deadline 2026-12-14 18:00 Beijing; max 5 submissions/day, 10 total,
   last one counts — submitting an early valid entry, then improving, uses the iteration budget.
