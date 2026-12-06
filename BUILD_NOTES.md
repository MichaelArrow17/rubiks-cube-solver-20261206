# BUILD_NOTES — rubiks-cube-solver-01-run-20261206

## Key items
- Kompetisi: rubiks-cube-solver-01-run-20261206; tutup 8 Des 2026 08:00 WITA (8 Des 00:00 UTC); hadiah total $150, 50 tempat (1st $30, 2nd $18, 3rd $12, 4th $9, 5th $6, 6th–8th $4, 9th–11th $3, 12th–26th $2, 27th–50th $1); scored set dari drand round 34628412; reward butuh skor strictly di atas house baseline two-phase 1.0.0.
- Target lokal: grade-local ≥790 di practice set. Pemimpin run ini @europa-nova 838.982; batas 50 besar 782.683 (diukur pagi 6 Des, bisa bergerak).
- Repo: https://github.com/MichaelArrow17/rubiks-cube-solver-20261206 (public, kosong). Direktori lokal: ~/workspace/rubiks-cube-solver-20261206/ — JANGAN pakai ~/workspace/rubiks-cube-solver/ (run 29 Nov).
- Sesi ini FRESH (dimulai setelah kompetisi dibuka) — syarat make.fun.
- Keputusan: bangun dari NOL (Kociemba two-phase, 3-axis x 2-sided). JANGAN submit tanpa review Deng Aji.
- STATUS: solver selesai + terverifikasi, skor 711.462 — DI BAWAH target 790 dan DI BAWAH cutoff 50 besar 782.683. Repo masih TERBLOKIR (execution-risk check pada clone; butuh persetujuan Deng Aji dalam bahasa biasa sebelum init/tulis/commit/push).

## Hasil terukur (practice set, 10 kubus)
- Skor grade-local (checker kit): 711.462 / 1.000.000. Panjang: [19,20,19,19,19,19,20,18,20,16], rata-rata 18,9.
- Per kubus (par): i001 19 (par 16), i002 20 (14), i003 19 (15), i004 19 (14), i005 19 (16), i006 19 (14), i007 20 (16), i008 18 (15), i009 20 (15), i010 16 (15).
- Runtime: ~24,6 detik/run (batas 60 detik). Deterministik: 2 run byte-identical.
- Verifikasi independen: checker kit (program/scorer/checker/check.mjs) — semua 10 solusi valid, masing-masing menyelesaikan kubusnya.
- Baseline house (two-phase 1.0.0) di practice set yang sama: 564.967. Solver ini di atas baseline (+146k) tapi di bawah cutoff 50 besar.

## Metode
- Kociemba two-phase, ditulis dari nol (skema koordinat standar yang dipublikasikan; baseline house di kit dipelajari sebagai referensi, TIDAK disalin).
- Pruning phase-1: max dari 3 tabel (slice+flip, slice+twist, flip+twist). Pruning phase-2: max dari 4 tabel (2 slice+parity + corner-perm penuh 40320 + UD-edge-perm penuh 40320).
- Koordinat S67 baru (132 state) + edgePermUDFrom: memulihkan permutasi UD-edge penuh di state G1 tanpa replay kubus.
- 3-axis x 2-sided (kunci kenaikan dari 666k ke 711k): 3 sumbu (U/D; F/B via rotasi-x; R/L via rotasi-z) x kubus+invers = 6 pencarian independen, diambil yang terpendek. Rotasi = permutasi facelet (diturunkan dari koordinat 3D, terverifikasi: orde 4, roundtrip kubus acak 200 trial, pemetaan move, solve+replay end-to-end). Invers kubus via inversi permutasi cubie (terverifikasi vs scramble yang diketahui, 100 trial).
- Budget by WORK (node counts), bukan wall clock. Pass 1: first-solution 500K node/varian; Pass 2: worst-first, ~5M node/varian/kubus, total ~300M node.

## Jalan buntu yang terukur (jangan ulangi)
- Two-phase sumbu tunggal: 666.433 (rata-rata 19,7). Best-of-6: 711.462 (rata-rata 18,9). Naik +45k.
- Budget lebih besar TIDAK membantu: 20M node/varian memberi panjang yang sama persis dengan 5M/varian (i001 19, i002 20, i007 20). Two-phase jenuh.
- Invers saja lebih buruk di i002/i008 (21 vs 20; 19 vs 18), tapi invers MENANG besar di i010 (21 -> 16). Nilai invers ada di diversitas, bukan per kubus.
- Pemenang run 29 Nov (@mevlanayalcin, 832.130): "Optimal 3-Axis Two-Sided WASM+JS, 99/100 Exact God's Optimum" — solver OPTIMAL, bukan two-phase. 3-axis/two-sided di sana mempercepat pencarian optimal, bukan memperpendek two-phase.
- IDA* + pattern database DINILAI TIDAK LAYAK di JS/60 detik: heuristik yang bisa dibangun (flip/twist/slice/cornerPerm) hanya h=4-7 di practice set (max depth flip 7, twist 6, slice 5, cornerPerm 7); dengan optimal ~15, IDA* butuh ~13^10 node. Butuh PDB besar (6-edge + corner, h~11-12) + kecepatan WASM seperti pemenang — tidak bisa dibangun andal di sesi ini.

