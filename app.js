"use strict";
/* TRENDARA — dashboard analisis teknikal forex & saham.
   Forex: kurs referensi harian ECB via Frankfurter API (nyata, bukan tick).
   Saham: data DEMO hasil generate, dilabeli jelas, bukan harga pasar. */

const FRANKFURTER = "https://api.frankfurter.dev/v1";

const INSTRUMENTS = [
  { id: "EURUSD", sym: "EUR/USD", type: "forex", base: "EUR", quote: "USD", digits: 4, real: true },
  { id: "GBPUSD", sym: "GBP/USD", type: "forex", base: "GBP", quote: "USD", digits: 4, real: true },
  { id: "USDJPY", sym: "USD/JPY", type: "forex", base: "USD", quote: "JPY", digits: 2, real: true },
  { id: "USDIDR", sym: "USD/IDR", type: "forex", base: "USD", quote: "IDR", digits: 0, real: true },
  { id: "AUDUSD", sym: "AUD/USD", type: "forex", base: "AUD", quote: "USD", digits: 4, real: true },
  { id: "BBCA", sym: "BBCA", type: "saham", digits: 0, real: false, seed: 42, start: 9100 },
  { id: "TLKM", sym: "TLKM", type: "saham", digits: 0, real: false, seed: 7, start: 3200 },
  { id: "IHSG", sym: "IHSG", type: "saham", digits: 0, real: false, seed: 99, start: 7300 },
];

/* ---------- indikator (fungsi murni, bisa diuji di Node) ---------- */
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
function rsi(values, period = 14) {
  if (values.length <= period) return null;
  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1];
    if (d > 0) gain += d; else loss -= d;
  }
  gain /= period; loss /= period;
  for (let i = period + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
  }
  if (loss === 0) return 100;
  return 100 - 100 / (1 + gain / loss);
}
function macd(values) {
  const fast = ema(values, 12), slow = ema(values, 26);
  const line = values.map((_, i) =>
    fast[i] !== null && slow[i] !== null ? fast[i] - slow[i] : null);
  const lineVals = line.filter((v) => v !== null);
  const sig = ema(lineVals, 9);
  const lastLine = lineVals[lineVals.length - 1];
  const lastSig = sig[sig.length - 1];
  return { line: lastLine, signal: lastSig, hist: lastLine - lastSig };
}
function supportResistance(values, lookback = 20) {
  const slice = values.slice(-lookback);
  return { support: Math.min(...slice), resistance: Math.max(...slice) };
}
function signalScore(closes) {
  const n = closes.length, price = closes[n - 1];
  const ma20 = sma(closes, 20)[n - 1], ma50 = sma(closes, 50)[n - 1];
  const r = rsi(closes), m = macd(closes);
  const mom5 = n > 5 ? (price / closes[n - 6] - 1) * 100 : 0;
  let score = 0; const reasons = [];
  if (ma20 !== null) {
    if (price > ma20) { score += 20; reasons.push("Harga di atas MA20 — tren jangka pendek naik."); }
    else { score -= 20; reasons.push("Harga di bawah MA20 — tren jangka pendek turun."); }
  }
  if (ma20 !== null && ma50 !== null) {
    if (ma20 > ma50) { score += 20; reasons.push("MA20 di atas MA50 — tren menengah naik."); }
    else { score -= 20; reasons.push("MA20 di bawah MA50 — tren menengah turun."); }
  }
  if (r !== null) {
    if (r > 70) { score -= 15; reasons.push(`RSI ${r.toFixed(1)} overbought — rawan koreksi.`); }
    else if (r < 30) { score += 15; reasons.push(`RSI ${r.toFixed(1)} oversold — peluang pantulan.`); }
    else if (r >= 50) { score += 10; reasons.push(`RSI ${r.toFixed(1)} — momentum cenderung naik.`); }
    else { score -= 10; reasons.push(`RSI ${r.toFixed(1)} — momentum cenderung turun.`); }
  }
  if (m.hist > 0) { score += 20; reasons.push("Histogram MACD positif — momentum naik."); }
  else { score -= 20; reasons.push("Histogram MACD negatif — momentum turun."); }
  if (mom5 > 0.3) { score += 10; reasons.push(`Momentum 5 hari +${mom5.toFixed(2)}%.`); }
  else if (mom5 < -0.3) { score -= 10; reasons.push(`Momentum 5 hari ${mom5.toFixed(2)}%.`); }
  else reasons.push(`Momentum 5 hari datar (${mom5.toFixed(2)}%).`);
  score = Math.max(-100, Math.min(100, score));
  const label = score >= 25 ? "BELI" : score <= -25 ? "JUAL" : "NETRAL";
  return { score, label, reasons, ma20, ma50, rsi: r, macd: m };
}
/* Kalkulator risiko. Penyederhanaan: pergerakan harga dalam mata uang modal. */
function riskCalc({ modal, riskPct, entry, sl, tp, type }) {
  const riskAmount = modal * riskPct / 100;
  const distance = Math.abs(entry - sl);
  if (!(distance > 0)) return { error: "Entry dan stop loss tidak boleh sama." };
  const units = riskAmount / distance;
  const out = { riskAmount, distance, units };
  if (type === "forex") out.lot = units / 100000;
  else { out.shares = Math.floor(units); out.lot = Math.floor(units / 100); }
  if (tp > 0) {
    out.rr = Math.abs(tp - entry) / distance;
    out.potential = riskAmount * out.rr;
  }
  return out;
}
/* Data DEMO deterministik (seeded) — bukan harga pasar. */
function demoSeries(seed, start, points = 140) {
  let s = seed >>> 0;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const dates = [], closes = [];
  let price = start;
  const day = new Date(); day.setDate(day.getDate() - points);
  for (let i = 0; i < points; i++) {
    day.setDate(day.getDate() + 1);
    if (day.getDay() === 0 || day.getDay() === 6) continue;
    price *= 1 + (rnd() - 0.485) * 0.018;
    dates.push(day.toISOString().slice(0, 10));
    closes.push(Math.round(price));
  }
  return { dates, closes };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { sma, ema, rsi, macd, supportResistance, signalScore, riskCalc, demoSeries };
}

