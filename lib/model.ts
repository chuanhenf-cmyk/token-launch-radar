// Calibrated token-launch radar model (size curve).
//
// Idea: do not invent a universal multiple, and do not price every protocol at a flat
// mcap/TVL ratio either — in this snapshot big protocols trade at systematically lower
// multiples than small ones. The snapshot's own live-token protocols say so: regressing
// ln(market cap) on ln(TVL) over the 119 that already trade gives a slope well below 1.
// That size curve is the base price for a hypothetical launch; three small, bounded
// adjustments the snapshot supports (7-day TVL momentum, maturity, chain breadth) sit
// on top. Every input is a snapshot field; no name is special-cased and nothing here
// predicts that a token will ever exist.
//
//   base       = exp(intercept + slope * ln(TVL))     (OLS on live-token peers)
//   momentum   = 1 + 0.0025 * clamp(change_7d, -50, 80)          -> 0.875 .. 1.20
//   maturity   = 0.75 + 0.25 * min(age_days, 730)/730            -> 0.75 .. 1.00 (unknown age: 0.875)
//   breadth    = 1 + 0.02 * min(chains-1, 9)                     -> 1.00 .. 1.18
//   implied    = base * momentum * maturity * breadth
//
// Why this base and not a peer multiple: split-half held-out validation on the live
// peers (train on one slug-parity half, predict the other, both ways) gives a median
// fold error of x3.70 / x3.35 for the size curve, against x5.64 / x4.97 for the
// category-median multiple and x5.14 / x4.73 for one global multiple. The validation
// is recomputed from the snapshot at build time (calibrate() below) and shown on the
// dashboard, so the claim can be checked against the same frozen data. The bounded
// adjustments are not part of that validation; they only nudge rows within +/-20%.

export interface SnapshotProtocol {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; mcap_usd: number | null;
  listed_at: string | null; gecko_id: string | null; symbol: string | null;
}
export interface Snapshot {
  as_of: string; source: string; floor_usd: number;
  protocols: SnapshotProtocol[]; watchlist: string[];
}

export const MODEL_VERSION = 'size-curve-1';
export const LIVE_ROWS = 30;     // live-token peers shown for contrast, by market cap

