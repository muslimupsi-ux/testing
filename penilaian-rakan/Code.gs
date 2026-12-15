/**
 * PENILAIAN RAKAN SEBAYA — Backend Google Apps Script
 * ----------------------------------------------------
 * Tampal keseluruhan fail ini ke dalam Apps Script yang terikat pada
 * Google Sheet anda (Extensions > Apps Script), jalankan setup() sekali,
 * kemudian deploy sebagai Web App:
 *   Execute as: Me   |   Who has access: Anyone
 *
 * Tiada data khusus kursus dalam fail ini. Semua kursus, kriteria,
 * pelajar dan kumpulan diurus melalui panel admin (admin.html).
 */

// ===================================================================
// TETAPAN
// ===================================================================

var LAJUR = {
  Kursus: ['kod_kursus', 'nama_kursus', 'status', 'skala_maks', 'wajaran_markah', 'kriteria_json', 'dicipta_pada'],
  Pelajar: ['kod_kursus', 'matrik', 'nama', 'kumpulan'],
  Kumpulan: ['kod_kursus', 'kumpulan', 'tajuk'],
  Penilaian: ['masa', 'kod_kursus', 'matrik_penilai', 'nama_penilai', 'kumpulan_penilai', 'kumpulan_dinilai', 'skor_json', 'jumlah', 'komen']
};

var KATA_LALUAN_AWAL = '5001';
var TEMPOH_TOKEN_SAAT = 6 * 60 * 60;       // 6 jam
var MAKS_CUBAAN_ADMIN = 10;                 // cubaan salah sebelum disekat
var TEMPOH_SEKATAN_SAAT = 15 * 60;          // 15 minit
var MAKS_KOMEN = 500;
var MAKS_KRITERIA = 20;
var SKALA_MIN = 2;
var SKALA_MAKS = 10;

// ===================================================================
// PINTU MASUK WEB APP
// ===================================================================

function doGet() {
  return jsonOut_({ ok: true, data: { mesej: 'API Penilaian Rakan Sebaya aktif.' } });
}

function doPost(e) {
  var respons;
  try {
    var badan = (e && e.postData && e.postData.contents) || '';
    var req;
    try {
      req = JSON.parse(badan || '{}');
    } catch (x) {
      throw gagal_('Permintaan tidak sah.');
    }
    respons = { ok: true, data: proses_(req) };
  } catch (err) {
    respons = { ok: false, error: mesejRalat_(err) };
    if (err && err.kod) respons.kod = err.kod;
  }
  return jsonOut_(respons);
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function proses_(req) {
  if (!req || typeof req !== 'object') throw gagal_('Permintaan tidak sah.');
  var tindakan = String(req.action || '');

  var awam = {
    getCourses: apiGetCourses_,
    login: apiLogin_,
    submit: apiSubmit_,
    adminLogin: apiAdminLogin_
  };
  var admin = {
    adminLogout: apiAdminLogout_,
    adminCourses: apiAdminCourses_,
    getResults: apiGetResults_,
    setStatus: apiSetStatus_,
    saveCourse: apiSaveCourse_,
    deleteCourse: apiDeleteCourse_,
    importRoster: apiImportRoster_,
    importGroups: apiImportGroups_,
    deleteEvaluation: apiDeleteEvaluation_
  };

  if (Object.prototype.hasOwnProperty.call(awam, tindakan)) return awam[tindakan](req);
  if (Object.prototype.hasOwnProperty.call(admin, tindakan)) {
    semakToken_(req.token);
    return admin[tindakan](req);
  }
  throw gagal_('Tindakan tidak dikenali.');
}

// ===================================================================
// RALAT
// ===================================================================

/** Ralat yang mesejnya selamat dipaparkan kepada pengguna. */
function gagal_(mesej, kod) {
  var e = new Error(mesej);
  e.pengguna = true;
  if (kod) e.kod = kod;
  return e;
}

function mesejRalat_(err) {
  if (err && err.pengguna) return err.message;
  try { console.error(err && err.stack ? err.stack : err); } catch (x) { /* abaikan */ }
  return 'Ralat pelayan: ' + (err && err.message ? err.message : String(err)) + '. Sila cuba lagi.';
}

// ===================================================================
// SETUP (jalankan sekali dari editor Apps Script)
// ===================================================================

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(LAJUR).forEach(function (nama) {
    var sh = ss.getSheetByName(nama);
    if (!sh) sh = ss.insertSheet(nama);
    if (sh.getLastRow() === 0) {
      var tajuk = sh.getRange(1, 1, 1, LAJUR[nama].length);
      tajuk.setValues([LAJUR[nama]]);
      tajuk.setFontWeight('bold');
      sh.setFrozenRows(1);
    }
  });

  var prop = PropertiesService.getScriptProperties();
  if (!prop.getProperty('ADMIN_PASSWORD')) {
    prop.setProperty('ADMIN_PASSWORD', KATA_LALUAN_AWAL);
  }

  if (!cariKursus_('CONTOH-101')) {
    tambahBaris_('Kursus', [
      sel_('CONTOH-101'),
      sel_('Kursus Contoh'),
      'TUTUP',
      5,
      10,
      sel_(JSON.stringify([
        { id: 'kandungan', label: 'Kandungan', huraian: 'Ketepatan dan kedalaman isi' },
        { id: 'penyampaian', label: 'Penyampaian', huraian: 'Jelas, yakin dan menarik' },
        { id: 'kreativiti', label: 'Kreativiti', huraian: 'Idea dan pendekatan yang kreatif' }
      ])),
      new Date()
    ]);
  }
  Logger.log('Setup selesai. Helaian Kursus, Pelajar, Kumpulan dan Penilaian sedia.');
}

// ===================================================================
// UTILITI DATA
// ===================================================================

function helaian_(nama) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nama);
  if (!sh) throw gagal_('Helaian "' + nama + '" tidak dijumpai. Jalankan setup() dalam Apps Script dahulu.');
  return sh;
}

/** Semua baris data (tanpa tajuk) sebagai tatasusunan 2D. */
function bacaBaris_(nama) {
  var sh = helaian_(nama);
  var akhir = sh.getLastRow();
  if (akhir < 2) return [];
  return sh.getRange(2, 1, akhir - 1, LAJUR[nama].length).getValues();
}

function pastikanBaris_(sh, bilBaris) {
  var maks = sh.getMaxRows();
  if (maks < bilBaris) sh.insertRowsAfter(maks, bilBaris - maks);
}

/** Tambah satu baris di hujung helaian. */
function tambahBaris_(nama, baris) {
  var sh = helaian_(nama);
  var r = sh.getLastRow() + 1;
  pastikanBaris_(sh, r);
  sh.getRange(r, 1, 1, LAJUR[nama].length).setValues([baris]);
}

/** Gantikan semua baris data helaian dengan senarai baharu. */
function tulisSemula_(nama, senarai) {
  var sh = helaian_(nama);
  var n = LAJUR[nama].length;
  var akhir = sh.getLastRow();
  if (akhir >= 2) sh.getRange(2, 1, akhir - 1, n).clearContent();
  if (senarai.length) {
    pastikanBaris_(sh, senarai.length + 1);
    sh.getRange(2, 1, senarai.length, n).setValues(senarai);
  }
}

