"use strict";
/* TRENDARA — antarmuka meja analisis.
   Mesin indikator murni ada di analysis.js (window.TrendaraAnalysis);
   data pasar dibundel di data/market-data.js (window.TRENDARA_MARKET). */

(() => {
  const A = window.TrendaraAnalysis;
  const SNAP = window.TRENDARA_MARKET;
  const $ = (id) => document.getElementById(id);

  const COLORS = {
    bull: "#4fe3a5", bear: "#ff6b7a", accent: "#d9f56b", blue: "#7cb7ff",
    amber: "#f5b85c", violet: "#ad9df8", teal: "#8de5e0", peach: "#ff9f7a",
    text: "#f1eee2", muted: "#95aaa9", faint: "#6f8788", grid: "#16292d",
    panel: "#0c191b", bg2: "#0a1618", accentInk: "#0b140a",
  };

  const AI_KEY = "trendara-ai-config";
  const IMPORT_KEY = "trendara-import-v1";
  const FX_QUOTES = ["USD", "GBP", "AUD", "JPY", "IDR"];

  const FX_DEFS = [
    { id: "EURUSD", sym: "EUR/USD", name: "Euro / Dolar AS", quote: "USD", digits: 5, pipSize: 0.0001 },
    { id: "GBPUSD", sym: "GBP/USD", name: "Pound Sterling / Dolar AS", quote: "USD", digits: 5, pipSize: 0.0001 },
    { id: "USDJPY", sym: "USD/JPY", name: "Dolar AS / Yen Jepang", quote: "JPY", digits: 3, pipSize: 0.01 },
    { id: "USDIDR", sym: "USD/IDR", name: "Dolar AS / Rupiah", quote: "IDR", digits: 0, pipSize: 1 },
    { id: "AUDUSD", sym: "AUD/USD", name: "Dolar Australia / Dolar AS", quote: "USD", digits: 5, pipSize: 0.0001 },
  ];

  const BAR_OPTIONS = { 22: "1B", 66: "3B", 132: "6B", 252: "1T", 9999: "2T" };

  /* ---------- util ---------- */
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

  function nf(v, d = 2) {
    return Number.isFinite(v)
      ? v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d })
      : "—";
  }
  function signed(v, d = 2) {
    if (!Number.isFinite(v)) return "—";
    const r = Number(v.toFixed(d));
    return `${r > 0 ? "+" : ""}${nf(r === 0 ? 0 : r, d)}%`;
  }
  function clsSigned(v, d = 2) {
    if (!Number.isFinite(v)) return "flat";
    const r = Number(v.toFixed(d));
    return r > 0 ? "pos" : r < 0 ? "neg" : "flat";
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function roundTo(v, digits) {
    const f = 10 ** digits;
    return Math.round(v * f) / f;
  }
  const fmtPrice = (v, digits) => (Number.isFinite(v) ? nf(v, digits) : "—");
  function fmtCompact(v) {
    if (!Number.isFinite(v)) return "—";
    const a = Math.abs(v);
    if (a >= 1e12) return `${nf(v / 1e12, 2)} T`;
    if (a >= 1e9) return `${nf(v / 1e9, 2)} M`;
    if (a >= 1e6) return `${nf(v / 1e6, 1)} jt`;
    if (a >= 1e3) return `${nf(v / 1e3, 1)} rb`;
    return nf(v, 0);
  }
  function fmtMoney(v, cur) {
    if (!Number.isFinite(v)) return "—";
    const d = cur === "IDR" ? 0 : 2;
    try {
      return new Intl.NumberFormat("id-ID", {
        style: "currency", currency: cur, minimumFractionDigits: d, maximumFractionDigits: d,
      }).format(v);
    } catch {
      return `${nf(v, d)} ${cur}`;
    }
  }

  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const WEEKDAYS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
  function isoParts(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return { y, m, d };
  }
  function fmtDate(iso, withYear = true) {
    if (!iso) return "—";
    const { y, m, d } = isoParts(iso);
    return `${d} ${MONTHS[m - 1]}${withYear ? ` ${y}` : ""}`;
  }
  function fmtDateTip(iso) {
    const { y, m, d } = isoParts(iso);
    const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    return `${wd}, ${d} ${MONTHS[m - 1]} ${y}`;
  }
  function fmtDateAxis(iso, withYear) {
    const { y, m, d } = isoParts(iso);
    return withYear ? `${MONTHS[m - 1]} '${String(y).slice(-2)}` : `${d} ${MONTHS[m - 1]}`;
  }
  function fmtDateTime(value) {
    const dt = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(dt.getTime())) return "—";
    const hh = String(dt.getHours()).padStart(2, "0");
    const mm = String(dt.getMinutes()).padStart(2, "0");
    return `${dt.getDate()} ${MONTHS[dt.getMonth()]} ${dt.getFullYear()} ${hh}.${mm}`;
  }
  function lsGet(key) { try { return localStorage.getItem(key); } catch { return null; } }
  function lsSet(key, value) { try { localStorage.setItem(key, value); return true; } catch { return false; } }
  function lsDel(key) { try { localStorage.removeItem(key); } catch { /* penyimpanan diblokir */ } }

  function sparklineSvg(closes) {
    const slice = closes.slice(-40);
    if (slice.length < 2) return "";
    const w = 62, h = 22, pad = 2;
    let lo = Infinity, hi = -Infinity;
    for (const v of slice) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const span = hi - lo || 1;
    const pts = slice.map((v, i) =>
      `${(pad + (i / (slice.length - 1)) * (w - 2 * pad)).toFixed(1)},${(h - pad - ((v - lo) / span) * (h - 2 * pad)).toFixed(1)}`
    ).join(" ");
    const color = slice[slice.length - 1] >= slice[0] ? COLORS.bull : COLORS.bear;
    return `<svg class="watch-spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  }

  function sourceInfo(inst) {
    if (inst.source === "live") return { cls: "live", badge: "LIVE · ECB", chip: "LIVE" };
    if (inst.source === "snapshot") {
      return inst.type === "forex"
        ? { cls: "snap", badge: "SNAPSHOT · ECB", chip: "SNAPSHOT" }
        : { cls: "snap", badge: "SNAPSHOT · YAHOO", chip: "SNAPSHOT" };
    }
    return { cls: "import", badge: "IMPOR LOKAL", chip: "IMPOR" };
  }

  /* ---------- state ---------- */
  const state = {
    snapshotFx: null,
    fx: null,
    fxStatus: "loading",
    fxError: "",
    fxSeq: 0,
    importData: null,
    instruments: [],
    byId: new Map(),
    analysis: new Map(),
    currentId: "EURUSD",
    bars: 132,
    filter: "all",
    overlays: { ma20: true, ma50: true, bb: true, sr: true },
    sort: { key: "sym", dir: 1 },
    chart: null,
    crosshairIdx: null,
    riskPrefilledFor: null,
    riskHintOverride: null,
    dialogOpen: false,
    toastTimer: null,
  };

  /* ---------- data ---------- */
  function snapshotFxData() {
    const dates = SNAP.fx.dates;
    return { dates, pairs: SNAP.fx.pairs, source: "snapshot", lastDate: dates[dates.length - 1] };
  }

  function deriveFxFromRows(rows) {
    const byDate = new Map();
    for (const r of rows) {
      if (!r || typeof r.date !== "string" || !(r.rate > 0) || !FX_QUOTES.includes(r.quote)) continue;
      if (!byDate.has(r.date)) byDate.set(r.date, { EUR: 1 });
      byDate.get(r.date)[r.quote] = r.rate;
    }
    const dates = [];
    for (const [date, rates] of byDate) {
      if (FX_QUOTES.every((q) => rates[q] > 0)) dates.push(date);
    }
    dates.sort();
    const pairs = { EURUSD: [], GBPUSD: [], USDJPY: [], USDIDR: [], AUDUSD: [] };
    for (const date of dates) {
      const r = byDate.get(date);
      pairs.EURUSD.push(roundTo(r.USD, 6));
      pairs.GBPUSD.push(roundTo(r.USD / r.GBP, 6));
      pairs.USDJPY.push(roundTo(r.JPY / r.USD, 6));
      pairs.USDIDR.push(roundTo(r.IDR / r.USD, 6));
      pairs.AUDUSD.push(roundTo(r.USD / r.AUD, 6));
    }
    return { dates, pairs, source: "live", lastDate: dates[dates.length - 1] || null };
  }

  async function fetchLiveFx() {
    const from = new Date(Date.now() - 730 * 864e5).toISOString().slice(0, 10);
    const url = `https://api.frankfurter.dev/v2/rates?base=EUR&quotes=${FX_QUOTES.join(",")}&providers=ECB&from=${from}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    try {
      const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = await res.json();
      if (!Array.isArray(rows)) throw new Error("format respons tidak dikenal");
      const parsed = deriveFxFromRows(rows);
      if (parsed.dates.length < 120) throw new Error(`data live terlalu pendek (${parsed.dates.length} sesi)`);
      return parsed;
    } finally {
      clearTimeout(timer);
    }
  }

  function friendlyNetError(err) {
    if (!err) return "tidak diketahui";
    if (err.name === "AbortError") return "waktu habis";
    if (/failed to fetch|networkerror|load failed|fetch/i.test(err.message || "")) return "jaringan atau CORS gagal";
    return err.message || "tidak diketahui";
  }

  function stockLastDate() {
    let last = "";
    for (const s of Object.values(SNAP.stocks)) if (s.snapshotDate > last) last = s.snapshotDate;
    return last || "";
  }

  function loadStoredImport() {
    const raw = lsGet(IMPORT_KEY);
    if (!raw) return null;
    try {
      const d = JSON.parse(raw);
      const keys = ["dates", "open", "high", "low", "close"];
      if (!d || !keys.every((k) => Array.isArray(d[k]))) throw new Error("bentuk");
      const n = d.dates.length;
      if (n < 60 || !keys.every((k) => d[k].length === n)) throw new Error("panjang");
      if (!d.dates.every((x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x))) throw new Error("tanggal");
      if (!d.close.every((v) => typeof v === "number" && Number.isFinite(v) && v > 0)) throw new Error("close");
      if (!["open", "high", "low"].every((k) => d[k].every((v) => typeof v === "number" && Number.isFinite(v) && v > 0))) throw new Error("ohlc");
      if (!Array.isArray(d.volume) || d.volume.length !== n) d.volume = new Array(n).fill(0);
      return {
        name: String(d.name || "Data impor").slice(0, 60),
        dates: d.dates, open: d.open, high: d.high, low: d.low, close: d.close,
        volume: d.volume.map((v) => (Number.isFinite(v) && v >= 0 ? v : 0)),
        rows: n, importedAt: d.importedAt || null,
      };
    } catch {
      lsDel(IMPORT_KEY);
      return null;
    }
  }

  function buildInstruments() {
    const list = [];
    if (state.fx) {
      for (const def of FX_DEFS) {
        const closes = state.fx.pairs[def.id];
        if (!Array.isArray(closes) || closes.length === 0) continue;
        const zeroVol = new Array(closes.length).fill(0);
        list.push({
          id: def.id, sym: def.sym, name: def.name, type: "forex", typeLabel: "Valas",
          quote: def.quote, digits: def.digits, pipSize: def.pipSize, source: state.fx.source,
          dates: state.fx.dates, open: closes, high: closes, low: closes, close: closes,
          volume: zeroVol, hasVolume: false, hasOHLC: false,
          lastDate: state.fx.dates[state.fx.dates.length - 1],
        });
      }
    }
    for (const s of Object.values(SNAP.stocks)) {
      list.push({
        id: s.id, sym: s.sym, name: s.name, type: s.type,
        typeLabel: s.type === "indeks" ? "Indeks" : "Saham IDX",
        quote: s.quote || "IDR", digits: s.digits, pipSize: null, source: "snapshot",
        dates: s.dates, open: s.open, high: s.high, low: s.low, close: s.close,
        volume: s.volume, hasVolume: s.volume.some((v) => v > 0), hasOHLC: true,
        lastDate: s.dates[s.dates.length - 1], snapshotDate: s.snapshotDate,
      });
    }
    if (state.importData) {
      const d = state.importData;
      list.push({
        id: "IMPOR", sym: "IMPOR", name: d.name, type: "impor", typeLabel: "Data impor",
        quote: "IDR", digits: 2, pipSize: null, source: "import",
        dates: d.dates, open: d.open, high: d.high, low: d.low, close: d.close,
        volume: d.volume, hasVolume: d.volume.some((v) => v > 0), hasOHLC: true,
        lastDate: d.dates[d.dates.length - 1], importedAt: d.importedAt,
      });
    }
    return list;
  }

  /* ---------- analisis per instrumen ---------- */
  function computeAnalysis(inst) {
    const c = inst.close;
    const n = c.length;
    const ma20s = A.sma(c, 20);
    const ma50s = A.sma(c, 50);
    const bb = A.bollinger(c, 20, 2);
    const macd = A.macd(c);
    const rsiSeries = A.rsiSeries(c, 14);
    const signal = A.signalScore(c);
    const reg = A.regime(c, 60);
    const swings = A.swingLevels(inst.dates, inst.high, inst.low, c, 90, 3);
    const atr14 = n > 14 ? A.atr(inst.high, inst.low, c, 14) : null;
    const vol20 = A.annualizedVolatility(c, 20);
    const vol60 = A.annualizedVolatility(c, 60);
    const backtest = A.backtestMaCross(c, { fast: 20, slow: 50, feePct: 0.1 });
    const lb = Math.min(252, n);
    const hiArr = inst.hasOHLC ? inst.high.slice(n - lb) : c.slice(n - lb);
    const loArr = inst.hasOHLC ? inst.low.slice(n - lb) : c.slice(n - lb);
    let hi1y = -Infinity, hiIdx = 0, lo1y = Infinity, loIdx = 0;
    for (let i = 0; i < lb; i++) {
      if (hiArr[i] > hi1y) { hi1y = hiArr[i]; hiIdx = n - lb + i; }
      if (loArr[i] < lo1y) { lo1y = loArr[i]; loIdx = n - lb + i; }
    }
    const dd1y = A.maxDrawdown(c.slice(n - lb));
    const last = c[n - 1];
    const ret = {
      d1: A.periodReturnPct(c, 1),
      d5: A.periodReturnPct(c, 5),
      m1: A.periodReturnPct(c, 21),
      m3: A.periodReturnPct(c, 63),
      y1: A.periodReturnPct(c, 252),
    };
    const prevHist = n > 1 && macd.histSeries[n - 2] != null ? macd.histSeries[n - 2] : null;
    return {
      n, ma20s, ma50s, bb, macd, rsiSeries, signal, regime: reg, swings, atr14, vol20, vol60,
      backtest, ret,
      range1y: {
        high: Number.isFinite(hi1y) ? hi1y : null, low: Number.isFinite(lo1y) ? lo1y : null,
        highDate: inst.dates[hiIdx], lowDate: inst.dates[loIdx], bars: lb,
        posPct: hi1y > lo1y ? ((last - lo1y) / (hi1y - lo1y)) * 100 : 50,
      },
      drawdown1y: {
        pct: dd1y.pct,
        peakDate: dd1y.peakIndex >= 0 ? inst.dates[n - lb + dd1y.peakIndex] : null,
        troughDate: dd1y.troughIndex >= 0 ? inst.dates[n - lb + dd1y.troughIndex] : null,
      },
      atrPct: atr14 != null && last > 0 ? (atr14 / last) * 100 : null,
      histDelta: prevHist != null && macd.hist != null ? macd.hist - prevHist : null,
    };
  }

  function rebuildInstruments() {
    state.instruments = buildInstruments();
    state.byId = new Map(state.instruments.map((i) => [i.id, i]));
    state.analysis = new Map(state.instruments.map((i) => [i.id, computeAnalysis(i)]));
    if (!state.byId.has(state.currentId)) state.currentId = "EURUSD";
  }

  const currentInstrument = () => state.byId.get(state.currentId) || null;
  const currentAnalysis = () => state.analysis.get(state.currentId) || null;

  function currentRates() {
    const usdidr = state.byId.get("USDIDR");
    const usdjpy = state.byId.get("USDJPY");
    return {
      USDIDR: usdidr ? usdidr.close[usdidr.close.length - 1] : null,
      USDJPY: usdjpy ? usdjpy.close[usdjpy.close.length - 1] : null,
      fxSource: state.fx ? state.fx.source : "snapshot",
    };
  }

  /* ---------- pita harga ---------- */
  function renderTicker() {
    const track = $("ticker-track");
    if (!state.instruments.length) { track.innerHTML = ""; return; }
    const items = state.instruments.map((inst) => {
      const an = state.analysis.get(inst.id);
      const last = inst.close[inst.close.length - 1];
      const chg = an ? an.ret.d1 : null;
      return `<span class="tape__item"><span class="t-sym">${esc(inst.sym)}</span><span class="t-px">${fmtPrice(last, inst.digits)}</span><span class="t-chg ${clsSigned(chg)}">${signed(chg)}</span></span>`;
    }).join("");
    const group = `<div class="tape__group">${items}</div>`;
    track.innerHTML = group + group.replace('class="tape__group"', 'class="tape__group" aria-hidden="true"');
  }

  /* ---------- watchlist ---------- */
  function visibleUnderFilter(inst) {
    if (state.filter === "forex") return inst.type === "forex";
    if (state.filter === "idx") return inst.type === "saham" || inst.type === "indeks";
    return true;
  }

  function renderWatchlist() {
    const host = $("watchlist");
    const list = state.instruments.filter(visibleUnderFilter);
    if (!list.length) {
      host.innerHTML = `<p class="fine">Tidak ada instrumen di grup ini.</p>`;
      return;
    }
    host.innerHTML = list.map((inst) => {
      const an = state.analysis.get(inst.id);
      const last = inst.close[inst.close.length - 1];
      const chg = an.ret.d1;
      const src = sourceInfo(inst);
      const active = inst.id === state.currentId;
      return `<button type="button" class="watch-item${active ? " is-active" : ""}" data-id="${esc(inst.id)}" aria-pressed="${active}">
        <span class="watch-top"><span class="watch-sym">${esc(inst.sym)}</span><span class="watch-src src--${src.cls}">${src.chip}</span></span>
        <span class="watch-mid"><span class="watch-price">${fmtPrice(last, inst.digits)}</span>${sparklineSvg(inst.close)}</span>
        <span class="watch-bot"><span class="watch-chg ${clsSigned(chg)}">${signed(chg)}</span><span class="watch-name">${esc(inst.name)}</span></span>
      </button>`;
    }).join("");
  }

  function selectInstrument(id, { scroll = false, prefill = true } = {}) {
    if (!state.byId.has(id) || state.currentId === id) {
      if (scroll && state.currentId === id) {
        const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        $("meja").scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      }
      return;
    }
    state.currentId = id;
    state.crosshairIdx = null;
    state.riskHintOverride = null;
    renderWatchlist();
    renderInstrumentViews({ prefillRisk: prefill });
    renderMarketTable();
    if (scroll) {
      const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      $("meja").scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }
  }

  /* ---------- chart SVG ---------- */
  function chartLayout(W, hasVol) {
    const left = 6, right = 62, top = 10, bottom = 22, gap = 12;
    const plotW = Math.max(120, W - left - right);
    const H = W < 620 ? 560 : 620;
    const innerH = H - top - bottom;
    const usable = innerH - gap * (hasVol ? 3 : 2);
    const priceH = usable * (hasVol ? 0.57 : 0.64);
    const volH = hasVol ? usable * 0.10 : 0;
    const rsiH = usable * 0.145;
    const macdH = usable - priceH - volH - rsiH;
    let y = top;
    const price = { top: y, h: priceH };
    y += priceH + gap;
    const volume = hasVol ? { top: y, h: volH } : null;
    if (hasVol) y += volH + gap;
    const rsi = { top: y, h: rsiH };
    y += rsiH + gap;
    const macd = { top: y, h: macdH };
    return { W, H, left, right, top, bottom, plotW, price, volume, rsi, macd };
  }

  function seriesPath(vals, xFn, yFn) {
    let d = "";
    let pen = false;
    for (let i = 0; i < vals.length; i++) {
      const v = vals[i];
      if (v == null || !Number.isFinite(v)) { pen = false; continue; }
      d += `${pen ? "L" : "M"}${xFn(i).toFixed(2)} ${yFn(v).toFixed(2)} `;
      pen = true;
    }
    return d.trim();
  }

  function renderChart() {
    const host = $("chart-host");
    const wrap = $("chart-wrap");
    const inst = currentInstrument();
    const an = currentAnalysis();
    if (!inst || !an) return;

    const n = inst.close.length;
    const m = state.bars === 9999 ? n : Math.min(state.bars, n);
    const start = n - m;
    const sl = (arr) => arr.slice(start);
    const closes = sl(inst.close), opens = sl(inst.open), highs = sl(inst.high), lows = sl(inst.low), vols = sl(inst.volume);
    const ma20 = sl(an.ma20s), ma50 = sl(an.ma50s);
    const bbU = sl(an.bb.upperSeries), bbL = sl(an.bb.lowerSeries);
    const rsiS = sl(an.rsiSeries), macdL = sl(an.macd.lineSeries), macdSig = sl(an.macd.signalSeries), macdH = sl(an.macd.histSeries);
    const dates = sl(inst.dates);
    const hasVol = inst.hasVolume && vols.some((v) => v > 0);
    const useCandles = inst.hasOHLC && highs.some((h, k) => h !== lows[k] || opens[k] !== closes[k]);

    const W = Math.max(300, Math.floor(host.clientWidth || wrap.clientWidth || 880));
    const g = chartLayout(W, hasVol);
    const { left, plotW, price, rsi, macd, H } = g;
    const step = plotW / m;
    const xC = (k) => left + step * (k + 0.5);
    const axisX = left + plotW + 8;

    let pMin = Infinity, pMax = -Infinity;
    const consider = (arr) => {
      for (const v of arr) if (v != null && Number.isFinite(v)) { if (v < pMin) pMin = v; if (v > pMax) pMax = v; }
    };
    consider(useCandles ? lows : closes);
    consider(useCandles ? highs : closes);
    if (state.overlays.ma20) consider(ma20);
    if (state.overlays.ma50) consider(ma50);
    if (state.overlays.bb) { consider(bbU); consider(bbL); }
    if (!Number.isFinite(pMin) || !Number.isFinite(pMax)) { pMin = 0; pMax = 1; }
    if (pMax <= pMin) {
      const pad = Math.max(Math.abs(pMax) * 0.02, 1e-6);
      pMin -= pad; pMax += pad;
    } else {
      const pad = (pMax - pMin) * 0.06;
      pMin -= pad; pMax += pad;
    }
    const yP = (v) => price.top + ((pMax - v) / (pMax - pMin)) * price.h;
    const yR = (v) => rsi.top + ((100 - v) / 100) * rsi.h;

    let mMax = 0;
    for (const arr of [macdL, macdSig, macdH]) {
      for (const v of arr) if (v != null && Number.isFinite(v)) mMax = Math.max(mMax, Math.abs(v));
    }
    if (!(mMax > 0)) mMax = 1;
    const macdMid = macd.top + macd.h / 2;
    const macdHalf = Math.max(8, macd.h / 2 - 6);
    const yM = (v) => macdMid - (v / mMax) * macdHalf;

    let vMax = 0;
    if (hasVol) for (const v of vols) if (v > vMax) vMax = v;
    if (!(vMax > 0)) vMax = 1;
    const yV = (v) => g.volume.top + g.volume.h - (v / vMax) * g.volume.h;

    const parts = [];
    parts.push(`<defs>
      <linearGradient id="area-grad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${COLORS.accent}" stop-opacity="0.24"/>
        <stop offset="1" stop-color="${COLORS.accent}" stop-opacity="0"/>
      </linearGradient>
      <clipPath id="clip-price"><rect x="${left}" y="${price.top}" width="${plotW}" height="${price.h}"/></clipPath>
    </defs>`);

    parts.push(`<rect x="${left}" y="${price.top}" width="${plotW}" height="${price.h}" fill="rgba(241,238,226,0.016)"/>`);
    parts.push(`<rect x="${left}" y="${rsi.top}" width="${plotW}" height="${rsi.h}" fill="rgba(241,238,226,0.016)"/>`);
    parts.push(`<rect x="${left}" y="${macd.top}" width="${plotW}" height="${macd.h}" fill="rgba(241,238,226,0.016)"/>`);
    if (hasVol) parts.push(`<rect x="${left}" y="${g.volume.top}" width="${plotW}" height="${g.volume.h}" fill="rgba(241,238,226,0.012)"/>`);

    for (let i = 0; i <= 4; i++) {
      const y = price.top + (price.h * i) / 4;
      const val = pMax - ((pMax - pMin) * i) / 4;
      parts.push(`<line x1="${left}" y1="${y.toFixed(1)}" x2="${left + plotW}" y2="${y.toFixed(1)}" stroke="${COLORS.grid}" stroke-width="1"/>`);
      parts.push(`<text class="axis-text" x="${axisX}" y="${(y + 3.2).toFixed(1)}">${fmtPrice(val, inst.digits)}</text>`);
    }

    const spanDays = (Date.parse(dates[m - 1]) - Date.parse(dates[0])) / 864e5;
    const withYear = dates[0].slice(0, 4) !== dates[m - 1].slice(0, 4) || spanDays > 330;
    const tickCount = plotW < 360 ? 3 : plotW < 640 ? 4 : 6;
    const xTickIdx = [...new Set(Array.from({ length: tickCount }, (_, t) => Math.round(((t + 0.5) * (m - 1)) / tickCount)))];
    for (const idx of xTickIdx) {
      const x = xC(idx);
      parts.push(`<line x1="${x.toFixed(1)}" y1="${price.top}" x2="${x.toFixed(1)}" y2="${macd.top + macd.h}" stroke="${COLORS.grid}" stroke-width="1" stroke-dasharray="2 4" opacity="0.5"/>`);
      parts.push(`<text class="axis-text" x="${x.toFixed(1)}" y="${H - 6}" text-anchor="middle">${fmtDateAxis(dates[idx], withYear)}</text>`);
    }

    if (state.overlays.bb) {
      const bandIdx = [];
      for (let k = 0; k < m; k++) if (bbU[k] != null && bbL[k] != null) bandIdx.push(k);
      if (bandIdx.length >= 2) {
        const up = bandIdx.map((k, j) => `${j ? "L" : "M"}${xC(k).toFixed(2)} ${yP(bbU[k]).toFixed(2)}`).join(" ");
        const lo = bandIdx.slice().reverse().map((k) => `L${xC(k).toFixed(2)} ${yP(bbL[k]).toFixed(2)}`).join(" ");
        parts.push(`<g clip-path="url(#clip-price)"><path d="${up} ${lo} Z" fill="rgba(173,157,248,0.075)" stroke="none"/></g>`);
      }
    }

    parts.push(`<g clip-path="url(#clip-price)">`);
    if (useCandles) {
      const bw = Math.max(1, Math.min(11, step * 0.64));
      const wickW = Math.min(1.3, Math.max(0.8, bw * 0.22)).toFixed(2);
      for (let k = 0; k < m; k++) {
        const up = closes[k] >= opens[k];
        const col = up ? COLORS.bull : COLORS.bear;
        const x = xC(k);
        const yTop = yP(Math.max(opens[k], closes[k]));
        const yBot = yP(Math.min(opens[k], closes[k]));
        parts.push(`<line x1="${x.toFixed(2)}" y1="${yP(highs[k]).toFixed(2)}" x2="${x.toFixed(2)}" y2="${yP(lows[k]).toFixed(2)}" stroke="${col}" stroke-width="${wickW}"/>`);
        parts.push(`<rect x="${(x - bw / 2).toFixed(2)}" y="${yTop.toFixed(2)}" width="${bw.toFixed(2)}" height="${Math.max(1, yBot - yTop).toFixed(2)}" fill="${col}"/>`);
      }
    } else {
      const pts = closes.map((v, k) => `${k ? "L" : "M"}${xC(k).toFixed(2)} ${yP(v).toFixed(2)}`).join(" ");
      parts.push(`<path d="${pts} L${xC(m - 1).toFixed(2)} ${price.top + price.h} L${xC(0).toFixed(2)} ${price.top + price.h} Z" fill="url(#area-grad)"/>`);
      parts.push(`<path d="${pts}" fill="none" stroke="${COLORS.accent}" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"/>`);
    }

    if (state.overlays.ma20) {
      const d = seriesPath(ma20, xC, yP);
      if (d) parts.push(`<path d="${d}" fill="none" stroke="${COLORS.blue}" stroke-width="1.5" stroke-linejoin="round"/>`);
    }
    if (state.overlays.ma50) {
      const d = seriesPath(ma50, xC, yP);
      if (d) parts.push(`<path d="${d}" fill="none" stroke="${COLORS.amber}" stroke-width="1.5" stroke-linejoin="round"/>`);
    }
    if (state.overlays.bb) {
      const du = seriesPath(bbU, xC, yP), dl = seriesPath(bbL, xC, yP);
      if (du) parts.push(`<path d="${du}" fill="none" stroke="${COLORS.violet}" stroke-width="1" stroke-dasharray="3 3" opacity="0.85"/>`);
      if (dl) parts.push(`<path d="${dl}" fill="none" stroke="${COLORS.violet}" stroke-width="1" stroke-dasharray="3 3" opacity="0.85"/>`);
    }

    const srLabels = [];
    if (state.overlays.sr) {
      const levels = [
        { v: an.swings.resistance, label: "R", col: COLORS.peach },
        { v: an.swings.support, label: "S", col: COLORS.teal },
      ];
      for (const lvl of levels) {
        if (lvl.v != null && Number.isFinite(lvl.v) && lvl.v > pMin && lvl.v < pMax) {
          const y = yP(lvl.v);
          parts.push(`<line x1="${left}" y1="${y.toFixed(2)}" x2="${left + plotW}" y2="${y.toFixed(2)}" stroke="${lvl.col}" stroke-width="1.1" stroke-dasharray="6 4" opacity="0.9"/>`);
          srLabels.push({ y, text: `${lvl.label} ${fmtPrice(lvl.v, inst.digits)}`, col: lvl.col });
        }
      }
    }
    parts.push(`</g>`);

    for (const lb of srLabels) {
      const ty = clamp(lb.y - 5, price.top + 11, price.top + price.h - 4);
      parts.push(`<text class="sr-label" x="${left + 6}" y="${ty.toFixed(1)}" style="fill:${lb.col}" paint-order="stroke" stroke="${COLORS.panel}" stroke-width="3">${lb.text}</text>`);
    }

    const last = closes[m - 1];
    const yLast = yP(last);
    parts.push(`<line x1="${left}" y1="${yLast.toFixed(2)}" x2="${left + plotW}" y2="${yLast.toFixed(2)}" stroke="${COLORS.accent}" stroke-width="1" stroke-dasharray="2 3" opacity="0.6"/>`);
    parts.push(`<rect x="${left + plotW + 2}" y="${(yLast - 8.5).toFixed(2)}" width="56" height="17" rx="3" fill="${COLORS.accent}"/>`);
    parts.push(`<text x="${left + plotW + 8}" y="${(yLast + 3.2).toFixed(2)}" style="fill:${COLORS.accentInk};font-weight:700;font-size:9.3px">${fmtPrice(last, inst.digits)}</text>`);

    if (hasVol) {
      const bw = Math.max(1, Math.min(11, step * 0.64));
      for (let k = 0; k < m; k++) {
        const v = vols[k] || 0;
        if (v <= 0) continue;
        const y = yV(v);
        parts.push(`<rect x="${(xC(k) - bw / 2).toFixed(2)}" y="${y.toFixed(2)}" width="${bw.toFixed(2)}" height="${Math.max(0.5, g.volume.top + g.volume.h - y).toFixed(2)}" fill="${closes[k] >= opens[k] ? COLORS.bull : COLORS.bear}" opacity="0.5"/>`);
      }
      parts.push(`<text class="pane-label" x="${left + 4}" y="${g.volume.top + 10}" paint-order="stroke" stroke="${COLORS.panel}" stroke-width="3">VOL</text>`);
    }

    parts.push(`<rect x="${left}" y="${yR(70).toFixed(2)}" width="${plotW}" height="${(yR(30) - yR(70)).toFixed(2)}" fill="rgba(149,170,169,0.045)"/>`);
    parts.push(`<line x1="${left}" y1="${rsi.top + rsi.h}" x2="${left + plotW}" y2="${rsi.top + rsi.h}" stroke="${COLORS.grid}"/>`);
    for (const lvl of [70, 30]) {
      const y = yR(lvl);
      parts.push(`<line x1="${left}" y1="${y.toFixed(2)}" x2="${left + plotW}" y2="${y.toFixed(2)}" stroke="${COLORS.grid}" stroke-dasharray="3 4"/>`);
      parts.push(`<text class="axis-text" x="${axisX}" y="${(y + 3).toFixed(2)}">${lvl}</text>`);
    }
    const dRsi = seriesPath(rsiS, xC, yR);
    if (dRsi) parts.push(`<path d="${dRsi}" fill="none" stroke="${COLORS.teal}" stroke-width="1.5" stroke-linejoin="round"/>`);
    parts.push(`<text class="pane-label" x="${left + 4}" y="${rsi.top + 11}" paint-order="stroke" stroke="${COLORS.panel}" stroke-width="3">RSI 14</text>`);
    const lastRsi = rsiS[m - 1];
    if (lastRsi != null) parts.push(`<text x="${axisX}" y="${(yR(lastRsi) + 3).toFixed(2)}" style="fill:${COLORS.teal}">${nf(lastRsi, 1)}</text>`);

    parts.push(`<line x1="${left}" y1="${macdMid.toFixed(2)}" x2="${left + plotW}" y2="${macdMid.toFixed(2)}" stroke="${COLORS.grid}"/>`);
    const bwM = Math.max(1, Math.min(8, step * 0.5));
    for (let k = 0; k < m; k++) {
      const v = macdH[k];
      if (v == null || !Number.isFinite(v) || v === 0) continue;
      const y = yM(v);
      const topY = Math.min(y, macdMid);
      parts.push(`<rect x="${(xC(k) - bwM / 2).toFixed(2)}" y="${topY.toFixed(2)}" width="${bwM.toFixed(2)}" height="${Math.max(1, Math.abs(y - macdMid)).toFixed(2)}" fill="${v >= 0 ? COLORS.bull : COLORS.bear}" opacity="0.62"/>`);
    }
    const dMl = seriesPath(macdL, xC, yM), dMs = seriesPath(macdSig, xC, yM);
    if (dMl) parts.push(`<path d="${dMl}" fill="none" stroke="${COLORS.blue}" stroke-width="1.4" stroke-linejoin="round"/>`);
    if (dMs) parts.push(`<path d="${dMs}" fill="none" stroke="${COLORS.amber}" stroke-width="1.3" stroke-linejoin="round"/>`);
    parts.push(`<text class="pane-label" x="${left + 4}" y="${macd.top + 11}" paint-order="stroke" stroke="${COLORS.panel}" stroke-width="3">MACD 12,26,9</text>`);
    const mDigits = mMax >= 10 ? 1 : mMax >= 1 ? 2 : inst.digits + 2;
    parts.push(`<text class="axis-text" x="${axisX}" y="${macd.top + 9}">+${nf(mMax, mDigits)}</text>`);
    parts.push(`<text class="axis-text" x="${axisX}" y="${macd.top + macd.h - 1}">−${nf(mMax, mDigits)}</text>`);

    parts.push(`<g class="ch-group" style="display:none" pointer-events="none">
      <line class="crosshair" id="ch-v" x1="0" y1="${price.top}" x2="0" y2="${macd.top + macd.h}"/>
      <line class="crosshair" id="ch-h" x1="${left}" y1="0" x2="${left + plotW}" y2="0"/>
      <circle id="ch-dot" r="3.2" cx="0" cy="0" fill="${COLORS.text}" stroke="${COLORS.panel}" stroke-width="1.5"/>
      <rect id="ch-tag" x="${left + plotW + 1}" y="0" width="58" height="17" rx="3" fill="#f1eee2"/>
      <text id="ch-tag-t" x="${left + plotW + 8}" y="0" style="font-weight:700;font-size:9.3px;fill:#071011"></text>
    </g>`);

    host.innerHTML = `<svg class="chart-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="presentation">${parts.join("")}</svg>`;

    state.chart = {
      W, H, m, start, left, plotW, step, xC, price, rsi, macd, g, pMin, pMax, yP,
      instId: inst.id, useCandles, hasVol, digits: inst.digits,
      dates, opens, highs, lows, closes, vols, ma20, ma50, bbU, bbL, rsiS, macdL, macdSig, macdH,
      svg: host.querySelector("svg"),
      chGroup: host.querySelector(".ch-group"),
      chV: host.querySelector("#ch-v"), chH: host.querySelector("#ch-h"),
      chDot: host.querySelector("#ch-dot"), chTag: host.querySelector("#ch-tag"),
      chTagT: host.querySelector("#ch-tag-t"),
    };
    state.crosshairIdx = null;
    $("chart-tip").hidden = true;

    host.setAttribute("aria-label",
      `Chart harian ${inst.sym}, ${m} sesi terakhir (${fmtDate(dates[0])} sampai ${fmtDate(dates[m - 1])}). ` +
      `Penutupan terakhir ${fmtPrice(last, inst.digits)}. Fokus lalu tekan panah kiri atau kanan untuk membaca data per sesi.`);

    const leg = [];
    leg.push(useCandles
      ? `<li><i class="sw sw--price"></i>Lilin</li>`
      : `<li><i class="sw sw--fx"></i>Harga</li>`);
    if (state.overlays.ma20) leg.push(`<li><i class="sw sw--ma20"></i>MA20 ${fmtPrice(ma20[m - 1], inst.digits)}</li>`);
    if (state.overlays.ma50) leg.push(`<li><i class="sw sw--ma50"></i>MA50 ${fmtPrice(ma50[m - 1], inst.digits)}</li>`);
    if (state.overlays.bb) leg.push(`<li><i class="sw sw--bb"></i>BB(20,2)</li>`);
    if (state.overlays.sr) {
      if (an.swings.support != null) leg.push(`<li><i class="sw sw--sup"></i>S ${fmtPrice(an.swings.support, inst.digits)}</li>`);
      if (an.swings.resistance != null) leg.push(`<li><i class="sw sw--res"></i>R ${fmtPrice(an.swings.resistance, inst.digits)}</li>`);
    }
    leg.push(`<li><i class="sw sw--rsi"></i>RSI ${lastRsi != null ? nf(lastRsi, 1) : "—"}</li>`);
    if (an.macd.hist != null) leg.push(`<li><i class="sw sw--macd"></i>MACD hist ${nf(an.macd.hist, inst.digits + 2)}</li>`);
    $("chart-legend").innerHTML = leg.join("");
    $("chart-range-meta").textContent = `${m} sesi · ${fmtDate(dates[0])} – ${fmtDate(dates[m - 1])}`;
  }

  function hideTip() {
    const tip = $("chart-tip");
    if (tip) tip.hidden = true;
    const g = state.chart;
    if (g && g.chGroup) g.chGroup.style.display = "none";
    state.crosshairIdx = null;
  }

  function showCrosshair(idx, pointerY, clientX, clientY) {
    const g = state.chart;
    if (!g) return;
    idx = clamp(idx, 0, g.m - 1);
    state.crosshairIdx = idx;
    const x = g.xC(idx);
    const close = g.closes[idx];
    g.chV.setAttribute("x1", x.toFixed(2));
    g.chV.setAttribute("x2", x.toFixed(2));
    g.chDot.setAttribute("cx", x.toFixed(2));
    g.chDot.setAttribute("cy", g.yP(close).toFixed(2));

    const inPrice = Number.isFinite(pointerY) && pointerY >= g.price.top && pointerY <= g.price.top + g.price.h;
    if (inPrice) {
      const val = g.pMax - ((pointerY - g.price.top) / g.price.h) * (g.pMax - g.pMin);
      g.chH.setAttribute("y1", pointerY.toFixed(2));
      g.chH.setAttribute("y2", pointerY.toFixed(2));
      g.chTag.setAttribute("y", (pointerY - 8.5).toFixed(2));
      g.chTagT.setAttribute("y", (pointerY + 3.2).toFixed(2));
      g.chTagT.textContent = fmtPrice(val, g.digits);
      g.chH.style.display = "";
      g.chTag.style.display = "";
      g.chTagT.style.display = "";
    } else {
      g.chH.style.display = "none";
      g.chTag.style.display = "none";
      g.chTagT.style.display = "none";
    }
    g.chGroup.style.display = "";

    const prev = idx > 0 ? g.closes[idx - 1] : null;
    const chg = prev > 0 ? (close / prev - 1) * 100 : null;
    const rows = [];
    const row = (k, v, cls = "") => rows.push(`<div class="tip-row"><span>${k}</span><span class="${cls}">${v}</span></div>`);
    if (g.useCandles) {
      row("Buka", fmtPrice(g.opens[idx], g.digits));
      row("Tinggi", fmtPrice(g.highs[idx], g.digits));
      row("Rendah", fmtPrice(g.lows[idx], g.digits));
    }
    row("Tutup", fmtPrice(close, g.digits));
    if (chg != null) row("Ubah", signed(chg), clsSigned(chg));
    if (g.hasVol) row("Volume", fmtCompact(g.vols[idx]));
    row("MA20", g.ma20[idx] != null ? fmtPrice(g.ma20[idx], g.digits) : "—");
    row("MA50", g.ma50[idx] != null ? fmtPrice(g.ma50[idx], g.digits) : "—");
    if (g.bbU[idx] != null) row("BB atas", fmtPrice(g.bbU[idx], g.digits));
    if (g.bbL[idx] != null) row("BB bawah", fmtPrice(g.bbL[idx], g.digits));
    if (g.rsiS[idx] != null) row("RSI 14", nf(g.rsiS[idx], 1));
    if (g.macdH[idx] != null) row("Hist MACD", nf(g.macdH[idx], g.digits + 2));

    const tip = $("chart-tip");
    tip.innerHTML = `<span class="tip-date">${fmtDateTip(g.dates[idx])}</span>${rows.join("")}`;
    tip.hidden = false;
    const wrap = $("chart-wrap");
    const wrapRect = wrap.getBoundingClientRect();
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = clientX - wrapRect.left + 16;
    if (left + tw > wrapRect.width - 4) left = clientX - wrapRect.left - tw - 16;
    left = clamp(left, 4, Math.max(4, wrapRect.width - tw - 4));
    let top = clientY - wrapRect.top - th / 2;
    top = clamp(top, 4, Math.max(4, wrapRect.height - th - 4));
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;

    const inst = currentInstrument();
    $("chart-host").setAttribute("aria-label",
      `Chart ${inst ? inst.sym : ""} · ${fmtDate(g.dates[idx])} · tutup ${fmtPrice(close, g.digits)}${chg != null ? ` (${signed(chg)})` : ""}${g.rsiS[idx] != null ? ` · RSI ${nf(g.rsiS[idx], 1)}` : ""}. Panah kiri/kanan untuk berpindah sesi.`);
  }

  function setupChartEvents() {
    const host = $("chart-host");
    host.tabIndex = 0;
    host.addEventListener("pointermove", (e) => {
      const g = state.chart;
      if (!g || !g.svg) return;
      const rect = g.svg.getBoundingClientRect();
      if (!(rect.width > 0)) return;
      const x = (e.clientX - rect.left) * (g.W / rect.width);
      const y = (e.clientY - rect.top) * (g.H / rect.height);
      if (x < g.left || x > g.left + g.plotW) { hideTip(); return; }
      const idx = clamp(Math.floor(((x - g.left) / g.plotW) * g.m), 0, g.m - 1);
      const py = y >= g.price.top && y <= g.price.top + g.price.h ? y : NaN;
      showCrosshair(idx, py, e.clientX, e.clientY);
    });
    host.addEventListener("pointerleave", () => { if (document.activeElement !== host) hideTip(); });
    host.addEventListener("pointerdown", (e) => {
      const g = state.chart;
      if (!g || !g.svg) return;
      const rect = g.svg.getBoundingClientRect();
      const x = (e.clientX - rect.left) * (g.W / rect.width);
      const y = (e.clientY - rect.top) * (g.H / rect.height);
      if (x < g.left || x > g.left + g.plotW) return;
      const idx = clamp(Math.floor(((x - g.left) / g.plotW) * g.m), 0, g.m - 1);
      const py = y >= g.price.top && y <= g.price.top + g.price.h ? y : NaN;
      showCrosshair(idx, py, e.clientX, e.clientY);
    });
    host.addEventListener("keydown", (e) => {
      const g = state.chart;
      if (!g) return;
      if (!["ArrowLeft", "ArrowRight", "Home", "End", "Escape"].includes(e.key)) return;
      if (e.key === "Escape") { hideTip(); return; }
      e.preventDefault();
      let idx = state.crosshairIdx;
      if (idx == null) idx = e.key === "Home" ? 0 : g.m - 1;
      else if (e.key === "ArrowLeft") idx -= 1;
      else if (e.key === "ArrowRight") idx += 1;
      else if (e.key === "Home") idx = 0;
      else if (e.key === "End") idx = g.m - 1;
      idx = clamp(idx, 0, g.m - 1);
      const svgRect = g.svg.getBoundingClientRect();
      const xCss = svgRect.left + (g.xC(idx) / g.W) * svgRect.width;
      const yCss = svgRect.top + (g.yP(g.closes[idx]) / g.H) * svgRect.height;
      showCrosshair(idx, NaN, xCss, yCss);
    });
    host.addEventListener("blur", hideTip);
  }

  /* ---------- kepala chart ---------- */
  function renderChartHeader() {
    const inst = currentInstrument(), an = currentAnalysis();
    const src = sourceInfo(inst);
    $("chart-title").textContent = inst.sym;
    const badge = $("inst-badge");
    badge.textContent = src.badge;
    badge.className = `badge badge--${src.cls}`;
    const last = inst.close[inst.close.length - 1];
    $("inst-price").textContent = fmtPrice(last, inst.digits);
    const d1 = an.ret.d1;
    const chgEl = $("inst-change");
    if (d1 == null) {
      chgEl.textContent = "—";
      chgEl.className = "change flat";
    } else {
      const abs = Math.abs(last - inst.close[inst.close.length - 2]);
      chgEl.textContent = `${signed(d1)} · ${d1 >= 0 ? "+" : "−"}${fmtPrice(abs, inst.digits)} (1H)`;
      chgEl.className = `change ${clsSigned(d1)}`;
    }
    let extra;
    if (inst.type === "impor") {
      extra = `impor lokal${inst.importedAt ? ` · ${fmtDateTime(inst.importedAt)}` : ""}`;
    } else if (inst.type === "forex") {
      extra = `kurs ECB ${state.fx.source === "live" ? "live" : "snapshot"} s.d. ${fmtDate(inst.lastDate)}`;
    } else {
      extra = `snapshot Yahoo ${fmtDate(inst.lastDate)}`;
    }
    $("inst-name").textContent = `${inst.name} · ${inst.typeLabel} · kutipan ${inst.quote} · ${extra}`;
  }

  /* ---------- panel sinyal ---------- */
  function arcPath(cx, cy, r, degA, degB) {
    const pt = (deg) => {
      const rad = (deg * Math.PI) / 180;
      return [cx + r * Math.cos(rad), cy - r * Math.sin(rad)];
    };
    const [x1, y1] = pt(degA), [x2, y2] = pt(degB);
    return `M${x1.toFixed(2)} ${y1.toFixed(2)} A${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  }

  function renderSignalGauge(score) {
    const cx = 90, cy = 92, r = 64;
    const zones = [
      { a: 180, b: 117, color: "rgba(255,107,122,0.42)" },
      { a: 117, b: 63, color: "rgba(245,184,92,0.30)" },
      { a: 63, b: 0, color: "rgba(79,227,165,0.42)" },
    ];
    const clamped = clamp(score, -100, 100);
    const deg = 180 - ((clamped + 100) / 200) * 180;
    const rad = (deg * Math.PI) / 180;
    const nx = cx + (r - 14) * Math.cos(rad), ny = cy - (r - 14) * Math.sin(rad);
    const col = score >= 30 ? COLORS.bull : score <= -30 ? COLORS.bear : COLORS.amber;
    const ticks = [-100, -50, 0, 50, 100].map((t) => {
      const a = 180 - ((t + 100) / 200) * 180;
      const rd = (a * Math.PI) / 180;
      const x1 = cx + (r - 9) * Math.cos(rd), y1 = cy - (r - 9) * Math.sin(rd);
      const x2 = cx + (r + 8) * Math.cos(rd), y2 = cy - (r + 8) * Math.sin(rd);
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#3b5a60" stroke-width="1"/>`;
    }).join("");
    $("signal-gauge").innerHTML = `<svg viewBox="0 0 180 112" xmlns="http://www.w3.org/2000/svg" role="presentation">
      <path d="${arcPath(cx, cy, r, 180, 0)}" fill="none" stroke="#16292d" stroke-width="13" stroke-linecap="round"/>
      ${zones.map((z) => `<path d="${arcPath(cx, cy, r, z.a, z.b)}" fill="none" stroke="${z.color}" stroke-width="9"/>`).join("")}
      ${ticks}
      <line x1="${cx}" y1="${cy}" x2="${nx.toFixed(2)}" y2="${ny.toFixed(2)}" stroke="${col}" stroke-width="3" stroke-linecap="round"/>
      <circle cx="${cx}" cy="${cy}" r="5.5" fill="#0c191b" stroke="${col}" stroke-width="2.5"/>
      <text x="10" y="107" text-anchor="start">−100 JUAL</text>
      <text x="90" y="107" text-anchor="middle">0</text>
      <text x="170" y="107" text-anchor="end">BELI +100</text>
    </svg>`;
  }

  function renderSignal() {
    const an = currentAnalysis();
    const s = an.signal;
    const lab = $("signal-label");
    lab.textContent = s.label;
    lab.className = `signal-label sig-${s.label === "BELI" ? "bull" : s.label === "JUAL" ? "bear" : "neutral"}`;
    $("signal-strength").textContent = `Kekuatan ${s.strength}`;
    $("signal-score").innerHTML = `${s.score > 0 ? "+" : s.score < 0 ? "−" : ""}${Math.abs(s.score)}<small>/100</small>`;
    const pos = s.components.filter((c) => c.contribution > 0).length;
    const neg = s.components.filter((c) => c.contribution < 0).length;
    const zero = s.components.length - pos - neg;
    $("signal-votes").textContent = `${pos} positif · ${neg} negatif · ${zero} netral`;
    $("signal-factors").innerHTML = s.components.map((c) => {
      const cls = c.contribution > 0 ? "pos" : c.contribution < 0 ? "neg" : "flat";
      const sign = c.contribution > 0 ? "+" : c.contribution < 0 ? "−" : "";
      return `<li class="factor">
        <span class="factor__name">${esc(c.label)}</span>
        <span class="factor__val ${cls}">${sign}${Math.abs(c.contribution)} / ${c.max}</span>
        <p class="factor__note">${esc(c.note)}</p>
      </li>`;
    }).join("");
    renderSignalGauge(s.score);
  }

  /* ---------- diagnosis ---------- */
  const lowerFirst = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);

  function buildNarrative(inst, an) {
    const c = inst.close, n = c.length, last = c[n - 1], d = inst.digits;
    const s = an.signal, reg = an.regime, r = an.ret;
    const parts = [];
    let open = `${inst.sym} ditutup di ${fmtPrice(last, d)} pada ${fmtDate(inst.lastDate)}`;
    if (r.d1 != null) open += `, ${r.d1 >= 0 ? "naik" : "turun"} ${nf(Math.abs(r.d1), 2)}% dalam sehari`;
    if (r.m1 != null) open += ` dan ${r.m1 >= 0 ? "naik" : "turun"} ${nf(Math.abs(r.m1), 2)}% dalam sebulan`;
    if (r.y1 != null) open += ` (setahun ${signed(r.y1)})`;
    parts.push(`${open}.`);

    if (s.ma20 != null && s.ma50 != null) {
      parts.push(`Harga berada ${last >= s.ma20 ? "di atas" : "di bawah"} MA20 (${fmtPrice(s.ma20, d)}) dan ${last >= s.ma50 ? "di atas" : "di bawah"} MA50 (${fmtPrice(s.ma50, d)}); MA20 ${s.ma20 >= s.ma50 ? "masih di atas" : "masih di bawah"} MA50.`);
    } else if (s.ma20 != null) {
      parts.push(`Harga berada ${last >= s.ma20 ? "di atas" : "di bawah"} MA20 (${fmtPrice(s.ma20, d)}); MA50 belum tersedia.`);
    } else {
      parts.push("Rata-rata bergerak belum terbentuk karena data masih pendek.");
    }

    if (reg.r2 != null) {
      parts.push(`Rezim 60 sesi: ${lowerFirst(reg.trendLabel)} (R² ${nf(reg.r2, 2)})${reg.volPct != null ? `; volatilitas tahunan 20 sesi ${nf(reg.volPct, 1)}% (${reg.volState})` : ""}.`);
    }

    const counts = { pos: 0, neg: 0, zero: 0 };
    for (const comp of s.components) counts[comp.contribution > 0 ? "pos" : comp.contribution < 0 ? "neg" : "zero"]++;
    parts.push(`RSI(14) ${s.rsi != null ? nf(s.rsi, 1) : "—"} · skor komposit ${s.score > 0 ? "+" : s.score < 0 ? "−" : ""}${Math.abs(s.score)} → ${s.label} (${s.strength}) dengan ${counts.pos} komponen positif, ${counts.neg} negatif, ${counts.zero} netral.`);

    const sw = an.swings;
    if (sw.support != null && sw.resistance != null) {
      const ds = (sw.support / last - 1) * 100, dr = (sw.resistance / last - 1) * 100;
      parts.push(`Level swing terdekat: support ${fmtPrice(sw.support, d)} (${signed(ds)}) dan resistance ${fmtPrice(sw.resistance, d)} (${signed(dr)}).`);
    }
    parts.push("Ini bacaan teknikal dari data historis, bukan rekomendasi atau jaminan arah harga.");
    return parts.join(" ");
  }

  function renderDiagnosis() {
    const inst = currentInstrument(), an = currentAnalysis();
    const c = inst.close, n = c.length;
    $("diag-sym").textContent = inst.sym;

    const reg = an.regime;
    const trendEl = $("diag-trend");
    trendEl.textContent = reg.trendLabel;
    trendEl.className = reg.trend === "naik" ? "pos" : reg.trend === "turun" ? "neg" : "";
    $("diag-trend-note").textContent = reg.r2 != null
      ? `Kemiringan ${reg.slopePctAnnual >= 0 ? "+" : "−"}${nf(Math.abs(reg.slopePctAnnual), 1)}%/tahun pada regresi log 60 sesi · R² ${nf(reg.r2, 2)}. ${reg.r2 >= 0.5 ? "Arah cukup konsisten." : reg.r2 >= 0.15 ? "Arah belum kuat." : "Belum ada tren yang jelas."}`
      : "Butuh minimal 30 sesi untuk membaca rezim.";

    const momEl = $("diag-mom");
    if (an.ret.d5 != null) {
      momEl.textContent = `${signed(an.ret.d5)} / 5 sesi`;
      momEl.className = clsSigned(an.ret.d5);
      const histTxt = an.macd.hist != null ? nf(an.macd.hist, inst.digits + 2) : "—";
      const slopeTxt = an.histDelta != null ? (an.histDelta > 0 ? "melebar" : an.histDelta < 0 ? "menyempit" : "datar") : "";
      $("diag-mom-note").textContent = `20 sesi: ${signed(an.ret.m1)} · MACD hist ${histTxt}${slopeTxt ? ` (${slopeTxt})` : ""} · RSI ${an.signal.rsi != null ? nf(an.signal.rsi, 1) : "—"}.`;
    } else {
      momEl.textContent = "—";
      momEl.className = "";
      $("diag-mom-note").textContent = "Data belum cukup untuk momentum.";
    }

    const volEl = $("diag-vol");
    if (an.vol20 != null) {
      volEl.textContent = `${nf(an.vol20, 1)}% / tahun`;
      volEl.className = reg.volState === "tinggi" ? "neg" : "";
      $("diag-vol-note").textContent = `Volatilitas tahunan 20 sesi · persentil ${reg.volPercentile != null ? nf(reg.volPercentile, 0) : "—"} (${reg.volState})${an.atr14 != null ? ` · ${inst.type === "forex" ? "rata-rata gerak 14 sesi" : "ATR(14)"} ${fmtPrice(an.atr14, inst.digits)} (${nf(an.atrPct, 2)}%)` : ""}.`;
    } else {
      volEl.textContent = "—";
      volEl.className = "";
      $("diag-vol-note").textContent = "Butuh minimal 22 sesi untuk volatilitas 20H.";
    }

    const rangeEl = $("diag-range");
    const r = an.range1y;
    const last = c[n - 1];
    if (r.high != null && r.high > r.low) {
      rangeEl.textContent = `${nf(r.posPct, 0)}% dari low`;
      rangeEl.className = "";
      $("diag-range-note").textContent = `Rentang 1T ${fmtPrice(r.low, inst.digits)} – ${fmtPrice(r.high, inst.digits)}; jarak ke high ${nf((r.high / last - 1) * 100, 1)}% dan ke low ${nf((1 - r.low / last) * 100, 1)}%.`;
    } else if (r.high != null) {
      rangeEl.textContent = "Datar";
      rangeEl.className = "";
      $("diag-range-note").textContent = "Harga tidak bergerak dalam rentang 1T.";
    } else {
      rangeEl.textContent = "—";
      rangeEl.className = "";
      $("diag-range-note").textContent = "Data belum cukup.";
    }

    $("narrative").textContent = buildNarrative(inst, an);
  }

  /* ---------- peta pasar ---------- */
  const SORT_GETTERS = {
    sym: (r) => r.sym,
    price: (r) => r.price,
    r1: (r) => r.an.ret.d1,
    r1m: (r) => r.an.ret.m1,
    r3m: (r) => r.an.ret.m3,
    r1y: (r) => r.an.ret.y1,
    rsi: (r) => r.an.signal.rsi,
    vol: (r) => r.an.vol20,
    score: (r) => r.an.signal.score,
  };

  function sortMarketRows(rows) {
    const get = SORT_GETTERS[state.sort.key] || SORT_GETTERS.sym;
    const dir = state.sort.dir;
    return rows.slice().sort((a, b) => {
      const va = get(a), vb = get(b);
      if (typeof va === "string" || typeof vb === "string") {
        return String(va).localeCompare(String(vb), "id") * dir;
      }
      const na = va == null || !Number.isFinite(va), nb = vb == null || !Number.isFinite(vb);
      if (na && nb) return 0;
      if (na) return 1;
      if (nb) return -1;
      return (va - vb) * dir;
    });
  }

  function renderMarketTable() {
    const tbody = $("market-body");
    const rows = state.instruments.map((inst) => {
      const an = state.analysis.get(inst.id);
      return { id: inst.id, inst, an, sym: inst.sym, price: inst.close[inst.close.length - 1] };
    });
    tbody.innerHTML = sortMarketRows(rows).map((r) => {
      const { inst, an } = r;
      const src = sourceInfo(inst);
      const rsi = an.signal.rsi;
      const rsiCls = rsi != null && rsi >= 70 ? "rsi-hot" : rsi != null && rsi <= 30 ? "rsi-cold" : "";
      const label = an.signal.label;
      const chipCls = label === "BELI" ? "beli" : label === "JUAL" ? "jual" : "netral";
      const sign = an.signal.score > 0 ? "+" : an.signal.score < 0 ? "−" : "";
      return `<tr data-id="${esc(inst.id)}" class="${inst.id === state.currentId ? "is-current" : ""}">
        <td>
          <div class="mkt-name"><span class="mkt-dot mkt-dot--${inst.type}"></span><span class="mkt-sym">${esc(inst.sym)}</span><span class="watch-src src--${src.cls}">${src.chip}</span></div>
          <span class="mkt-sub">${esc(inst.name)} · ${esc(inst.typeLabel)}</span>
        </td>
        <td class="num">${fmtPrice(r.price, inst.digits)}</td>
        <td class="num ${clsSigned(an.ret.d1)}">${signed(an.ret.d1)}</td>
        <td class="num ${clsSigned(an.ret.m1)}">${signed(an.ret.m1)}</td>
        <td class="num ${clsSigned(an.ret.m3)}">${signed(an.ret.m3)}</td>
        <td class="num ${clsSigned(an.ret.y1)}">${signed(an.ret.y1)}</td>
        <td class="num ${rsiCls}">${rsi != null ? nf(rsi, 1) : "—"}</td>
        <td class="num">${an.vol20 != null ? `${nf(an.vol20, 1)}%` : "—"}</td>
        <td><span class="sigchip sigchip--${chipCls}">${label} ${sign}${Math.abs(an.signal.score)}</span></td>
        <td class="num"><button type="button" class="row-open" data-open="${esc(inst.id)}" aria-label="Buka analisis ${esc(inst.sym)}">Buka</button></td>
      </tr>`;
    }).join("");

    document.querySelectorAll("#market-table th[aria-sort]").forEach((th) => {
      const btn = th.querySelector(".th-btn");
      if (!btn) return;
      th.setAttribute("aria-sort", btn.dataset.sort === state.sort.key ? (state.sort.dir === 1 ? "ascending" : "descending") : "none");
    });

    let above = 0, maCount = 0, beli = 0, jual = 0, netral = 0;
    for (const inst of state.instruments) {
      const an = state.analysis.get(inst.id);
      const last = inst.close[inst.close.length - 1];
      if (an.signal.ma20 != null) {
        maCount++;
        if (last > an.signal.ma20) above++;
      }
      if (an.signal.label === "BELI") beli++;
      else if (an.signal.label === "JUAL") jual++;
      else netral++;
    }
    $("breadth").textContent = `${above}/${maCount} instrumen di atas MA20 · sinyal ${beli} BELI · ${netral} NETRAL · ${jual} JUAL`;
  }

  /* ---------- anatomi ---------- */
  function renderAnatomy() {
    const inst = currentInstrument(), an = currentAnalysis();
    const c = inst.close, n = c.length, d = inst.digits, last = c[n - 1];
    $("anatomi-sym").textContent = inst.sym;

    const stats = [];
    const addStat = (label, value, sub = "", cls = "") => {
      stats.push(`<div><dt>${label}</dt><dd class="${cls}">${value}${sub ? `<small>${sub}</small>` : ""}</dd></div>`);
    };
    addStat("Harga terakhir", fmtPrice(last, d), fmtDate(inst.lastDate));
    addStat("Perubahan 1H", signed(an.ret.d1), an.ret.d1 != null ? `${an.ret.d1 >= 0 ? "+" : "−"}${fmtPrice(Math.abs(last - c[n - 2]), d)}` : "", clsSigned(an.ret.d1));
    addStat("Return 1B", signed(an.ret.m1), "21 sesi", clsSigned(an.ret.m1));
    addStat("Return 3B", signed(an.ret.m3), "63 sesi", clsSigned(an.ret.m3));
    addStat("Return 1T", signed(an.ret.y1), "252 sesi", clsSigned(an.ret.y1));
    addStat("Volatilitas 20H", an.vol20 != null ? `${nf(an.vol20, 1)}%` : "—",
      an.regime.volPercentile != null ? `tahunan · persentil ${nf(an.regime.volPercentile, 0)} (${an.regime.volState})` : "tahunan (log return)");
    const rsi = an.signal.rsi;
    addStat("RSI (14)", rsi != null ? nf(rsi, 1) : "—",
      rsi != null ? (rsi >= 70 ? "overbought" : rsi <= 30 ? "oversold" : rsi >= 55 ? "momentum positif" : rsi <= 45 ? "momentum negatif" : "netral") : "",
      rsi != null && rsi >= 70 ? "rsi-hot" : rsi != null && rsi <= 30 ? "rsi-cold" : "");
    addStat("MA20", an.signal.ma20 != null ? fmtPrice(an.signal.ma20, d) : "—",
      an.signal.ma20 != null ? `harga ${signed((last / an.signal.ma20 - 1) * 100)}` : "");
    addStat("MA50", an.signal.ma50 != null ? fmtPrice(an.signal.ma50, d) : "—",
      an.signal.ma50 != null ? `harga ${signed((last / an.signal.ma50 - 1) * 100)}` : "");
    addStat("Bollinger %B", an.bb.percentB != null ? nf(an.bb.percentB, 2) : "—",
      an.bb.bandwidth != null ? `lebar pita ${nf(an.bb.bandwidth, 2)}% · 20,2` : "butuh 20 sesi");
    addStat(inst.type === "forex" ? "Rata-rata gerak 14H" : "ATR (14)",
      an.atr14 != null ? fmtPrice(an.atr14, d) : "—",
      an.atrPct != null ? `${nf(an.atrPct, 2)}% dari harga${inst.type === "forex" ? " (proksi close)" : ""}` : "");
    addStat("Drawdown maks 1T", an.drawdown1y.pct != null ? `−${nf(an.drawdown1y.pct, 1)}%` : "—",
      an.drawdown1y.peakDate ? `${fmtDate(an.drawdown1y.peakDate, false)} → ${fmtDate(an.drawdown1y.troughDate, false)}` : "",
      an.drawdown1y.pct > 0 ? "neg" : "");
    if (inst.hasVolume) {
      const v20 = inst.volume.slice(-20);
      const avg = v20.reduce((s, v) => s + v, 0) / v20.length;
      const lastVol = inst.volume[n - 1];
      addStat("Volume 20H rata-rata", fmtCompact(avg), `terakhir ${fmtCompact(lastVol)}${avg > 0 ? ` (${signed((lastVol / avg - 1) * 100, 0)})` : ""}`);
    } else {
      addStat("Rentang 1T", an.range1y.low != null ? `${fmtPrice(an.range1y.low, d)} – ${fmtPrice(an.range1y.high, d)}` : "—",
        an.range1y.lowDate ? `low ${fmtDate(an.range1y.lowDate, false)} · high ${fmtDate(an.range1y.highDate, false)}` : "");
    }
    $("stat-grid").innerHTML = stats.join("");

    const bb = an.bb, sw = an.swings;
    const touchLabel = (t) => (t > 0 ? `${t} sentuhan pivot · 90 sesi` : "ekstrem 90 sesi");
    const levels = [
      { name: "Resistance", v: sw.resistance, sub: sw.resistance != null ? touchLabel(sw.resistanceTouches) : "belum ada pivot" },
      { name: "Support", v: sw.support, sub: sw.support != null ? touchLabel(sw.supportTouches) : "belum ada pivot" },
      { name: "MA20", v: an.signal.ma20, sub: an.signal.ma20 != null ? (last >= an.signal.ma20 ? "harga di atas" : "harga di bawah") : "butuh 20 sesi" },
      { name: "MA50", v: an.signal.ma50, sub: an.signal.ma50 != null ? (last >= an.signal.ma50 ? "harga di atas" : "harga di bawah") : "butuh 50 sesi" },
      { name: "Bollinger atas", v: bb.upper, sub: "20 sesi · 2σ" },
      { name: "Bollinger bawah", v: bb.lower, sub: "20 sesi · 2σ" },
      { name: "High 1T", v: an.range1y.high, sub: an.range1y.highDate ? fmtDate(an.range1y.highDate, false) : "" },
      { name: "Low 1T", v: an.range1y.low, sub: an.range1y.lowDate ? fmtDate(an.range1y.lowDate, false) : "" },
    ];
    $("level-list").innerHTML = levels.map((lv) => {
      const has = lv.v != null && Number.isFinite(lv.v);
      const dist = has ? signed((lv.v / last - 1) * 100) : "—";
      return `<li class="level">
        <span class="level__name">${lv.name}<span class="level__sub">${lv.sub}</span></span>
        <span class="level__price">${has ? fmtPrice(lv.v, d) : "—"}</span>
        <span class="level__dist">${dist}</span>
      </li>`;
    }).join("");
  }

  /* ---------- uji strategi ---------- */
  function renderBacktest() {
    const inst = currentInstrument(), an = currentAnalysis(), bt = an.backtest;
    const n = inst.close.length, d = inst.digits;
    $("bt-meta").textContent = "MA20 × MA50 · biaya 0,1%";
    const desc = $("bt-desc");
    if (!bt.ok) {
      desc.textContent = `${fmtDate(inst.dates[0])} – ${fmtDate(inst.dates[n - 1])}. ${bt.reason}`;
      $("bt-metrics").innerHTML = "";
      $("bt-chart").innerHTML = `<div class="bt-empty">${esc(bt.reason)}</div>`;
      $("bt-trades-wrap").hidden = true;
      return;
    }
    $("bt-trades-wrap").hidden = false;
    desc.textContent = `Periode ${fmtDate(inst.dates[0])} – ${fmtDate(inst.dates[n - 1])} (${bt.bars} sesi). Beli saat MA20 menutup di atas MA50, jual saat MA20 ≤ MA50; modal awal 1,00×.`;

    const diff = bt.totalReturnPct - bt.buyHoldReturnPct;
    const pf = bt.tradeCount === 0 ? "—" : bt.profitFactor === Infinity ? "∞" : nf(bt.profitFactor, 2);
    const metrics = [
      ["Return strategi", signed(bt.totalReturnPct), clsSigned(bt.totalReturnPct)],
      ["Beli & tahan", signed(bt.buyHoldReturnPct), clsSigned(bt.buyHoldReturnPct)],
      ["Selisih vs hold", signed(diff), clsSigned(diff)],
      ["Trade", String(bt.tradeCount), ""],
      ["Win rate", bt.tradeCount ? `${nf(bt.winRatePct, 1)}%` : "—", ""],
      ["Profit factor", pf, ""],
      ["Max drawdown", `−${nf(bt.maxDrawdownPct, 1)}%`, bt.maxDrawdownPct > 0 ? "neg" : ""],
      ["Exposure", `${nf(bt.exposurePct, 1)}%`, ""],
    ];
    $("bt-metrics").innerHTML = metrics.map(([k, v, cls]) =>
      `<div class="bt-metric"><span>${k}</span><strong class="${cls}">${v}</strong></div>`).join("");
    renderBacktestChart(inst, bt);

    const trades = bt.trades;
    if (!trades.length) {
      $("bt-trades-sum").textContent = "Tidak ada trade pada periode ini";
      $("bt-trades").innerHTML = `<p class="fine">MA20 tidak pernah menutup di atas MA50 pada periode ini, sehingga strategi tetap di kas.</p>`;
    } else {
      $("bt-trades-sum").textContent = `Daftar ${trades.length} trade (${fmtDate(inst.dates[trades[0].entryIndex], false)} → ${fmtDate(inst.dates[trades[trades.length - 1].exitIndex], false)})`;
      const rows = trades.map((t, i) => `<tr>
        <td>${i + 1}</td><td>${fmtDate(inst.dates[t.entryIndex])}</td><td>${fmtDate(inst.dates[t.exitIndex])}</td>
        <td>${fmtPrice(t.entry, d)}</td><td>${fmtPrice(t.exit, d)}</td><td class="${clsSigned(t.returnPct)}">${signed(t.returnPct)}</td>
      </tr>`).join("");
      $("bt-trades").innerHTML = `<table class="mini-table">
        <thead><tr><th>#</th><th>Masuk</th><th>Keluar</th><th>Harga masuk</th><th>Harga keluar</th><th>Return</th></tr></thead>
        <tbody>${rows}</tbody></table>`;
    }
  }

  function renderBacktestChart(inst, bt) {
    const host = $("bt-chart");
    if (!bt || !bt.ok) return;
    const W = Math.max(280, Math.floor(host.clientWidth || 560));
    const H = 200;
    const left = 6, right = 46, top = 10, bottom = 22;
    const plotW = W - left - right, plotH = H - top - bottom;
    const eq = bt.equity, bh = bt.buyHold, n = eq.length;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) {
      lo = Math.min(lo, eq[i], bh[i]);
      hi = Math.max(hi, eq[i], bh[i]);
    }
    if (!(hi > lo)) {
      const pad = Math.max(Math.abs(hi) * 0.02, 0.02);
      lo -= pad; hi += pad;
    } else {
      const pad = (hi - lo) * 0.08;
      lo -= pad; hi += pad;
    }
    const x = (i) => left + (i / Math.max(1, n - 1)) * plotW;
    const y = (v) => top + ((hi - v) / (hi - lo)) * plotH;
    const parts = [];
    parts.push(`<defs><linearGradient id="eq-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${COLORS.accent}" stop-opacity="0.16"/><stop offset="1" stop-color="${COLORS.accent}" stop-opacity="0"/></linearGradient></defs>`);
    for (let i = 0; i <= 3; i++) {
      const val = hi - ((hi - lo) * i) / 3;
      const yy = y(val);
      parts.push(`<line x1="${left}" y1="${yy.toFixed(1)}" x2="${left + plotW}" y2="${yy.toFixed(1)}" stroke="${COLORS.grid}"/>`);
      parts.push(`<text x="${left + plotW + 7}" y="${(yy + 3).toFixed(1)}">${nf(val, 2)}×</text>`);
    }
    if (lo < 1 && hi > 1) {
      parts.push(`<line x1="${left}" y1="${y(1).toFixed(1)}" x2="${left + plotW}" y2="${y(1).toFixed(1)}" stroke="${COLORS.faint}" stroke-dasharray="3 4" opacity="0.7"/>`);
    }
    const pathOf = (arr) => arr.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
    const dEq = pathOf(eq), dBh = pathOf(bh);
    parts.push(`<path d="${dEq} L${x(n - 1).toFixed(1)} ${top + plotH} L${x(0).toFixed(1)} ${top + plotH} Z" fill="url(#eq-grad)"/>`);
    parts.push(`<path d="${dBh}" fill="none" stroke="${COLORS.blue}" stroke-width="1.5" stroke-linejoin="round" opacity="0.9"/>`);
    parts.push(`<path d="${dEq}" fill="none" stroke="${COLORS.accent}" stroke-width="2" stroke-linejoin="round"/>`);
    const ticks = plotW < 380 ? 3 : 4;
    for (let t = 0; t < ticks; t++) {
      const idx = clamp(Math.round(((t + 0.5) * (n - 1)) / ticks), 0, n - 1);
      parts.push(`<text x="${x(idx).toFixed(1)}" y="${H - 6}" text-anchor="middle">${fmtDateAxis(inst.dates[idx], true)}</text>`);
    }
    host.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="presentation" style="max-width:100%">${parts.join("")}</svg>`;
    state.btW = W;
    host.setAttribute("aria-label", `Kurva ekuitas uji strategi ${inst.sym}: strategi ${signed(bt.totalReturnPct)}, beli & tahan ${signed(bt.buyHoldReturnPct)}, ${bt.tradeCount} trade.`);
  }

  /* ---------- korelasi ---------- */
  function renderCorrelation() {
    const datasets = state.instruments.map((inst) => ({ id: inst.id, dates: inst.dates, closes: inst.close }));
    const res = A.corrMatrix(datasets, 60);
    const wrap = $("corr-wrap");
    const meta = $("corr-meta"), insightEl = $("corr-insight");
    if (!res.ok) {
      meta.textContent = "tidak tersedia";
      insightEl.textContent = res.reason;
      wrap.innerHTML = `<div class="bt-empty">${esc(res.reason)}</div>`;
      const ext = $("corr-extremes");
      if (ext) ext.innerHTML = "";
      return;
    }
    const sym = (id) => (state.byId.get(id) ? state.byId.get(id).sym : id);
    meta.textContent = `60 return · ${res.commonDates} sesi bersama`;
    let best = null, worst = null, pairCount = 0, strong = 0;
    const pairs = [];
    for (let i = 0; i < res.ids.length; i++) {
      for (let j = i + 1; j < res.ids.length; j++) {
        const v = res.matrix[i][j];
        if (v == null) continue;
        pairCount++;
        pairs.push({ a: res.ids[i], b: res.ids[j], v });
        if (!best || v > best.v) best = { i, j, v };
        if (!worst || v < worst.v) worst = { i, j, v };
        if (Math.abs(v) >= 0.7) strong++;
      }
    }
    const fmtR = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${nf(Math.abs(v), 2)}`;
    let insight = "";
    if (best) {
      insight = pairCount > 1
        ? `Korelasi tertinggi: ${sym(res.ids[best.i])} ↔ ${sym(res.ids[best.j])} (${fmtR(best.v)}); terendah: ${sym(res.ids[worst.i])} ↔ ${sym(res.ids[worst.j])} (${fmtR(worst.v)}). `
        : `Korelasi ${sym(res.ids[best.i])} ↔ ${sym(res.ids[best.j])}: ${fmtR(best.v)}. `;
      insight += `Dihitung dari 60 return harian pada ${res.commonDates} sesi bersama (${fmtDate(res.startDate)} – ${fmtDate(res.endDate)}). `;
      insight += strong
        ? `${strong} pasangan punya |korelasi| ≥ 0,70 sehingga cenderung bergerak bersamaan.`
        : "Tidak ada pasangan dengan |korelasi| ≥ 0,70.";
    }
    insightEl.textContent = insight;

    const head = `<tr><th scope="col" class="sr-only">Instrumen</th>${res.ids.map((id) => `<th scope="col" title="${esc(sym(id))}">${esc(id)}</th>`).join("")}</tr>`;
    const rowsHtml = res.ids.map((rowId, i) => {
      const cells = res.ids.map((colId, j) => {
        if (i === j) return `<td class="is-diag" title="${esc(sym(rowId))} ↔ ${esc(sym(colId))}: 1,00">1,00</td>`;
        const v = res.matrix[i][j];
        if (v == null) return `<td class="is-na">—</td>`;
        const alpha = Math.min(0.6, Math.abs(v) * 0.6).toFixed(3);
        const bg = v >= 0 ? `rgba(79,227,165,${alpha})` : `rgba(255,107,122,${alpha})`;
        const txt = fmtR(v);
        return `<td class="${Math.abs(v) >= 0.7 ? "is-strong" : ""}" style="background-color:${bg}" title="${esc(sym(rowId))} ↔ ${esc(sym(colId))}: ${txt}">${txt}</td>`;
      }).join("");
      return `<tr><th scope="row" title="${esc(sym(rowId))}">${esc(rowId)}</th>${cells}</tr>`;
    }).join("");
    wrap.innerHTML = `<table class="corr-table"><thead>${head}</thead><tbody>${rowsHtml}</tbody></table>`;

    const ext = $("corr-extremes");
    if (ext) {
      ext.hidden = pairs.length === 0;
      const listOf = (items) => items.map((p) =>
        `<li><span class="corr-pair">${esc(sym(p.a))} <i>↔</i> ${esc(sym(p.b))}</span><b class="${p.v >= 0 ? "pos" : "neg"}">${fmtR(p.v)}</b></li>`).join("");
      const top = pairs.slice().sort((x, y) => y.v - x.v).slice(0, 4);
      const bottom = pairs.slice().sort((x, y) => x.v - y.v).slice(0, 4);
      ext.innerHTML = `<div class="corr-ext-col">
          <h4>Korelasi tertinggi</h4>
          <ul>${listOf(top)}</ul>
        </div>
        <div class="corr-ext-col">
          <h4>Korelasi terendah</h4>
          <ul>${listOf(bottom)}</ul>
        </div>`;
    }
  }

  /* ---------- kalkulator risiko ---------- */
  function parseNumInput(v) {
    const s = String(v ?? "").trim().replace(",", ".");
    if (s === "") return NaN;
    return Number(s);
  }
  function riskType(inst) {
    if (inst.type === "forex") return "forex";
    if (inst.type === "saham") return "saham";
    return "unit";
  }
  function defaultRiskHint() {
    const hint = $("risk-hint");
    if (state.riskHintOverride) { hint.textContent = state.riskHintOverride; return; }
    const rates = currentRates();
    const live = state.fx && state.fx.source === "live";
    let txt = "R:R = |TP − entry| ÷ |entry − SL|. Ukuran posisi dibulatkan ke bawah; belum termasuk spread, komisi, slippage, atau pajak.";
    if (rates.USDIDR > 0) {
      txt += ` Kurs konversi (${live ? "live ECB" : "snapshot ECB"}, ${fmtDate(state.fx ? state.fx.lastDate : "")}): 1 USD = Rp ${nf(rates.USDIDR, 0)}`;
      if (rates.USDJPY > 0) txt += ` · 1 USD = ¥${nf(rates.USDJPY, 2)}`;
      txt += ".";
    }
    hint.textContent = txt;
  }

  function prefillRiskForInstrument(force = false) {
    const inst = currentInstrument(), an = currentAnalysis();
    if (!inst) return;
    $("risk-ctx").textContent = `${inst.sym} · ${inst.typeLabel} · kutipan ${inst.quote}`;
    if (!force && state.riskPrefilledFor === inst.id) {
      calcRisk({ silent: false });
      return;
    }
    state.riskPrefilledFor = inst.id;
    state.riskHintOverride = null;
    const entry = roundTo(inst.close[inst.close.length - 1], inst.digits);
    $("rk-entry").value = String(entry);
    const atr = an.atr14;
    const tick = 10 ** -inst.digits;
    if (atr > 0) {
      let sl = roundTo(entry - 1.5 * atr, inst.digits);
      if (!(sl > 0) || sl >= entry) sl = Math.max(tick, roundTo(entry - tick, inst.digits));
      let tp = roundTo(entry + 3 * atr, inst.digits);
      if (!(tp > entry)) tp = roundTo(entry + tick, inst.digits);
      $("rk-sl").value = String(sl);
      $("rk-tp").value = String(tp);
    } else {
      $("rk-sl").value = "";
      $("rk-tp").value = "";
    }
    calcRisk({ silent: false });
  }

  function calcRisk({ silent = false } = {}) {
    const inst = currentInstrument();
    if (!inst) return;
    const box = $("risk-result");
    const modal = parseNumInput($("rk-modal").value);
    const riskPct = parseNumInput($("rk-risk").value);
    const entry = parseNumInput($("rk-entry").value);
    const sl = parseNumInput($("rk-sl").value);
    const tpRaw = String($("rk-tp").value).trim();
    const tp = tpRaw === "" ? null : parseNumInput(tpRaw);
    const account = $("rk-account").value;
    const basicsOk = modal > 0 && riskPct > 0 && entry > 0 && sl > 0 &&
      (tp === null || (Number.isFinite(tp) && tp > 0)) && entry !== sl;
    if (silent && !basicsOk) return;

    const rates = currentRates();
    const res = A.riskCalc({
      modal, riskPct, entry, sl, tp, type: riskType(inst), account,
      quote: inst.quote, rates, pipSize: inst.pipSize,
    });
    if (res.error) {
      box.className = "risk-result is-error";
      box.textContent = res.error;
      defaultRiskHint();
      return;
    }
    box.className = "risk-result";
    const d = inst.digits;

    let sizeMain, sizeSub, typeCellLabel, typeCellValue;
    if (res.type === "forex") {
      sizeMain = `${nf(res.lots, res.lots < 1 ? 4 : 2)} lot`;
      sizeSub = `${nf(res.unitsUsed, 0)} unit mata uang dasar`;
      typeCellLabel = "Nilai per pip (akun)";
      typeCellValue = res.pipValueAccount != null ? fmtMoney(res.pipValueAccount, account) : "—";
    } else if (res.type === "saham") {
      sizeMain = `${nf(res.shares, 0)} lembar`;
      sizeSub = `${nf(res.lotIdx, 0)} lot IDX (1 lot = 100 lembar)`;
      typeCellLabel = "Lot IDX";
      typeCellValue = `${nf(res.lotIdx, 0)} lot`;
    } else {
      sizeMain = `${nf(res.unitsUsed, 2)} unit`;
      sizeSub = `unit ideal ${nf(res.units, 2)}`;
      typeCellLabel = "Unit ideal";
      typeCellValue = nf(res.units, 2);
    }

    const positionValue = (res.unitsUsed * entry) / res.quotePerAccount;
    const cells = [];
    const cell = (k, v) => cells.push(`<div><span>${k}</span><b>${v}</b></div>`);
    cell(typeCellLabel, typeCellValue);
    cell("Nilai posisi", fmtMoney(positionValue, account));
    cell("Jarak stop", `${fmtPrice(res.distance, d)} · ${nf(res.distancePct, 2)}%`);
    cell("R:R", res.rr != null ? `1 : ${nf(res.rr, 2)}` : "—");
    cell("Potensi profit", res.potentialProfit != null ? fmtMoney(res.potentialProfit, account) : "—");
    cell("Win rate impas", res.breakevenWinRate != null ? `${nf(res.breakevenWinRate, 1)}%` : "—");
    cell("Risiko terencana", fmtMoney(res.riskAmount, account));

    const warnings = res.warnings.length
      ? `<ul class="risk-warnings">${res.warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>`
      : "";
    const note = res.type === "saham"
      ? "Risiko aktual dihitung dari lembar yang benar-benar muat (dibulatkan ke bawah; 1 lot IDX = 100 lembar)."
      : res.type === "forex"
        ? "Ukuran posisi dihitung dari risiko terencana; nilai per pip dan risiko aktual memakai ukuran yang sama."
        : "Unit dibulatkan ke bawah ke 2 desimal.";
    let qNote = "";
    if (inst.quote !== account) {
      const perQuote = 1 / res.quotePerAccount;
      const rateStr = nf(perQuote, perQuote >= 100 ? 0 : perQuote >= 1 ? 2 : perQuote >= 0.01 ? 4 : 6);
      qNote = ` Konversi ${inst.quote} → ${account}: 1 ${inst.quote} = ${rateStr} ${account} (${state.fx && state.fx.source === "live" ? "live ECB" : "snapshot ECB"}, ${fmtDate(state.fx ? state.fx.lastDate : "")}).`;
    }

    box.innerHTML = `<div class="risk-hero">
        <div><span>Risiko aktual</span><strong>${fmtMoney(res.actualRisk, account)}</strong><em>rencana ${fmtMoney(res.riskAmount, account)} · ${nf(riskPct, 2)}% modal</em></div>
        <div><span>Ukuran posisi</span><strong>${sizeMain}</strong><em>${sizeSub}</em></div>
      </div>
      <div class="risk-grid">${cells.join("")}</div>
      ${warnings}
      <p class="risk-note">${note}${qNote}</p>`;
    defaultRiskHint();
  }

  function fillFromAtr() {
    const inst = currentInstrument(), an = currentAnalysis();
    if (!inst) return;
    const entry = roundTo(inst.close[inst.close.length - 1], inst.digits);
    const atr = an.atr14;
    if (!(atr > 0)) {
      state.riskHintOverride = "ATR belum tersedia untuk instrumen ini karena data terlalu pendek.";
      defaultRiskHint();
      return;
    }
    const tick = 10 ** -inst.digits;
    let sl = roundTo(entry - 1.5 * atr, inst.digits);
    if (!(sl > 0) || sl >= entry) sl = Math.max(tick, roundTo(entry - tick, inst.digits));
    let tp = roundTo(entry + 3 * atr, inst.digits);
    if (!(tp > entry)) tp = roundTo(entry + tick, inst.digits);
    $("rk-entry").value = String(entry);
    $("rk-sl").value = String(sl);
    $("rk-tp").value = String(tp);
    const atrLabel = inst.type === "forex" ? "rata-rata gerak absolut 14 sesi" : "ATR(14)";
    state.riskPrefilledFor = inst.id;
    state.riskHintOverride = `Skenario long: entry = penutupan terakhir ${fmtPrice(entry, inst.digits)}; SL = entry − 1,5×${atrLabel} (${fmtPrice(atr, inst.digits)}) = ${fmtPrice(sl, inst.digits)}; TP = entry + 3×${atrLabel} = ${fmtPrice(tp, inst.digits)}. R:R ≈ 2:1. Skenario ini bukan rekomendasi.`;
    calcRisk({ silent: false });
  }

  /* ---------- sumber data ---------- */
  function renderSourceSummary() {
    const fx = state.fx || state.snapshotFx;
    const status = state.fxStatus === "live"
      ? "LIVE via Frankfurter"
      : state.fxStatus === "loading" ? "sedang memuat live (sementara snapshot)" : "SNAPSHOT (live gagal dimuat)";
    const stockList = Object.values(SNAP.stocks);
    const names = stockList.map((s) => s.id).join(", ");
    const stockRows = stockList.length ? stockList[0].dates.length : 0;
    const text = `Valas: kurs referensi harian ECB (euro foreign exchange reference rates) diambil lewat Frankfurter API v2; lima pasangan (EUR/USD, GBP/USD, USD/JPY, USD/IDR, AUD/USD) diturunkan dari kurs EUR. Status: ${status}, ${fx.dates.length} sesi, terakhir ${fmtDate(fx.lastDate)}. ` +
      `Saham & indeks: snapshot riwayat harian Yahoo Finance (${names}), masing-masing ${stockRows} sesi s.d. ${fmtDate(stockLastDate())}, dibundel di data/market-data.js dan tidak diperbarui otomatis di browser. ` +
      `Snapshot dibangkitkan ${fmtDateTime(SNAP.generatedAt)} oleh scripts/fetch-market-data.js. ` +
      `Data impor CSV adalah milik pengguna, tersimpan di localStorage browser ini, dan tidak dikirim ke mana pun.`;
    $("source-summary").textContent = text;
  }

  /* ---------- orkestrasi render ---------- */
  function renderDataStatus() {
    const statusEl = $("data-status"), retry = $("retry-btn");
    statusEl.classList.remove("error");
    const stockDate = fmtDate(stockLastDate());
    if (state.fxStatus === "loading") {
      statusEl.textContent = `Memuat kurs ECB terbaru — saham dari snapshot Yahoo (s.d. ${stockDate})…`;
      retry.hidden = true;
      retry.disabled = true;
    } else if (state.fxStatus === "live") {
      statusEl.textContent = `LIVE valas: kurs referensi ECB via Frankfurter (s.d. ${fmtDate(state.fx.lastDate)}) · saham: snapshot Yahoo (s.d. ${stockDate}).`;
      retry.hidden = true;
      retry.disabled = false;
    } else {
      statusEl.textContent = `SNAPSHOT: kurs live gagal dimuat (${state.fxError || "tidak diketahui"}). Valas memakai snapshot ECB s.d. ${fmtDate(state.fx.lastDate)}; saham snapshot Yahoo s.d. ${stockDate}.`;
      statusEl.classList.add("error");
      retry.hidden = false;
      retry.disabled = false;
    }
    $("data-meta").textContent = `Snapshot dibangkitkan ${fmtDateTime(SNAP.generatedAt)} · data harian, bukan tick real-time`;
  }

  /* ---------- tabel sesi terakhir ---------- */
  function renderRecentTable() {
    const inst = currentInstrument();
    const host = $("recent-table");
    if (!inst || !host) return;
    const n = inst.dates.length;
    const count = Math.min(10, n);
    $("recent-sym").textContent = inst.sym;
    $("recent-meta").textContent = `${count} sesi · s.d. ${fmtDate(inst.lastDate)}`;
    const d = inst.digits;
    const hasOHLC = inst.type !== "forex";
    const showVol = !!(inst.hasVolume && inst.volume.slice(-count).some((v) => v > 0));
    const head = hasOHLC
      ? `<tr><th scope="col">Tanggal</th><th scope="col">Buka</th><th scope="col">Tinggi</th><th scope="col">Rendah</th><th scope="col">Tutup</th><th scope="col">Ubah</th>${showVol ? `<th scope="col">Volume</th>` : ""}</tr>`
      : `<tr><th scope="col">Tanggal</th><th scope="col">Tutup</th><th scope="col">Ubah</th></tr>`;
    const body = [];
    for (let i = n - count; i < n; i++) {
      const prev = i > 0 ? inst.close[i - 1] : null;
      const chg = prev > 0 ? (inst.close[i] / prev - 1) * 100 : null;
      const chgCls = ` class="${clsSigned(chg)}"`;
      if (hasOHLC) {
        body.push(`<tr><td>${fmtDate(inst.dates[i])}</td><td>${fmtPrice(inst.open[i], d)}</td><td>${fmtPrice(inst.high[i], d)}</td><td>${fmtPrice(inst.low[i], d)}</td><td>${fmtPrice(inst.close[i], d)}</td><td${chgCls}>${signed(chg)}</td>${showVol ? `<td>${fmtCompact(inst.volume[i])}</td>` : ""}</tr>`);
      } else {
        body.push(`<tr><td>${fmtDate(inst.dates[i])}</td><td>${fmtPrice(inst.close[i], d)}</td><td${chgCls}>${signed(chg)}</td></tr>`);
      }
    }
    host.innerHTML = `<table class="mini-table recent-table"><caption class="sr-only">${count} sesi terakhir ${esc(inst.sym)}</caption><thead>${head}</thead><tbody>${body.join("")}</tbody></table>`;
  }

  function renderInstrumentViews({ prefillRisk = false } = {}) {
    renderChartHeader();
    renderChart();
    renderRecentTable();
    renderSignal();
    renderDiagnosis();
    renderAnatomy();
    renderBacktest();
    prefillRiskForInstrument(prefillRisk);
  }

  function renderAll({ prefillRisk = true } = {}) {
    renderDataStatus();
    renderTicker();
    renderWatchlist();
    renderInstrumentViews({ prefillRisk });
    renderMarketTable();
    renderCorrelation();
    renderSourceSummary();
    updateImportRemoveButton();
  }

  async function refreshFx() {
    const seq = ++state.fxSeq;
    state.fxStatus = "loading";
    state.fxError = "";
    renderDataStatus();
    try {
      const live = await fetchLiveFx();
      if (seq !== state.fxSeq) return;
      state.fx = { dates: live.dates, pairs: live.pairs, source: "live", lastDate: live.lastDate };
      state.fxStatus = "live";
    } catch (err) {
      if (seq !== state.fxSeq) return;
      state.fx = state.snapshotFx;
      state.fxStatus = "snapshot";
      state.fxError = friendlyNetError(err);
    }
    rebuildInstruments();
    renderAll({ prefillRisk: false });
  }

  /* ---------- toast & dialog ---------- */
  function toast(message) {
    const t = $("toast");
    t.textContent = message;
    t.classList.add("is-visible");
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => t.classList.remove("is-visible"), 2800);
  }

  function syncFilterButtons() {
    document.querySelectorAll("#watch-filter button").forEach((b) => {
      const on = b.dataset.filter === state.filter;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function updateImportRemoveButton() {
    $("import-remove").hidden = !state.importData;
  }

  function openImportDialog() {
    const dlg = $("import-dialog");
    const st = $("import-status");
    st.classList.remove("error");
    st.textContent = state.importData
      ? `Data impor aktif: ${state.importData.name} (${state.importData.rows} baris). Memilih file baru akan menggantinya.`
      : "";
    updateImportRemoveButton();
    $("csv-file").value = "";
    if (typeof dlg.showModal === "function") dlg.showModal();
    else dlg.setAttribute("open", "");
  }

  function closeImportDialog() {
    const dlg = $("import-dialog");
    if (typeof dlg.close === "function" && dlg.open) dlg.close();
    else dlg.removeAttribute("open");
  }

  async function handleCsvFile(file) {
    const st = $("import-status");
    st.classList.remove("error");
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      st.classList.add("error");
      st.textContent = "Gagal: file terlalu besar (maksimal 3 MB).";
      return;
    }
    let text;
    try {
      text = await file.text();
    } catch {
      st.classList.add("error");
      st.textContent = "Gagal membaca file.";
      return;
    }
    const parsed = A.parseCsv(text);
    if (!parsed.ok) {
      st.classList.add("error");
      st.textContent = `Gagal: ${parsed.error}`;
      return;
    }
    const base = (file.name || "data").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 48) || "Data";
    const data = {
      name: base, dates: parsed.dates, open: parsed.open, high: parsed.high, low: parsed.low,
      close: parsed.close, volume: parsed.volume, rows: parsed.rows, importedAt: new Date().toISOString(),
    };
    state.importData = data;
    const saved = lsSet(IMPORT_KEY, JSON.stringify({ version: 1, ...data }));
    rebuildInstruments();
    state.filter = "all";
    syncFilterButtons();
    state.currentId = "IMPOR";
    state.riskPrefilledFor = null;
    state.riskHintOverride = null;
    renderAll({ prefillRisk: true });
    closeImportDialog();
    toast(saved
      ? `CSV dimuat: ${parsed.rows} baris · ${base} (tersimpan di browser ini)`
      : `CSV dimuat: ${parsed.rows} baris · ${base} (hanya sesi ini; localStorage gagal)`);
  }

  function removeImport() {
    state.importData = null;
    lsDel(IMPORT_KEY);
    if (state.currentId === "IMPOR") {
      state.currentId = "EURUSD";
      state.riskPrefilledFor = null;
    }
    rebuildInstruments();
    state.riskHintOverride = null;
    renderAll({ prefillRisk: true });
    const st = $("import-status");
    st.classList.remove("error");
    st.textContent = "Data impor dihapus dari browser ini.";
    toast("Data impor dihapus");
  }

  /* ---------- panel AI ---------- */
  const AI_PRESETS = {
    groq: { url: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
    gemini: { url: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-2.5-flash" },
  };

  function setAiStatus(text, isError = false) {
    const s = $("ai-status");
    s.textContent = text;
    s.classList.toggle("error", isError);
  }

  function loadAiConfig() {
    let cfg = {};
    try { cfg = JSON.parse(lsGet(AI_KEY) || "{}") || {}; } catch { cfg = {}; }
    if (typeof cfg.url === "string") $("ai-url").value = cfg.url;
    if (typeof cfg.model === "string") $("ai-model").value = cfg.model;
    if (typeof cfg.key === "string") $("ai-key").value = cfg.key;
  }

  function saveAiConfig({ quiet = false } = {}) {
    const cfg = {
      url: $("ai-url").value.trim(),
      model: $("ai-model").value.trim(),
      key: $("ai-key").value.trim(),
    };
    const ok = lsSet(AI_KEY, JSON.stringify(cfg));
    if (!quiet) {
      if (ok) setAiStatus("Tersimpan lokal di browser ini (localStorage). Tidak dikirim ke mana pun kecuali ke endpoint pilihanmu saat kamu menekan tombol ringkasan.");
      else setAiStatus("Gagal menyimpan ke localStorage (penyimpanan diblokir); nilai tetap dipakai selama halaman terbuka.", true);
    }
    return cfg;
  }

  function validAiUrl(raw) {
    try {
      const u = new URL(raw);
      return /^https?:$/.test(u.protocol) ? u : null;
    } catch {
      return null;
    }
  }

  function buildAiPrompt() {
    const inst = currentInstrument(), an = currentAnalysis(), s = an.signal;
    const d = inst.digits, last = inst.close[inst.close.length - 1];
    const lines = [];
    lines.push(`Instrumen: ${inst.sym} (${inst.name}), jenis ${inst.typeLabel}, kutipan ${inst.quote}.`);
    lines.push(`Sumber data: ${sourceInfo(inst).badge}; sesi terakhir ${fmtDate(inst.lastDate)}; ${inst.close.length} sesi harian.`);
    lines.push(`Harga terakhir: ${fmtPrice(last, d)}. Perubahan: 1H ${signed(an.ret.d1)}, 5H ${signed(an.ret.d5)}, 1B ${signed(an.ret.m1)}, 3B ${signed(an.ret.m3)}, 1T ${signed(an.ret.y1)}.`);
    lines.push(`MA20: ${fmtPrice(s.ma20, d)}; MA50: ${fmtPrice(s.ma50, d)}; RSI(14): ${s.rsi != null ? nf(s.rsi, 1) : "—"}.`);
    lines.push(`MACD(12,26,9): garis ${nf(an.macd.line, d + 2)}, sinyal ${nf(an.macd.signal, d + 2)}, histogram ${nf(an.macd.hist, d + 2)}.`);
    lines.push(`Bollinger(20,2): atas ${fmtPrice(an.bb.upper, d)}, tengah ${fmtPrice(an.bb.mid, d)}, bawah ${fmtPrice(an.bb.lower, d)}, %B ${an.bb.percentB != null ? nf(an.bb.percentB, 2) : "—"}.`);
    lines.push(`ATR(14): ${an.atr14 != null ? fmtPrice(an.atr14, d) : "—"}; volatilitas tahunan 20 sesi: ${an.vol20 != null ? `${nf(an.vol20, 1)}%` : "—"}; rezim 60 sesi: ${an.regime.trendLabel} (R² ${an.regime.r2 != null ? nf(an.regime.r2, 2) : "—"}).`);
    lines.push(`Skor komposit: ${s.score} (${s.label}, kekuatan ${s.strength}). Komponen:`);
    for (const c of s.components) {
      lines.push(`- ${c.label}: kontribusi ${c.contribution >= 0 ? "+" : ""}${c.contribution} dari ${c.max}. ${c.note}`);
    }
    lines.push(`Level swing: support ${an.swings.support != null ? fmtPrice(an.swings.support, d) : "—"}, resistance ${an.swings.resistance != null ? fmtPrice(an.swings.resistance, d) : "—"}.`);
    if (an.backtest.ok) {
      lines.push(`Uji strategi MA20/50 (biaya 0,1%, ${an.backtest.bars} sesi): return ${signed(an.backtest.totalReturnPct)} vs beli-tahan ${signed(an.backtest.buyHoldReturnPct)}; ${an.backtest.tradeCount} trade; max drawdown ${nf(an.backtest.maxDrawdownPct, 1)}%.`);
    }
    lines.push("");
    lines.push("Tugas: tulis ringkasan teknikal dalam Bahasa Indonesia, maksimal 180 kata, dengan empat bagian singkat: (1) Bacaan tren & momentum, (2) Skenario yang mendukung vs risiko utama, (3) Level kunci dan titik invalidasi, (4) Catatan bahwa ini bukan saran keuangan. Gunakan HANYA angka di atas; jangan mengarang berita, fundamental, atau level baru. Jangan menyebut skor komposit sebagai probabilitas.");
    return lines.join("\n");
  }

  async function askAi() {
    const url = $("ai-url").value.trim();
    const model = $("ai-model").value.trim();
    const key = $("ai-key").value.trim();
    const out = $("ai-result"), btn = $("ai-ask");
    const parsedUrl = validAiUrl(url);
    if (!parsedUrl) { setAiStatus("Isi Base URL yang valid (http:// atau https://) lalu Simpan lokal.", true); return; }
    if (!model) { setAiStatus("Isi nama model terlebih dahulu lalu Simpan lokal.", true); return; }
    const base = url.replace(/\/+$/, "");
    const endpoint = /\/chat\/completions$/.test(base) ? base : `${base}/chat/completions`;
    saveAiConfig({ quiet: true });

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 60000);
    btn.disabled = true;
    setAiStatus(`Menghubungi ${parsedUrl.host}…`);
    out.textContent = "";
    try {
      const headers = { "Content-Type": "application/json" };
      if (key) headers.Authorization = `Bearer ${key}`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        signal: ctrl.signal,
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: "Kamu asisten analisis teknikal yang skeptis dan ringkas. Patuhi batasan data pengguna, jangan menjanjikan profit, dan selalu sebut risiko." },
            { role: "user", content: buildAiPrompt() },
          ],
          temperature: 0.3,
          max_tokens: 700,
        }),
      });
      const raw = await res.text();
      let json = null;
      try { json = JSON.parse(raw); } catch { /* respons bukan JSON */ }
      if (!res.ok) {
        const msg = (json && json.error && (json.error.message || json.error)) || raw.slice(0, 180) || res.statusText;
        throw new Error(`HTTP ${res.status}: ${String(msg).slice(0, 220)}`);
      }
      let content = json && json.choices && json.choices[0] && json.choices[0].message ? json.choices[0].message.content : null;
      if (Array.isArray(content)) {
        content = content.map((p) => (typeof p === "string" ? p : p && p.text)).filter(Boolean).join("");
      }
      if (typeof content !== "string" || !content.trim()) {
        throw new Error("Respons endpoint kosong atau tidak memuat choices[0].message.content.");
      }
      out.textContent = `Ringkasan dari ${model} (bukan saran keuangan):\n\n${content.trim()}`;
      setAiStatus(`Selesai · ${model} · ${fmtDateTime(new Date())}`);
    } catch (err) {
      if (err && err.name === "AbortError") setAiStatus("Gagal: waktu tunggu habis (60 detik).", true);
      else setAiStatus(`Gagal: ${err && err.message ? err.message : "kesalahan tidak dikenal"}`, true);
    } finally {
      clearTimeout(timer);
      btn.disabled = false;
    }
  }

  /* ---------- event ---------- */
  function setupUiEvents() {
    $("watchlist").addEventListener("click", (e) => {
      const btn = e.target.closest(".watch-item");
      if (btn && btn.dataset.id) selectInstrument(btn.dataset.id);
    });

    document.querySelectorAll("#watch-filter button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.filter = btn.dataset.filter;
        syncFilterButtons();
        const visible = state.instruments.filter(visibleUnderFilter);
        if (visible.length && !visible.some((i) => i.id === state.currentId)) {
          state.currentId = visible[0].id;
          state.riskHintOverride = null;
          renderWatchlist();
          renderInstrumentViews({ prefillRisk: true });
          renderMarketTable();
        } else {
          renderWatchlist();
        }
      });
    });

    $("range-group").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-bars]");
      if (!btn) return;
      state.bars = Number(btn.dataset.bars);
      document.querySelectorAll("#range-group button").forEach((b) => b.setAttribute("aria-pressed", b === btn ? "true" : "false"));
      renderChart();
    });

    [["ov-ma20", "ma20"], ["ov-ma50", "ma50"], ["ov-bb", "bb"], ["ov-sr", "sr"]].forEach(([id, key]) => {
      $(id).addEventListener("change", (e) => {
        state.overlays[key] = e.target.checked;
        renderChart();
      });
    });

    $("market-body").addEventListener("click", (e) => {
      const tr = e.target.closest("tr[data-id]");
      if (!tr) return;
      selectInstrument(tr.dataset.id, { scroll: true });
    });
    $("market-table").querySelector("thead").addEventListener("click", (e) => {
      const btn = e.target.closest(".th-btn");
      if (!btn) return;
      const key = btn.dataset.sort;
      if (state.sort.key === key) state.sort.dir = -state.sort.dir;
      else state.sort = { key, dir: key === "sym" ? 1 : -1 };
      renderMarketTable();
    });

    $("retry-btn").addEventListener("click", () => { refreshFx(); });

    const riskForm = $("risk-form");
    riskForm.addEventListener("submit", (e) => {
      e.preventDefault();
      state.riskHintOverride = null;
      calcRisk({ silent: false });
    });
    riskForm.addEventListener("input", () => {
      state.riskHintOverride = null;
      calcRisk({ silent: true });
      defaultRiskHint();
    });
    $("rk-ai").addEventListener("click", fillFromAtr);

    $("open-import").addEventListener("click", openImportDialog);
    $("csv-file").addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = "";
      if (f) handleCsvFile(f);
    });
    $("import-remove").addEventListener("click", removeImport);
    const drop = $("file-drop");
    ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => {
      e.preventDefault();
      drop.classList.add("is-drag");
    }));
    ["dragleave", "dragend"].forEach((ev) => drop.addEventListener(ev, (e) => {
      e.preventDefault();
      drop.classList.remove("is-drag");
    }));
    drop.addEventListener("drop", (e) => {
      e.preventDefault();
      drop.classList.remove("is-drag");
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleCsvFile(f);
    });
    const dlg = $("import-dialog");
    dlg.addEventListener("close", () => {
      drop.classList.remove("is-drag");
      $("csv-file").value = "";
    });
    dlg.addEventListener("click", (e) => { if (e.target === dlg) closeImportDialog(); });

    $("ai-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const url = $("ai-url").value.trim(), model = $("ai-model").value.trim();
      if (!validAiUrl(url)) { setAiStatus("Base URL tidak valid — pakai http:// atau https://.", true); return; }
      if (!model) { setAiStatus("Nama model wajib diisi.", true); return; }
      saveAiConfig();
    });
    $("ai-clear").addEventListener("click", () => {
      lsDel(AI_KEY);
      $("ai-url").value = "";
      $("ai-model").value = "";
      $("ai-key").value = "";
      $("ai-result").textContent = "";
      setAiStatus("Konfigurasi AI dihapus dari browser ini.");
    });
    $("ai-ask").addEventListener("click", askAi);
    document.querySelectorAll("[data-ai-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = AI_PRESETS[btn.dataset.aiPreset];
        if (!preset) return;
        $("ai-url").value = preset.url;
        $("ai-model").value = preset.model;
        setAiStatus(`Preset ${btn.dataset.aiPreset} dimuat. Tempel API key milikmu lalu klik Simpan lokal.`);
      });
    });

    let resizeRaf = 0;
    window.addEventListener("resize", () => {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        const g = state.chart, host = $("chart-host");
        if (g && host && Math.abs(host.clientWidth - g.W) >= 2) renderChart();
        const an = currentAnalysis(), btHost = $("bt-chart");
        if (an && an.backtest.ok && btHost && Math.abs(btHost.clientWidth - (state.btW || 0)) >= 2) {
          renderBacktestChart(currentInstrument(), an.backtest);
        }
      });
    });
  }

  function init() {
    if (!A || !SNAP || !SNAP.fx || !SNAP.stocks) {
      const st = $("data-status");
      st.textContent = "Data pasar atau mesin analisis gagal dimuat. Periksa koneksi lalu muat ulang halaman.";
      st.classList.add("error");
      return;
    }
    state.snapshotFx = snapshotFxData();
    state.fx = state.snapshotFx;
    state.importData = loadStoredImport();
    rebuildInstruments();
    setupChartEvents();
    setupUiEvents();
    loadAiConfig();
    syncFilterButtons();
    renderAll({ prefillRisk: true });
    refreshFx();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