const RATIO_MIN = 0.005, RATIO_MAX = 3, SHRINK_K = 6;
const EXCLUDED_CATEGORIES = new Set(['CEX', 'Bridge', 'Canonical Bridge', 'Cross Chain Bridge',
  'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

export class SnapshotError extends Error {}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (!listedAt) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`), b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / 86_400_000));
}

export const isPreToken = (p: SnapshotProtocol) =>
  p.mcap_usd === null && p.gecko_id === null && p.symbol === null;

/** Rankable = genuinely pre-token, not a versioned pool, wrapped/staked product or exchange. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && !EXCLUDED_CATEGORIES.has(p.category ?? '')
    && !VERSIONED.test(p.name) && !WRAPPED_WORD.test(p.name) && !EXCHANGE_PREFIX.test(p.name);
}

export interface ValidationSplit {
  train_n: number; test_n: number;
  global_multiple: number; category_multiple: number; size_curve: number;
}
export interface Calibration {
  global_ratio: number; global_n: number;
  intercept: number; slope: number;
  by_category: Record<string, { n: number; median_ratio: number; shrunk_ratio: number }>;
  validation: { method: string; splits: ValidationSplit[] };
}

type LivePeer = SnapshotProtocol & { mcap_usd: number };
const livePeersOf = (snapshot: Snapshot): LivePeer[] => snapshot.protocols.filter((p) =>
  p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && p.category !== 'CEX') as LivePeer[];
const ratioOf = (p: LivePeer) => clamp(p.mcap_usd / p.tvl_usd, RATIO_MIN, RATIO_MAX);

/** OLS fit of ln(market cap) on ln(TVL): the size curve. */
function fitSizeCurve(live: LivePeer[]): { intercept: number; slope: number } {
  const xs = live.map((p) => Math.log(p.tvl_usd)), ys = live.map((p) => Math.log(p.mcap_usd));
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0, den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i]! - my); den += (x - mx) ** 2; });
  const slope = den > 0 ? num / den : 0;
  return { intercept: my - slope * mx, slope };
}

function categoryRatios(live: LivePeer[], globalRatio: number) {
  const groups = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? 'Uncategorised';
    groups.set(key, [...(groups.get(key) ?? []), ratioOf(p)]);
  }
  const byCategory: Calibration['by_category'] = {};
  for (const [key, ratios] of [...groups.entries()].sort()) {
    const med = median(ratios), w = ratios.length / (ratios.length + SHRINK_K);
    byCategory[key] = {
      n: ratios.length,
      median_ratio: round(med, 4),
      shrunk_ratio: round(Math.exp(w * Math.log(med) + (1 - w) * Math.log(globalRatio)), 4),
    };
  }
  return byCategory;
}

const medianFoldError = (test: LivePeer[], predict: (p: LivePeer) => number) =>
  round(median(test.map((p) => Math.exp(Math.abs(Math.log(predict(p) / p.mcap_usd))))), 2);

/** Split-half held-out check, both ways: can each base model price live peers it never saw? */
function validate(live: LivePeer[]): Calibration['validation'] {
  const sorted = [...live].sort((a, b) => a.slug.localeCompare(b.slug));
  const halves = [sorted.filter((_, i) => i % 2 === 0), sorted.filter((_, i) => i % 2 === 1)];
  const splits = halves.map((test, i) => {
    const train = halves[1 - i]!;
    const globalRatio = median(train.map(ratioOf));
    const cats = categoryRatios(train, globalRatio);
    const fit = fitSizeCurve(train);
    return {
      train_n: train.length, test_n: test.length,
      global_multiple: medianFoldError(test, (p) => p.tvl_usd * globalRatio),
      category_multiple: medianFoldError(test, (p) =>
        p.tvl_usd * (cats[p.category ?? 'Uncategorised']?.shrunk_ratio ?? globalRatio)),
      size_curve: medianFoldError(test, (p) =>
        Math.exp(fit.intercept + fit.slope * Math.log(p.tvl_usd))),
    };
  });
  return {
    method: 'split-half by slug parity on live-token peers, median fold error, both directions',
    splits,
  };
}

/** Size-curve fit on all live peers, plus the held-out evidence for choosing it. */
export function calibrate(snapshot: Snapshot): Calibration {
  const live = livePeersOf(snapshot);
  const globalRatio = median(live.map(ratioOf));
  const fit = fitSizeCurve(live);
  return {
    global_ratio: round(globalRatio, 4), global_n: live.length,
    intercept: round(fit.intercept, 4), slope: round(fit.slope, 4),
    by_category: categoryRatios(live, globalRatio),
    validation: validate(live),
  };
}

export interface Scored {
  implied: number; ratio: number; ratio_source: string; peer_n: number;
  momentum: number; maturity: number; breadth: number; age: number | null;
  confidence: 'high' | 'medium' | 'low';
}

export function score(p: SnapshotProtocol, asOf: string, cal: Calibration): Scored {
  const base = Math.exp(cal.intercept + cal.slope * Math.log(Math.max(p.tvl_usd, 1)));
  const ratio = round(base / Math.max(p.tvl_usd, 1), 4);
  const peerN = cal.by_category[p.category ?? 'Uncategorised']?.n ?? 0;
  const momentum = 1 + 0.0025 * clamp(p.change_7d ?? 0, -50, 80);
  const age = ageDays(asOf, p.listed_at);
  const maturity = age === null ? 0.875 : 0.75 + 0.25 * (Math.min(age, 730) / 730);
  const breadth = 1 + 0.02 * Math.min(Math.max(p.chains.length - 1, 0), 9);
  const implied = Math.max(1, Math.round(base * momentum * maturity * breadth));
  const v = cal.validation.splits;
  // Confidence: size (inside the range the curve was fit on), known age, calm momentum.
  let points = p.tvl_usd >= 5e7 ? 2 : p.tvl_usd >= 1e7 ? 1 : 0;
  if (age !== null) points += 1;
  if (p.change_7d !== null && Math.abs(p.change_7d) <= 25) points += 1;
  return {
    implied, ratio, peer_n: peerN,
    ratio_source: `size curve exp(${cal.intercept} + ${cal.slope}·ln TVL) fit on ${cal.global_n} live peers; ` +
      `held-out median fold error ×${v[0]!.size_curve}/×${v[1]!.size_curve} vs category multiple ` +
      `×${v[0]!.category_multiple}/×${v[1]!.category_multiple}`,
    momentum: round(momentum, 4), maturity: round(maturity, 4), breadth: round(breadth, 4), age,
    confidence: points >= 4 ? 'high' : points >= 2 ? 'medium' : 'low',
  };
}

// ---- farm plans: concrete, costed, timed, with safety steps; derived from the row's own record ----

function capitalFor(tvl: number): number {
  return tvl >= 1e9 ? 250 : tvl >= 1e8 ? 150 : tvl >= 2.5e7 ? 100 : 50;
}

function coreAction(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase(), n = p.name;
  if (/lend|cdp|collateral|money market/.test(c))
    return `Supply $${capital} of a major stablecoin to ${n} on ${chain}, then borrow a small amount against it and repay it, so both sides of the market record your wallet.`;
  if (/dex|amm|swap/.test(c))
    return `Add $${capital} to a deep, major-pair pool on ${n} (${chain}) and make two or three ordinary swaps over the holding period; avoid exotic pairs whose impermanent loss can dwarf any future reward.`;
  if (/yield|aggregator|allocator|curator|vault/.test(c))
    return `Deposit $${capital} into one established ${n} vault on ${chain} after reading what the vault actually holds; keep the vault shares in the same wallet for the whole period.`;
  if (/restak|staking|staked/.test(c))
    return `Stake $${capital} of the base asset through ${n} on ${chain} and hold the receipt token; check the unbonding period before you deposit so you are never forced to exit at a loss.`;
  if (/rwa|treasury|credit/.test(c))
    return `Mint or buy $${capital} of ${n}'s yield-bearing asset on ${chain} only if you pass its eligibility checks honestly; hold it and record every distribution.`;
  if (/basis|perpetual|derivative|options/.test(c))
    return `Deposit $${capital} of margin on ${n} (${chain}) and run one small, delta-neutral or fully hedged position; never leave an unhedged leveraged trade open just to farm.`;
  if (/stable|wrapper/.test(c))
    return `Mint $${capital} of ${n}'s stable asset on ${chain} and use it in one partner protocol, then hold a balance so both the mint and the holding are on record.`;
  if (/insurance/.test(c))
    return `Buy $${capital} of cover through ${n} on ${chain} for a position you actually hold, and keep the policy active for its full term.`;
  if (/payments|chain|privacy/.test(c))
    return `Use ${n} for real, ordinary activity on ${chain}: fund a wallet with $${capital}, make several genuine transactions across different weeks, and keep a balance in place.`;
  return `Deposit $${capital} of a major stablecoin into ${n}'s core product on ${chain} and use its main feature once a week, keeping the position open throughout.`;
}

export function farmSteps(p: SnapshotProtocol, s: Scored): string[] {
  const chain = p.chains[0] ?? 'its main chain';
  const capital = capitalFor(p.tvl_usd);
  const hold = s.age === null ? 45 : s.age < 180 ? 60 : s.age < 365 ? 45 : 30;
  const gas = capital >= 150 ? 10 : 5;
  const steps = [
    `Start from the protocol's official site or docs only (type the address yourself; never follow a claim link from social media). Read how ${p.name} works, what can be withdrawn and when. Cost: $0. Time: 20 minutes.`,
    `Create a fresh wallet used only for this farm, fund it with $${capital} plus about $${gas} of gas on ${chain}, and store the seed phrase offline. Never share it with anyone. Cost: $${capital} capital + ~$${gas} gas. Time: 10 minutes.`,
    `${coreAction(p, capital, chain)} Cost: $${capital} stays deployed, plus a few dollars of gas. Time: 15 minutes to set up.`,
    `Repeat one genuine action each week (deposit, swap, vote or rebalance) instead of one burst of transactions, which looks like sybil farming and can be filtered out. Cost: about $2 of gas a week. Time: 10 minutes a week.`,
    `Hold for at least ${hold} days so your activity spans more than one snapshot, and check TVL and any points page weekly; exit early if TVL collapses or withdrawals pause. Cost: capital stays at risk. Time: ${hold} days.`,
    `Keep a farm log: wallet, dates, transaction hashes, amounts and gas. It proves your activity, helps taxes, and stops you repeating a position you already hold. Cost: $0. Time: 5 minutes per entry.`,
    `If a token or points claim ever opens, claim only from the official link inside the protocol's own app. A real claim never asks you to pay to claim, approve unlimited spending, or enter your seed phrase. Cost: $0 to check. Time: 10 minutes.`,
  ];
  return steps.map((t) => (t.length > 600 ? `${t.slice(0, 596)}...` : t));
}

// ---- board assembly ----

export interface BoardRow {
  rank: number; slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; listed_at: string | null; age_days: number | null;
  token_status: 'pre-token'; on_watchlist: boolean;
  implied_value_usd: number; implied_ratio: number; confidence: string;
  model: { ratio: number; ratio_source: string; peer_n: number; momentum: number;
           maturity: number; breadth: number; age_days: number | null };
  farm_steps: string[];
}

export function buildBoard(snapshot: Snapshot, cal: Calibration): BoardRow[] {
  const watch = new Set(snapshot.watchlist);
  // Every rankable pre-token protocol is ranked: the watchlist, the above-floor
  // protocols the watchlist does not name, and the early rows below the floor.
  // (v2 ranked only watchlist + below-floor and missed 19 above-floor rows.)
  const chosen = new Map<string, SnapshotProtocol>();
  for (const p of snapshot.protocols) if (isRankable(p)) chosen.set(p.slug, p);
  for (const slug of snapshot.watchlist) {
    const p = snapshot.protocols.find((x) => x.slug === slug);
    if (p) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => ({ p, s: score(p, snapshot.as_of, cal) }));
  scored.sort((a, b) => b.s.implied - a.s.implied || a.p.slug.localeCompare(b.p.slug));
  return scored.map(({ p, s }, i) => ({
    rank: i + 1, slug: p.slug, name: p.name, category: p.category, chains: p.chains,
    tvl_usd: p.tvl_usd, change_7d: p.change_7d, listed_at: p.listed_at, age_days: s.age,
    token_status: 'pre-token', on_watchlist: watch.has(p.slug),
    implied_value_usd: s.implied, implied_ratio: round(s.implied / p.tvl_usd, 4),
    confidence: s.confidence,
    model: { ratio: s.ratio, ratio_source: s.ratio_source, peer_n: s.peer_n,
             momentum: s.momentum, maturity: s.maturity, breadth: s.breadth, age_days: s.age },
    farm_steps: farmSteps(p, s),
  }));
}

/** Live-token peers for contrast: real market caps, never mixed into the ranked board. */
export function livePeers(snapshot: Snapshot) {
  return snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0))
    .slice(0, LIVE_ROWS)
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, chains: p.chains,
      tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, symbol: p.symbol,
      ratio: round(clamp(p.mcap_usd! / Math.max(p.tvl_usd, 1), 0, 99), 3), change_7d: p.change_7d }));
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new SnapshotError('snapshot.json is not JSON'); }
  if (typeof raw !== 'object' || raw === null) throw new SnapshotError('snapshot.json is not an object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('no as_of date');
  if (typeof o.floor_usd !== 'number' || o.floor_usd <= 0) throw new SnapshotError('no floor_usd');
  if (!Array.isArray(o.protocols) || !Array.isArray(o.watchlist)) throw new SnapshotError('no protocols/watchlist');
  const protocols = o.protocols.map((v, i) => {
    const p = v as Record<string, unknown>;
    if (typeof p?.slug !== 'string' || typeof p?.name !== 'string' || typeof p?.tvl_usd !== 'number')
      throw new SnapshotError(`protocol ${i} lacks slug, name or TVL`);
    const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
    const str = (x: unknown) => (typeof x === 'string' ? x : null);
    return { slug: p.slug, name: p.name, category: str(p.category),
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd, change_7d: num(p.change_7d), mcap_usd: num(p.mcap_usd),
      listed_at: str(p.listed_at), gecko_id: str(p.gecko_id), symbol: str(p.symbol) };
  });
  return { as_of: o.as_of, source: typeof o.source === 'string' ? o.source : '',
           floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/** Gate self-check: coverage, ranks, descending implied value, farm-step shape, row count. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100) return `only ${board.length} rows, the gate needs at least 100`;
  const slugs = new Set(board.map((r) => r.slug));
  if (slugs.size !== board.length) return 'duplicate slug on the board';
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length) return `missing watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  for (let i = 0; i < board.length; i++) {
    const r = board[i]!;
    if (r.rank !== i + 1) return `rank ${i + 1} is ${r.rank}`;
    if (i > 0 && r.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i}`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug}: bad implied value`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug}: ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps)
      if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug}: farm step of ${s.length} chars`;
  }
  if (board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd)
    return 'every row shares one implied value: not a ranking';
  return null;
}


/** Every protocol in the snapshot lands in exactly one lane; the lanes sum to the universe. */
export function accounting(snapshot: Snapshot, board: BoardRow[]) {
  const ranked = new Set(board.map((r) => r.slug));
  let hasToken = 0, setAside = 0;
  for (const p of snapshot.protocols) {
    if (ranked.has(p.slug)) continue;
    if (isPreToken(p)) setAside += 1; else hasToken += 1;
  }
  return { universe: snapshot.protocols.length, ranked: board.length,
           has_token: hasToken, set_aside: setAside,
           above_floor: board.filter((r) => r.tvl_usd >= snapshot.floor_usd).length,
           below_floor: board.filter((r) => r.tvl_usd < snapshot.floor_usd).length };
}


export function radarData(snapshot: Snapshot, cal: Calibration, board: BoardRow[]) {
  const cats = Object.entries(cal.by_category)
    .map(([category, v]) => ({ category, ...v })).sort((a, b) => b.n - a.n);
  return {
    as_of: snapshot.as_of, source: snapshot.source, floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    universe: snapshot.protocols.length, watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.filter((r) => !r.on_watchlist).length,
    accounting: accounting(snapshot, board),
    calibration: { global_ratio: cal.global_ratio, global_n: cal.global_n,
      intercept: cal.intercept, slope: cal.slope, validation: cal.validation, categories: cats },
    rows: board, live: livePeers(snapshot),
  };
}
