# TRENDARA — Dashboard Analisis Forex & Saham

Dashboard analisis teknikal forex dan saham berbahasa Indonesia: chart harga,
indikator RSI, MACD, MA20/MA50, support–resistance, skor sinyal probabilitas
(Beli/Jual/Netral + alasan indikator), dan kalkulator risiko & ukuran posisi.

Vanilla HTML/CSS/JS, tanpa build step, tanpa dependensi.

## Disclaimer

Ini alat bantu analisis teknikal untuk edukasi, **bukan prediksi pasti, bukan
jaminan profit, dan bukan saran keuangan**. Tidak ada indikator yang bisa
memprediksi pasar secara pasti. Trading forex dan saham berisiko kehilangan
modal; keputusan sepenuhnya tanggung jawab pengguna.

## Sumber data

- **Forex (EUR/USD, GBP/USD, USD/JPY, USD/IDR, AUD/USD) — data nyata.**
  Kurs referensi harian ECB lewat [Frankfurter API](https://frankfurter.dev)
  (`https://api.frankfurter.dev/v1/...`), tanpa API key, CORS terbuka
  (`access-control-allow-origin: *`, teruji 26 Des 2026). Ini kurs referensi
  **harian**, bukan tick real-time dan bukan harga eksekusi broker.
- **Saham (BBCA, TLKM, IHSG) — DEMO.** Belum ada sumber data saham gratis
  tanpa key yang CORS-nya terbukti jalan dari browser (Yahoo Finance tidak
  mengirim header CORS; Stooq timeout saat diuji). Karena itu saham memakai
  data contoh hasil generate dan dilabeli **DEMO** jelas di UI. Angka demo
  tidak pernah ditampilkan sebagai harga live.
- Bila fetch gagal, UI menampilkan pesan error jujur + tombol "Coba lagi";
  tidak ada angka pengganti yang dikarang.

## Soal AI (jujur-jujuran)

Website ini **tidak terhubung langsung ke Muse**. Token Muse bukan API key
dan tidak bisa ditempel ke website mana pun.

Panel AI di halaman hanya memanggil **endpoint OpenAI-compatible milikmu
sendiri** (misalnya Gemini/Groq/OpenRouter lewat gateway-mu). Base URL, model,
dan API key yang kamu isi tersimpan **lokal di browser** (`localStorage`),
tidak dikirim ke server TRENDARA (memang tidak ada servernya).

⚠️ **Jangan pakai API key utama di situs publik.** Key yang dipakai di browser
bisa dibaca siapa pun yang membuka halaman. Pakai key khusus berkuota kecil
dan batasi penggunaannya di penyedia layananmu.

## Cara membuka di VS Code browser (vscode.dev)

1. Buka repo ini di GitHub.
2. Tekan tombol `.` (titik) di keyboard saat berada di halaman repo, atau
   ganti `github.com` menjadi `github.dev` pada URL repo. VS Code versi
   browser akan terbuka dengan file-file project ini.
3. Edit `index.html`, `styles.css`, atau `app.js`, lalu commit dari panel
   Source Control. Jika GitHub Pages aktif, perubahan terbit setelah commit.

## Cara menjalankan lokal

Tidak perlu install apa pun. Dari folder project:

```bash
python3 -m http.server 8000
```

Lalu buka <http://localhost:8000>. (Membuka `index.html` langsung sebagai file
juga bisa, tapi server lokal lebih mirip kondisi online.)

## Struktur file

| File | Isi |
|---|---|
| `index.html` | Struktur halaman & teks disclaimer |
| `styles.css` | Desain gelap premium, responsif HP portrait/landscape/desktop |
| `app.js` | Fetch data, indikator (RSI/MACD/MA), skor sinyal, chart canvas, kalkulator risiko, panel AI |
| `README.md` | Dokumen ini |

Fungsi indikator dan kalkulator risiko di `app.js` adalah fungsi murni dan
bisa diuji di Node (`module.exports` tersedia saat dijalankan di luar browser).
