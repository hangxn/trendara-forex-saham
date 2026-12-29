"use strict";
/* TRENDARA — fungsi analisis murni (tanpa DOM).
   Dipakai browser lewat window.TrendaraAnalysis dan diuji di Node lewat module.exports. */

const num = (v, d = 2) =>
  Number(v).toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d });
const signedPct = (v, d = 2) => `${v >= 0 ? "+" : ""}${num(v, d)}%`;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* ---------- dasar ---------- */
function sma(values, period) {
  const out = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

function ema(values, period) {
  const k = 2 / (period + 1);
  const out = new Array(values.length).fill(null);
  let prev = null;
  for (let i = 0; i < values.length; i++) {
    prev = prev === null ? values[i] : values[i] * k + prev * (1 - k);
    if (i >= period - 1) out[i] = prev;
  }
  return out;
}

function rsiSeries(values, period = 14) {
  const n = Array.isArray(values) ? values.length : 0;
  const out = new Array(n).fill(null);
  if (n <= period) return out;
  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1];
    if (d > 0) gain += d; else loss -= d;
  }
  gain /= period; loss /= period;
  const read = () => {
    if (loss === 0) return gain === 0 ? 50 : 100;
    return 100 - 100 / (1 + gain / loss);
  };
  out[period] = read();
  for (let i = period + 1; i < n; i++) {
    const d = values[i] - values[i - 1];
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = read();
  }
  return out;
}

function rsi(values, period = 14) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const s = rsiSeries(values, period);
  return s[s.length - 1];
}

function macd(values, fastPeriod = 12, slowPeriod = 26, signalPeriod = 9) {
  const n = Array.isArray(values) ? values.length : 0;
  const emptySeries = () => new Array(n).fill(null);
  if (n < slowPeriod) {
    return { line: null, signal: null, hist: null, lineSeries: emptySeries(), signalSeries: emptySeries(), histSeries: emptySeries() };
  }
  const fastE = ema(values, fastPeriod), slowE = ema(values, slowPeriod);
  const lineSeries = values.map((_, i) =>
    fastE[i] !== null && slowE[i] !== null ? fastE[i] - slowE[i] : null);
  const first = lineSeries.findIndex((v) => v !== null);
  const lineVals = lineSeries.slice(first);
  const sigVals = ema(lineVals, signalPeriod);
  const signalSeries = new Array(n).fill(null);
  for (let j = 0; j < lineVals.length; j++) {
    if (sigVals[j] !== null) signalSeries[first + j] = sigVals[j];
  }
  const histSeries = values.map((_, i) =>
    lineSeries[i] !== null && signalSeries[i] !== null ? lineSeries[i] - signalSeries[i] : null);
  const last = n - 1;
  return {
    line: lineSeries[last], signal: signalSeries[last], hist: histSeries[last],
    lineSeries, signalSeries, histSeries,
  };
}

function bollinger(values, period = 20, mult = 2) {
  const n = Array.isArray(values) ? values.length : 0;
  const midSeries = n >= period ? sma(values, period) : new Array(n).fill(null);
  const upperSeries = new Array(n).fill(null), lowerSeries = new Array(n).fill(null);
  for (let i = period - 1; i < n; i++) {
    const win = values.slice(i - period + 1, i + 1);
    const mean = midSeries[i];
    const variance = win.reduce((s, v) => s + (v - mean) ** 2, 0) / period;
    const sd = Math.sqrt(Math.max(0, variance));
    upperSeries[i] = mean + mult * sd;
    lowerSeries[i] = mean - mult * sd;
  }
  const last = n - 1;
  const mid = last >= 0 ? midSeries[last] : null;
  const upper = last >= 0 ? upperSeries[last] : null;
  const lower = last >= 0 ? lowerSeries[last] : null;
  const width = upper !== null && lower !== null ? upper - lower : null;
  return {
    mid, upper, lower,
    bandwidth: width !== null && mid ? (width / mid) * 100 : null,
    percentB: width !== null && width > 1e-12 ? (values[last] - lower) / width : (width === 0 ? 0.5 : null),
    midSeries, upperSeries, lowerSeries,
  };
}

