/*
 * Jalankan: node ujian/jalankan-ujian.js
 * Menjalankan setup() dan testAll() dari Code.gs sebenar, serta ujian
 * tambahan melalui laluan HTTP-JSON (doPost) termasuk token admin.
 */
const assert = require('assert');
const { cipta } = require('./gas-shim');

let lulus = 0, gagal = 0;
function uji(nama, fn) {
  try { fn(); lulus++; console.log('LULUS  ' + nama); }
  catch (e) { gagal++; console.log('GAGAL  ' + nama + '\n       ' + (e && e.message)); }
}

const g = cipta({ senyap: true });
const { ctx, ss, props } = g;
const api = (o) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(o) } }).getContent());

ctx.setup();
ctx.setup(); // mesti idempoten

uji('setup() mencipta 4 helaian dengan tajuk betul', () => {
  for (const n of ['Kursus', 'Pelajar', 'Kumpulan', 'Penilaian']) {
    const sh = ss.getSheetByName(n);
    assert(sh, n + ' tiada');
    assert.strictEqual(JSON.stringify(sh.data[0]), JSON.stringify(ctx.LAJUR[n]));
  }
});
uji('setup() menyimpan ADMIN_PASSWORD = 5001', () => assert.strictEqual(props.get('ADMIN_PASSWORD'), '5001'));
uji('setup() memasukkan CONTOH-101 sekali sahaja (TUTUP, skala 5, wajaran 10)', () => {
  const rows = ss.getSheetByName('Kursus').data.slice(1).filter((r) => r[0] === 'CONTOH-101');
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0][2], 'TUTUP');
  assert.strictEqual(rows[0][3], 5);
  assert.strictEqual(rows[0][4], 10);
  assert.deepStrictEqual(JSON.parse(rows[0][5]).map((c) => c.id), ['kandungan', 'penyampaian', 'kreativiti']);
});
uji('setup() tidak menimpa kata laluan yang telah ditukar', () => {
  props.set('ADMIN_PASSWORD', 'baharu');
  ctx.setup();
  assert.strictEqual(props.get('ADMIN_PASSWORD'), 'baharu');
  props.set('ADMIN_PASSWORD', '5001');
});

// ---- testAll() dalam Code.gs ----
let hasilTestAll;
uji('testAll() lulus semua ujian', () => {
  try {
    hasilTestAll = ctx.testAll();
  } catch (e) {
    throw e;
  }
});
if (hasilTestAll) {
  console.log('       (' + hasilTestAll.length + ' semakan dalam testAll)');
} else {
  // paparkan butiran kegagalan
  try { ctx.testAll(); } catch (e) { /* abaikan */ }
}
uji('testAll() membersihkan data ujiannya', () => {
  for (const n of ['Kursus', 'Pelajar', 'Kumpulan']) {
    assert(!ss.getSheetByName(n).data.slice(1).some((r) => String(r[0]).startsWith('UJIAN-')), n);
  }
  assert(!ss.getSheetByName('Penilaian').data.slice(1).some((r) => String(r[1]).startsWith('UJIAN-')));
});
uji('Kunci (LockService) dilepaskan selepas semua operasi', () => assert.strictEqual(g.kunci(), false));

// ---- Laluan HTTP-JSON penuh ----
uji('Tindakan tidak dikenali → {ok:false, error}', () => {
  const r = api({ action: 'apaapa' });
  assert.strictEqual(r.ok, false); assert(r.error);
});
uji('Admin: kata laluan salah ditolak', () => {
  const r = api({ action: 'adminLogin', password: '1234' });
  assert.strictEqual(r.ok, false); assert.match(r.error, /salah/);
});
let token;
uji('Admin: kata laluan betul memulangkan token', () => {
  const r = api({ action: 'adminLogin', password: '5001' });
  assert.strictEqual(r.ok, true); token = r.data.token; assert.match(token, /^[a-f0-9]{64}$/);
});
uji('Admin: tanpa token → kod SESI_TAMAT', () => {
  const r = api({ action: 'adminCourses' });
  assert.strictEqual(r.ok, false); assert.strictEqual(r.kod, 'SESI_TAMAT');
});
uji('Admin: senarai kursus termasuk CONTOH-101', () => {
  const r = api({ action: 'adminCourses', token });
  assert(r.ok, r.error); assert(r.data.some((k) => k.kod === 'CONTOH-101'));
});
uji('Admin: sekatan selepas 10 cubaan salah', () => {
  for (let i = 0; i < 10; i++) api({ action: 'adminLogin', password: 'x' + i });
  const r = api({ action: 'adminLogin', password: '5001' });
  assert.strictEqual(r.ok, false); assert.match(r.error, /Terlalu banyak/);
  g.cache.delete('admin_gagal');
});

