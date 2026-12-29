# TRENDARA — Meja Analisis Teknikal Forex & Saham IDX

Meja analisis pasar berbahasa Indonesia untuk lima pasangan valas utama
(EUR/USD, GBP/USD, USD/JPY, USD/IDR, AUD/USD) dan lima instrumen IDX
(BBCA, BBRI, TLKM, ASII, IHSG). Semua perhitungan berjalan di browser,
tanpa build step, tanpa dependensi, dan bisa di-host langsung di GitHub Pages.

Fitur utama:

- **Chart interaktif** — candlestick untuk saham/indeks, area untuk valas;
  overlay MA20, MA50, Bollinger Bands (20, 2), support/resistance, volume,
  RSI(14), dan MACD(12, 26, 9). Crosshair + tooltip, navigasi keyboard
  (`←`/`→`, `Home`/`End`, `Esc`), rentang 1B–2T, dan tabel 10 sesi terakhir.
- **Sinyal komposit −100 s.d. +100** — rincian enam komponen (harga vs MA20,
  MA20 vs MA50, garis MACD vs nol, perubahan histogram MACD, RSI, momentum
  5 sesi) lengkap dengan label kekuatan dan alasan.
- **Diagnosis bahasa manusia** — ringkasan tren, momentum, volatilitas, dan
  level kunci untuk instrumen terpilih.
- **Peta pasar** — tabel 10 instrumen yang bisa diurutkan (skor, perubahan
  1H/1B, RSI, jarak ke MA20, volatilitas) plus ringkasan breadth.
- **Anatomi** — statistik instrumen (return, volatilitas, drawdown, ATR,
  Bollinger %B, volume), level kunci, **uji strategi MA20 × MA50** dengan
  kurva ekuitas dan daftar transaksi, serta tabel sesi terakhir.
- **Korelasi & risiko** — matriks korelasi Pearson (60 return harian, sesi
  bersama) dengan pasangan tertinggi/terendah, dan kalkulator ukuran posisi
  untuk lot valas, lembar saham, atau lot IDX.
- **Impor CSV** — muat data harian milikmu sendiri; tersimpan di browser.
- **Panel AI opsional** — ringkasan via endpoint OpenAI-compatible milikmu.

## Menjalankan lokal

Situs ini murni file statis. Dari folder repo:

```bash
python3 -m http.server 8000
# buka http://127.0.0.1:8000
```

Atau lewat npm (tanpa instalasi dependensi):

```bash
npm run serve   # python3 -m http.server 8000
npm test        # uji unit mesin analisis
npm run data    # ambil ulang snapshot pasar (butuh internet)
```

## Sumber data & label

