// Entry / liquidation simulation. Mirror of chartlib.simulate_entry (verified against Python by test_sim.js).
(function (root) {
  function liqDist(lev, liqFrac) { return liqFrac / lev; }
  // S: {c:[], h:[], l:[]}; idx = entry second index; returns outcome
  function simulateEntry(S, idx, side, lev, liqFrac, entry, horizon) {
    const n = S.c.length, d = liqDist(lev, liqFrac), sgn = side === 'long' ? 1 : -1;
    const e = entry == null ? S.c[idx] : entry, liq = e * (1 - sgn * d);
    let peak = 0, peakIdx = idx, liqIdx = null;
    const end = horizon == null ? n : Math.min(n, idx + 1 + horizon);
    for (let i = idx + 1; i < end; i++) {
      const hit = side === 'long' ? S.l[i] <= liq : S.h[i] >= liq;
      if (hit) { liqIdx = i; break; }
      const fav = side === 'long' ? S.h[i] : S.l[i];
      const pk = sgn * (fav - e) / e / d * 100;
      if (pk > peak) { peak = pk; peakIdx = i; }
    }
    const last = liqIdx !== null ? liqIdx : end - 1;
    const fin = liqIdx !== null ? -100 : sgn * (S.c[last] - e) / e / d * 100;
    return { side, idx, entry: e, liq, liqIdx, peak, peakIdx, fin, endIdx: last, d };
  }
  const api = { simulateEntry, liqDist };
  if (typeof module !== 'undefined') module.exports = api; else root.Sim = api;
})(typeof window!=="undefined"?window:globalThis);