function atr(highs, lows, closes, period = 14) {
  if (!Array.isArray(closes) || closes.length <= period) return null;
  const n = closes.length;
  const tr = (i) => i === 0
    ? highs[0] - lows[0]
    : Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1]));
  let sum = 0;
  for (let i = 1; i <= period; i++) sum += tr(i);
  let value = sum / period;
  for (let i = period + 1; i < n; i++) value = (value * (period - 1) + tr(i)) / period;
  return value;
}

function annualizedVolatility(closes, lookback = 20) {
  if (!Array.isArray(closes) || closes.length < lookback + 1) return null;
  const slice = closes.slice(-(lookback + 1));
  const rets = [];
  for (let i = 1; i < slice.length; i++) {
    if (slice[i - 1] > 0 && slice[i] > 0) rets.push(Math.log(slice[i] / slice[i - 1]));
  }
  if (rets.length < 2) return null;
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const variance = rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1);
  return Math.sqrt(variance) * Math.sqrt(252) * 100;
}

function periodReturnPct(closes, bars) {
  if (!Array.isArray(closes) || bars < 0 || closes.length <= bars) return null;
  const base = closes[closes.length - 1 - bars], last = closes[closes.length - 1];
  if (!(base > 0) || !Number.isFinite(last)) return null;
  return (last / base - 1) * 100;
}

function maxDrawdown(values) {
  if (!Array.isArray(values) || values.length === 0) return { pct: null, peakIndex: -1, troughIndex: -1 };
  let peak = values[0], peakIdx = 0, maxDD = 0, ddPeak = 0, ddTrough = 0;
  for (let i = 1; i < values.length; i++) {
    if (values[i] > peak) { peak = values[i]; peakIdx = i; }
    const dd = peak > 0 ? ((peak - values[i]) / peak) * 100 : 0;
    if (dd > maxDD) { maxDD = dd; ddPeak = peakIdx; ddTrough = i; }
  }
  return { pct: maxDD, peakIndex: ddPeak, troughIndex: ddTrough };
}

function linearRegression(values) {
  const n = Array.isArray(values) ? values.length : 0;
  if (n < 2) return { slope: 0, intercept: n ? values[0] : 0, r2: 0 };
  let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    const y = values[i];
    sx += i; sy += y; sxx += i * i; sxy += i * y; syy += y * y;
  }
  const denom = n * sxx - sx * sx;
  const slope = denom === 0 ? 0 : (n * sxy - sx * sy) / denom;
  const intercept = (sy - slope * sx) / n;
  const ssTot = syy - (sy * sy) / n;
  let ssRes = 0;
  for (let i = 0; i < n; i++) ssRes += (values[i] - (intercept + slope * i)) ** 2;
  const r2 = ssTot > 1e-12 ? clamp(1 - ssRes / ssTot, 0, 1) : 0;
  return { slope, intercept, r2 };
}

/* ---------- rezim, level, sinyal ---------- */
function regime(closes, lookback = 60) {
  const empty = { trend: "range", trendLabel: "Data belum cukup", slopePctAnnual: null, r2: null,
    volPct: null, volState: "normal", volPercentile: null };
  if (!Array.isArray(closes) || closes.length < 30) return empty;
  const win = closes.slice(-Math.min(lookback, closes.length));
  if (win.some((v) => !(v > 0))) return empty;
  const lr = linearRegression(win.map((v) => Math.log(v)));
  const slopePctAnnual = (Math.expm1(lr.slope * 252)) * 100;
  let trend, trendLabel;
  if (lr.r2 < 0.15) { trend = "range"; trendLabel = "Bergerak menyamping"; }
  else if (slopePctAnnual > 0) {
    trend = "naik"; trendLabel = lr.r2 >= 0.5 ? "Tren naik" : "Kecenderungan naik";
  } else {
    trend = "turun"; trendLabel = lr.r2 >= 0.5 ? "Tren turun" : "Kecenderungan turun";
  }
  const volLook = 20;
  const volPct = annualizedVolatility(closes, volLook);
  const seg = closes.slice(-Math.min(closes.length, 140 + volLook));
  const roll = [];
  for (let end = volLook; end <= seg.length; end++) {
    const v = annualizedVolatility(seg.slice(0, end), volLook);
    if (v !== null) roll.push(v);
  }
  let volPercentile = null, volState = "normal";
  if (volPct !== null && roll.length) {
    if (volPct <= 1e-9) { volPercentile = 0; volState = "rendah"; }
    else {
      volPercentile = (roll.filter((v) => v <= volPct + 1e-12).length / roll.length) * 100;
      volState = volPercentile >= 75 ? "tinggi" : volPercentile <= 25 ? "rendah" : "normal";
    }
  }
  return { trend, trendLabel, slopePctAnnual, r2: lr.r2, volPct, volState, volPercentile };
}