function adalahTarikh_(v) {
  return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime());
}

function teks_(v) {
  if (v === null || v === undefined) return '';
  if (adalahTarikh_(v)) return v.toISOString();
  return String(v).trim();
}

/**
 * Nilai teks untuk ditulis ke Sheet. Awalan ' memaksa sel disimpan
 * sebagai teks: sifar di hadapan kekal, dan teks bermula dengan = + - @
 * tidak dianggap formula. Awalan ini tidak kelihatan dalam Sheet.
 */
function sel_(v) {
  var s = (v === null || v === undefined) ? '' : String(v);
  return s === '' ? '' : "'" + s;
}

function kodKursus_(v) {
  return String(v === null || v === undefined ? '' : v).trim().toUpperCase();
}

/** Matrik bersih: huruf besar, tanpa ruang. */
function bersihMatrik_(v) {
  return String(v === null || v === undefined ? '' : v).toUpperCase().replace(/\s+/g, '');
}

/** Kunci perbandingan matrik: "L20252005894" sama dengan "20252005894". */
function kunciMatrik_(v) {
  var s = bersihMatrik_(v);
  return s.charAt(0) === 'L' ? s.slice(1) : s;
}

function kunciKumpulan_(v) {
  return String(v === null || v === undefined ? '' : v).trim().toUpperCase().replace(/\s+/g, ' ');
}

/** Bandingan "semula jadi": K2 sebelum K10. */
function bandingSemulajadi_(a, b) {
  var pa = String(a).toUpperCase().match(/(\d+|\D+)/g) || [];
  var pb = String(b).toUpperCase().match(/(\d+|\D+)/g) || [];
  for (var i = 0; i < Math.min(pa.length, pb.length); i++) {
    var x = pa[i], y = pb[i];
    if (x === y) continue;
    var nx = /^\d+$/.test(x), ny = /^\d+$/.test(y);
    if (nx && ny) return Number(x) - Number(y);
    return x < y ? -1 : 1;
  }
  return pa.length - pb.length;
}

function bulat2_(x) {
  return Math.round((x + Number.EPSILON) * 100) / 100;
}

/** Markah rakan = (purata jumlah ÷ (bil. kriteria × skala maks)) × wajaran. */
function kiraMarkahRakan_(purataJumlah, bilKriteria, skalaMaks, wajaran) {
  var maks = bilKriteria * skalaMaks;
  if (!maks) return null;
  return bulat2_((purataJumlah / maks) * wajaran);
}

function parseJson_(v, lalai) {
  try {
    var x = JSON.parse(String(v || ''));
    return x === null || x === undefined ? lalai : x;
  } catch (e) {
    return lalai;
  }
}

// ===================================================================
// PEMBACA DATA
// ===================================================================

function bacaSemuaKursus_() {
  var hasil = [];
  bacaBaris_('Kursus').forEach(function (r, i) {
    var kod = kodKursus_(r[0]);
    if (!kod) return;
    var kriteria = parseJson_(r[5], []);
    if (!Array.isArray(kriteria)) kriteria = [];
    kriteria = kriteria.filter(function (c) { return c && c.id; }).map(function (c) {
      return { id: String(c.id), label: String(c.label || c.id), huraian: String(c.huraian || '') };
    });
    hasil.push({
      baris: i + 2,
      kod: kod,
      nama: teks_(r[1]),
      status: teks_(r[2]).toUpperCase() === 'BUKA' ? 'BUKA' : 'TUTUP',
      skala_maks: parseInt(r[3], 10) || 5,
      wajaran_markah: Number(r[4]) || 0,
      kriteria: kriteria,
      dicipta_pada: teks_(r[6])
    });
  });
  return hasil;
}

function cariKursus_(kod) {
  kod = kodKursus_(kod);
  if (!kod) return null;
  var semua = bacaSemuaKursus_();
  for (var i = 0; i < semua.length; i++) if (semua[i].kod === kod) return semua[i];
  return null;
}

function kursusWajib_(kod) {
  var k = cariKursus_(kod);
  if (!k) throw gagal_('Kursus tidak dijumpai.');
  return k;
}

function kursusBuka_(kod) {
  var k = kursusWajib_(kod);
  if (k.status !== 'BUKA') throw gagal_('Penilaian bagi kursus ini telah ditutup.', 'DITUTUP');
  if (!k.kriteria.length) throw gagal_('Kursus ini belum mempunyai kriteria penilaian. Sila hubungi pensyarah.');
  return k;
}

function bacaPelajar_(kod) {
  var hasil = [];
  bacaBaris_('Pelajar').forEach(function (r) {
    if (kodKursus_(r[0]) !== kod) return;
    var m = bersihMatrik_(r[1]);
    if (!m) return;
    hasil.push({ matrik: m, nama: teks_(r[2]), kumpulan: teks_(r[3]) });
  });
  return hasil;
}

/** Senarai kumpulan kursus: helaian Kumpulan + kumpulan yang muncul dalam senarai pelajar. */
function senaraiKumpulan_(kod, pelajar) {
  var peta = {};
  var hasil = [];
  bacaBaris_('Kumpulan').forEach(function (r) {
    if (kodKursus_(r[0]) !== kod) return;
    var k = teks_(r[1]);
    if (!k) return;
    var kk = kunciKumpulan_(k);
    if (peta[kk]) return;
    peta[kk] = { kumpulan: k, tajuk: teks_(r[2]) };
    hasil.push(peta[kk]);
  });
  (pelajar || []).forEach(function (p) {
    if (!p.kumpulan) return;
    var kk = kunciKumpulan_(p.kumpulan);
    if (peta[kk]) return;
    peta[kk] = { kumpulan: p.kumpulan, tajuk: '' };
    hasil.push(peta[kk]);
  });
  hasil.sort(function (a, b) { return bandingSemulajadi_(a.kumpulan, b.kumpulan); });
  return hasil;
}

function bacaPenilaian_(kod) {
  var hasil = [];
  bacaBaris_('Penilaian').forEach(function (r, i) {
    if (kodKursus_(r[1]) !== kod) return;
    var skor = parseJson_(r[6], {});
    if (!skor || typeof skor !== 'object' || Array.isArray(skor)) skor = {};
    hasil.push({
      baris: i + 2,
      masa: teks_(r[0]),
      matrik: bersihMatrik_(r[2]),
      nama: teks_(r[3]),
      kumpulan_penilai: teks_(r[4]),
      kumpulan_dinilai: teks_(r[5]),
      skor: skor,
      jumlah: Number(r[7]) || 0,
      komen: teks_(r[8])
    });
  });
  return hasil;
}

function cariPelajar_(pelajar, matrik) {
  var kunci = kunciMatrik_(matrik);
  if (!kunci) return null;
  for (var i = 0; i < pelajar.length; i++) {
    if (kunciMatrik_(pelajar[i].matrik) === kunci) return pelajar[i];
  }
  return null;
}

/** Kumpulan yang boleh dinilai oleh pelajar (bukan kumpulan sendiri). */
function kumpulanBolehDinilai_(semuaKumpulan, p) {
  if (!p.kumpulan) return semuaKumpulan.slice();
  var sendiri = kunciKumpulan_(p.kumpulan);
  return semuaKumpulan.filter(function (g) { return kunciKumpulan_(g.kumpulan) !== sendiri; });
}