/* ---------- UI ---------- */
if (typeof document !== "undefined") {
  const $ = (id) => document.getElementById(id);
  const fmt = (v, d) => v === null || v === undefined || !isFinite(v) ? "—"
    : v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d });
  const rp = (v) => "Rp" + Math.round(v).toLocaleString("id-ID");

  let current = INSTRUMENTS[0];
  let currentData = null;   // {dates, closes}
  const latestCache = {};   // id -> {price, changePct}

  function renderWatchlist() {
    $("watchlist").innerHTML = INSTRUMENTS.map((inst) => {
      const c = latestCache[inst.id];
      const chg = c && c.changePct !== null
        ? `<span class="chg ${c.changePct > 0 ? "up" : c.changePct < 0 ? "down" : "flat"}">` +
          `${c.changePct >= 0 ? "+" : ""}${c.changePct.toFixed(2)}%</span>` : "";
      return `<button class="watch-item ${inst.id === current.id ? "active" : ""}" data-id="${inst.id}">
        <span class="sym">${inst.sym}<span class="tag ${inst.real ? "tag-real" : "tag-demo"}">${inst.real ? "NYATA" : "DEMO"}</span></span>
        <span class="px">${c ? fmt(c.price, inst.digits) : "…"}</span>${chg}</button>`;
    }).join("");
    document.querySelectorAll(".watch-item").forEach((el) =>
      el.addEventListener("click", () => selectInstrument(el.dataset.id)));
  }

  async function fetchJSON(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  }
  function dateStr(d) { return d.toISOString().slice(0, 10); }

  async function loadForexSeries(inst) {
    const end = new Date(), start = new Date();
    start.setDate(start.getDate() - 200);
    const url = `${FRANKFURTER}/${dateStr(start)}..${dateStr(end)}?base=${inst.base}&symbols=${inst.quote}`;
    const data = await fetchJSON(url);
    const dates = Object.keys(data.rates).sort();
    const closes = dates.map((d) => data.rates[d][inst.quote]);
    return { dates, closes, sourceDate: dates[dates.length - 1] };
  }
  async function loadWatchlistPrices() {
    // Satu panggilan: kurs USD ke semua mata uang, lalu turunkan cross-nya.
    const end = new Date(), start = new Date();
    start.setDate(start.getDate() - 10);
    const data = await fetchJSON(
      `${FRANKFURTER}/${dateStr(start)}..${dateStr(end)}?base=USD&symbols=EUR,GBP,JPY,IDR,AUD`);
    const dates = Object.keys(data.rates).sort();
    const last = data.rates[dates[dates.length - 1]];
    const prev = data.rates[dates[dates.length - 2]] || last;
    const priceOf = (inst, r) => inst.base === "USD" ? r[inst.quote] : 1 / r[inst.base];
    for (const inst of INSTRUMENTS.filter((i) => i.real)) {
      const p = priceOf(inst, last), q = priceOf(inst, prev);
      latestCache[inst.id] = { price: p, changePct: (p / q - 1) * 100 };
    }
    for (const inst of INSTRUMENTS.filter((i) => !i.real)) {
      const { closes } = demoSeries(inst.seed, inst.start);
      const p = closes[closes.length - 1], q = closes[closes.length - 2];
      latestCache[inst.id] = { price: p, changePct: (p / q - 1) * 100 };
    }
    return dates[dates.length - 1];
  }

  function drawChart(inst, data) {
    const canvas = $("chart"), ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.clientWidth, H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.scale(dpr, dpr); ctx.clearRect(0, 0, W, H);
    const closes = data.closes, n = closes.length;
    const ma20 = sma(closes, 20), ma50 = sma(closes, 50);
    const sr = supportResistance(closes);
    const all = [...closes, sr.support, sr.resistance];
    let min = Math.min(...all), max = Math.max(...all);
    const pad = (max - min) * 0.08 || 1; min -= pad; max += pad;
    const L = 6, R = W - 64, T = 10, B = H - 22;
    const x = (i) => L + (R - L) * i / (n - 1);
    const y = (v) => T + (B - T) * (1 - (v - min) / (max - min));
    ctx.font = "11px system-ui"; ctx.fillStyle = "#93a0b8";
    for (let g = 0; g <= 4; g++) {
      const v = min + (max - min) * g / 4, yy = y(v);
      ctx.strokeStyle = "rgba(147,160,184,.14)";
      ctx.beginPath(); ctx.moveTo(L, yy); ctx.lineTo(R, yy); ctx.stroke();
      ctx.fillText(fmt(v, inst.digits), R + 6, yy + 4);
    }
    ctx.fillText(data.dates[0], L, H - 6);
    const lastDate = data.dates[n - 1];
    ctx.fillText(lastDate, R - ctx.measureText(lastDate).width, H - 6);
    const line = (series, color, width, dash) => {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []);
      ctx.beginPath(); let started = false;
      series.forEach((v, i) => {
        if (v === null) return;
        if (!started) { ctx.moveTo(x(i), y(v)); started = true; }
        else ctx.lineTo(x(i), y(v));
      });
      ctx.stroke(); ctx.setLineDash([]);
    };
    line(new Array(n).fill(sr.support), "rgba(147,160,184,.7)", 1, [5, 5]);
    line(new Array(n).fill(sr.resistance), "rgba(147,160,184,.7)", 1, [5, 5]);
    line(ma50, "#f59e0b", 1.6);
    line(ma20, "#38bdf8", 1.6);
    line(closes, "#e8ecf4", 2);
    ctx.fillStyle = "#2dd4bf";
    ctx.beginPath(); ctx.arc(x(n - 1), y(closes[n - 1]), 3.5, 0, Math.PI * 2); ctx.fill();
  }

  function renderAnalysis(inst, data) {
    const closes = data.closes, n = closes.length;
    const price = closes[n - 1], prev = closes[n - 2];
    const chg = (price / prev - 1) * 100;
    const sig = signalScore(closes), sr = supportResistance(closes);
    $("inst-name").textContent = inst.sym + (inst.real ? "" : " (DEMO)");
    $("inst-meta").textContent = inst.real
      ? `Kurs referensi harian ECB · data terakhir ${data.sourceDate} · ${n} hari`
      : `Data DEMO hasil generate — bukan harga pasar · ${n} hari contoh`;
    $("inst-price").textContent = fmt(price, inst.digits);
    const chEl = $("inst-change");
    chEl.textContent = `${chg >= 0 ? "+" : ""}${chg.toFixed(2)}% vs hari sebelumnya`;
    chEl.className = "change " + (chg > 0 ? "up" : chg < 0 ? "down" : "flat");
    drawChart(inst, data);
    const lbl = $("signal-label");
    lbl.textContent = sig.label;
    lbl.className = "signal-label " + sig.label.toLowerCase();
    $("signal-score").textContent = `skor ${sig.score > 0 ? "+" : ""}${sig.score} dari 100`;
    const pct = (sig.score + 100) / 2;
    const fill = $("meter-fill");
    if (sig.score >= 0) { fill.style.left = "50%"; fill.style.width = (pct - 50) + "%"; }
    else { fill.style.left = pct + "%"; fill.style.width = (50 - pct) + "%"; }
    $("signal-reasons").innerHTML = sig.reasons.map((r) => `<li>${r}</li>`).join("");
    $("ind-rsi").textContent = sig.rsi === null ? "—" : sig.rsi.toFixed(1);
    $("ind-macd").textContent = fmt(sig.macd.hist, inst.digits + 2);
    $("ind-ma20").textContent = fmt(sig.ma20, inst.digits);
    $("ind-ma50").textContent = fmt(sig.ma50, inst.digits);
    $("ind-support").textContent = fmt(sr.support, inst.digits);
    $("ind-resistance").textContent = fmt(sr.resistance, inst.digits);
    if (!$("rk-entry").value) $("rk-entry").value = price;
    $("rk-type").value = inst.type;
  }

  async function selectInstrument(id) {
    current = INSTRUMENTS.find((i) => i.id === id) || INSTRUMENTS[0];
    renderWatchlist();
    $("data-status").className = "status";
    $("data-status").textContent = "Memuat " + current.sym + "…";
    try {
      currentData = current.real
        ? await loadForexSeries(current)
        : demoSeries(current.seed, current.start);
      renderAnalysis(current, currentData);
      $("data-status").textContent = current.real
        ? "Data forex nyata (harian ECB) berhasil dimuat."
        : "Menampilkan data DEMO untuk " + current.sym + ".";
      $("retry-btn").hidden = true;
    } catch (err) {
      currentData = null;
      $("data-status").className = "status error";
      $("data-status").textContent =
        "Gagal memuat data " + current.sym + " (" + err.message + "). " +
        "Tidak ada angka pengganti yang ditampilkan. Periksa koneksi lalu coba lagi.";
      $("retry-btn").hidden = false;
    }
  }

  async function init() {
    renderWatchlist();
    try {
      const d = await loadWatchlistPrices();
      renderWatchlist();
      $("data-status").textContent = "Kurs forex terakhir: " + d + " (referensi harian ECB).";
    } catch (err) {
      $("data-status").className = "status error";
      $("data-status").textContent = "Gagal memuat watchlist forex (" + err.message + ").";
      $("retry-btn").hidden = false;
    }
    await selectInstrument(current.id);
  }
  $("retry-btn").addEventListener("click", init);
  window.addEventListener("resize", () => {
    if (currentData) drawChart(current, currentData);
  });

  /* kalkulator risiko */
  $("risk-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const type = $("rk-type").value;
    const r = riskCalc({
      modal: +$("rk-modal").value, riskPct: +$("rk-risk").value,
      entry: +$("rk-entry").value, sl: +$("rk-sl").value,
      tp: +$("rk-tp").value, type,
    });
    if (r.error) { $("risk-result").textContent = r.error; return; }
    let html = `Risiko maksimum: <b>${rp(r.riskAmount)}</b> · jarak stop loss: <b>${r.distance.toLocaleString("id-ID", { maximumFractionDigits: 6 })}</b><br>`;
    if (type === "forex") {
      html += `Ukuran posisi: <b>${r.lot.toFixed(3)} lot</b> (${Math.round(r.units).toLocaleString("id-ID")} unit)`;
    } else {
      html += `Ukuran posisi: <b>${r.lot.toLocaleString("id-ID")} lot</b> (${r.shares.toLocaleString("id-ID")} lembar)`;
    }
    if (r.rr) html += `<br>Risk:reward <b>1 : ${r.rr.toFixed(2)}</b> · potensi untung bila TP kena: <b>${rp(r.potential)}</b>`;
    $("risk-result").innerHTML = html;
  });

  /* panel AI: konfigurasi endpoint milik user, tersimpan lokal saja */
  const AI_KEY = "trendara-ai-config";
  const AI_PRESETS = {
    openrouter: { url: "https://openrouter.ai/api/v1", model: "nvidia/nemotron-3.5-lightning:free" },
    groq: { url: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
    gemini: { url: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-2.5-flash" },
  };
  document.querySelectorAll("[data-ai-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = AI_PRESETS[btn.dataset.aiPreset];
      if (!p) return;
      $("ai-url").value = p.url; $("ai-model").value = p.model;
      $("ai-status").textContent = "Preset " + btn.dataset.aiPreset +
        " terisi. Tempel API key milikmu, tekan Simpan lokal, lalu Minta ringkasan AI.";
      $("ai-key").focus();
    });
  });
  function loadAIConfig() {
    try {
      const c = JSON.parse(localStorage.getItem(AI_KEY) || "{}");
      $("ai-url").value = c.url || ""; $("ai-model").value = c.model || "";
      $("ai-key").value = c.key || "";
      if (c.url) $("ai-status").textContent = "Konfigurasi AI tersimpan lokal di browser ini.";
    } catch (_) { /* abaikan */ }
  }
  $("ai-form").addEventListener("submit", (e) => {
    e.preventDefault();
    localStorage.setItem(AI_KEY, JSON.stringify({
      url: $("ai-url").value.trim(), model: $("ai-model").value.trim(),
      key: $("ai-key").value.trim(),
    }));
    $("ai-status").textContent = "Tersimpan lokal di browser ini (localStorage). Tidak dikirim ke mana pun kecuali endpoint pilihanmu saat kamu menekan tombol ringkasan.";
  });
  $("ai-clear").addEventListener("click", () => {
    localStorage.removeItem(AI_KEY);
    $("ai-url").value = $("ai-model").value = $("ai-key").value = "";
    $("ai-status").textContent = "Konfigurasi AI dihapus dari browser ini.";
    $("ai-result").textContent = "";
  });
  $("ai-ask").addEventListener("click", async () => {
    const url = $("ai-url").value.trim().replace(/\/$/, "");
    const model = $("ai-model").value.trim(), key = $("ai-key").value.trim();
    if (!url || !model) {
      $("ai-status").textContent = "Isi dulu Base URL dan model endpoint AI milikmu.";
      return;
    }
    if (!currentData) {
      $("ai-status").textContent = "Data instrumen belum termuat, tidak ada yang bisa diringkas.";
      return;
    }
    const sig = signalScore(currentData.closes);
    const prompt = `Ringkas analisis teknikal ${current.sym}${current.real ? "" : " (data DEMO)"} ` +
      `dalam Bahasa Indonesia, singkat, tanpa janji profit dan tanpa rekomendasi pasti. ` +
      `Skor sinyal ${sig.score} (${sig.label}). Alasan: ${sig.reasons.join(" ")} ` +
      `Sertakan pengingat risiko.`;
    $("ai-status").textContent = "Menghubungi endpoint AI pilihanmu…";
    try {
      const res = await fetch(url + "/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json",
          ...(key ? { Authorization: "Bearer " + key } : {}) },
        body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }] }),
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      $("ai-result").textContent =
        data.choices?.[0]?.message?.content || "(Respons AI kosong / format tidak dikenal.)";
      $("ai-status").textContent = "Ringkasan dari endpoint AI milikmu. Tetap bukan saran keuangan.";
    } catch (err) {
      $("ai-status").textContent =
        "Gagal menghubungi endpoint AI (" + err.message + "). Periksa URL, model, key, dan CORS endpoint-mu.";
    }
  });

  loadAIConfig();
  init();
}