function swingLevels(dates, highs, lows, closes, lookback = 90, wing = 3) {
  const none = { support: null, resistance: null, supportTouches: 0, resistanceTouches: 0 };
  if (!Array.isArray(closes) || closes.length < wing * 2 + 1) return none;
  const n = closes.length;
  const start = Math.max(0, n - lookback);
  const price = closes[n - 1];
  const pivHighs = [], pivLows = [];
  for (let i = start + wing; i < n - wing; i++) {
    let isHigh = true, isLow = true;
    for (let j = i - wing; j <= i + wing; j++) {
      if (j === i) continue;
      if (highs[j] >= highs[i]) isHigh = false;
      if (lows[j] <= lows[i]) isLow = false;
    }
    if (isHigh) pivHighs.push({ v: highs[i], i });
    if (isLow) pivLows.push({ v: lows[i], i });
  }
  const tol = 0.0075;
  const touches = (list, value) =>
    value === null ? 0 : list.filter((p) => Math.abs(p.v / value - 1) <= tol).length;
  const above = pivHighs.filter((p) => p.v >= price * 1.001).sort((a, b) => a.v - b.v);
  const below = pivLows.filter((p) => p.v <= price * 0.999).sort((a, b) => b.v - a.v);
  let resistance = above.length ? above[0].v : Math.max(...highs.slice(start));
  let support = below.length ? below[0].v : Math.min(...lows.slice(start));
  if (!(resistance > price)) {
    const alt = pivHighs.filter((p) => p.v > price).sort((a, b) => a.v - b.v);
    resistance = alt.length ? alt[0].v : Math.max(...highs.slice(start));
  }
  if (!(support < price)) {
    const alt = pivLows.filter((p) => p.v < price).sort((a, b) => b.v - a.v);
    support = alt.length ? alt[0].v : Math.min(...lows.slice(start));
  }
  return {
    resistance, support,
    resistanceTouches: touches(pivHighs, resistance),
    supportTouches: touches(pivLows, support),
  };
}