// ===================================================================
// API AWAM
// ===================================================================

function apiGetCourses_() {
  return bacaSemuaKursus_()
    .filter(function (k) { return k.status === 'BUKA'; })
    .map(function (k) { return { kod: k.kod, nama: k.nama }; });
}

function apiLogin_(req) {
  var kursus = kursusBuka_(req.kod_kursus);
  var pelajar = bacaPelajar_(kursus.kod);
  var p = cariPelajar_(pelajar, req.matrik);
  if (!p) throw gagal_('Nombor matrik tidak dijumpai dalam kursus ini. Semak semula nombor matrik anda.', 'TIADA_PELAJAR');
  return profilPelajar_(kursus, p, senaraiKumpulan_(kursus.kod, pelajar), bacaPenilaian_(kursus.kod));
}

function profilPelajar_(kursus, p, semuaKumpulan, penilaian) {
  var kunci = kunciMatrik_(p.matrik);
  var sudah = {};
  penilaian.forEach(function (e) {
    if (kunciMatrik_(e.matrik) === kunci) sudah[kunciKumpulan_(e.kumpulan_dinilai)] = true;
  });
  var senarai = kumpulanBolehDinilai_(semuaKumpulan, p).map(function (g) {
    return { kumpulan: g.kumpulan, tajuk: g.tajuk, sudah: !!sudah[kunciKumpulan_(g.kumpulan)] };
  });
  return {
    kod_kursus: kursus.kod,
    nama_kursus: kursus.nama,
    matrik: p.matrik,
    nama: p.nama,
    kumpulan: p.kumpulan,
    skala_maks: kursus.skala_maks,
    kriteria: kursus.kriteria,
    kumpulan_list: senarai,
    bil_dinilai: senarai.filter(function (g) { return g.sudah; }).length,
    bil_jumlah: senarai.length
  };
}

/** Sahkan skor; pulangkan {skor, jumlah} atau baling ralat. */
function sahkanSkor_(skorMasuk, kriteria, skalaMaks) {
  if (!skorMasuk || typeof skorMasuk !== 'object' || Array.isArray(skorMasuk)) {
    throw gagal_('Skor tidak lengkap. Sila isi semua kriteria.');
  }
  var skor = {};
  var jumlah = 0;
  kriteria.forEach(function (c) {
    var v = skorMasuk[c.id];
    var n;
    if (typeof v === 'number') n = v;
    else if (typeof v === 'string' && /^\s*\d+\s*$/.test(v)) n = Number(v);
    else n = NaN;
    if (v === undefined || v === null || v === '') {
      throw gagal_('Sila beri skor untuk kriteria "' + c.label + '".');
    }
    if (!(n % 1 === 0) || n < 1 || n > skalaMaks) {
      throw gagal_('Skor untuk kriteria "' + c.label + '" mesti nombor bulat antara 1 hingga ' + skalaMaks + '.');
    }
    skor[c.id] = n;
    jumlah += n;
  });
  return { skor: skor, jumlah: jumlah };
}

function sahkanKomen_(komen) {
  if (komen === undefined || komen === null) return '';
  if (typeof komen !== 'string') throw gagal_('Komen tidak sah.');
  var s = komen.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (s.length > MAKS_KOMEN) throw gagal_('Komen terlalu panjang. Maksimum ' + MAKS_KOMEN + ' aksara.');
  return s;
}

function apiSubmit_(req) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw gagal_('Pelayan sedang sibuk. Sila tekan Hantar sekali lagi.');
  try {
    var kursus = kursusBuka_(req.kod_kursus);
    var pelajar = bacaPelajar_(kursus.kod);
    var p = cariPelajar_(pelajar, req.matrik);
    if (!p) throw gagal_('Nombor matrik tidak dijumpai dalam kursus ini.', 'TIADA_PELAJAR');

    var semuaKumpulan = senaraiKumpulan_(kursus.kod, pelajar);
    var kSasaran = kunciKumpulan_(req.kumpulan_dinilai);
    var sasaran = null;
    for (var i = 0; i < semuaKumpulan.length; i++) {
      if (kunciKumpulan_(semuaKumpulan[i].kumpulan) === kSasaran) { sasaran = semuaKumpulan[i]; break; }
    }
    if (!kSasaran || !sasaran) throw gagal_('Kumpulan yang dipilih tidak wujud dalam kursus ini.');
    if (p.kumpulan && kunciKumpulan_(p.kumpulan) === kSasaran) {
      throw gagal_('Anda tidak boleh menilai kumpulan sendiri.');
    }

    var sah = sahkanSkor_(req.skor, kursus.kriteria, kursus.skala_maks);
    var komen = sahkanKomen_(req.komen);

    var penilaian = bacaPenilaian_(kursus.kod);
    var kunci = kunciMatrik_(p.matrik);
    for (var j = 0; j < penilaian.length; j++) {
      if (kunciMatrik_(penilaian[j].matrik) === kunci && kunciKumpulan_(penilaian[j].kumpulan_dinilai) === kSasaran) {
        throw gagal_('Anda sudah menilai Kumpulan ' + sasaran.kumpulan + '. Penilaian tidak boleh diubah selepas dihantar.', 'SUDAH_DINILAI');
      }
    }

    tambahBaris_('Penilaian', [
      new Date(),
      sel_(kursus.kod),
      sel_(p.matrik),
      sel_(p.nama),
      sel_(p.kumpulan),
      sel_(sasaran.kumpulan),
      sel_(JSON.stringify(sah.skor)),
      sah.jumlah,
      sel_(komen)
    ]);
    SpreadsheetApp.flush();

    penilaian.push({ matrik: p.matrik, kumpulan_dinilai: sasaran.kumpulan });
    return {
      mesej: 'Penilaian untuk Kumpulan ' + sasaran.kumpulan + ' berjaya dihantar.',
      profil: profilPelajar_(kursus, p, semuaKumpulan, penilaian)
    };
  } finally {
    lock.releaseLock();
  }
}

// ===================================================================
// ADMIN: LOG MASUK & TOKEN
// ===================================================================

function apiAdminLogin_(req) {
  var cache = CacheService.getScriptCache();
  var gagalSebelum = Number(cache.get('admin_gagal') || 0);
  if (gagalSebelum >= MAKS_CUBAAN_ADMIN) {
    throw gagal_('Terlalu banyak cubaan log masuk yang salah. Sila cuba semula selepas 15 minit.');
  }
  var sebenar = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD');
  if (!sebenar) throw gagal_('Kata laluan admin belum ditetapkan. Jalankan setup() dalam Apps Script.');
  if (String(req.password === undefined || req.password === null ? '' : req.password) !== String(sebenar)) {
    cache.put('admin_gagal', String(gagalSebelum + 1), TEMPOH_SEKATAN_SAAT);
    throw gagal_('Kata laluan salah.');
  }
  cache.remove('admin_gagal');
  var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  cache.put('tok_' + token, '1', TEMPOH_TOKEN_SAAT);
  return { token: token, tamat_dalam_saat: TEMPOH_TOKEN_SAAT };
}

