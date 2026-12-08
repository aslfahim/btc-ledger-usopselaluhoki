# Dual-Timeframe Regime Basket — Strategy

A per-asset regime-switching bot for the BTC Ledger (btc-ledger/v1): each
asset (ETH, SOL, RAY, quoted in BTC on 15-minute candles) is classified by
where its close sits relative to its own 80-candle simple moving average,
and the regime decides whether the bot holds a core position, hunts a
range swing, or stays flat.

## Mechanism

Trend is measured in basis points: `trend = floor(close * 10000 / SMA80) - 10000`.

- **Uptrend (`trend > +50 bps`)** — hold a **core** position: buy **33% of
  total holdings** when flat. A core position has no take-profit; it rides
  the regime and is only cut by the catastrophic stop or a regime break.
- **Flat regime (`-100 bps <= trend <= +50 bps`)** — **swing entries only**:
  buy 33% when the close has dipped at least **200 bps below the highest
  close of the last 32 candles** (the second, shorter timeframe). A swing
  position exits at **+250 bps** over its fill price (take-profit, checked
  only while the trend is still in the flat band), or by the shared stops.
- **Downtrend (`trend < -100 bps`)** — **flat**: sell everything held and
  stay out until the regime recovers.
- **Catastrophic stop** — in every regime, a close at or below **500 bps
  under the fill price** sells 100% immediately.
- **Cooldown** — after any exit, the asset waits **4 of its own candles**
  before it may enter again.
- **Warm-up** — while fewer than 80 closes are known for an asset, a flat
  asset with no cooldown takes the core 33% position immediately.

Position entry price is the open of the candle at which the order fills
(the candle after the decision candle), matching the engine.

## Parameters (frozen)

| Parameter | Value |
| --- | --- |
| Regime SMA length `L` | 80 candles |
| Core / swing size | 33% of total holdings |
| Uptrend threshold `up` | +50 bps |
| Downtrend threshold `down` | −100 bps |
| Swing lookback `L2` | 32 candles |
| Swing dip `dip` | 200 bps below the 32-candle high |
| Swing take-profit `tp` | +250 bps over fill |
| Catastrophic stop `cat` | 500 bps under fill |
| Cooldown | 4 candles |

## Execution model

The bot mirrors the engine ledger exactly: orders decided on one candle
fill at the next candle's open for that asset with a 0.3% fee; buys are
sized as a percentage of total holdings `E` (cash plus every position
marked at its latest close) and are rejected if they would exceed cash
minus the spend already reserved by unfilled buy orders; sells are capped
at the position actually held. All money arithmetic is exact `BigInt`
(floor division); the bot has no imports, no network, no randomness and
no clock, so two runs over the same feed answer identically.

## Local practice results (corrected BTC-quoted replay scorer)

- Full (288 steps): **score 1,037,380,814,396**, final 1,062,959,548,805,
  max drawdown 2.4064%, 9 trades
- First half (144 steps): score 974,955,803,337, drawdown 1.7850%, 3 trades
- Second half (144 steps): score 1,036,826,352,183, drawdown 2.4425%, 7 trades