function signalScore(closes) {
  const n = Array.isArray(closes) ? closes.length : 0;
  const price = n ? closes[n - 1] : null;
  const ma20s = n >= 20 ? sma(closes, 20) : new Array(n).fill(null);
  const ma50s = n >= 50 ? sma(closes, 50) : new Array(n).fill(null);
  const ma20 = ma20s[n - 1] ?? null;
  const ma50 = ma50s[n - 1] ?? null;
  const r = rsi(closes, 14);
  const m = macd(closes);
  const hist = m.hist ?? 0;
  const prevHist = n > 1 && m.histSeries[n - 2] != null ? m.histSeries[n - 2] : 0;
  const mom5 = periodReturnPct(closes, 5) ?? 0;
  const components = [];
  const add = (key, label, value, contribution, max, note) =>
    components.push({ key, label, value, contribution, max, note });

  if (ma20 !== null && price > 0) {
    const diff = (price / ma20 - 1) * 100;
    const c = diff > 0.15 ? 20 : diff < -0.15 ? -20 : 0;
    add("ma20", "Harga vs MA20", diff, c, 20,
      c > 0 ? `Harga ${signedPct(diff)} di atas MA20 — tren jangka pendek naik.`
        : c < 0 ? `Harga ${signedPct(diff)} di bawah MA20 — tren jangka pendek turun.`
          : `Harga menempel MA20 (${signedPct(diff)}) — belum ada arah jelas.`);
  } else {
    add("ma20", "Harga vs MA20", null, 0, 20, "Data belum cukup untuk MA20.");
  }

  if (ma20 !== null && ma50 !== null) {
    const spread = (ma20 / ma50 - 1) * 100;
    const c = spread > 0.1 ? 20 : spread < -0.1 ? -20 : 0;
    add("maCross", "MA20 vs MA50", spread, c, 20,
      c > 0 ? `MA20 ${signedPct(spread)} di atas MA50 — tren menengah naik.`
        : c < 0 ? `MA20 ${signedPct(spread)} di bawah MA50 — tren menengah turun.`
          : `MA20 dan MA50 berimpit (${signedPct(spread)}) — transisi.`);
  } else {
    add("maCross", "MA20 vs MA50", null, 0, 20, "Data belum cukup untuk MA50.");
  }

  if (price > 0 && m.line !== null) {
    const normLine = (m.line / price) * 100;
    const cLine = normLine > 0.05 ? 20 : normLine < -0.05 ? -20 : 0;
    add("macdLine", "Garis MACD vs nol", normLine, cLine, 20,
      cLine > 0 ? "Garis MACD di atas nol — momentum naik."
        : cLine < 0 ? "Garis MACD di bawah nol — momentum turun."
          : "Garis MACD datar di sekitar nol.");
    const deltaNorm = ((hist - prevHist) / price) * 100;
    const cs = deltaNorm > 0.02 ? 10 : deltaNorm < -0.02 ? -10 : 0;
    add("macdSlope", "Perubahan histogram MACD", deltaNorm, cs, 10,
      cs > 0 ? "Histogram MACD melebar — tekanan beli menguat."
        : cs < 0 ? "Histogram MACD menyempit — tekanan beli melemah."
          : "Perubahan histogram MACD datar.");
  } else {
    add("macdLine", "Garis MACD vs nol", null, 0, 20, "Data belum cukup untuk MACD.");
    add("macdSlope", "Perubahan histogram MACD", null, 0, 10, "Data belum cukup untuk MACD.");
  }

  if (r !== null) {
    let c = 0, note;
    if (r > 70) { c = -15; note = `RSI ${num(r, 1)} overbought — waspada koreksi.`; }
    else if (r < 30) { c = 15; note = `RSI ${num(r, 1)} oversold — potensi pantulan.`; }
    else if (r >= 55) { c = 10; note = `RSI ${num(r, 1)} — momentum positif.`; }
    else if (r <= 45) { c = -10; note = `RSI ${num(r, 1)} — momentum negatif.`; }
    else { note = `RSI ${num(r, 1)} netral.`; }
    add("rsi", "RSI (14)", r, c, 15, note);
  } else {
    add("rsi", "RSI (14)", null, 0, 15, "Data belum cukup untuk RSI.");
  }

  const cm = mom5 > 0.25 ? 15 : mom5 < -0.25 ? -15 : 0;
  add("mom5", "Momentum 5 hari", mom5, cm, 15,
    cm > 0 ? `Momentum 5 hari ${signedPct(mom5, 2)} — dorongan naik.`
      : cm < 0 ? `Momentum 5 hari ${signedPct(mom5, 2)} — dorongan turun.`
        : `Momentum 5 hari datar (${signedPct(mom5, 2)}).`);

  const rawScore = components.reduce((s, c) => s + c.contribution, 0);
  const score = clamp(rawScore, -100, 100);
  const label = score >= 30 ? "BELI" : score <= -30 ? "JUAL" : "NETRAL";
  const strength = Math.abs(score) >= 55 ? "kuat" : Math.abs(score) >= 30 ? "sedang" : "lemah";
  return {
    score, label, strength,
    reasons: components.map((c) => c.note),
    components,
    ma20, ma50, rsi: r, macd: m, mom5,
  };
}