uji('Import CSV: ralat baris dilaporkan dan tiada data diubah', () => {
  const r = api({ action: 'importRoster', token, kod_kursus: 'CONTOH-101',
    csv: 'kod_kursus,matrik,nama,kumpulan\nCONTOH-101,L1001,Ali,K1\nLAIN-1,L1002,Bala,K2\nCONTOH-101,,Tiada,K1\nCONTOH-101,1001,Ulang,K1' });
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /Baris 3/); assert.match(r.error, /Baris 4/); assert.match(r.error, /Baris 5/);
  assert.strictEqual(ss.getSheetByName('Pelajar').getLastRow(), 1);
});
uji('Import CSV: titik koma, tab, tanpa tajuk dan BOM disokong', () => {
  let r = api({ action: 'importRoster', token, kod_kursus: 'CONTOH-101', csv: '﻿kod_kursus;matrik;nama;kumpulan\r\nCONTOH-101;L1;Ali;K1\r\n' });
  assert(r.ok, r.error); assert.strictEqual(r.data.bil, 1);
  r = api({ action: 'importRoster', token, kod_kursus: 'CONTOH-101', csv: 'CONTOH-101\tL1\tAli\tK1\nCONTOH-101\tL2\tBala\t' });
  assert(r.ok, r.error); assert.strictEqual(r.data.bil, 2);
});
uji('Import CSV: 1500 pelajar (melebihi 1000 baris asal helaian)', () => {
  const baris = ['kod_kursus,matrik,nama,kumpulan'];
  for (let i = 0; i < 1500; i++) baris.push(`CONTOH-101,L${100000 + i},Pelajar ${i},K${(i % 10) + 1}`);
  const r = api({ action: 'importRoster', token, kod_kursus: 'CONTOH-101', csv: baris.join('\n') });
  assert(r.ok, r.error); assert.strictEqual(r.data.bil, 1500); assert.strictEqual(r.data.bil_kumpulan, 10);
});
uji('Import gantikan senarai kursus itu sahaja (kursus lain kekal)', () => {
  let r = api({ action: 'saveCourse', token, baru: true, kursus: { kod_kursus: 'LAIN-1', nama_kursus: 'Lain', skala_maks: 4, wajaran_markah: 5, kriteria: [{ id: 'x', label: 'X' }] } });
  assert(r.ok, r.error);
  r = api({ action: 'importRoster', token, kod_kursus: 'LAIN-1', csv: 'kod_kursus,matrik,nama,kumpulan\nLAIN-1,0007,=Jahat(),A' });
  assert(r.ok, r.error);
  r = api({ action: 'importRoster', token, kod_kursus: 'CONTOH-101', csv: 'kod_kursus,matrik,nama,kumpulan\nCONTOH-101,L1,Ali,K1' });
  assert(r.ok, r.error);
  const data = ss.getSheetByName('Pelajar').data.slice(1).filter((x) => x[0]);
  assert.strictEqual(data.length, 2);
  const lain = data.find((x) => x[0] === 'LAIN-1');
  assert.strictEqual(lain[1], '0007', 'sifar hadapan hilang: ' + lain[1]);
  assert.strictEqual(lain[2], '=Jahat()');
});
uji('Kursus baharu bermula TUTUP; skala 4 tanpa label', () => {
  const r = api({ action: 'adminCourses', token });
  const k = r.data.find((x) => x.kod === 'LAIN-1');
  assert.strictEqual(k.status, 'TUTUP'); assert.strictEqual(k.skala_maks, 4);
});
uji('Kod kursus berulang ditolak', () => {
  const r = api({ action: 'saveCourse', token, baru: true, kursus: { kod_kursus: 'lain-1', nama_kursus: 'X', skala_maks: 5, wajaran_markah: 10, kriteria: [{ id: 'x', label: 'X' }] } });
  assert.strictEqual(r.ok, false); assert.match(r.error, /sudah wujud/);
});
uji('Padam kursus memerlukan pengesahan kod', () => {
  let r = api({ action: 'deleteCourse', token, kod_kursus: 'LAIN-1', pengesahan: 'salah' });
  assert.strictEqual(r.ok, false);
  r = api({ action: 'deleteCourse', token, kod_kursus: 'LAIN-1', pengesahan: 'lain-1' });
  assert(r.ok, r.error);
  assert(!ss.getSheetByName('Pelajar').data.slice(1).some((x) => x[0] === 'LAIN-1'));
});
uji('Log keluar membatalkan token', () => {
  api({ action: 'adminLogout', token });
  const r = api({ action: 'adminCourses', token });
  assert.strictEqual(r.kod, 'SESI_TAMAT');
});

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
