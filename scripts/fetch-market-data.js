#!/usr/bin/env node
"use strict";
/* Ambil snapshot data pasar untuk situs statis:
   - Valas: kurs referensi harian ECB via Frankfurter API (v2)
   - Saham/indeks IDX: riwayat harian Yahoo Finance chart API (snapshot, bukan live)
   Jalankan: node scripts/fetch-market-data.js
   Hasil: data/market-data.js dan data/contoh-impor.csv */

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const OUT_FILE = path.join(ROOT, "data", "market-data.js");
const SAMPLE_CSV = path.join(ROOT, "data", "contoh-impor.csv");
const YEARS_BACK = 2;

const FX_PAIRS = ["EURUSD", "GBPUSD", "USDJPY", "USDIDR", "AUDUSD"];
const STOCKS = [
  { id: "BBCA", yahoo: "BBCA.JK", name: "Bank Central Asia", type: "saham", digits: 0 },
  { id: "BBRI", yahoo: "BBRI.JK", name: "Bank Rakyat Indonesia", type: "saham", digits: 0 },
  { id: "TLKM", yahoo: "TLKM.JK", name: "Telkom Indonesia", type: "saham", digits: 0 },
  { id: "ASII", yahoo: "ASII.JK", name: "Astra International", type: "saham", digits: 0 },
  { id: "IHSG", yahoo: "^JKSE", name: "Indeks Harga Saham Gabungan", type: "indeks", digits: 2 },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchJson(url, tries = 3) {
  let lastErr;
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; TrendaraData/1.0)" },
        signal: AbortSignal.timeout(25000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} untuk ${url}`);
      return await res.json();
    } catch (err) {
      lastErr = err;
      if (attempt < tries) await sleep(800 * attempt);
    }
  }
  throw lastErr;
}

const round = (v, digits) => {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
};

async function fetchFx() {
  const from = new Date(Date.now() - YEARS_BACK * 365 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const quotes = ["USD", "GBP", "AUD", "JPY", "IDR"];
  const url = `https://api.frankfurter.dev/v2/rates?base=EUR&quotes=${quotes.join(",")}&providers=ECB&from=${from}`;
  const rows = await fetchJson(url);
  if (!Array.isArray(rows)) throw new Error("Format respons Frankfurter tidak dikenal.");
  const byDate = new Map();
  for (const r of rows) {
    if (!byDate.has(r.date)) byDate.set(r.date, { EUR: 1 });
    byDate.get(r.date)[r.quote] = r.rate;
  }
  const dates = [];
  for (const [date, rates] of byDate) {
    if (quotes.every((q) => rates[q] > 0)) dates.push(date);
  }
  dates.sort();
  const pairs = { EURUSD: [], GBPUSD: [], USDJPY: [], USDIDR: [], AUDUSD: [] };
  for (const date of dates) {
    const r = byDate.get(date);
    pairs.EURUSD.push(round(r.USD, 6));
    pairs.GBPUSD.push(round(r.USD / r.GBP, 6));
    pairs.USDJPY.push(round(r.JPY / r.USD, 6));
    pairs.USDIDR.push(round(r.IDR / r.USD, 6));
    pairs.AUDUSD.push(round(r.USD / r.AUD, 6));
  }
  if (dates.length < 260) throw new Error(`Data ECB terlalu pendek: ${dates.length} hari.`);
  return { source: "ECB via Frankfurter API", endpoint: "https://api.frankfurter.dev/v2/rates", dates, pairs };
}

async function fetchStock(def) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(def.yahoo)}?range=${YEARS_BACK}y&interval=1d`;
  const json = await fetchJson(url);
  const result = json?.chart?.result?.[0];
  if (!result || !Array.isArray(result.timestamp)) throw new Error(`Data Yahoo kosong untuk ${def.yahoo}`);
  const q = result.indicators?.quote?.[0] || {};
  const rows = [];
  for (let i = 0; i < result.timestamp.length; i++) {
    const close = q.close?.[i], open = q.open?.[i], high = q.high?.[i], low = q.low?.[i];
    if (![close, open, high, low].every((v) => Number.isFinite(v) && v > 0)) continue;
    const date = new Date(result.timestamp[i] * 1000).toISOString().slice(0, 10);
    rows.push({
      date, open: round(open, def.digits), high: round(high, def.digits),
      low: round(low, def.digits), close: round(close, def.digits),
      volume: Math.max(0, Math.round(q.volume?.[i] || 0)),
    });
  }
  // buang duplikat tanggal, urut naik
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const clean = [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  if (clean.length < 200) throw new Error(`Data ${def.id} terlalu pendek: ${clean.length} baris.`);
  return {
    id: def.id, sym: def.id, name: def.name, type: def.type, quote: "IDR", digits: def.digits,
    exchange: "IDX", source: "Yahoo Finance (snapshot)",
    snapshotDate: clean[clean.length - 1].date,
    dates: clean.map((r) => r.date),
    open: clean.map((r) => r.open), high: clean.map((r) => r.high),
    low: clean.map((r) => r.low), close: clean.map((r) => r.close),
    volume: clean.map((r) => r.volume),
  };
}

async function main() {
  console.log("Mengambil data valas ECB…");
  const fx = await fetchFx();
  console.log(`  ${fx.dates.length} sesi, terakhir ${fx.dates[fx.dates.length - 1]}`);

  const stocks = {};
  for (const def of STOCKS) {
    process.stdout.write(`Mengambil ${def.id}… `);
    const data = await fetchStock(def);
    stocks[def.id] = data;
    console.log(`${data.dates.length} sesi, terakhir ${data.snapshotDate}, close ${data.close[data.close.length - 1]}`);
    await sleep(150);
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    fxSource: fx.source,
    fx: { dates: fx.dates, pairs: fx.pairs },
    stocks,
  };
  const banner = `/* Dibangkitkan oleh scripts/fetch-market-data.js pada ${payload.generatedAt}.\n` +
    `   Valas: kurs referensi harian ECB via Frankfurter (bukan tick real-time).\n` +
    `   Saham/indeks: snapshot riwayat harian Yahoo Finance, bukan harga live. */\n`;
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, `${banner}window.TRENDARA_MARKET = ${JSON.stringify(payload)};\n`);

  const bc = stocks.BBCA;
  const csvLines = ["Date,Open,High,Low,Close,Volume"];
  for (let i = 0; i < bc.dates.length; i++) {
    csvLines.push([bc.dates[i], bc.open[i], bc.high[i], bc.low[i], bc.close[i], bc.volume[i]].join(","));
  }
  fs.writeFileSync(SAMPLE_CSV, csvLines.join("\n") + "\n");
  console.log(`Ditulis: ${path.relative(ROOT, OUT_FILE)} (${(fs.statSync(OUT_FILE).size / 1024).toFixed(1)} KB)`);
  console.log(`Ditulis: ${path.relative(ROOT, SAMPLE_CSV)}`);
}

main().catch((err) => {
  console.error("GAGAL:", err.message);
  process.exit(1);
});