/* ---------- backtest sederhana yang transparan ---------- */
function backtestMaCross(closes, { fast = 20, slow = 50, feePct = 0.1 } = {}) {
  const n = Array.isArray(closes) ? closes.length : 0;
  if (n < slow + 2) {
    return { ok: false, reason: `Butuh minimal ${slow + 2} sesi data (tersedia ${n}).` };
  }
  const fee = Math.max(0, Number.isFinite(Number(feePct)) ? Number(feePct) : 0.1) / 100;
  const maFast = sma(closes, fast), maSlow = sma(closes, slow);
  const equityCurve = new Array(n).fill(1);
  const trades = [];
  let equity = 1, units = 0, invested = false, entryIdx = 0, entryPrice = 0, investedDays = 0;
  const makeTrade = (ei, xi, ep, xp) => ({
    entryIndex: ei, exitIndex: xi, entry: ep, exit: xp,
    returnPct: ((xp / ep) * (1 - fee) * (1 - fee) - 1) * 100,
  });
  for (let i = 0; i < n; i++) {
    const hasMA = maFast[i] !== null && maSlow[i] !== null;
    if (!invested && hasMA && maFast[i] > maSlow[i]) {
      units = (equity * (1 - fee)) / closes[i];
      equity = units * closes[i];
      invested = true; entryIdx = i; entryPrice = closes[i];
    } else if (invested && hasMA && maFast[i] <= maSlow[i]) {
      equity = units * closes[i] * (1 - fee);
      units = 0; invested = false;
      trades.push(makeTrade(entryIdx, i, entryPrice, closes[i]));
    } else if (invested) {
      equity = units * closes[i];
    }
    if (invested) investedDays++;
    equityCurve[i] = equity;
  }
  if (invested) {
    const i = n - 1;
    equity = units * closes[i] * (1 - fee);
    units = 0; invested = false;
    trades.push(makeTrade(entryIdx, i, entryPrice, closes[i]));
    equityCurve[i] = equity;
  }
  const wins = trades.filter((t) => t.returnPct > 0);
  const losses = trades.filter((t) => t.returnPct < 0);
  const grossProfit = wins.reduce((s, t) => s + t.returnPct, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.returnPct, 0));
  const profitFactor = losses.length ? grossProfit / grossLoss : (wins.length ? Infinity : 0);
  return {
    ok: true,
    equity: equityCurve,
    buyHold: closes.map((c) => c / closes[0]),
    trades,
    totalReturnPct: (equity - 1) * 100,
    buyHoldReturnPct: (closes[n - 1] / closes[0] - 1) * 100,
    maxDrawdownPct: maxDrawdown(equityCurve).pct,
    tradeCount: trades.length,
    winRatePct: trades.length ? (wins.length / trades.length) * 100 : 0,
    profitFactor,
    exposurePct: (investedDays / n) * 100,
    bars: n,
    fast, slow, feePct,
  };
}

/* ---------- korelasi ---------- */
function correlation(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length < 3) return null;
  const n = a.length;
  let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
  ma /= n; mb /= n;
  let num_ = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) {
    const xa = a[i] - ma, xb = b[i] - mb;
    num_ += xa * xb; da += xa * xa; db += xb * xb;
  }
  const denom = Math.sqrt(da * db);
  if (!(denom > 1e-12)) return null;
  return clamp(num_ / denom, -1, 1);
}

function corrMatrix(datasets, lookback = 60) {
  const fail = (reason) => ({ ok: false, reason, ids: [], matrix: [], commonDates: 0 });
  if (!Array.isArray(datasets) || datasets.length < 2) return fail("Butuh minimal dua instrumen.");
  const maps = datasets.map((ds) => new Map(ds.dates.map((d, i) => [d, ds.closes[i]])));
  const common = [];
  for (const [d] of maps[0]) {
    if (maps.every((m) => m.has(d) && Number.isFinite(m.get(d)) && m.get(d) > 0)) common.push(d);
  }
  common.sort();
  const minNeed = Math.max(12, lookback + 1);
  if (common.length < minNeed) {
    return fail(`Data tanggal bersama tidak cukup (${common.length} sesi; butuh ${minNeed}).`);
  }
  const used = common.slice(-minNeed);
  const rets = maps.map((m) => {
    const out = [];
    for (let i = 1; i < used.length; i++) out.push(m.get(used[i]) / m.get(used[i - 1]) - 1);
    return out;
  });
  const ids = datasets.map((ds) => ds.id);
  const matrix = ids.map((_, i) => ids.map((_, j) => (i === j ? 1 : correlation(rets[i], rets[j]))));
  return { ok: true, ids, matrix, commonDates: used.length, startDate: used[0], endDate: used[used.length - 1] };
}

