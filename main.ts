// Dual-Timeframe Regime Basket — BTC Ledger (btc-ledger/v1).
//
// Per asset, an SMA-80 regime gate decides what the bot may do:
//   - Uptrend (close more than +50 bps above the 80-candle SMA): hold a core
//     position of 33% of total holdings.
//   - Flat regime (trend between -100 and +50 bps): take a 33% swing entry
//     only on a dip of at least 200 bps below the highest close of the last
//     32 candles, and exit that swing at +250 bps over its fill price.
//   - Downtrend (trend below -100 bps): stay flat — sell everything held.
// A 500 bps catastrophic stop under the fill price applies in every regime,
// and after any exit the asset cools down for 4 of its own candles before it
// may enter again. While fewer than 80 closes are known (warm-up), a flat
// asset with no cooldown simply takes the core 33% position.
//
// Protocol: one JSON candle per stdin line
//   {"asset":"ETH","t":...,"open":"...","high":"...","low":"...",
//    "close":"...","volume":"0"}   (prices: integer strings, pBTC)
// and exactly one JSON answer per line:
//   {"action":"hold"} | {"action":"buy","pct":N} | {"action":"sell","pct":N}
// Orders fill at the open of the asset's next candle with a 0.3% fee. The bot
// mirrors that ledger exactly (BigInt only, floor division) so its sizing
// decisions use the same total holdings E as the engine. No imports, no
// network, no randomness, no clock — fully deterministic.

const SCALE = 1_000_000_000_000n; // pBTC per whole unit; qty units per whole unit
const START_BTC = 1_000_000_000_000n;
const FEE_NUM = 9_970n;
const FEE_DEN = 10_000n;

// Frozen parameters (RegimeAdaptive: L=80, core=33, up=50 bps, down=100 bps,
// L2=32, dip=200 bps, tp=250 bps, cat=500 bps, cooldown=4).
const L = 80;
const CORE_PCT = 33n;
const UP_BPS = 50n;
const DOWN_BPS = 100n;
const L2 = 32;
const DIP_BPS = 200n;
const TP_BPS = 250n;
const CAT_BPS = 500n;
const COOLDOWN = 4;

const HOLD = { action: 'hold' } as const;

function value(qty: bigint, price: bigint): bigint {
  return (qty * price) / SCALE;
}

interface Pending {
  asset: string;
  side: 'buy' | 'sell';
  spend: bigint; // buy: pBTC to spend
  qty: bigint; // sell: qty to sell
}

interface AssetState {
  pos: bigint;
  latest: bigint | null;
  closes: bigint[];
  entry: bigint | null; // fill open of the current position
  cd: number; // cooldown candles remaining
  mode: 'core' | 'swing' | null;
}

let btc: bigint = START_BTC;
const posOf = new Map<string, AssetState>();
const pending: Pending[] = [];

function stateFor(asset: string): AssetState {
  let s = posOf.get(asset);
  if (s === undefined) {
    s = { pos: 0n, latest: null, closes: [], entry: null, cd: 0, mode: null };
    posOf.set(asset, s);
  }
  return s;
}

function totalHoldings(): bigint {
  let e = btc;
  for (const s of posOf.values()) {
    if (s.latest !== null) e += value(s.pos, s.latest);
  }
  return e;
}

function reservedBuySpend(): bigint {
  let r = 0n;
  for (const p of pending) {
    if (p.side === 'buy') r += p.spend;
  }
  return r;
}