function semakToken_(token) {
  var t = String(token || '');
  if (!/^[a-f0-9]{64}$/i.test(t) || CacheService.getScriptCache().get('tok_' + t) !== '1') {
    throw gagal_('Sesi admin telah tamat. Sila log masuk semula.', 'SESI_TAMAT');
  }
}

function apiAdminLogout_(req) {
  CacheService.getScriptCache().remove('tok_' + String(req.token || ''));
  return { mesej: 'Anda telah log keluar.' };
}

// ===================================================================
// ADMIN: KURSUS
// ===================================================================

function apiAdminCourses_() {
  var pelajar = bacaBaris_('Pelajar');
  var penilaian = bacaBaris_('Penilaian');
  return bacaSemuaKursus_().map(function (k) {
    return {
      kod: k.kod,
      nama: k.nama,
      status: k.status,
      skala_maks: k.skala_maks,
      wajaran_markah: k.wajaran_markah,
      kriteria: k.kriteria,
      bil_pelajar: pelajar.filter(function (r) { return kodKursus_(r[0]) === k.kod && bersihMatrik_(r[1]); }).length,
      bil_penilaian: penilaian.filter(function (r) { return kodKursus_(r[1]) === k.kod; }).length
    };
  });
}

function apiSetStatus_(req) {
  var status = String(req.status || '').toUpperCase();
  if (status !== 'BUKA' && status !== 'TUTUP') throw gagal_('Status mesti BUKA atau TUTUP.');
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw gagal_('Pelayan sedang sibuk. Sila cuba lagi.');
  try {
    var k = kursusWajib_(req.kod_kursus);
    if (status === 'BUKA' && !k.kriteria.length) throw gagal_('Tambah sekurang-kurangnya satu kriteria sebelum membuka penilaian.');
    helaian_('Kursus').getRange(k.baris, 3).setValue(status);
    SpreadsheetApp.flush();
    return { kod: k.kod, status: status };
  } finally {
    lock.releaseLock();
  }
}

function sahkanKursusMasuk_(m) {
  if (!m || typeof m !== 'object') throw gagal_('Maklumat kursus tidak lengkap.');
  var kod = kodKursus_(m.kod_kursus);
  if (!/^[A-Z0-9][A-Z0-9_\-]{1,29}$/.test(kod)) {
    throw gagal_('Kod kursus mesti 2 hingga 30 aksara: huruf, nombor, - atau _ sahaja (tanpa ruang).');
  }
  var nama = String(m.nama_kursus || '').trim();
  if (!nama || nama.length > 120) throw gagal_('Nama kursus wajib diisi (maksimum 120 aksara).');
  var skala = Number(m.skala_maks);
  if (!(skala % 1 === 0) || skala < SKALA_MIN || skala > SKALA_MAKS) {
    throw gagal_('Skala maksimum mesti nombor bulat antara ' + SKALA_MIN + ' hingga ' + SKALA_MAKS + '.');
  }
  var wajaran = Number(m.wajaran_markah);
  if (!isFinite(wajaran) || wajaran <= 0 || wajaran > 100) throw gagal_('Wajaran markah mesti nombor lebih daripada 0 hingga 100.');
  if (!Array.isArray(m.kriteria) || !m.kriteria.length) throw gagal_('Sekurang-kurangnya satu kriteria diperlukan.');
  if (m.kriteria.length > MAKS_KRITERIA) throw gagal_('Maksimum ' + MAKS_KRITERIA + ' kriteria.');
  var dilihat = {};
  var kriteria = m.kriteria.map(function (c, i) {
    var label = String((c && c.label) || '').trim();
    var id = String((c && c.id) || '').trim().toLowerCase();
    var huraian = String((c && c.huraian) || '').trim();
    if (!label || label.length > 80) throw gagal_('Kriteria ' + (i + 1) + ': label wajib diisi (maksimum 80 aksara).');
    if (!/^[a-z0-9_]{1,30}$/.test(id)) throw gagal_('Kriteria ' + (i + 1) + ': ID mesti huruf kecil, nombor atau _ sahaja.');
    if (dilihat[id]) throw gagal_('ID kriteria "' + id + '" berulang. Setiap kriteria perlu ID berbeza.');
    if (huraian.length > 200) throw gagal_('Kriteria ' + (i + 1) + ': huraian maksimum 200 aksara.');
    dilihat[id] = true;
    return { id: id, label: label, huraian: huraian };
  });
  return { kod: kod, nama: nama, skala_maks: skala, wajaran_markah: wajaran, kriteria: kriteria };
}

/**
 * Tambah kursus baharu (req.baru = true) atau sunting kursus sedia ada.
 * Selepas ada penilaian, skala dan senarai ID kriteria dikunci.
 */
function apiSaveCourse_(req) {
  var data = sahkanKursusMasuk_(req.kursus);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw gagal_('Pelayan sedang sibuk. Sila cuba lagi.');
  try {
    var sedia = cariKursus_(data.kod);
    var kriteriaJson = sel_(JSON.stringify(data.kriteria));
    if (req.baru) {
      if (sedia) throw gagal_('Kod kursus ' + data.kod + ' sudah wujud. Gunakan kod lain.');
      tambahBaris_('Kursus', [sel_(data.kod), sel_(data.nama), 'TUTUP', data.skala_maks, data.wajaran_markah, kriteriaJson, new Date()]);
    } else {
      if (!sedia) throw gagal_('Kursus tidak dijumpai.');
      var bilPenilaian = bacaPenilaian_(sedia.kod).length;
      if (bilPenilaian > 0) {
        var idLama = sedia.kriteria.map(function (c) { return c.id; }).sort().join('|');
        var idBaru = data.kriteria.map(function (c) { return c.id; }).sort().join('|');
        if (idLama !== idBaru || sedia.skala_maks !== data.skala_maks) {
          throw gagal_('Kursus ini sudah mempunyai ' + bilPenilaian + ' penilaian, jadi kriteria dan skala tidak boleh ditambah, dibuang atau diubah. Anda masih boleh mengubah nama kursus, wajaran, label dan huraian kriteria.');
        }
      }
      helaian_('Kursus').getRange(sedia.baris, 1, 1, 6).setValues([[
        sel_(data.kod), sel_(data.nama), sedia.status, data.skala_maks, data.wajaran_markah, kriteriaJson
      ]]);
    }
    SpreadsheetApp.flush();
    return { kod: data.kod, mesej: req.baru ? 'Kursus ' + data.kod + ' dicipta (status TUTUP).' : 'Kursus ' + data.kod + ' dikemas kini.' };
  } finally {
    lock.releaseLock();
  }
}

/** Padam kursus berserta pelajar, kumpulan dan penilaiannya. */
function apiDeleteCourse_(req) {
  var kod = kodKursus_(req.kod_kursus);
  if (!kod || kodKursus_(req.pengesahan) !== kod) throw gagal_('Taip kod kursus dengan tepat untuk mengesahkan pemadaman.');
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw gagal_('Pelayan sedang sibuk. Sila cuba lagi.');
  try {
    var k = kursusWajib_(kod);
    padamBarisKursus_(kod);
    SpreadsheetApp.flush();
    return { mesej: 'Kursus ' + k.kod + ' dan semua datanya telah dipadam.' };
  } finally {
    lock.releaseLock();
  }
}

