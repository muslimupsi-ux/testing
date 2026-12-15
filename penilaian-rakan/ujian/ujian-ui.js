/*
 * Ujian hujung-ke-hujung antara muka (Playwright, saiz telefon).
 *   node ujian/pelayan-setempat.js 8080 &
 *   node ujian/ujian-ui.js [folder-tangkapan-skrin]
 */
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ASAS = process.env.ASAS || 'http://localhost:8080';
const SKRIN = process.argv[2] || path.join(__dirname, 'tangkapan');
fs.mkdirSync(SKRIN, { recursive: true });
const csvPelajar = fs.readFileSync(path.join(__dirname, '..', 'contoh', 'contoh-pelajar.csv'), 'utf8');
const csvKumpulan = fs.readFileSync(path.join(__dirname, '..', 'contoh', 'contoh-kumpulan.csv'), 'utf8');

let lulus = 0;
async function langkah(nama, fn) {
  try { await fn(); lulus++; console.log('LULUS  ' + nama); }
  catch (e) { console.log('GAGAL  ' + nama + '\n       ' + e.message.split('\n')[0]); process.exitCode = 1; throw e; }
}

(async () => {
  const pelayar = await chromium.launch();
  const telefon = devices['Pixel 5'];
  const ralatKonsol = [];
  const halamanBaru = async (opt) => {
    const ctx = await pelayar.newContext(opt);
    const p = await ctx.newPage();
    p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)/.test(m.text())) ralatKonsol.push(m.text()); });
    p.on('pageerror', (e) => ralatKonsol.push(e.message));
    p.on('dialog', (d) => d.accept());
    return p;
  };

  // ================= ADMIN: sediakan kursus =================
  const admin = await halamanBaru({ ...telefon });
  await langkah('Admin: kata laluan salah dipaparkan ralat', async () => {
    await admin.goto(ASAS + '/admin.html');
    await admin.fill('#input-kata', '1111');
    await admin.click('#btn-masuk');
    await admin.waitForSelector('.mesej-ralat:has-text("Kata laluan salah")');
  });
  await langkah('Admin: log masuk dan nampak CONTOH-101', async () => {
    await admin.fill('#input-kata', '5001');
    await admin.click('#btn-masuk');
    await admin.waitForSelector('#kursus-tajuk:has-text("CONTOH-101")');
    await admin.screenshot({ path: path.join(SKRIN, 'admin-1-panel-telefon.png'), fullPage: true });
  });
  await langkah('Admin: import pelajar dan kumpulan', async () => {
    await admin.click('#tab-import');
    await admin.fill('#csv-importRoster', csvPelajar);
    await admin.click('button:has-text("Import senarai pelajar")');
    await admin.waitForSelector('.mesej-ok:has-text("9 pelajar diimport")');
    await admin.click('#tab-import');
    await admin.fill('#csv-importGroups', csvKumpulan);
    await admin.click('button:has-text("Import senarai kumpulan")');
    await admin.waitForSelector('.mesej-ok:has-text("4 kumpulan diimport")');
  });
  await langkah('Admin: buka penilaian', async () => {
    await admin.click('#btn-togol-status');
    await admin.waitForSelector('#kursus-status:has-text("Penilaian dibuka")');
  });

  // ================= PELAJAR =================
  const pelajar = await halamanBaru({ ...telefon });
  await langkah('Pelajar: log masuk dengan matrik tanpa L', async () => {
    await pelajar.goto(ASAS + '/');
    await pelajar.waitForSelector('#skrin-masuk:not([hidden])');
    await pelajar.screenshot({ path: path.join(SKRIN, 'pelajar-1-masuk.png'), fullPage: true });
    await pelajar.selectOption('#pilih-kursus', 'CONTOH-101');
    await pelajar.fill('#input-matrik', '20250000001');
    await pelajar.click('#btn-masuk');
    await pelajar.waitForSelector('#salam:has-text("Selamat datang, Aisyah binti Rahman (K1)")');
  });
  await langkah('Pelajar: kumpulan sendiri tidak disenaraikan; kemajuan 0 daripada 3', async () => {
    const label = await pelajar.$$eval('.kad-kumpulan .nombor', (e) => e.map((x) => x.textContent));
    assert.deepStrictEqual(label, ['K2', 'K3', 'K4']);
    assert.strictEqual(await pelajar.textContent('#kemajuan-teks'), '0 daripada 3 kumpulan dinilai');
    await pelajar.screenshot({ path: path.join(SKRIN, 'pelajar-2-senarai.png'), fullPage: true });
  });
  await langkah('Pelajar: semak tanpa skor ditandakan ralat', async () => {
    await pelajar.click('.kad-kumpulan:has-text("K2")');
    await pelajar.waitForSelector('#skrin-borang:not([hidden])');
    await pelajar.click('#btn-semak');
    assert.strictEqual(await pelajar.$$eval('.kriteria.ralat', (e) => e.length), 3);
    assert.match(await pelajar.textContent('#status-isi'), /3 kriteria belum diisi/);
  });
  await langkah('Pelajar: saiz sentuhan ≥ 44px dan fon ≥ 16px', async () => {
    const ukuran = await pelajar.$$eval('.skala label, #btn-semak, #btn-kembali-senarai', (e) => e.map((x) => {
      const r = x.getBoundingClientRect(); return { h: r.height, w: r.width, f: parseFloat(getComputedStyle(x).fontSize) };
    }));
    ukuran.forEach((u) => { assert(u.h >= 44 && u.w >= 44, 'kecil: ' + JSON.stringify(u)); assert(u.f >= 16, 'fon: ' + u.f); });
  });
  await langkah('Pelajar: isi borang, sahkan, hantar (klik berganda)', async () => {
    await pelajar.click('#kriteria-kandungan label:has-text("Baik")');
    await pelajar.click('#kriteria-penyampaian label:has-text("Cemerlang")');
    await pelajar.click('#kriteria-kreativiti label:has-text("Sederhana")');
    await pelajar.fill('#input-komen', 'Slaid jelas. Boleh tambah contoh.');
    await pelajar.screenshot({ path: path.join(SKRIN, 'pelajar-3-borang.png'), fullPage: true });
    await pelajar.click('#btn-semak');
    await pelajar.waitForSelector('#skrin-sahkan:not([hidden])');
    assert.match(await pelajar.textContent('#sahkan-jadual'), /12 \/ 15/);
    await pelajar.screenshot({ path: path.join(SKRIN, 'pelajar-4-sahkan.png'), fullPage: true });
    // Tekan dua kali serentak: hanya satu permintaan patut dihantar.
    let bilSubmit = 0;
    pelajar.on('request', (r) => { if (r.url().endsWith('/api') && /"submit"/.test(r.postData() || '')) bilSubmit++; });
    await pelajar.evaluate(() => { const b = document.getElementById('btn-hantar'); b.click(); b.click(); });
    await pelajar.waitForSelector('.mesej-ok:has-text("Kumpulan K2 berjaya dihantar")');
    assert.strictEqual(bilSubmit, 1, 'permintaan submit: ' + bilSubmit);
    assert.strictEqual(await pelajar.textContent('#kemajuan-teks'), '1 daripada 3 kumpulan dinilai');
    assert(await pelajar.isDisabled('.kad-kumpulan:has-text("K2")'));
    assert.match(await pelajar.textContent('.kad-kumpulan:has-text("K2")'), /✓ Sudah dinilai/);
    await pelajar.screenshot({ path: path.join(SKRIN, 'pelajar-5-selepas-hantar.png'), fullPage: true });
  });
  await langkah('Pelajar: butang Back selepas hantar tidak membuka borang semula', async () => {
    await pelajar.goBack().catch(() => {});
    await pelajar.waitForTimeout(200);
    assert(await pelajar.isHidden('#skrin-borang'));
  });
  await langkah('Pelajar: muat semula halaman → log masuk automatik (localStorage)', async () => {
    await pelajar.goto(ASAS + '/');
    await pelajar.waitForSelector('#salam:has-text("Aisyah")');
    assert.strictEqual(await pelajar.textContent('#kemajuan-teks'), '1 daripada 3 kumpulan dinilai');
  });
  async function nilai(p, kumpulan, label) {
    await p.click('.kad-kumpulan:has-text("' + kumpulan + '")');
    for (const k of ['kandungan', 'penyampaian', 'kreativiti']) await p.click('#kriteria-' + k + ' label:has-text("' + label + '")');
    await p.click('#btn-semak');
    await p.click('#btn-hantar');
    await p.waitForSelector('.mesej-ok:has-text("Kumpulan ' + kumpulan + ' berjaya")');
  }
  await langkah('Pelajar: nilai semua kumpulan → mesej terima kasih', async () => {
    await nilai(pelajar, 'K3', 'Cemerlang');
    await nilai(pelajar, 'K4', 'Baik');
    await pelajar.waitForSelector('#selesai-semua:not([hidden])');
    await pelajar.screenshot({ path: path.join(SKRIN, 'pelajar-6-selesai.png'), fullPage: true });
  });
  await langkah('Pelajar: tukar pengguna; pelajar tanpa kumpulan nampak 4 kumpulan', async () => {
    await pelajar.click('#btn-tukar');
    await pelajar.waitForSelector('#skrin-masuk:not([hidden])');
    await pelajar.fill('#input-matrik', 'l2025 0000 009');
    await pelajar.click('#btn-masuk');
    await pelajar.waitForSelector('#salam:has-text("Selamat datang, Pelajar Tanpa Kumpulan")');
    assert.strictEqual(await pelajar.$$eval('.kad-kumpulan', (e) => e.length), 4);
    assert(!(await pelajar.textContent('#salam')).includes('('));
  });
  await langkah('Pelajar: penilai "semua 5" (untuk ujian luar biasa)', async () => {
    for (const k of ['K1', 'K2']) await nilai(pelajar, k, 'Cemerlang');
  });
  await langkah('Pelajar: matrik tidak wujud dipaparkan ralat', async () => {
    await pelajar.click('#btn-tukar');
    await pelajar.fill('#input-matrik', 'L99999');
    await pelajar.click('#btn-masuk');
    await pelajar.waitForSelector('.mesej-ralat:has-text("tidak dijumpai")');
  });

  // ================= ADMIN: keputusan =================
  await langkah('Admin: ringkasan, markah rakan dan komen', async () => {
    await admin.click('#btn-muat-semula');
    await admin.waitForSelector('#kursus-statistik:has-text("5 penilaian")');
    await admin.click('#tab-ringkasan');
    const k2 = await admin.$$eval('#panel-ringkasan tbody tr', (r) => r.map((x) => [...x.cells].map((c) => c.textContent)));
    const baris = k2.find((r) => r[0] === 'K2');
    // K2: Aisyah 12, Pelajar Tanpa Kumpulan 15 → purata 13.5 → 13.5/15×10 = 9.00
    assert.strictEqual(baris[2], '2 / 7');
    assert.strictEqual(baris[6], '13.50');
    assert.strictEqual(baris[7], '9.00');
    await admin.click('button:has-text("Lihat 1 komen")');
    await admin.waitForSelector('#dialog-komen-isi:has-text("Slaid jelas")');
    await admin.screenshot({ path: path.join(SKRIN, 'admin-2-komen.png') });
    await admin.click('#btn-tutup-dialog');
  });
  await langkah('Admin: tab belum menilai dan penilai luar biasa', async () => {
    await admin.click('#tab-belum');
    assert.match(await admin.textContent('#panel-belum'), /1 daripada 9 pelajar/);
    await admin.click('#tab-luar-biasa');
    assert.match(await admin.textContent('#panel-luar-biasa'), /Pelajar Tanpa Kumpulan/);
    assert.match(await admin.textContent('#panel-luar-biasa'), /Semua 5/);
  });
  await langkah('Admin: eksport CSV ringkasan dan data mentah', async () => {
    await admin.click('#tab-ringkasan');
    const [d1] = await Promise.all([admin.waitForEvent('download'), admin.click('button:has-text("Eksport ringkasan")')]);
    const ringkas = fs.readFileSync(await d1.path(), 'utf8');
    assert.match(ringkas, /^﻿kod_kursus,kumpulan,tajuk/);
    assert.match(ringkas, /CONTOH-101,K2,.*,2,7,.*13\.5,15,9,10/);
    await admin.click('#tab-penilaian');
    const [d2] = await Promise.all([admin.waitForEvent('download'), admin.click('button:has-text("Eksport data mentah")')]);
    const mentah = fs.readFileSync(await d2.path(), 'utf8');
    assert.strictEqual(mentah.trim().split('\r\n').length, 6);
  });
  await langkah('Admin: padam penilaian → pelajar boleh menilai semula', async () => {
    await admin.fill('#tapis-penilaian', 'Aisyah');
    await admin.click('#panel-penilaian tbody tr:has-text("K2") button:has-text("Padam")');
    await admin.waitForSelector('.mesej-ok:has-text("Penilaian dipadam")');
    await pelajar.fill('#input-matrik', 'L20250000001');
    await pelajar.click('#btn-masuk');
    await pelajar.waitForSelector('#kemajuan-teks:has-text("2 daripada 3")');
    assert(!(await pelajar.isDisabled('.kad-kumpulan:has-text("K2")')));
  });
  await langkah('Admin: tutup penilaian → hantaran pelajar ditolak', async () => {
    await pelajar.click('.kad-kumpulan:has-text("K2")');
    for (const k of ['kandungan', 'penyampaian', 'kreativiti']) await pelajar.click('#kriteria-' + k + ' label:has-text("Baik")');
    await pelajar.click('#btn-semak');
    await admin.click('#btn-togol-status');
    await admin.waitForSelector('#kursus-status:has-text("Penilaian ditutup")');
    await pelajar.click('#btn-hantar');
    await pelajar.waitForSelector('.mesej-ralat:has-text("ditutup")');
    await pelajar.screenshot({ path: path.join(SKRIN, 'pelajar-7-ditutup.png'), fullPage: true });
  });
  await langkah('Admin: tambah kursus baharu dengan 4 kriteria dan skala 4', async () => {
    await admin.click('#btn-kursus-baru');
    await admin.fill('#baru-kod', 'abc3013');
    await admin.fill('#baru-nama', 'Kursus Ujian UI');
    await admin.fill('#baru-skala', '4');
    await admin.fill('#baru-label-0', 'Isi');
    for (const [i, l] of [[1, 'Penyampaian'], [2, 'Kerja berpasukan'], [3, 'Isi']]) {
      await admin.click('#skrin-kursus-baru button:has-text("Tambah kriteria")');
      await admin.fill('#baru-label-' + i, l);
    }
    await admin.click('button:has-text("Cipta kursus")');
    await admin.waitForSelector('#kursus-tajuk:has-text("ABC3013")');
    await admin.waitForSelector('#panel-import:not([hidden])');
    await admin.click('#tab-tetapan');
    assert.strictEqual(await admin.$$eval('#panel-tetapan .baris-kriteria', (e) => e.length), 4);
    await admin.screenshot({ path: path.join(SKRIN, 'admin-3-tetapan-telefon.png'), fullPage: true });
  });

  // Paparan desktop admin
  const adminDesktop = await halamanBaru({ viewport: { width: 1280, height: 900 } });
  await adminDesktop.goto(ASAS + '/admin.html');
  await adminDesktop.fill('#input-kata', '5001');
  await adminDesktop.click('#btn-masuk');
  await adminDesktop.waitForSelector('#kursus-tajuk');
  await adminDesktop.selectOption('#pilih-kursus', 'CONTOH-101');
  await adminDesktop.waitForSelector('#kursus-tajuk:has-text("CONTOH-101")');
  await adminDesktop.screenshot({ path: path.join(SKRIN, 'admin-4-desktop.png'), fullPage: true });

  await langkah('Tiada ralat JavaScript dalam konsol', async () => {
    assert.deepStrictEqual(ralatKonsol, []);
  });

  console.log('\n' + lulus + ' langkah UI lulus. Tangkapan skrin: ' + SKRIN);
  await pelayar.close();
})().catch(async (e) => { console.error(e.stack); process.exit(1); });
