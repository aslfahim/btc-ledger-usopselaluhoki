# Dual-Timeframe Regime Basket

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/aslfahim/btc-ledger-usopselaluhoki/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/aslfahim/btc-ledger-usopselaluhoki/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A BTC Ledger (btc-ledger/v1) trading bot for the make.fun bounty
"BTC Ledger: Trade 14 Assets, Keep the Most BTC". Per asset, an SMA-80
regime gate sorts the market into three states: in an uptrend it holds a
33%-of-holdings core position, in a flat regime it takes 33% dip-buy
swing entries 200 bps below the 32-candle high with a +250 bps
take-profit, and in a downtrend it stays flat. A 500 bps catastrophic
stop and a 4-candle cooldown after every exit keep drawdowns shallow —
2.41% maximum on the local practice replay, finishing at a score of
1,037,380,814,396 from the 1,000,000,000,000 pBTC start.

See [STRATEGY.md](STRATEGY.md) for the full mechanism and parameters.

## Running

```sh
node main.ts < candles.ndjson > answers.ndjson
```

The bot reads one JSON candle per line on stdin and writes exactly one
JSON answer per line on stdout (`{"action":"hold"}` or
`{"action":"buy","pct":N}` / `{"action":"sell","pct":N}`). It is a single
self-contained TypeScript file: no imports, no dependencies, no network,
no randomness — Node runs it directly.

## License

MIT