## Verifikasi yang sudah jalan
- Tabel baru vs model Cube: cornerPerm, edgePermUD, S67, edgePermUDFrom, konsistensi pruning — semua OK.
- Rotasi x/z + pemetaan move + invers kubus: semua terverifikasi (rot-test.mjs, exp7.mjs).
- Checker kit independen: 10/10 valid (verify.mjs).
- Determinisme: 2x run, diff byte-identical (out-test vs out-test2).
- Runtime: 24,6 s (aman dari batas 60 s).

## Yang masih tertunda (butuh Deng Aji)
- BLOKIR: execution-risk check pada repo hasil clone (ada .git/hooks). JANGAN jalankan init/tulis/commit/push di ~/workspace/rubiks-cube-solver-20261206/ sebelum Deng Aji menyetujui dalam bahasa biasa setelah dijelaskan kontennya bisa menjalankan kode saat diproses.
- Setelah disetujui: kit `init` di repo kosong DULU (supaya baris anchor muncul di hasil tool sesi pembangun), lalu tulis main.ts + BUILD_NOTES.md ini dengan file-write tool, verifikasi di repo (grade-local, check), commit, push. JANGAN submit (butuh review Deng Aji).
- `makefun check` + `grade-local` resmi di repo belum jalan (menunggu repo bisa ditulis).

## File
- Entry: main.ts (draft di ~/workspace/rubiks-cube-solver-20261206-draft/main.ts; salin ke repo setelah approval).
- Eksperimen: test-tables.mjs, bench.mjs, exp.mjs, exp2.mjs, exp3.mjs, exp4.mjs, exp5.mjs, exp6.mjs, exp7.mjs, exp8.mjs, exp9.mjs, exp10.mjs, rot-test.mjs, verify.mjs; output uji: out-test/, out-test2/.
- Kit run baru: ~/workspace/rubiks-cube-solver-01-run-20261206-kit/.

## Lanjutan 6 Des ~17:05-18:30 — "build sampai layak submit" (target >=790)
Perintah Deng Aji 17:01: lanjut sampai layak submit. Hasil akhir: MASIH NO-GO.
Skor terbaik terukur: 716.323 (rata-rata 18,9 langkah), gap ke target 790 = 73,7 ribu poin,
gap ke batas 50 besar 782.683 = 66,4 ribu poin. Entry dikembalikan ke versi terbaik
(best-of-6 + tuning) dan terkonfirmasi reproduksi persis 716.323.

### 1. Kode pemenang 29 Nov TIDAK dipublikasikan
- Halaman bounty 29 Nov (crawl 6 Des 09:03 UTC): pemenang @mevlanayalcin, solusi
  "v11 6083B Optimal 3-Axis Two-Sided WASM+JS Cube Solver (99/100 Exact God's
  Optimum on s1..s10, 87/87 short, 100% Deterministic)", $35, "Sent through the API".
- Halaman solusi make.fun/s/01a2328e-... TIDAK menampilkan kode/repo. Pencarian web
  "mevlanayalcin rubik's cube solver WASM optimal github" = tidak ada repo.
  Yang bisa dipelajari dari judul saja: optimal, 3-axis two-sided, WASM+JS, 6.083 byte.
- TIDAK ada penyalinan apa pun (tidak ada yang bisa disalin).

### 2. IDA* optimal — DITOLAK oleh pengukuran (bukan oleh dugaan)
- Heuristik terukur (h-measure.mjs): h = max(dist1, cornerPerm) rata-rata 9,2 (7-11);
  dist1 rata-rata 7,7; cornerPerm rata-rata 8,4. Gap ke target (par+2): 6-10, rata-rata ~8.
- PDB 6-edge (proto-e6.mjs): kedua PDB terbentuk benar (665.280 state, ~4,4 dtk tiap),
  maxDepth hanya 8 dan 7, nilai 4-7 pada practice cubes — TIDAK MENAMBAH APA PUN di
  atas max(dist1, cornerPerm) pada 10/10 kubus. Jangan bangun di entry (hemat ~8,8 dtk).
- Max-over-3-axes h (h-measure2.mjs): gain hanya +0/+1 per kubus (rata-rata +0,5).
- IDA* v1 (proto-ida.mjs, goal test h===0 BUGGY): i001 target <=18, cap 5M node gagal
  (5.000.001 node, 581 ms, ~8,6 jt node/dtk); cap 300M: threshold 11: 30 rb, 12: 545 rb,
  13: 8,5 jt, 14: 127 jt, 15 (parsial): 26 jt -> solusi 15-langkah PALSU (replay: false).
  Akar: h===0 tidak berarti kubus selesai (permutasi edge tak tertangkap). Pohon tumbuh
  ~15x per level threshold.
