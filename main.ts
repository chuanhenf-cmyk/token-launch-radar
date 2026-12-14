// Token Launch Radar entry (Node 22+, standard library only, no network).
//
// Reads the sealed DefiLlama snapshot (/input/snapshot.json, or --input <file|dir>), calibrates an
// implied launch value for every pre-token protocol from the snapshot's own live-token peers
// (lib/model.ts), and writes to the output directory:
//   board.json    ranked rows: implied value, model inputs, farm plan (gate-checked before writing)
//   data.js       the same board + live peers + calibration, as window.RADAR for the dashboard
//   dashboard/    static page (board, detail view, filters, method) — renders offline
//   screenshots/  board / detail / filtered captures of that page
//   dossier.json  written last with vendor/makefun-board.ts, exactly as the scorer rebuilds it
//
// Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildBoard, calibrate, parseSnapshot, radarData } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.slice(name.length + 3) : fallback;
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile} (pass --input <snapshot.json|dir>)\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const calibration = calibrate(snapshot);
const board = buildBoard(snapshot, calibration);
const issue = boardIssue(board, snapshot);
if (issue) {
  process.stderr.write(`token radar: board fails its own gate check: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), `window.RADAR=${JSON.stringify(radarData(snapshot, calibration, board))};\n`);

function copyDir(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const names: string[] = [];
  for (const name of readdirSync(from).sort()) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    names.push(name);
  }
  return names;
}

const pageFiles = copyDir(join(here, 'dashboard'), join(out, 'dashboard'));
if (!pageFiles.includes('index.html')) {
  process.stderr.write('token radar: dashboard/index.html missing\n');
  process.exit(1);
}
const shots = copyDir(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length}, need 3 (board, detail, filtered)\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: bad screenshot name ${name}\n`);
    process.exit(1);
  }
}

// Dossier last: the scorer rebuilds it from dashboard/ + screenshots/ and compares bytes.
writeFileSync(join(out, 'dossier.json'),
  buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS,
                      dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

const top = board[0]!;
process.stdout.write(
  `token radar: snapshot ${snapshot.as_of}, ${snapshot.protocols.length} protocols, ` +
  `watchlist ${snapshot.watchlist.length} covered, board ${board.length} rows ` +
  `(${board.filter((r) => !r.on_watchlist).length} early), ` +
  `size curve exp(${calibration.intercept} + ${calibration.slope}·ln TVL) from ${calibration.global_n} live peers, ` +
  `held-out fold error x${calibration.validation.splits.map((s) => s.size_curve).join('/x')}\n` +
  `token radar: #1 ${top.name} implied $${top.implied_value_usd.toLocaleString('en-US')} ` +
  `(TVL $${top.tvl_usd.toLocaleString('en-US')}, ratio ${top.model.ratio})\n` +
  `token radar: wrote board.json, data.js, dashboard/ (${pageFiles.length} files), ` +
  `screenshots/ (${shots.length}), dossier.json to ${out}\n`);