| Kelompok | Sumber | Label di UI | Sifat |
| --- | --- | --- | --- |
| Valas (5 pasangan) | Kurs referensi harian ECB via [Frankfurter API v2](https://frankfurter.dev) (`api.frankfurter.dev/v2/rates?base=EUR&providers=ECB`), jendela 2 tahun | `LIVE · ECB` | Diambil browser saat halaman dibuka; kurs referensi harian, **bukan tick real-time dan bukan harga eksekusi broker** |
| Valas saat fetch gagal | Snapshot ECB yang dibundel di `data/market-data.js` | `SNAPSHOT · ECB` + tombol "Coba muat ulang" | Fallback jujur; alasan kegagalan ditampilkan di baris status |
| Saham & indeks IDX | Snapshot riwayat harian Yahoo Finance chart API (`BBCA.JK`, `BBRI.JK`, `TLKM.JK`, `ASII.JK`, `^JKSE`) | `SNAPSHOT · YAHOO` | Statis, dibangkitkan 29 Des 2026; 475 sesi (30 Des 2024 – 29 Des 2026); bukan harga live |
| Impor CSV | File milik pengguna | `IMPOR LOKAL` | Hanya di browser ini (`localStorage`), tidak dikirim ke mana pun |

Lima pasangan valas diturunkan dari kurs EUR dasar: EUR/USD = USD,
GBP/USD = USD ÷ GBP, AUD/USD = USD ÷ AUD, USD/JPY = JPY ÷ USD,
USD/IDR = IDR ÷ USD.

Yahoo Finance tidak mengirim header CORS sehingga tidak bisa diambil langsung
dari browser pada situs statis. Karena itu saham/indeks selalu berlabel
**snapshot**, dengan tanggal data terlihat di header dan baris status.

Baris status di bawah judul selalu menunjukkan kondisi nyata, misalnya:

> LIVE valas: kurs referensi ECB via Frankfurter (s.d. 28 Des 2026) · saham: snapshot Yahoo (s.d. 29 Des 2026).

## Regenerasi snapshot

```bash
node scripts/fetch-market-data.js
```

Skrip ini mengambil ulang kurs ECB dan riwayat harian Yahoo, lalu menulis:

- `data/market-data.js` — snapshot yang dibaca halaman (valas, lima saham/indeks, tanggal pembangkitan)
- `data/contoh-impor.csv` — contoh CSV dari data BBCA untuk menguji fitur impor

Butuh koneksi internet dan Node.js 18+ (memakai `fetch` bawaan). Tidak ada
API key.

## Metodologi sinyal

Skor komposit adalah penjumlahan aturan tetap, dibatasi −100 s.d. +100:

| Komponen | Bobot maks | Aturan |
| --- | --- | --- |
| Harga vs MA20 | ±20 | Di atas MA20 > 0,15% = +20; di bawah > 0,15% = −20 |
| MA20 vs MA50 | ±20 | MA20 di atas MA50 > 0,10% = +20; sebaliknya −20 |
| Garis MACD vs nol | ±20 | MACD(12, 26, 9) di atas nol > 0,05% harga = +20; di bawah = −20 |
| Perubahan histogram MACD | ±10 | Histogram melebar > 0,02% harga = +10; menyempit = −10 |
| RSI(14) | ±15 | > 70 = −15 (overbought), < 30 = +15 (oversold), 55–70 = +10, 30–45 = −10, 45–55 = 0 |
| Momentum 5 sesi | ±15 | Return 5 sesi > +0,25% = +15; < −0,25% = −15 |

Label: skor ≥ +30 **BELI**, ≤ −30 **JUAL**, sisanya **NETRAL**. Kekuatan:
|skor| ≥ 55 kuat, ≥ 30 sedang. Ambang ini pilihan desain, **bukan
probabilitas statistik, hasil optimasi, target harga, atau rekomendasi**.

Uji strategi memakai aturan sederhana: beli saat MA20 menutup di atas MA50,
jual saat MA20 ≤ MA50, masuk/keluar di harga penutupan, biaya 0,1% per
transaksi, tanpa leverage, dividen, pajak, atau slippage. Kinerja masa lalu
tidak menjamin kinerja mendatang.

## Kalkulator risiko

- Modal dalam IDR atau USD; nilai risiko = modal × risiko%.
- Jarak stop dalam harga kutipan; ukuran posisi = nilai risiko ÷ jarak stop.
- Nilai per pip dihitung dari ukuran posisi dan `pipSize` (0,0001 untuk pasangan
  utama, 0,01 untuk USD/JPY, 1 untuk USD/IDR); saham dihitung per lembar.
- Konversi memakai kurs ECB terakhir yang tersedia (USD/IDR, USD/JPY) untuk
  mengubah nilai kutipan ke mata uang akun.
- Untuk saham IDX, lembar dibulatkan **ke bawah** ke kelipatan 100 (1 lot);
  risiko aktual bisa sedikit di bawah rencana dan hal ini diberi catatan.
- Tidak termasuk spread, komisi, slippage, atau pajak.

## Impor CSV

Unduh contoh di dialog "Impor CSV" (`data/contoh-impor.csv`) atau pakai file
sendiri. Ketentuan:

- Kolom wajib: `Date`/`Tanggal` dan `Close`/`Tutup`.
- Kolom opsional: `Open`, `High`, `Low`, `Volume`.
- Pemisah koma, titik koma, atau tab; angka boleh memakai format Indonesia
  (`1.234,56`).
- Minimal 60 baris harian, satu baris per sesi; baris kosong dan komentar `#`
  diabaikan. Maksimal ukuran file 3 MB.
- Data disimpan di `localStorage` browser dengan kunci `trendara-import-v1`,
  muncul sebagai instrumen `IMPOR` di watchlist dan peta pasar, dan bisa
  dihapus lewat dialog yang sama. Data tidak dikirim ke mana pun.

## Panel AI (opsional)

Bagian "Panel AI" mengirim ringkasan angka instrumen terpilih ke endpoint
OpenAI-compatible pilihanmu:

- Preset Groq: `https://api.groq.com/openai/v1` + `llama-3.3-70b-versatile`
- Preset Gemini: `https://generativelanguage.googleapis.com/v1beta/openai` + `gemini-2.5-flash`
- Atau isi Base URL, model, dan API key sendiri.

Konfigurasi disimpan hanya di `localStorage` browser (`trendara-ai-config`)
dan dikirim langsung dari browser ke endpoint tersebut saat tombol "Minta
ringkasan AI" ditekan. Prompt meminta model memakai hanya angka yang
diberikan dan tidak menyebut skor komposit sebagai probabilitas.

**Peringatan keamanan:** API key di browser bisa dibaca siapa pun yang
membuka halaman atau perangkat ini. Jangan memakai key utama; pakai key
khusus berkuota kecil dan batasi pemakaiannya di penyedia layananmu.

## Struktur file

```text
index.html                  # kerangka halaman dan semua panel
styles.css                  # tema pinus malam + chartreuse, responsif
app.js                      # data live/snapshot, render chart & panel, impor, AI
analysis.js                 # mesin analisis murni (browser & Node)
data/market-data.js         # snapshot pasar hasil generate
data/contoh-impor.csv       # contoh CSV (BBCA, 475 sesi)
scripts/fetch-market-data.js# pembangkit snapshot
tests/analysis.test.js      # uji unit mesin analisis (node --test)
assets/favicon.svg          # ikon
assets/fonts/               # Space Grotesk, IBM Plex Mono, Instrument Serif (OFL)
package.json                # skrip npm opsional (tanpa dependensi)
```

## Pengujian

```bash
npm test        # node --test tests/analysis.test.js
node --check app.js
```

`analysis.js` tidak menyentuh DOM, sehingga indikator, skor sinyal, backtest,
korelasi, parser CSV, dan kalkulator risiko diuji langsung di Node.

## Disclaimer

TRENDARA adalah alat bantu analisis teknikal untuk edukasi. Ini **bukan
prediksi pasti, bukan jaminan profit, dan bukan saran keuangan**. Trading
valas dan saham berisiko kehilangan modal. Angka snapshot bukan harga live;
keputusan dan risiko sepenuhnya tanggung jawab pengguna.