// Fill every pending order for this asset, in queue order, at this open.
function fillPending(asset: string, s: AssetState, open: bigint): void {
  for (let i = 0; i < pending.length; ) {
    const p = pending[i];
    if (p.asset !== asset) {
      i += 1;
      continue;
    }
    pending.splice(i, 1);
    if (p.side === 'buy') {
      const qty = (((p.spend * FEE_NUM) / FEE_DEN) * SCALE) / open;
      if (qty > 0n) {
        btc -= p.spend;
        s.pos += qty;
      }
    } else {
      const proceeds = ((p.qty * open) / SCALE) * FEE_NUM / FEE_DEN;
      btc += proceeds;
      s.pos -= p.qty;
    }
  }
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

// The strategy candidate for one asset, before the ledger gate. Side effects
// (entry marking, cooldown arming, mode) follow the frozen design exactly.
function candidate(s: AssetState, open: bigint, price: bigint): { action: 'buy' | 'sell'; pct: bigint } | null {
  if (s.pos > 0n && s.entry === null) s.entry = open;
  if (s.pos === 0n) s.entry = null;
  const closes = s.closes;
  if (closes.length < L) {
    if (s.pos === 0n && s.cd === 0) return { action: 'buy', pct: CORE_PCT };
    return null;
  }
  let sum = 0n;
  for (let i = closes.length - L; i < closes.length; i++) sum += closes[i];
  const sma = sum / BigInt(L);
  const trend = (price * 10_000n) / sma - 10_000n;
  if (s.pos > 0n) {
    const e = s.entry as bigint;
    if (price * 10_000n <= e * (10_000n - CAT_BPS)) {
      s.cd = COOLDOWN;
      return { action: 'sell', pct: 100n };
    }
    if (trend < -DOWN_BPS) {
      s.cd = COOLDOWN;
      return { action: 'sell', pct: 100n };
    }
    if (trend <= UP_BPS && s.mode === 'swing') {
      if (price * 10_000n >= e * (10_000n + TP_BPS)) {
        s.cd = COOLDOWN;
        return { action: 'sell', pct: 100n };
      }
    }
    return null;
  }
  if (s.cd > 0) {
    s.cd -= 1;
    return null;
  }
  if (trend > UP_BPS) {
    s.mode = 'core';
    return { action: 'buy', pct: CORE_PCT };
  }
  if (trend >= -DOWN_BPS) {
    let hi = 0n;
    for (let i = closes.length - L2; i < closes.length; i++) {
      if (closes[i] > hi) hi = closes[i];
    }
    if (price * 10_000n <= hi * (10_000n - DIP_BPS)) {
      s.mode = 'swing';
      return { action: 'buy', pct: CORE_PCT };
    }
  }
  return null;
}

function decide(line: string): object {
  let c: { asset?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, open, close } = c;
  const num = /^[0-9]{1,20}$/;
  if (
    typeof asset !== 'string' ||
    typeof open !== 'string' || typeof close !== 'string' ||
    !num.test(open) || !num.test(close)
  ) return HOLD;
  const s = stateFor(asset);
  const o = BigInt(open);
  const price = BigInt(close);
  if (o === 0n || price === 0n) return HOLD;

  // 1. Fill pending orders for this asset at this candle's open.
  fillPending(asset, s, o);
  // 2. Record the close.
  s.latest = price;
  s.closes.push(price);
  // 3. Strategy candidate.
  const cand = candidate(s, o, price);
  if (cand === null) return HOLD;
  // 4. Ledger gate: size against total holdings E and unfilled buy reserve.
  const e = totalHoldings();
  if (cand.action === 'buy') {
    const spend = (e * cand.pct) / 100n;
    if (spend <= 0n || spend > btc - reservedBuySpend()) return HOLD;
    pending.push({ asset, side: 'buy', spend, qty: 0n });
    return { action: 'buy', pct: Number(cand.pct) };
  }
  if (s.pos === 0n) return HOLD;
  let amt = ((e * cand.pct) / 100n) * SCALE / (s.latest as bigint);
  if (amt >= s.pos) amt = s.pos;
  if (amt === 0n) return HOLD;
  pending.push({ asset, side: 'sell', spend: 0n, qty: amt });
  return { action: 'sell', pct: Number(cand.pct) };
}

for await (const line of stdinLines()) {
  if (!process.stdout.write(`${JSON.stringify(decide(line))}\n`)) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