/* ---------- impor CSV ---------- */
function splitCsvLine(line, delim) {
  const out = [];
  let cur = "", inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === delim && !inQ) { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

const HEADER_ALIASES = {
  date: ["date", "tanggal", "waktu", "time", "tgl"],
  open: ["open", "buka", "opening"],
  high: ["high", "tertinggi", "max"],
  low: ["low", "terendah", "min"],
  close: ["close", "tutup", "harga", "price", "last", "adj close", "adjclose", "close*"],
  volume: ["volume", "vol", "volume*"],
};

function parseCsvNumber(raw, delim) {
  let s = String(raw ?? "").trim().replace(/\s/g, "");
  if (!s) return NaN;
  s = s.replace(/^rp/i, "").replace(/%$/, "");
  if (s.includes(",") && s.includes(".")) {
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (s.includes(",")) {
    if (delim === ",") s = s.replace(/,/g, "");
    else s = s.replace(/\./g, "").replace(",", ".");
  }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return NaN;
  return Number(s);
}

function parseCsvDate(raw) {
  let s = String(raw ?? "").trim();
  if (!s) return null;
  s = s.split(/[T ]/)[0];
  let y, m, d;
  let mt = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (mt) { y = +mt[1]; m = +mt[2]; d = +mt[3]; }
  else {
    mt = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (mt) { d = +mt[1]; m = +mt[2]; y = +mt[3]; }
  }
  if (!y) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

function parseCsv(text) {
  const fail = (error) => ({ ok: false, error });
  if (typeof text !== "string" || !text.trim()) return fail("File CSV kosong.");
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  if (lines.length < 2) return fail("CSV harus punya baris header dan data.");
  const headerLine = lines[0];
  const candidates = [
    [";", (headerLine.match(/;/g) || []).length],
    ["\t", (headerLine.match(/\t/g) || []).length],
    [",", (headerLine.match(/,/g) || []).length],
  ].sort((a, b) => b[1] - a[1]);
  const delim = candidates[0][0];
  if (candidates[0][1] === 0) return fail("Pemisah kolom tidak dikenali (pakai koma, titik koma, atau tab).");
  const header = splitCsvLine(headerLine, delim).map((h) => h.toLowerCase().replace(/\s+/g, " ").trim());
  const findIdx = (key) => header.findIndex((h) => HEADER_ALIASES[key].includes(h));
  const idx = { date: findIdx("date"), open: findIdx("open"), high: findIdx("high"),
    low: findIdx("low"), close: findIdx("close"), volume: findIdx("volume") };
  if (idx.date < 0 || idx.close < 0) {
    return fail("Kolom tanggal (date/tanggal) dan close/tutup wajib ada di header.");
  }
  const need = Math.max(idx.date, idx.close);
  const byDate = new Map();
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delim);
    if (cols.length <= need) return fail(`Baris ${i + 1}: jumlah kolom kurang.`);
    const date = parseCsvDate(cols[idx.date]);
    if (!date) return fail(`Baris ${i + 1}: tanggal tidak valid ("${cols[idx.date]}").`);
    const close = parseCsvNumber(cols[idx.close], delim);
    if (!(close > 0) || !Number.isFinite(close)) return fail(`Baris ${i + 1}: harga close tidak valid.`);
    const read = (k, fallback) => {
      if (idx[k] < 0 || !cols[idx[k]]) return fallback;
      return parseCsvNumber(cols[idx[k]], delim);
    };
    const open = read("open", close), high = read("high", close), low = read("low", close);
    if (!(open > 0) || !(high > 0) || !(low > 0)) return fail(`Baris ${i + 1}: harga OHLC tidak valid.`);
    if (high < low) return fail(`Baris ${i + 1}: high lebih kecil dari low.`);
    let volume = 0;
    if (idx.volume >= 0 && cols[idx.volume]) {
      volume = parseCsvNumber(cols[idx.volume], delim);
      if (!(volume >= 0) || !Number.isFinite(volume)) return fail(`Baris ${i + 1}: volume tidak valid.`);
    }
    byDate.set(date, { date, open, high, low, close, volume });
  }
  const rows = [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (rows.length < 60) return fail(`Minimal 60 baris data harian (baru ${rows.length}).`);
  const volume = rows.map((r) => r.volume);
  return {
    ok: true,
    dates: rows.map((r) => r.date),
    open: rows.map((r) => r.open),
    high: rows.map((r) => r.high),
    low: rows.map((r) => r.low),
    close: rows.map((r) => r.close),
    volume,
    hasVolume: idx.volume >= 0 && volume.some((v) => v > 0),
    rows: rows.length,
  };
}

/* ---------- risiko ---------- */
function quotePerAccount(account, quote, rates = {}) {
  if (account === quote) return 1;
  const idrPer = (cur) => {
    if (cur === "IDR") return 1;
    if (cur === "USD") return rates.USDIDR > 0 ? rates.USDIDR : null;
    if (cur === "JPY") return rates.USDIDR > 0 && rates.USDJPY > 0 ? rates.USDIDR / rates.USDJPY : null;
    return null;
  };
  const a = idrPer(account), q = idrPer(quote);
  if (!a || !q) return null;
  return a / q;
}

function riskCalc({ modal, riskPct, entry, sl, tp, type = "saham", account = "IDR", quote = "IDR", rates = {}, pipSize = null }) {
  if (!(modal > 0) || !Number.isFinite(modal)) return { error: "Modal harus lebih besar dari nol." };
  if (!(riskPct > 0) || !Number.isFinite(riskPct)) return { error: "Risiko per trade harus lebih besar dari nol." };
  if (!(entry > 0) || !Number.isFinite(entry)) return { error: "Harga entry harus lebih besar dari nol." };
  if (!(sl > 0) || !Number.isFinite(sl)) return { error: "Stop loss harus lebih besar dari nol." };
  const hasTp = tp !== undefined && tp !== null && tp !== "" && Number.isFinite(Number(tp));
  const tpNum = hasTp ? Number(tp) : NaN;
  if (hasTp && !(tpNum > 0)) return { error: "Take profit harus kosong atau lebih besar dari nol." };
  const distance = Math.abs(entry - sl);
  if (!(distance > 0)) return { error: "Entry dan stop loss tidak boleh sama." };
  const qpa = quotePerAccount(account, quote, rates);
  if (!(qpa > 0)) return { error: `Kurs konversi ${quote} ke ${account} belum tersedia.` };
  const riskAmount = (modal * riskPct) / 100;
  const riskQuote = riskAmount * qpa;
  const units = riskQuote / distance;
  let unitsUsed = units;
  const out = {
    riskAmount, riskQuote, distance, distancePct: (distance / entry) * 100,
    quotePerAccount: qpa, account, quote, type, pipSize, warnings: [],
  };
  if (type === "forex") {
    out.lots = units / 100000;
    if (pipSize > 0) {
      out.pipValueQuote = pipSize * units;
      out.pipValueAccount = out.pipValueQuote / qpa;
    }
  } else if (type === "saham") {
    unitsUsed = Math.floor(units);
    out.shares = unitsUsed;
    out.lotIdx = Math.floor(unitsUsed / 100);
    if (unitsUsed % 100 !== 0) {
      out.warnings.push("Jumlah lembar bukan kelipatan 1 lot (100 lembar); di IDX order dibulatkan ke lot.");
    }
  } else {
    unitsUsed = Math.floor(units * 100) / 100;
  }
  out.units = units;
  out.unitsUsed = unitsUsed;
  out.actualRiskQuote = unitsUsed * distance;
  out.actualRisk = out.actualRiskQuote / qpa;
  if (!(unitsUsed > 0)) out.warnings.push("Ukuran posisi terhitung nol; risiko terlalu kecil untuk jarak stop ini.");
  if (hasTp) {
    out.rr = Math.abs(tpNum - entry) / distance;
    out.potentialProfit = out.actualRisk * out.rr;
    out.breakevenWinRate = 100 / (1 + out.rr);
    if (out.rr < 1) out.warnings.push("R:R di bawah 1:1 — potensi reward lebih kecil dari risiko.");
  }
  if (type === "saham" && out.shares > 0 && out.shares < 100) {
    out.warnings.push("Modal risiko belum cukup untuk 1 lot (100 lembar).");
  }
  if (riskPct > 5) out.warnings.push("Risiko per trade di atas 5% modal — sangat agresif.");
  return out;
}

const API = {
  sma, ema, rsi, rsiSeries, macd, bollinger, atr, annualizedVolatility, periodReturnPct,
  maxDrawdown, linearRegression, regime, swingLevels, signalScore, backtestMaCross,
  correlation, corrMatrix, parseCsv, quotePerAccount, riskCalc,
};
if (typeof module !== "undefined" && module.exports) module.exports = API;
if (typeof window !== "undefined") window.TrendaraAnalysis = API;