function padamBarisKursus_(kod) {
  var lajurKod = { Kursus: 0, Pelajar: 0, Kumpulan: 0, Penilaian: 1 };
  Object.keys(lajurKod).forEach(function (nama) {
    var baris = bacaBaris_(nama);
    var sh = helaian_(nama);
    for (var i = baris.length - 1; i >= 0; i--) {
      if (kodKursus_(baris[i][lajurKod[nama]]) === kod) sh.deleteRow(i + 2);
    }
  });
}

// ===================================================================
// ADMIN: IMPORT CSV
// ===================================================================

/** Penghurai CSV ringkas: sokong petikan, koma/titik koma/tab, BOM dan CRLF. */
function huraiCsv_(teks) {
  var s = String(teks || '').replace(/^﻿/, '');
  var barisPertama = s.split(/\r?\n/)[0] || '';
  var pemisah = ',';
  var bil = { ',': (barisPertama.match(/,/g) || []).length, ';': (barisPertama.match(/;/g) || []).length, '\t': (barisPertama.match(/\t/g) || []).length };
  if (bil['\t'] > bil[','] && bil['\t'] >= bil[';']) pemisah = '\t';
  else if (bil[';'] > bil[',']) pemisah = ';';

  var baris = [], medan = [], sel = '', dalamPetikan = false;
  for (var i = 0; i < s.length; i++) {
    var ch = s.charAt(i);
    if (dalamPetikan) {
      if (ch === '"') {
        if (s.charAt(i + 1) === '"') { sel += '"'; i++; } else { dalamPetikan = false; }
      } else {
        sel += ch;
      }
    } else if (ch === '"') {
      dalamPetikan = true;
    } else if (ch === pemisah) {
      medan.push(sel); sel = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s.charAt(i + 1) === '\n') i++;
      medan.push(sel); baris.push(medan); medan = []; sel = '';
    } else {
      sel += ch;
    }
  }
  if (sel !== '' || medan.length) { medan.push(sel); baris.push(medan); }
  return baris
    .map(function (r) { return r.map(function (x) { return String(x).trim(); }); })
    .filter(function (r) { return r.some(function (x) { return x !== ''; }); });
}

/**
 * Tukar baris CSV kepada objek mengikut tajuk (jika ada) atau
 * mengikut susunan lajur lalai.
 */
function petaCsv_(baris, lajurLalai, alias) {
  if (!baris.length) return { rekod: [], adaTajuk: false };
  var normal = function (x) { return String(x).toLowerCase().replace(/[\s.]+/g, '_').replace(/^_+|_+$/g, ''); };
  var tajuk = baris[0].map(normal);
  var indeks = {};
  tajuk.forEach(function (t, i) {
    var nama = alias[t] || t;
    if (lajurLalai.indexOf(nama) >= 0 && indeks[nama] === undefined) indeks[nama] = i;
  });
  var adaTajuk = Object.keys(indeks).length >= 2;
  var mula = adaTajuk ? 1 : 0;
  if (!adaTajuk) lajurLalai.forEach(function (n, i) { indeks[n] = i; });
  var rekod = [];
  for (var r = mula; r < baris.length; r++) {
    var o = { _baris: r + 1 };
    lajurLalai.forEach(function (n) { o[n] = indeks[n] === undefined ? '' : (baris[r][indeks[n]] || ''); });
    rekod.push(o);
  }
  return { rekod: rekod, adaTajuk: adaTajuk };
}

var ALIAS_CSV = {
  kod: 'kod_kursus', kursus: 'kod_kursus', kod_subjek: 'kod_kursus',
  no_matrik: 'matrik', nombor_matrik: 'matrik', no_matriks: 'matrik', matriks: 'matrik',
  nama_pelajar: 'nama', name: 'nama',
  kump: 'kumpulan', group: 'kumpulan', kumpulan_pembentangan: 'kumpulan',
  tajuk_pembentangan: 'tajuk', title: 'tajuk'
};

function lontarRalatImport_(ralat) {
  if (!ralat.length) return;
  var tunjuk = ralat.slice(0, 10).join('\n');
  if (ralat.length > 10) tunjuk += '\n… dan ' + (ralat.length - 10) + ' ralat lain.';
  throw gagal_('Import dibatalkan. Tiada data diubah.\n' + tunjuk);
}