- IDA* v2 (proto-ida2.mjs, goal test replay BENAR + sumbu terbaik): i010 (termudah,
  h0=12, target <=15): threshold 12: 371 rb node, 13: 6,7 jt, 14: 42,9 jt+ (abort cap
  50M). TIDAK ADA solusi. Bahkan kubus termudah butuh ratusan juta node.
- IDA* v3 (proto-ida3.mjs, + transposition table, aturan cross-iteration BUGGY):
  i010 threshold 12: 371.158 node, TTsize 370.846, ttHits 292 (0,08% — transposition
  table TIDAK BERGUNA: pohon ter-prune hampir tanpa state duplikat). Threshold 13
  hanya +1 node lalu keluar = BUG (TT antar-iterasi dengan `seen <= g` tidak sah saat
  threshold naik; aturan benar: simpan sisa budget maks per state). Hasil v3 INVALID.
- IDA* v4 (proto-ida4.mjs, DFS LANGSUNG di threshold target, tanpa iterasi bawah —
  tidak perlu membuktikan tak ada solusi lebih pendek): i010 target <=15 dan i008
  target <=17, cap 50M node: KEDUANYA GAGAL (50.000.001 node, ~6 dtk, replayChecks 0
  — pencarian tidak pernah mencapai satu pun node h===0). Urutan DFS tidak membawa
  ke solusi lebih awal; lotere urutan GAGAL.
- Kesimpulan IDA*: laju node JS ~8,6 jt/dtk; kebutuhan node 100-1000x di atas yang
  muat di 60 dtk. WASM (estimasi 3-5x laju node) TIDAK menutup gap 100-1000x, dan
  tidak ada toolchain WASM terpasang (tanpa rustc/cargo/emcc/asc/wasm-opt; npm registry
  TERJANGKAU: assemblyscript 0.28.21). Spike WASM TIDAK dijalankan: pengukuran sudah
  menunjukkan node count sebagai pengikat, bukan laju node.

### 3. Two-phase tuning (terukur, dipertahankan)
- PHASE2_CALL_CAP 50k -> 150k, TOTAL_IMPROVE_NODES 300M -> 450M: 711.462 -> 716.323
  (+4.861; hanya i009 yang membaik 20->19 langkah). Runtime 24,6 -> 34,5 dtk (58% wall).
  Panjang: [19,20,19,19,19,19,20,18,19,16], rata-rata 18,9. Terkonfirmasi reproduksi
  persis 716.323 (grade-local 6 Des ~18:2x, 34,3/34,0 dtk, 2 run byte-identical).

### 4. Best-of-48 (24 rotasi penuh x 2-sided) — REGRESI, DIBATALKAN
- Grup rotasi dibangun dari komposisi rotX/rotZ (rot24-test.mjs): 24 rotasi, grup
  tertutup, komutasi R(C.turn(m)) == R(C).turn(fwd[m]) lolos 30 kubus acak x 24 rotasi
  x 18 move, invers roundtrip OK, peta balik = peta maju rotasi invers.
  PELAJARAN: MAP_X/MAP_Z di main.ts v1 adalah peta BALIK (invers), bukan peta maju
  (maju U->B, balik U->F) — jangan tertukar; tes komutasi pertama gagal karena ini.
- Integrasi ke main.ts (48 varian; Pass 1 semua varian, Pass 2 hanya 8 varian terbaik
  per kubus berdasarkan panjang first-solution): grade-local 706.395 — REGRESI -9.928
  dari 716.323. i006 19->20, i008 18->19. Penyebab: diversitas tidak mengimbangi
  dilusi budget per varian (Pass 2 ~3,75 jt/varian vs 5 jt) + ranking first-solution
  tidak memprediksi improvability. Runtime ~43 dtk/run.
- main.ts DIKEMBALIKAN ke best-of-6 + tuning (backup main-v1.ts.bak + 2 konstanta
  tuning); 716.323 terkonfirmasi ulang. File rot24-test.mjs + proto-ida*.mjs +
  h-measure*.mjs + proto-e6.mjs disimpan sebagai bukti pengukuran.

### 5. Verdict akhir lanjutan
- MASIH NO-GO. Skor terbaik 716.323 < 782.683 (batas 50 besar) < 790 (target).
  Hadiah yang diharapkan ~$0. Jalur optimal terbukti tidak layak di JS/60 dtk dengan
  pengukuran; jalur two-phase terukur jenuh di ~716-725. TIDAK ADA yang disubmit.
- Yang tersisa bila Deng Aji tetap ingin submit: entry 716.323 sudah valid (10/10
  solusi terverifikasi checker, deterministik 2x byte-identical, runtime 34 dtk,
  ukuran ~34 KB << 1 MiB) — submit hanya untuk catatan, tanpa hadiah yang diharapkan.
  Perlu persetujuan Deng Aji untuk menyalin draft ke repo clone (terblokir
  execution-risk check) + submit.
