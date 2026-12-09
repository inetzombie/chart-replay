// Browser-side real 1s data + stats (static, no server). Mirrors chartlib.py.
// Sources: Binance public 1s klines via data-api.binance.vision (CORS *), fallback Coinbase Exchange trades aggregated to 1s.
(function (root) {
  const PAIRS = { BTC: { binance: 'BTCUSDT', coinbase: 'BTC-USD' }, SOL: { binance: 'SOLUSDT', coinbase: 'SOL-USD' },
                  HYPE: { binance: 'HYPEUSDT', coinbase: 'HYPE-USD' }, ETH: { binance: 'ETHUSDT', coinbase: 'ETH-USD' } };
  const SYMBOLS = Object.keys(PAIRS);
  const SOURCES = [
    { id: 'auto', label: 'Auto (Binance 1s klines → Coinbase trades)' },
    { id: 'binance.vision', label: 'Binance 1s klines (data-api.binance.vision)' },
    { id: 'coinbase', label: 'Coinbase Exchange trades → 1s (recent, sparse)' },
  ];
  const DEFAULT_LIQ_FRAC = 0.94;
  const MAX_MIN = 180;

  async function getJSON(url) {
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) { let t = ''; try { t = (await r.text()).replace(/\s+/g, ' ').slice(0, 120); } catch (e) {} throw new Error(`HTTP ${r.status} from ${new URL(url).host}${t ? ': ' + t : ''}`); }
    return r.json();
  }

  async function binanceBars(sym, start, end) {
    const pair = PAIRS[sym].binance, bars = new Map();
    for (let c0 = Math.floor(start / 1000) * 1000; c0 < end; c0 += 1000) {
      const rows = await getJSON(`https://data-api.binance.vision/api/v3/klines?symbol=${pair}&interval=1s&startTime=${c0 * 1000}&limit=1000`);
      if (!Array.isArray(rows)) throw new Error('unexpected Binance response');
      for (const r of rows) { const s = Math.floor(r[0] / 1000); if (s >= start && s < end) bars.set(s, [+r[1], +r[2], +r[3], +r[4]]); }
    }
    return { bars, pair, label: 'Binance 1s klines (data-api.binance.vision)' };
  }

  async function coinbaseBars(sym, start, end) {
    const pair = PAIRS[sym].coinbase;
    if (Date.now() / 1000 - end > 3 * 3600) throw new Error('Coinbase fallback only supports windows ending within the last 3h');
    const trades = []; let after = null;
    for (let page = 0; page < 400; page++) {
      const url = `https://api.exchange.coinbase.com/products/${pair}/trades?limit=1000` + (after ? `&after=${after}` : '');
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) throw new Error(`HTTP ${r.status} from Coinbase`);
      const rows = await r.json(); if (!rows.length) break;
      let oldest = Infinity;
      for (const t of rows) { const ts = Date.parse(t.time) / 1000; oldest = Math.min(oldest, ts); if (ts >= start && ts < end) trades.push([ts, +t.price]); }
      after = r.headers.get('cb-after') || String(rows[rows.length - 1].trade_id);
      if (oldest < start) break;
    }
    if (!trades.length) throw new Error('Coinbase returned no trades in window');
    trades.sort((a, b) => a[0] - b[0]);
    const bars = new Map();
    for (const [ts, p] of trades) { const s = Math.floor(ts); const b = bars.get(s);
      if (!b) bars.set(s, [p, p, p, p]); else { b[1] = Math.max(b[1], p); b[2] = Math.min(b[2], p); b[3] = p; } }
    return { bars, pair, label: 'Coinbase trades aggregated to 1s' };
  }

  function densify(bars, start, end) {
    const n = end - start, o = [], h = [], l = [], c = []; let gaps = 0;
    const first = Math.min(...bars.keys()); let prev = bars.get(first)[0];
    for (let i = 0; i < n; i++) {
      const b = bars.get(start + i);
      if (b) { o.push(b[0]); h.push(b[1]); l.push(b[2]); c.push(b[3]); } else { o.push(prev); h.push(prev); l.push(prev); c.push(prev); gaps++; }
      prev = c[i];
    }
    return { n, o, h, l, c, gaps };
  }

  async function getSeries(sym, start, end, source) {
    sym = sym.toUpperCase(); if (!PAIRS[sym]) throw new Error('unknown symbol ' + sym);
    start = Math.floor(start); end = Math.floor(end);
    const order = source === 'auto' ? ['binance.vision', 'coinbase'] : [source];
    const errs = [];
    for (const src of order) {
      try {
        const r = src === 'binance.vision' ? await binanceBars(sym, start, end) : await coinbaseBars(sym, start, end);
        if (r.bars.size < Math.max(10, (end - start) * 0.2)) throw new Error(`only ${r.bars.size} bars for ${end - start}s`);
        return Object.assign({ symbol: sym, t0: start, source: src, label: r.label, pair: r.pair }, densify(r.bars, start, end));
      } catch (e) { errs.push(`${src}: ${e.message}`); }
    }
    throw new Error('all data sources failed: ' + errs.join(' | '));
  }

  function windowRange(S, w) {
    const { h, l, c, n } = S; if (w >= n) w = n;
    let best = 0; const dmax = [], dmin = [];
    for (let i = 0; i < n; i++) {
      while (dmax.length && h[dmax[dmax.length - 1]] <= h[i]) dmax.pop(); dmax.push(i);
      while (dmin.length && l[dmin[dmin.length - 1]] >= l[i]) dmin.pop(); dmin.push(i);
      while (dmax[0] <= i - w) dmax.shift();
      while (dmin[0] <= i - w) dmin.shift();
      if (i >= w - 1 || i === n - 1) { const r = (h[dmax[0]] - l[dmin[0]]) / c[Math.max(0, i - w + 1)]; if (r > best) best = r; }
    }
    return best;
  }

  function computeStats(S, lev, liqFrac, step = 30, horizon = 60) {
    const c = S.c, n = S.n, start = c[0], end = c[n - 1], d = liqFrac / lev;
    const hi = Math.max(...S.h), lo = Math.min(...S.l);
    const rets = []; for (let i = 1; i < n; i++) rets.push(Math.log(c[i] / c[i - 1]));
    const mean = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
    const sd1 = rets.length ? Math.sqrt(rets.reduce((a, r) => a + (r - mean) ** 2, 0) / Math.max(1, rets.length - 1)) : 0;
    let path = 0; for (let i = 1; i < n; i++) path += Math.abs(c[i] - c[i - 1]);
    const er = path > 0 ? Math.abs(end - start) / path : 0;
    const moves = {};
    for (const w of [1, 10, 60]) { const r = windowRange(S, w); moves[w] = { pct: r * 100, x_liq: r / d }; }
    let longs = 0, shorts = 0, tested = 0;
    for (let i = 0; i + horizon < n; i += step) {
      tested++;
      if (root.Sim.simulateEntry(S, i, 'long', lev, liqFrac, null, horizon).liqIdx !== null) longs++;
      if (root.Sim.simulateEntry(S, i, 'short', lev, liqFrac, null, horizon).liqIdx !== null) shorts++;
    }
    const drift = (end - start) / start;
    const dirn = Math.abs(drift) < 0.1 * d ? 'FLAT' : drift > 0 ? 'UP' : 'DOWN';
    return { start_price: start, end_price: end, hi, lo, range_pct: (hi - lo) / start * 100, range_x_liq: (hi - lo) / start / d,
      vol_1s_pct: sd1 * 100, vol_per_min_pct: sd1 * Math.sqrt(60) * 100, moves, liq_dist_pct: d * 100, liq_dist_usd: d * start,
      entries_tested: tested, entry_step: step, horizon, long_liq: longs, short_liq: shorts,
      drift_pct: drift * 100, drift_x_liq: drift / d, drift_dir: dirn, efficiency: er, seconds: n, gaps: S.gaps };
  }

  root.Data = { SYMBOLS, SOURCES, DEFAULT_LIQ_FRAC, MAX_MIN, getSeries, computeStats };
})(typeof window!=="undefined"?window:globalThis);
