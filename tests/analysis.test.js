"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../analysis.js");

const closeTo = (actual, expected, eps = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} ≈ ${expected}`);
const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
const isoDates = (n) => range(n, (i) => {
  const d = new Date(Date.UTC(2025, 0, 1 + i));
  return d.toISOString().slice(0, 10);
});

test("sma hanya terisi setelah window penuh", () => {
  assert.deepEqual(A.sma([1, 2, 3, 4], 2), [null, 1.5, 2.5, 3.5]);
});

test("ema period 1 mengikuti nilai", () => {
  assert.deepEqual(A.ema([2, 4, 6], 1), [2, 4, 6]);
});

test("rsi seri datar = 50, bukan overbought", () => {
  assert.equal(A.rsi(Array(30).fill(5)), 50);
  assert.equal(A.rsi(range(30, (i) => i + 1)), 100);
  assert.equal(A.rsi(range(30, (i) => 30 - i)), 0);
});

test("rsiSeries punya nilai null di awal", () => {
  const s = A.rsiSeries(range(30, (i) => 10 + i), 14);
  assert.equal(s[0], null);
  assert.equal(s[13], null);
  assert.equal(s[14], 100);
  assert.ok(s[29] > 99);
});

test("macd aman untuk data pendek dan seri datar", () => {
  const short = A.macd([1, 2, 3]);
  assert.equal(short.line, null);
  assert.equal(short.hist, null);
  const flat = A.macd(Array(80).fill(5));
  assert.equal(flat.line, 0);
  assert.equal(flat.signal, 0);
  assert.equal(flat.hist, 0);
  const up = A.macd(range(90, (i) => 100 * Math.pow(1.006, i)));
  assert.ok(up.hist > 0);
});

test("bollinger periode 20 dan kasus lebar nol", () => {
  const flat = A.bollinger(Array(30).fill(5), 20, 2);
  assert.equal(flat.mid, 5);
  assert.equal(flat.upper, 5);
  assert.equal(flat.lower, 5);
  assert.equal(flat.bandwidth, 0);
  assert.equal(flat.percentB, 0.5);
  const wave = A.bollinger(range(40, (i) => 10 + Math.sin(i / 2) * 2), 20, 2);
  assert.ok(wave.upper > wave.mid && wave.mid > wave.lower);
  assert.equal(A.bollinger([1, 2, 3], 20).mid, null);
});

test("atr menghitung true range", () => {
  const n = 30;
  const closes = Array(n).fill(100);
  const highs = Array(n).fill(101);
  const lows = Array(n).fill(99);
  assert.equal(A.atr(highs, lows, closes, 14), 2);
  const trend = range(n, (i) => 10 + i);
  assert.equal(A.atr(trend, trend, trend, 14), 1);
  assert.equal(A.atr([1], [1], [1], 14), null);
});

test("volatilitas tahunan dan return periode", () => {
  assert.equal(A.annualizedVolatility(Array(30).fill(10), 20), 0);
  assert.ok(A.annualizedVolatility(range(30, (i) => (i % 2 ? 110 : 100)), 20) > 0);
  const closes = range(20, (i) => 100 + i);
  closeTo(A.periodReturnPct(closes, 5), (119 / 114 - 1) * 100, 1e-9);
  assert.equal(A.periodReturnPct(closes, 50), null);
});

test("max drawdown", () => {
  const dd = A.maxDrawdown([100, 120, 90, 150]);
  closeTo(dd.pct, 25);
  assert.equal(dd.peakIndex, 1);
  assert.equal(dd.troughIndex, 2);
  closeTo(A.maxDrawdown([1, 2, 3]).pct, 0);
});

test("regresi linier dan R²", () => {
  const r = A.linearRegression([1, 2, 3, 4]);
  closeTo(r.slope, 1);
  closeTo(r.intercept, 1);
  closeTo(r.r2, 1);
  const flat = A.linearRegression([2, 2, 2, 2]);
  assert.equal(flat.slope, 0);
  assert.equal(flat.r2, 0);
});

test("deteksi rezim: flat = range/vol rendah, tren eksponensial = naik", () => {
  const flat = A.regime(Array(160).fill(100));
  assert.equal(flat.trend, "range");
  assert.equal(flat.volState, "rendah");
  const up = A.regime(range(160, (i) => 100 * Math.pow(1.004, i)));
  assert.equal(up.trend, "naik");
  assert.ok(up.r2 > 0.9);
  assert.match(up.trendLabel, /naik/i);
});

test("swing level mencari pivot high/low terdekat", () => {
  const n = 80;
  const closes = Array(n).fill(100);
  const highs = Array(n).fill(101);
  const lows = Array(n).fill(99);
  highs[20] = 125; highs[19] = 104; highs[21] = 104;
  lows[40] = 75; lows[39] = 97; lows[41] = 97;
  const levels = A.swingLevels(closeToDates(n), highs, lows, closes, 80, 3);
  assert.equal(levels.resistance, 125);
  assert.equal(levels.support, 75);
  assert.equal(levels.resistanceTouches, 1);
  assert.equal(levels.supportTouches, 1);
  const none = A.swingLevels(["2026-01-01"], [1], [1], [1], 90, 3);
  assert.equal(none.support, null);
});

function closeToDates(n) { return isoDates(n); }

test("signalScore seri datar netral dan jumlah bobot 100", () => {
  const flat = A.signalScore(Array(80).fill(100));
  assert.equal(flat.score, 0);
  assert.equal(flat.label, "NETRAL");
  const sumWeights = flat.components.reduce((s, c) => s + c.max, 0);
  assert.equal(sumWeights, 100);
  const up = A.signalScore(range(90, (i) => 100 * Math.pow(1.008, i)));
  assert.ok(up.score > 50, `skor tren naik ${up.score}`);
  assert.equal(up.label, "BELI");
  assert.equal(up.strength, "kuat");
  assert.ok(up.reasons.length >= 4);
  const down = A.signalScore(range(90, (i) => 100 * Math.pow(0.992, i)));
  assert.ok(down.score < -50);
  assert.equal(down.label, "JUAL");
  const total = up.components.reduce((s, c) => s + c.contribution, 0);
  assert.equal(up.score, Math.max(-100, Math.min(100, total)));
});

test("signalScore data pendek tidak melempar error", () => {
  const s = A.signalScore([100, 101, 99]);
  assert.ok(Number.isFinite(s.score));
  assert.equal(s.ma20, null);
});

test("backtest MA cross: data kurang, datar, dan tren naik", () => {
  assert.equal(A.backtestMaCross(range(30, (i) => i + 1)).ok, false);
  const flat = A.backtestMaCross(Array(120).fill(100));
  assert.equal(flat.ok, true);
  assert.equal(flat.tradeCount, 0);
  closeTo(flat.totalReturnPct, 0);
  const up = A.backtestMaCross(range(160, (i) => 100 * Math.pow(1.006, i)));
  assert.equal(up.ok, true);
  assert.equal(up.tradeCount, 1);
  assert.ok(up.totalReturnPct > 0);
  assert.ok(up.buyHoldReturnPct > up.totalReturnPct);
  assert.ok(up.exposurePct > 50);
  assert.equal(up.equity.length, 160);
  const down = A.backtestMaCross(range(160, (i) => 100 * Math.pow(0.994, i)));
  assert.equal(down.tradeCount, 0);
  closeTo(down.totalReturnPct, 0);
  assert.ok(down.buyHoldReturnPct < 0);
});

test("backtest MA cross: biaya menurunkan hasil dan ada beberapa trade", () => {
  const wave = range(260, (i) => {
    if (i < 80) return 100 + i * 1.2;
    if (i < 170) return 196 - (i - 80) * 1.1;
    return 97 + (i - 170) * 1.0;
  });
  const free = A.backtestMaCross(wave, { feePct: 0 });
  const paid = A.backtestMaCross(wave, { feePct: 0.5 });
  assert.ok(free.tradeCount >= 2);
  assert.equal(paid.tradeCount, free.tradeCount);
  assert.ok(paid.totalReturnPct < free.totalReturnPct);
  assert.ok(paid.trades.every((t) => typeof t.returnPct === "number"));
  assert.ok(paid.maxDrawdownPct >= 0);
});

test("korelasi Pearson dan matriks", () => {
  closeTo(A.correlation([1, 2, 3, 4], [2, 4, 6, 8]), 1, 1e-12);
  closeTo(A.correlation([1, 2, 3, 4], [8, 6, 4, 2]), -1, 1e-12);
  assert.equal(A.correlation([1, 1, 1], [1, 2, 3]), null);
  assert.equal(A.correlation([1, 2], [1, 2]), null);
  const dates = isoDates(30);
  const a = range(30, (i) => 100 + i * 2 + (i % 3));
  const b = range(30, (i) => 50 + i * 0.5 + (i % 5));
  const m = A.corrMatrix([
    { id: "A", dates, closes: a },
    { id: "B", dates, closes: b },
  ], 20);
  assert.equal(m.ok, true);
  assert.equal(m.ids.length, 2);
  closeTo(m.matrix[0][0], 1);
  closeTo(m.matrix[0][1], m.matrix[1][0]);
  assert.ok(m.commonDates >= 20);
  const out = A.corrMatrix([
    { id: "A", dates: isoDates(5), closes: [1, 2, 3, 4, 5] },
    { id: "B", dates: isoDates(10), closes: range(10, (i) => i + 1) },
  ]);
  assert.equal(out.ok, false);
});

test("parseCsv: format standar, urut, dan kolom opsional", () => {
  const lines = ["Date,Open,High,Low,Close,Volume"];
  for (let i = 0; i < 60; i++) {
    const d = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    lines.push(`${d},${100 + i},${102 + i},${99 + i},${101 + i},${1000 + i}`);
  }
  const r = A.parseCsv(lines.join("\n"));
  assert.equal(r.ok, true);
  assert.equal(r.close.length, 60);
  assert.equal(r.dates[0], "2026-01-01");
  assert.equal(r.close[0], 101);
  assert.equal(r.volume[0], 1000);
  assert.equal(r.hasVolume, true);

  const minimal = ["tanggal;close"];
  for (let i = 0; i < 60; i++) {
    const d = new Date(Date.UTC(2026, 0, 1 + i));
    const dd = String(d.getUTCDate()).padStart(2, "0");
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    minimal.push(`${dd}/${mm}/${d.getUTCFullYear()};${(1.5 + i / 100).toFixed(2).replace(".", ",")}`);
  }
  const m = A.parseCsv(minimal.join("\n"));
  assert.equal(m.ok, true);
  assert.equal(m.dates[0], "2026-01-01");
  closeTo(m.close[0], 1.5);
  assert.equal(m.hasVolume, false);
  assert.equal(m.open[0], 1.5);
});

test("parseCsv: urutan terbalik diurutkan, duplikat terakhir menang", () => {
  const lines = ["Date,Close"];
  for (let i = 59; i >= 0; i--) {
    const d = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    lines.push(`${d},${100 + i}`);
  }
  lines.push("2026-01-01,999");
  const r = A.parseCsv(lines.join("\n"));
  assert.equal(r.ok, true);
  assert.equal(r.dates[0], "2026-01-01");
  assert.equal(r.close[0], 999);
  assert.equal(r.dates.length, 60);
  assert.equal(r.dates[59], "2026-03-01");
});

test("parseCsv: error yang jelas untuk data tidak valid", () => {
  const bad = A.parseCsv("foo,bar\n1,2\n3,4");
  assert.equal(bad.ok, false);
  assert.match(bad.error, /tanggal|close|tutup/i);
  const short = ["Date,Close"];
  for (let i = 0; i < 5; i++) short.push(`2026-01-0${i + 1},100`);
  assert.match(A.parseCsv(short.join("\n")).error, /Minimal 60/);
  const lines = ["Date,Close"];
  for (let i = 0; i < 60; i++) lines.push(`2026-01-${String((i % 28) + 1).padStart(2, "0")},${i === 30 ? "abc" : 100 + i}`);
  const badRow = A.parseCsv(lines.join("\n"));
  assert.equal(badRow.ok, false);
  assert.match(badRow.error, /baris 32/i);
  const neg = ["Date,Close"];
  for (let i = 0; i < 60; i++) neg.push(`2026-01-${String((i % 28) + 1).padStart(2, "0")},${i === 10 ? -5 : 100 + i}`);
  assert.equal(A.parseCsv(neg.join("\n")).ok, false);
});

test("quotePerAccount untuk IDR/USD/JPY", () => {
  const rates = { USDIDR: 18448, USDJPY: 162.57 };
  closeTo(A.quotePerAccount("IDR", "IDR", rates), 1);
  closeTo(A.quotePerAccount("IDR", "USD", rates), 1 / 18448, 1e-12);
  closeTo(A.quotePerAccount("USD", "IDR", rates), 18448, 1e-9);
  closeTo(A.quotePerAccount("IDR", "JPY", rates), 162.57 / 18448, 1e-12);
  closeTo(A.quotePerAccount("USD", "JPY", rates), 162.57, 1e-9);
  assert.equal(A.quotePerAccount("IDR", "EUR", rates), null);
});

test("riskCalc saham IDX: lembar dibulatkan ke bawah", () => {
  const r = A.riskCalc({
    modal: 10000000, riskPct: 1, entry: 6000, sl: 5700, tp: 6600,
    type: "saham", account: "IDR", quote: "IDR", rates: { USDIDR: 18448 },
  });
  assert.equal(r.error, undefined);
  closeTo(r.riskAmount, 100000);
  assert.equal(r.shares, 333);
  assert.equal(r.lotIdx, 3);
  closeTo(r.rr, 2);
  closeTo(r.actualRisk, 99900);
  closeTo(r.potentialProfit, 199800);
  closeTo(r.breakevenWinRate, 100 / 3);
  assert.ok(r.warnings.length >= 1);
});

test("riskCalc forex: konversi kutipan USD ke akun IDR", () => {
  const r = A.riskCalc({
    modal: 10000000, riskPct: 1, entry: 1.0677, sl: 1.0600, tp: 1.0828,
    type: "forex", account: "IDR", quote: "USD", pipSize: 0.0001,
    rates: { USDIDR: 18448, USDJPY: 162.57 },
  });
  assert.equal(r.error, undefined);
  closeTo(r.units, (100000 / 18448) / 0.0077, 1e-6);
  closeTo(r.lots, r.units / 100000, 1e-9);
  closeTo(r.pipValueAccount, 0.0001 * r.units * 18448, 1e-6);
  closeTo(r.actualRisk, 100000, 1e-4);
  assert.ok(r.rr > 1.9 && r.rr < 2.0);
  assert.ok(!r.warnings.some((w) => /R:R/i.test(w)));
});

test("riskCalc forex kutipan JPY dan error validasi", () => {
  const r = A.riskCalc({
    modal: 10000000, riskPct: 1, entry: 162.57, sl: 160.0, tp: 170,
    type: "forex", account: "IDR", quote: "JPY", pipSize: 0.01,
    rates: { USDIDR: 18448, USDJPY: 162.57 },
  });
  assert.equal(r.error, undefined);
  const qpa = 162.57 / 18448;
  closeTo(r.units, (100000 * qpa) / 2.57, 1e-6);
  closeTo(r.pipValueAccount, (0.01 * r.units) / qpa, 1e-4);
  assert.match(A.riskCalc({ modal: 0, riskPct: 1, entry: 10, sl: 9, type: "saham", account: "IDR", quote: "IDR" }).error, /Modal/i);
  assert.match(A.riskCalc({ modal: 1000, riskPct: 0, entry: 10, sl: 9, type: "saham", account: "IDR", quote: "IDR" }).error, /Risiko/i);
  assert.match(A.riskCalc({ modal: 1000, riskPct: 1, entry: 10, sl: 10, type: "saham", account: "IDR", quote: "IDR" }).error, /stop loss/i);
  assert.match(A.riskCalc({ modal: 1000, riskPct: 1, entry: 10, sl: 9, type: "forex", account: "IDR", quote: "EUR", rates: { USDIDR: 18448 } }).error, /kurs/i);
});

test("riskCalc saham: risiko aktual dan peringatan lot minimum", () => {
  const r = A.riskCalc({
    modal: 1000000, riskPct: 1, entry: 5000, sl: 4900, tp: 5200,
    type: "saham", account: "IDR", quote: "IDR",
  });
  assert.equal(r.shares, 100);
  assert.equal(r.lotIdx, 1);
  const small = A.riskCalc({
    modal: 100000, riskPct: 1, entry: 5000, sl: 4900, tp: 5200,
    type: "saham", account: "IDR", quote: "IDR",
  });
  assert.equal(small.shares, 10);
  assert.ok(small.warnings.some((w) => /lot/i.test(w)));
  const badRR = A.riskCalc({
    modal: 1000000, riskPct: 1, entry: 5000, sl: 4900, tp: 4950,
    type: "saham", account: "IDR", quote: "IDR",
  });
  assert.ok(badRR.warnings.some((w) => /R:R|reward/i.test(w)));
});