function apiImportRoster_(req) {
  var kursus = kursusWajib_(req.kod_kursus);
  var peta = petaCsv_(huraiCsv_(req.csv), LAJUR.Pelajar, ALIAS_CSV);
  if (!peta.rekod.length) throw gagal_('Tiada baris data dalam CSV.');
  var ralat = [], dilihat = {}, baru = [], kumpulan = {};
  peta.rekod.forEach(function (o) {
    var kod = kodKursus_(o.kod_kursus);
    var m = bersihMatrik_(o.matrik);
    var nama = String(o.nama).trim();
    var kump = String(o.kumpulan).trim();
    if (kod && kod !== kursus.kod) { ralat.push('Baris ' + o._baris + ': kod kursus "' + kod + '" bukan ' + kursus.kod + '.'); return; }
    if (!m) { ralat.push('Baris ' + o._baris + ': nombor matrik kosong.'); return; }
    if (!/^[A-Z0-9\-\/]{2,30}$/.test(m)) { ralat.push('Baris ' + o._baris + ': nombor matrik "' + m + '" tidak sah.'); return; }
    if (!nama) { ralat.push('Baris ' + o._baris + ': nama kosong.'); return; }
    if (nama.length > 120) { ralat.push('Baris ' + o._baris + ': nama terlalu panjang.'); return; }
    if (kump.length > 40) { ralat.push('Baris ' + o._baris + ': nama kumpulan terlalu panjang.'); return; }
    var kunci = kunciMatrik_(m);
    if (dilihat[kunci]) { ralat.push('Baris ' + o._baris + ': matrik ' + m + ' berulang (sama dengan baris ' + dilihat[kunci] + ').'); return; }
    dilihat[kunci] = o._baris;
    if (kump) kumpulan[kunciKumpulan_(kump)] = true;
    baru.push([sel_(kursus.kod), sel_(m), sel_(nama), sel_(kump)]);
  });
  lontarRalatImport_(ralat);

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw gagal_('Pelayan sedang sibuk. Sila cuba lagi.');
  try {
    var kekal = bacaBaris_('Pelajar')
      .filter(function (r) { return kodKursus_(r[0]) !== kursus.kod && teks_(r[0]) !== ''; })
      .map(function (r) { return [sel_(teks_(r[0])), sel_(teks_(r[1])), sel_(teks_(r[2])), sel_(teks_(r[3]))]; });
    tulisSemula_('Pelajar', kekal.concat(baru));
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return {
    bil: baru.length,
    bil_kumpulan: Object.keys(kumpulan).length,
    mesej: baru.length + ' pelajar diimport untuk ' + kursus.kod + ' (' + Object.keys(kumpulan).length + ' kumpulan).'
  };
}

function apiImportGroups_(req) {
  var kursus = kursusWajib_(req.kod_kursus);
  var peta = petaCsv_(huraiCsv_(req.csv), LAJUR.Kumpulan, ALIAS_CSV);
  if (!peta.rekod.length) throw gagal_('Tiada baris data dalam CSV.');
  var ralat = [], dilihat = {}, baru = [];
  peta.rekod.forEach(function (o) {
    var kod = kodKursus_(o.kod_kursus);
    var k = String(o.kumpulan).trim();
    var tajuk = String(o.tajuk).trim();
    if (kod && kod !== kursus.kod) { ralat.push('Baris ' + o._baris + ': kod kursus "' + kod + '" bukan ' + kursus.kod + '.'); return; }
    if (!k) { ralat.push('Baris ' + o._baris + ': nama kumpulan kosong.'); return; }
    if (k.length > 40) { ralat.push('Baris ' + o._baris + ': nama kumpulan terlalu panjang.'); return; }
    if (tajuk.length > 200) { ralat.push('Baris ' + o._baris + ': tajuk terlalu panjang (maksimum 200 aksara).'); return; }
    var kk = kunciKumpulan_(k);
    if (dilihat[kk]) { ralat.push('Baris ' + o._baris + ': kumpulan ' + k + ' berulang.'); return; }
    dilihat[kk] = true;
    baru.push([sel_(kursus.kod), sel_(k), sel_(tajuk)]);
  });
  lontarRalatImport_(ralat);

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw gagal_('Pelayan sedang sibuk. Sila cuba lagi.');
  try {
    var kekal = bacaBaris_('Kumpulan')
      .filter(function (r) { return kodKursus_(r[0]) !== kursus.kod && teks_(r[0]) !== ''; })
      .map(function (r) { return [sel_(teks_(r[0])), sel_(teks_(r[1])), sel_(teks_(r[2]))]; });
    tulisSemula_('Kumpulan', kekal.concat(baru));
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return { bil: baru.length, mesej: baru.length + ' kumpulan diimport untuk ' + kursus.kod + '.' };
}

// ===================================================================
// ADMIN: KEPUTUSAN
// ===================================================================

function apiGetResults_(req) {
  var kursus = kursusWajib_(req.kod_kursus);
  var pelajar = bacaPelajar_(kursus.kod);
  var kumpulan = senaraiKumpulan_(kursus.kod, pelajar);
  var penilaian = bacaPenilaian_(kursus.kod);
  var kira = kiraKeputusan_(kursus, pelajar, kumpulan, penilaian);
  return {
    kursus: {
      kod: kursus.kod, nama: kursus.nama, status: kursus.status, skala_maks: kursus.skala_maks,
      wajaran_markah: kursus.wajaran_markah, kriteria: kursus.kriteria
    },
    pelajar: pelajar,
    kumpulan: kumpulan,
    penilaian: penilaian.map(function (e) {
      return {
        masa: e.masa, matrik: e.matrik, nama: e.nama, kumpulan_penilai: e.kumpulan_penilai,
        kumpulan_dinilai: e.kumpulan_dinilai, skor: e.skor, jumlah: e.jumlah, komen: e.komen
      };
    }),
    ringkasan: kira.ringkasan,
    belum: kira.belum,
    luar_biasa: kira.luar_biasa,
    statistik: kira.statistik
  };
}

/** Pengiraan tulen (tanpa akses Sheet) supaya mudah diuji. */
function kiraKeputusan_(kursus, pelajar, kumpulan, penilaian) {
  var bilKriteria = kursus.kriteria.length;
  var jumlahMaks = bilKriteria * kursus.skala_maks;

  var ringkasan = kumpulan.map(function (g) {
    var kk = kunciKumpulan_(g.kumpulan);
    var evs = penilaian.filter(function (e) { return kunciKumpulan_(e.kumpulan_dinilai) === kk; });
    var layak = pelajar.filter(function (p) { return !p.kumpulan || kunciKumpulan_(p.kumpulan) !== kk; }).length;
    var purataKriteria = {};
    kursus.kriteria.forEach(function (c) {
      var nilai = evs.map(function (e) { return Number(e.skor[c.id]); }).filter(function (n) { return isFinite(n) && n > 0; });
      purataKriteria[c.id] = nilai.length ? bulat2_(nilai.reduce(function (a, b) { return a + b; }, 0) / nilai.length) : null;
    });
    var purata = evs.length ? evs.reduce(function (a, e) { return a + e.jumlah; }, 0) / evs.length : null;
    return {
      kumpulan: g.kumpulan,
      tajuk: g.tajuk,
      bil_penilai: evs.length,
      bil_layak: layak,
      purata_kriteria: purataKriteria,
      purata_jumlah: purata === null ? null : bulat2_(purata),
      jumlah_maks: jumlahMaks,
      markah_rakan: purata === null ? null : kiraMarkahRakan_(purata, bilKriteria, kursus.skala_maks, kursus.wajaran_markah),
      wajaran_markah: kursus.wajaran_markah,
      bil_komen: evs.filter(function (e) { return e.komen; }).length
    };
  });

  var ikutPenilai = {};
  penilaian.forEach(function (e) {
    var k = kunciMatrik_(e.matrik);
    (ikutPenilai[k] = ikutPenilai[k] || []).push(e);
  });

  var belum = [];
  var bilSelesai = 0;
  pelajar.forEach(function (p) {
    var boleh = kumpulanBolehDinilai_(kumpulan, p);
    var sudah = {};
    (ikutPenilai[kunciMatrik_(p.matrik)] || []).forEach(function (e) { sudah[kunciKumpulan_(e.kumpulan_dinilai)] = true; });
    var tinggal = boleh.filter(function (g) { return !sudah[kunciKumpulan_(g.kumpulan)]; }).map(function (g) { return g.kumpulan; });
    if (tinggal.length) {
      belum.push({ matrik: p.matrik, nama: p.nama, kumpulan: p.kumpulan, belum: tinggal, bil_belum: tinggal.length, bil_layak: boleh.length });
    } else {
      bilSelesai++;
    }
  });

  var luarBiasa = [];
  Object.keys(ikutPenilai).forEach(function (k) {
    var evs = ikutPenilai[k];
    var nilai = [];
    evs.forEach(function (e) {
      kursus.kriteria.forEach(function (c) { if (e.skor[c.id] !== undefined) nilai.push(Number(e.skor[c.id])); });
    });
    if (!nilai.length) return;
    var pertama = nilai[0];
    var seragam = nilai.every(function (n) { return n === pertama; });
    if (!seragam) return;
    var p = cariPelajar_(pelajar, evs[0].matrik);
    var ekstrem = pertama === 1 || pertama === kursus.skala_maks;
    luarBiasa.push({
      matrik: evs[0].matrik,
      nama: evs[0].nama,
      kumpulan: evs[0].kumpulan_penilai,
      nilai: pertama,
      ekstrem: ekstrem,
      corak: 'Semua ' + pertama,
      bil_dinilai: evs.length,
      bil_layak: p ? kumpulanBolehDinilai_(kumpulan, p).length : null,
      kumpulan_dinilai: evs.map(function (e) { return e.kumpulan_dinilai; })
    });
  });
  luarBiasa.sort(function (a, b) {
    if (a.ekstrem !== b.ekstrem) return a.ekstrem ? -1 : 1;
    return b.bil_dinilai - a.bil_dinilai;
  });

  return {
    ringkasan: ringkasan,
    belum: belum,
    luar_biasa: luarBiasa,
    statistik: {
      bil_pelajar: pelajar.length,
      bil_selesai: bilSelesai,
      bil_kumpulan: kumpulan.length,
      bil_penilaian: penilaian.length
    }
  };
}

function apiDeleteEvaluation_(req) {
  var kod = kodKursus_(req.kod_kursus);
  var kunci = kunciMatrik_(req.matrik);
  var kk = kunciKumpulan_(req.kumpulan_dinilai);
  if (!kod || !kunci || !kk) throw gagal_('Maklumat penilaian tidak lengkap.');
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw gagal_('Pelayan sedang sibuk. Sila cuba lagi.');
  try {
    var baris = bacaBaris_('Penilaian');
    var sh = helaian_('Penilaian');
    var dipadam = 0;
    for (var i = baris.length - 1; i >= 0; i--) {
      if (kodKursus_(baris[i][1]) === kod && kunciMatrik_(baris[i][2]) === kunci && kunciKumpulan_(baris[i][5]) === kk) {
        sh.deleteRow(i + 2);
        dipadam++;
      }
    }
    if (!dipadam) throw gagal_('Penilaian tidak dijumpai. Mungkin telah dipadam. Tekan Muat semula.');
    SpreadsheetApp.flush();
    return { dipadam: dipadam, mesej: 'Penilaian dipadam. Pelajar boleh menilai kumpulan itu semula.' };
  } finally {
    lock.releaseLock();
  }
}

// ===================================================================
// UJIAN — jalankan testAll() dari editor Apps Script
// Ujian mencipta kursus sementara UJIAN-xxxx dan memadamnya selepas selesai.
// ===================================================================

function testAll() {
  var kod = 'UJIAN-' + new Date().getTime();
  var hasil = [];
  function semak(nama, syarat, butiran) {
    hasil.push({ nama: nama, lulus: !!syarat, butiran: butiran || '' });
  }
  function jangkaGagal(nama, fn, padanan) {
    try {
      fn();
      semak(nama, false, 'Sepatutnya ditolak tetapi diterima.');
    } catch (e) {
      var ok = e && e.pengguna && (!padanan || e.message.toLowerCase().indexOf(padanan.toLowerCase()) >= 0);
      semak(nama, ok, e && e.message);
    }
  }
  function hantar(matrik, kumpulan, skor, komen) {
    return apiSubmit_({ kod_kursus: kod, matrik: matrik, kumpulan_dinilai: kumpulan, skor: skor, komen: komen });
  }

  try {
    // --- Sediakan data ujian ---
    apiSaveCourse_({ baru: true, kursus: {
      kod_kursus: kod, nama_kursus: 'Kursus Ujian Automatik', skala_maks: 5, wajaran_markah: 10,
      kriteria: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }]
    } });
    apiImportRoster_({ kod_kursus: kod, csv: [
      'kod_kursus,matrik,nama,kumpulan',
      kod + ',L20250000001,Ali,K1',
      kod + ',20250000002,Bala,K2',
      kod + ',L20250000003,Chong,K3',
      kod + ',20250000004,Dina,',
      kod + ',00123,Esah,K1'
    ].join('\n') });
    apiImportGroups_({ kod_kursus: kod, csv: [
      'kod_kursus,kumpulan,tajuk',
      kod + ',K1,Tajuk Satu',
      kod + ',K2,"Tajuk Dua, dengan koma"',
      kod + ',K3,Tajuk Tiga'
    ].join('\n') });
    var sah = { a: 4, b: 5, c: 3 };

    // --- Kursus TUTUP ---
    jangkaGagal('Log masuk ditolak apabila kursus TUTUP', function () { apiLogin_({ kod_kursus: kod, matrik: 'L20250000001' }); }, 'ditutup');
    jangkaGagal('Hantaran ditolak apabila kursus TUTUP', function () { hantar('L20250000001', 'K2', sah); }, 'ditutup');
    semak('Kursus TUTUP tidak disenaraikan dalam getCourses', !apiGetCourses_().some(function (k) { return k.kod === kod; }));
    apiSetStatus_({ kod_kursus: kod, status: 'BUKA' });
    semak('Kursus BUKA disenaraikan dalam getCourses', apiGetCourses_().some(function (k) { return k.kod === kod; }));

    // --- Log masuk ---
    var p = apiLogin_({ kod_kursus: kod, matrik: 'L20250000001' });
    semak('Log masuk sah: nama dan kumpulan betul', p.nama === 'Ali' && p.kumpulan === 'K1', p.nama + ' / ' + p.kumpulan);
    semak('Kumpulan sendiri tidak disenaraikan', p.kumpulan_list.length === 2 && !p.kumpulan_list.some(function (g) { return g.kumpulan === 'K1'; }),
      p.kumpulan_list.map(function (g) { return g.kumpulan; }).join(','));
    semak('Tajuk kumpulan dengan koma diimport betul', p.kumpulan_list[0].tajuk === 'Tajuk Dua, dengan koma', p.kumpulan_list[0].tajuk);
    jangkaGagal('Log masuk dengan matrik tidak wujud ditolak', function () { apiLogin_({ kod_kursus: kod, matrik: 'L99999999999' }); }, 'tidak dijumpai');
    jangkaGagal('Log masuk dengan matrik kosong ditolak', function () { apiLogin_({ kod_kursus: kod, matrik: '' }); }, 'tidak dijumpai');
    jangkaGagal('Log masuk ke kursus tidak wujud ditolak', function () { apiLogin_({ kod_kursus: 'TIADA-KURSUS-INI', matrik: 'L20250000001' }); }, 'tidak dijumpai');

    // --- Normalisasi matrik ---
    semak('Matrik tanpa "L" diterima', apiLogin_({ kod_kursus: kod, matrik: '20250000001' }).nama === 'Ali');
    semak('Matrik huruf kecil dan berruang diterima', apiLogin_({ kod_kursus: kod.toLowerCase(), matrik: ' l2025 0000 001 ' }).nama === 'Ali');
    semak('Matrik dengan "L" padan rekod tanpa "L"', apiLogin_({ kod_kursus: kod, matrik: 'L20250000002' }).nama === 'Bala');
    semak('Sifar di hadapan matrik dikekalkan', apiLogin_({ kod_kursus: kod, matrik: '00123' }).matrik === '00123');

    // --- Pelajar tanpa kumpulan ---
    semak('Pelajar tanpa kumpulan boleh menilai semua kumpulan', apiLogin_({ kod_kursus: kod, matrik: '20250000004' }).kumpulan_list.length === 3);

    // --- Kumpulan sendiri ---
    jangkaGagal('Menilai kumpulan sendiri ditolak', function () { hantar('L20250000001', 'K1', sah); }, 'sendiri');
    jangkaGagal('Menilai kumpulan sendiri (huruf kecil) ditolak', function () { hantar('20250000001', 'k1', sah); }, 'sendiri');
    jangkaGagal('Kumpulan tidak wujud ditolak', function () { hantar('L20250000001', 'K99', sah); }, 'tidak wujud');

    // --- Skor tidak sah ---
    jangkaGagal('Skor 6 (melebihi skala) ditolak', function () { hantar('L20250000001', 'K2', { a: 6, b: 5, c: 3 }); }, 'antara 1 hingga 5');
    jangkaGagal('Skor 0 ditolak', function () { hantar('L20250000001', 'K2', { a: 0, b: 5, c: 3 }); }, 'antara 1 hingga 5');
    jangkaGagal('Skor perpuluhan ditolak', function () { hantar('L20250000001', 'K2', { a: 3.5, b: 5, c: 3 }); }, 'nombor bulat');
    jangkaGagal('Skor bukan nombor ditolak', function () { hantar('L20250000001', 'K2', { a: 'abc', b: 5, c: 3 }); }, 'nombor bulat');
    jangkaGagal('Kriteria tidak diisi ditolak', function () { hantar('L20250000001', 'K2', { a: 4, b: 5 }); }, 'sila beri skor');
    jangkaGagal('Komen melebihi 500 aksara ditolak', function () { hantar('L20250000001', 'K2', sah, new Array(502).join('x')); }, 'terlalu panjang');

    // --- Hantaran sah & berganda ---
    var r1 = hantar('L20250000001', 'K2', sah, '=HYPERLINK("http://contoh")');
    semak('Hantaran sah diterima', r1 && r1.profil && r1.profil.bil_dinilai === 1, r1 && r1.mesej);
    jangkaGagal('Hantaran berganda ditolak', function () { hantar('L20250000001', 'K2', sah); }, 'sudah menilai');
    jangkaGagal('Hantaran berganda (matrik tanpa L) ditolak', function () { hantar('20250000001', 'k2', sah); }, 'sudah menilai');

    // --- Pengiraan markah ---
    hantar('L20250000003', 'K2', { a: 5, b: 5, c: 5 });           // jumlah 15
    hantar('20250000004', 'K2', { a: 3, b: 3, c: 3 }, 'Boleh diperbaiki'); // jumlah 9
    hantar('L20250000003', 'K1', { a: 5, b: 5, c: 5 });           // Chong: semua 5
    var keputusan = apiGetResults_({ kod_kursus: kod });
    var k2 = keputusan.ringkasan.filter(function (g) { return g.kumpulan === 'K2'; })[0];
    semak('Bilangan penilai K2 = 3', k2.bil_penilai === 3, String(k2.bil_penilai));
    semak('Bilangan layak menilai K2 = 4', k2.bil_layak === 4, String(k2.bil_layak));
    semak('Purata jumlah K2 = 12', k2.purata_jumlah === 12, String(k2.purata_jumlah));
    semak('Purata kriteria A untuk K2 = 4', k2.purata_kriteria.a === 4, String(k2.purata_kriteria.a));
    semak('Markah rakan K2 = 8 (12/15 × 10)', k2.markah_rakan === 8, String(k2.markah_rakan));
    semak('Formula markah: 13.5/15 × 10 = 9', kiraMarkahRakan_(13.5, 3, 5, 10) === 9);
    semak('Formula markah: 34/3 ÷ 15 × 10 = 7.56', kiraMarkahRakan_(34 / 3, 3, 5, 10) === 7.56);
    semak('Formula markah: 17/20 × 15 = 12.75', kiraMarkahRakan_(17, 4, 5, 15) === 12.75);
    semak('Kumpulan tanpa penilaian: markah kosong',
      keputusan.ringkasan.filter(function (g) { return g.kumpulan === 'K3'; })[0].markah_rakan === null);
    semak('Penilai luar biasa (semua 5) dikesan',
      keputusan.luar_biasa.some(function (x) { return kunciMatrik_(x.matrik) === '20250000003' && x.ekstrem; }));
    semak('Pelajar belum menilai disenaraikan',
      keputusan.belum.some(function (x) { return x.nama === 'Bala' && x.bil_belum === 2; }));
    var komen = keputusan.penilaian.filter(function (e) { return e.nama === 'Ali'; })[0].komen;
    semak('Komen bermula "=" disimpan sebagai teks', komen === '=HYPERLINK("http://contoh")', komen);

    // --- Kunci kriteria selepas ada penilaian ---
    jangkaGagal('Menukar kriteria selepas ada penilaian ditolak', function () {
      apiSaveCourse_({ kursus: { kod_kursus: kod, nama_kursus: 'X', skala_maks: 5, wajaran_markah: 10,
        kriteria: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] } });
    }, 'tidak boleh');

    // --- Padam penilaian → boleh menilai semula ---
    apiDeleteEvaluation_({ kod_kursus: kod, matrik: '20250000001', kumpulan_dinilai: 'K2' });
    var semula = hantar('L20250000001', 'K2', { a: 2, b: 2, c: 2 });
    semak('Selepas dipadam, pelajar boleh menilai semula', semula && semula.profil.bil_dinilai === 1);

    // --- Token admin ---
    jangkaGagal('Tindakan admin tanpa token ditolak', function () { proses_({ action: 'getResults', kod_kursus: kod }); }, 'sesi admin');
    jangkaGagal('Tindakan admin dengan token palsu ditolak', function () {
      proses_({ action: 'getResults', kod_kursus: kod, token: new Array(65).join('a') });
    }, 'sesi admin');
    jangkaGagal('Kata laluan admin salah ditolak', function () { apiAdminLogin_({ password: 'bukan-kata-laluan-ini' }); }, 'salah');
    CacheService.getScriptCache().remove('admin_gagal');

    // --- Laluan JSON penuh melalui doPost ---
    var out = JSON.parse(doPost({ postData: { contents: JSON.stringify({ action: 'getCourses' }) } }).getContent());
    semak('doPost memulangkan {ok:true, data}', out.ok === true && Array.isArray(out.data));
    var outSalah = JSON.parse(doPost({ postData: { contents: 'bukan json' } }).getContent());
    semak('doPost memulangkan {ok:false, error} untuk permintaan rosak', outSalah.ok === false && typeof outSalah.error === 'string');

    // --- Tutup semula ---
    apiSetStatus_({ kod_kursus: kod, status: 'TUTUP' });
    jangkaGagal('Hantaran ditolak selepas kursus ditutup semula', function () { hantar('20250000004', 'K1', sah); }, 'ditutup');
  } catch (e) {
    semak('Ralat tidak dijangka', false, e && e.stack ? e.stack : String(e));
  } finally {
    try { padamBarisKursus_(kod); } catch (x) { semak('Pembersihan data ujian', false, String(x)); }
  }

  var gagal = hasil.filter(function (h) { return !h.lulus; });
  hasil.forEach(function (h) {
    Logger.log((h.lulus ? 'LULUS  ' : 'GAGAL  ') + h.nama + (h.lulus ? '' : '  →  ' + h.butiran));
  });
  Logger.log('Keputusan: ' + (hasil.length - gagal.length) + '/' + hasil.length + ' ujian lulus.');
  if (gagal.length) throw new Error(gagal.length + ' ujian gagal. Lihat log di atas.');
  return hasil;
}
