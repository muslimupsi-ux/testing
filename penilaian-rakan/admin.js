/* Penilaian Rakan Sebaya — panel pensyarah */
(function () {
  'use strict';

  var API_URL = (window.PENILAIAN_CONFIG && window.PENILAIAN_CONFIG.API_URL) || '';
  var KUNCI_TOKEN = 'penilaianRakan.tokenAdmin';
  var KUNCI_KURSUS = 'penilaianRakan.kursusAdmin';

  var keadaan = {
    token: null,
    kursus: [],
    kod: null,
    data: null,
    tab: 'ringkasan',
    tapisan: ''
  };

  // ---------------- Utiliti ----------------

  function $(id) { return document.getElementById(id); }

  function el(tag, attr, anak) {
    var e = document.createElement(tag);
    if (attr) {
      Object.keys(attr).forEach(function (k) {
        if (k === 'text') e.textContent = attr[k];
        else if (k === 'class') e.className = attr[k];
        else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), attr[k]);
        else if (k === 'value') e.value = attr[k];
        else if (attr[k] === true) e.setAttribute(k, '');
        else if (attr[k] !== false && attr[k] !== null && attr[k] !== undefined) e.setAttribute(k, attr[k]);
      });
    }
    (anak || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      e.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return e;
  }

  function kosongkan(e) { while (e.firstChild) e.removeChild(e.firstChild); }

  function storan(jenis, kunci, nilai) {
    try {
      var s = jenis === 'sesi' ? sessionStorage : localStorage;
      if (nilai === undefined) return s.getItem(kunci);
      if (nilai === null) s.removeItem(kunci); else s.setItem(kunci, nilai);
    } catch (e) { return null; }
    return null;
  }

  function nombor(x, dp) {
    if (x === null || x === undefined || x === '') return '–';
    return Number(x).toFixed(dp === undefined ? 2 : dp);
  }

  function formatMasa(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return iso || '';
    try {
      return d.toLocaleString('ms-MY', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch (e) { return d.toLocaleString(); }
  }

  function panggil(action, data) {
    if (!/^https?:\/\//.test(API_URL)) {
      return Promise.reject(new Error('URL API belum dimasukkan dalam config.js.'));
    }
    var badan = Object.assign({ action: action }, data || {});
    if (keadaan.token) badan.token = keadaan.token;
    return fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(badan)
    }).then(function (res) {
      if (!res.ok) throw new Error('Pelayan tidak dapat dihubungi (kod ' + res.status + ').');
      return res.json().catch(function () { throw new Error('Respons pelayan tidak sah. Semak URL API dalam config.js.'); });
    }, function () {
      throw new Error('Tiada sambungan ke pelayan. Semak internet dan cuba lagi.');
    }).then(function (json) {
      if (!json || json.ok !== true) {
        var e = new Error((json && json.error) || 'Ralat tidak diketahui.');
        e.kod = json && json.kod;
        if (e.kod === 'SESI_TAMAT') sesiTamat(e.message);
        throw e;
      }
      return json.data;
    });
  }

  function mesej(teks, jenis) {
    var m = $('mesej');
    kosongkan(m);
    if (!teks) return;
    m.appendChild(el('div', { class: 'mesej mesej-' + (jenis || 'info'), text: teks }));
    m.scrollIntoView({ block: 'nearest' });
  }

  function tunjuk(id) {
    ['skrin-masuk', 'skrin-panel', 'skrin-kursus-baru', 'memuat'].forEach(function (s) { $(s).hidden = s !== id; });
    $('btn-keluar').hidden = id === 'skrin-masuk';
  }

  function sibuk(btn, ya, teks) {
    if (!btn) return;
    if (ya) {
      if (!btn.dataset.sibuk) btn.dataset.asal = btn.textContent;
      btn.dataset.sibuk = '1';
      btn.disabled = true;
      btn.textContent = teks || 'Sila tunggu…';
    } else {
      delete btn.dataset.sibuk;
      btn.disabled = false;
      if (btn.dataset.asal) btn.textContent = btn.dataset.asal;
    }
  }

  function ralat(e) { if (e && e.kod !== 'SESI_TAMAT') mesej(e.message, 'ralat'); }

  // ---------------- Log masuk ----------------

  function sesiTamat(teks) {
    keadaan.token = null;
    storan('sesi', KUNCI_TOKEN, null);
    tunjuk('skrin-masuk');
    mesej(teks || 'Sesi tamat. Sila log masuk semula.', 'ralat');
  }

  $('borang-masuk').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var kata = $('input-kata').value;
    if (!kata) { mesej('Masukkan kata laluan.', 'ralat'); return; }
    var btn = $('btn-masuk');
    sibuk(btn, true, 'Menyemak…');
    panggil('adminLogin', { password: kata }).then(function (d) {
      keadaan.token = d.token;
      storan('sesi', KUNCI_TOKEN, d.token);
      $('input-kata').value = '';
      mesej('');
      return muatKursus();
    }).catch(ralat).finally(function () { sibuk(btn, false); });
  });

  $('btn-keluar').addEventListener('click', function () {
    var t = keadaan.token;
    keadaan.token = null;
    storan('sesi', KUNCI_TOKEN, null);
    if (t) panggil('adminLogout', { token: t }).catch(function () {});
    tunjuk('skrin-masuk');
    mesej('Anda telah log keluar.', 'ok');
  });

  // ---------------- Kursus ----------------

  function muatKursus(kodPilih) {
    tunjuk('memuat');
    return panggil('adminCourses').then(function (senarai) {
      keadaan.kursus = senarai;
      tunjuk('skrin-panel');
      var s = $('pilih-kursus');
      kosongkan(s);
      senarai.forEach(function (k) {
        s.appendChild(el('option', { value: k.kod, text: k.kod + ': ' + k.nama + (k.status === 'BUKA' ? ' (BUKA)' : '') }));
      });
      $('tiada-kursus').hidden = senarai.length > 0;
      $('kandungan-kursus').hidden = senarai.length === 0;
      s.disabled = senarai.length === 0;
      if (!senarai.length) return;
      var kod = kodPilih || keadaan.kod || storan('kekal', KUNCI_KURSUS);
      if (!senarai.some(function (k) { return k.kod === kod; })) kod = senarai[0].kod;
      s.value = kod;
      return muatKeputusan(kod);
    }).catch(function (e) {
      if (e.kod === 'SESI_TAMAT') return;
      tunjuk('skrin-panel');
      mesej(e.message, 'ralat');
    });
  }

  $('pilih-kursus').addEventListener('change', function () {
    keadaan.tapisan = '';
    muatKeputusan(this.value);
  });

  var nomborMuatan = 0;

  function muatKeputusan(kod) {
    keadaan.kod = kod;
    storan('kekal', KUNCI_KURSUS, kod);
    var btn = $('btn-muat-semula');
    var nombor = ++nomborMuatan;
    sibuk(btn, true, 'Memuatkan…');
    return panggil('getResults', { kod_kursus: kod }).then(function (d) {
      if (nombor !== nomborMuatan) return; // respons lama: abaikan
      keadaan.data = d;
      paparKursus();
    }).catch(ralat).finally(function () { if (nombor === nomborMuatan) sibuk(btn, false); });
  }

  $('btn-muat-semula').addEventListener('click', function () {
    mesej('');
    muatKursus(keadaan.kod);
  });

  function paparKursus() {
    var d = keadaan.data, k = d.kursus, st = d.statistik;
    $('kursus-tajuk').textContent = k.nama + ' (' + k.kod + ')';
    $('kursus-statistik').textContent =
      st.bil_pelajar + ' pelajar, ' + st.bil_kumpulan + ' kumpulan, ' + st.bil_penilaian + ' penilaian diterima. ' +
      st.bil_selesai + ' pelajar telah menilai semua kumpulan.';
    var lencana = $('kursus-status');
    lencana.textContent = k.status === 'BUKA' ? 'Penilaian dibuka' : 'Penilaian ditutup';
    lencana.className = 'lencana ' + (k.status === 'BUKA' ? 'buka' : 'tutup');
    var btn = $('btn-togol-status');
    btn.textContent = k.status === 'BUKA' ? 'Tutup penilaian' : 'Buka penilaian';
    btn.className = 'btn' + (k.status === 'BUKA' ? ' btn-bahaya' : '');
    paparRingkasan();
    paparBelum();
    paparLuarBiasa();
    paparPenilaian();
    paparImport();
    paparTetapan();
    pilihTab(keadaan.tab);
  }

  $('btn-togol-status').addEventListener('click', function () {
    var k = keadaan.data.kursus;
    var baru = k.status === 'BUKA' ? 'TUTUP' : 'BUKA';
    var soalan = baru === 'BUKA'
      ? 'Buka penilaian untuk ' + k.kod + '? Pelajar boleh mula menilai semua kumpulan serta-merta.'
      : 'Tutup penilaian untuk ' + k.kod + '? Pelajar tidak lagi boleh menghantar penilaian.';
    if (!confirm(soalan)) return;
    var btn = this;
    sibuk(btn, true, 'Menyimpan…');
    panggil('setStatus', { kod_kursus: k.kod, status: baru }).then(function () {
      mesej(baru === 'BUKA' ? 'Penilaian ' + k.kod + ' kini dibuka.' : 'Penilaian ' + k.kod + ' kini ditutup.', 'ok');
      return muatKursus(k.kod);
    }).catch(ralat).finally(function () { sibuk(btn, false); });
  });

  // ---------------- Tab ----------------

  var TAB = ['ringkasan', 'belum', 'luar-biasa', 'penilaian', 'import', 'tetapan'];

  function pilihTab(nama) {
    keadaan.tab = nama;
    TAB.forEach(function (t) {
      var aktif = t === nama;
      $('tab-' + t).setAttribute('aria-selected', aktif ? 'true' : 'false');
      $('tab-' + t).tabIndex = aktif ? 0 : -1;
      $('panel-' + t).hidden = !aktif;
    });
  }

  TAB.forEach(function (t, i) {
    var b = $('tab-' + t);
    b.addEventListener('click', function () { pilihTab(t); });
    b.addEventListener('keydown', function (ev) {
      var arah = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
      if (!arah) return;
      var seterus = TAB[(i + arah + TAB.length) % TAB.length];
      pilihTab(seterus);
      $('tab-' + seterus).focus();
    });
  });

  // ---------------- Jadual ----------------

  function jadual(tajuk, baris, kelasLajur) {
    kelasLajur = kelasLajur || [];
    var thead = el('thead', null, [el('tr', null, tajuk.map(function (t, i) {
      return el('th', { scope: 'col', class: kelasLajur[i] || null, text: t });
    }))]);
    var tbody = el('tbody', null, baris.map(function (r) {
      return el('tr', null, r.map(function (sel, i) {
        var td = el('td', { class: kelasLajur[i] || null });
        if (sel instanceof Node) td.appendChild(sel);
        else td.textContent = sel === null || sel === undefined ? '' : String(sel);
        return td;
      }));
    }));
    return el('div', { class: 'bekas-jadual' }, [el('table', { class: 'jadual' }, [thead, tbody])]);
  }

  function panelKepala(tajuk, keterangan, butang) {
    return el('div', { class: 'panel-kepala' }, [
      el('div', null, [el('h2', { text: tajuk }), keterangan ? el('p', { text: keterangan }) : null]),
      butang ? el('div', { class: 'baris-butang' }, butang) : null
    ]);
  }

  // ---------------- Ringkasan ----------------

  function paparRingkasan() {
    var d = keadaan.data, k = d.kursus, p = $('panel-ringkasan');
    kosongkan(p);
    var maks = k.kriteria.length * k.skala_maks;
    p.appendChild(panelKepala('Ringkasan setiap kumpulan',
      'Markah rakan = (purata jumlah ÷ ' + maks + ') × ' + k.wajaran_markah + ', dibundarkan kepada 2 tempat perpuluhan.',
      [el('button', { type: 'button', class: 'btn btn-garis btn-kecil', text: 'Eksport ringkasan (CSV)', onclick: eksportRingkasan })]));

    if (!d.ringkasan.length) {
      p.appendChild(el('div', { class: 'kad tiada-data', text: 'Belum ada kumpulan. Import senarai pelajar dan kumpulan di tab Import CSV.' }));
      return;
    }
    var tajuk = ['Kumpulan', 'Tajuk', 'Penilai'].concat(
      k.kriteria.map(function (c) { return c.label + ' (/' + k.skala_maks + ')'; }),
      ['Purata jumlah (/' + maks + ')', 'Markah rakan (/' + k.wajaran_markah + ')', 'Komen']);
    var kelas = ['', 'tajuk-sel', 'nombor'].concat(k.kriteria.map(function () { return 'nombor'; }), ['nombor', 'nombor markah', '']);
    var baris = d.ringkasan.map(function (g) {
      var btnKomen = g.bil_komen
        ? el('button', { type: 'button', class: 'btn btn-garis btn-kecil', text: 'Lihat ' + g.bil_komen + ' komen', onclick: function () { bukaKomen(g); } })
        : el('span', { class: 'kosong', text: 'Tiada komen' });
      return [g.kumpulan, g.tajuk, g.bil_penilai + ' / ' + g.bil_layak]
        .concat(k.kriteria.map(function (c) { return nombor(g.purata_kriteria[c.id]); }))
        .concat([nombor(g.purata_jumlah), nombor(g.markah_rakan), btnKomen]);
    });
    p.appendChild(jadual(tajuk, baris, kelas));
  }

  function bukaKomen(g) {
    var d = keadaan.data;
    var senarai = d.penilaian.filter(function (e) { return e.kumpulan_dinilai.toUpperCase() === g.kumpulan.toUpperCase() && e.komen; });
    $('dialog-komen-tajuk').textContent = 'Komen untuk Kumpulan ' + g.kumpulan + ' (' + senarai.length + ')';
    var isi = $('dialog-komen-isi');
    kosongkan(isi);
    senarai.forEach(function (e) {
      isi.appendChild(el('div', { class: 'item-komen' }, [
        el('p', { text: e.komen }),
        el('p', { class: 'oleh', text: e.nama + ' (' + e.matrik + (e.kumpulan_penilai ? ', ' + e.kumpulan_penilai : '') + '), jumlah ' + e.jumlah })
      ]));
    });
    var dlg = $('dialog-komen');
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  }

  $('btn-tutup-dialog').addEventListener('click', function () {
    var dlg = $('dialog-komen');
    if (dlg.close) dlg.close(); else dlg.removeAttribute('open');
  });

  // ---------------- Belum menilai ----------------

  function paparBelum() {
    var d = keadaan.data, p = $('panel-belum');
    kosongkan(p);
    p.appendChild(panelKepala('Belum menilai',
      d.statistik.bil_selesai + ' daripada ' + d.statistik.bil_pelajar + ' pelajar telah menilai semua kumpulan.'));
    if (!d.belum.length) {
      p.appendChild(el('div', { class: 'kad tiada-data', text: d.statistik.bil_pelajar ? 'Semua pelajar telah menilai semua kumpulan.' : 'Belum ada pelajar dalam kursus ini.' }));
      return;
    }
    p.appendChild(jadual(
      ['Matrik', 'Nama', 'Kumpulan', 'Kumpulan belum dinilai', 'Baki'],
      d.belum.map(function (b) { return [b.matrik, b.nama, b.kumpulan || '–', b.belum.join(', '), b.bil_belum + ' / ' + b.bil_layak]; }),
      ['', '', '', '', 'nombor']));
  }

  // ---------------- Penilai luar biasa ----------------

  function paparLuarBiasa() {
    var d = keadaan.data, p = $('panel-luar-biasa');
    kosongkan(p);
    p.appendChild(panelKepala('Penilai luar biasa',
      'Penilai yang memberi skor yang sama untuk semua kriteria kepada semua kumpulan yang dinilainya. Paparan sahaja; tiada penilaian dikecualikan secara automatik.'));
    if (!d.luar_biasa.length) {
      p.appendChild(el('div', { class: 'kad tiada-data', text: 'Tiada corak luar biasa dikesan.' }));
      return;
    }
    p.appendChild(jadual(
      ['Matrik', 'Nama', 'Kumpulan', 'Corak skor', 'Kumpulan dinilai'],
      d.luar_biasa.map(function (x) {
        return [
          x.matrik, x.nama, x.kumpulan || '–',
          el('span', { class: 'lencana ' + (x.ekstrem ? 'ekstrem' : 'tutup'), text: x.corak }),
          x.kumpulan_dinilai.join(', ') + ' (' + x.bil_dinilai + (x.bil_layak !== null ? ' / ' + x.bil_layak : '') + ')'
        ];
      })));
  }

  // ---------------- Semua penilaian ----------------

  function paparPenilaian() {
    var d = keadaan.data, k = d.kursus, p = $('panel-penilaian');
    kosongkan(p);
    p.appendChild(panelKepala('Semua penilaian',
      'Padam penilaian jika pelajar perlu menilai semula sesuatu kumpulan.',
      [el('button', { type: 'button', class: 'btn btn-garis btn-kecil', text: 'Eksport data mentah (CSV)', onclick: eksportMentah })]));

    var cari = el('input', {
      type: 'text', id: 'tapis-penilaian', placeholder: 'Tapis mengikut matrik, nama atau kumpulan',
      value: keadaan.tapisan, 'aria-label': 'Tapis penilaian'
    });
    var bekas = el('div');
    p.appendChild(el('div', { class: 'medan' }, [cari]));
    p.appendChild(bekas);

    function lukis() {
      kosongkan(bekas);
      var t = keadaan.tapisan.trim().toUpperCase();
      var senarai = d.penilaian.filter(function (e) {
        if (!t) return true;
        return [e.matrik, e.nama, e.kumpulan_penilai, e.kumpulan_dinilai].join(' ').toUpperCase().indexOf(t) >= 0;
      });
      if (!senarai.length) {
        bekas.appendChild(el('div', { class: 'kad tiada-data', text: d.penilaian.length ? 'Tiada penilaian sepadan dengan tapisan.' : 'Belum ada penilaian diterima.' }));
        return;
      }
      var tajuk = ['Masa', 'Matrik', 'Nama', 'Kump.', 'Menilai']
        .concat(k.kriteria.map(function (c) { return c.label; }), ['Jumlah', 'Komen', '']);
      var kelas = ['', '', '', '', ''].concat(k.kriteria.map(function () { return 'nombor'; }), ['nombor', 'komen-sel', '']);
      bekas.appendChild(jadual(tajuk, senarai.slice().reverse().map(function (e) {
        return [formatMasa(e.masa), e.matrik, e.nama, e.kumpulan_penilai || '–', e.kumpulan_dinilai]
          .concat(k.kriteria.map(function (c) { return e.skor[c.id] === undefined ? '–' : e.skor[c.id]; }))
          .concat([e.jumlah, e.komen, el('button', {
            type: 'button', class: 'btn btn-garis btn-kecil', text: 'Padam',
            'aria-label': 'Padam penilaian ' + e.nama + ' untuk kumpulan ' + e.kumpulan_dinilai,
            onclick: function () { padamPenilaian(e, this); }
          })]);
      }), kelas));
    }
    cari.addEventListener('input', function () { keadaan.tapisan = cari.value; lukis(); });
    lukis();
  }

  function padamPenilaian(e, btn) {
    if (!confirm('Padam penilaian ' + e.nama + ' (' + e.matrik + ') untuk Kumpulan ' + e.kumpulan_dinilai + '?\nPelajar ini akan boleh menilai kumpulan itu semula.')) return;
    sibuk(btn, true, 'Memadam…');
    panggil('deleteEvaluation', { kod_kursus: keadaan.kod, matrik: e.matrik, kumpulan_dinilai: e.kumpulan_dinilai }).then(function (r) {
      mesej(r.mesej, 'ok');
      return muatKursus(keadaan.kod);
    }).catch(function (er) { ralat(er); sibuk(btn, false); });
  }

  // ---------------- Eksport CSV ----------------

  function selCsv(v) {
    var s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;         // elak suntikan formula dalam Excel
    if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function muatTurun(namaFail, baris) {
    var teks = '﻿' + baris.map(function (r) { return r.map(selCsv).join(','); }).join('\r\n');
    var blob = new Blob([teks], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = el('a', { href: url, download: namaFail });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }

  function tarikhFail() {
    var d = new Date();
    function dua(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + dua(d.getMonth() + 1) + dua(d.getDate()) + '-' + dua(d.getHours()) + dua(d.getMinutes());
  }

  function eksportRingkasan() {
    var d = keadaan.data, k = d.kursus;
    var baris = [['kod_kursus', 'kumpulan', 'tajuk', 'bil_penilai', 'bil_layak']
      .concat(k.kriteria.map(function (c) { return 'purata_' + c.id; }), ['purata_jumlah', 'jumlah_maks', 'markah_rakan', 'wajaran_markah'])];
    d.ringkasan.forEach(function (g) {
      baris.push([k.kod, g.kumpulan, g.tajuk, g.bil_penilai, g.bil_layak]
        .concat(k.kriteria.map(function (c) { return g.purata_kriteria[c.id] === null ? '' : g.purata_kriteria[c.id]; }))
        .concat([g.purata_jumlah === null ? '' : g.purata_jumlah, g.jumlah_maks, g.markah_rakan === null ? '' : g.markah_rakan, g.wajaran_markah]));
    });
    muatTurun(k.kod + '-ringkasan-' + tarikhFail() + '.csv', baris);
  }

  function eksportMentah() {
    var d = keadaan.data, k = d.kursus;
    var baris = [['masa', 'kod_kursus', 'matrik_penilai', 'nama_penilai', 'kumpulan_penilai', 'kumpulan_dinilai']
      .concat(k.kriteria.map(function (c) { return c.id; }), ['jumlah', 'komen'])];
    d.penilaian.forEach(function (e) {
      baris.push([e.masa, k.kod, e.matrik, e.nama, e.kumpulan_penilai, e.kumpulan_dinilai]
        .concat(k.kriteria.map(function (c) { return e.skor[c.id] === undefined ? '' : e.skor[c.id]; }))
        .concat([e.jumlah, e.komen]));
    });
    muatTurun(k.kod + '-data-mentah-' + tarikhFail() + '.csv', baris);
  }

  // ---------------- Import CSV ----------------

  function paparImport() {
    var d = keadaan.data, k = d.kursus, p = $('panel-import');
    kosongkan(p);
    p.appendChild(panelKepala('Import CSV',
      'Tampal teks CSV (atau salin terus dari Excel/Google Sheets), atau pilih fail .csv. Import menggantikan senarai sedia ada bagi ' + k.kod + ' sahaja.'));
    var grid = el('div', { class: 'dua-lajur' });
    grid.appendChild(kadImport({
      tajuk: 'Senarai pelajar',
      tindakan: 'importRoster',
      format: 'kod_kursus,matrik,nama,kumpulan',
      contoh: 'kod_kursus,matrik,nama,kumpulan\n' + k.kod + ',L20250000001,Nama Pelajar Satu,K1\n' + k.kod + ',L20250000002,Nama Pelajar Dua,K2\n' + k.kod + ',L20250000003,Nama Pelajar Tiga,',
      nota: 'Lajur kumpulan boleh dibiarkan kosong. Pelajar tanpa kumpulan boleh menilai semua kumpulan.',
      sedia: d.pelajar.length + ' pelajar sedia ada.'
    }));
    grid.appendChild(kadImport({
      tajuk: 'Senarai kumpulan',
      tindakan: 'importGroups',
      format: 'kod_kursus,kumpulan,tajuk',
      contoh: 'kod_kursus,kumpulan,tajuk\n' + k.kod + ',K1,Tajuk pembentangan kumpulan 1\n' + k.kod + ',K2,Tajuk pembentangan kumpulan 2',
      nota: 'Kumpulan yang muncul dalam senarai pelajar tetapi tiada di sini tetap dipaparkan, tanpa tajuk.',
      sedia: d.kumpulan.length + ' kumpulan sedia ada.'
    }));
    p.appendChild(grid);
  }

  function kadImport(o) {
    var k = keadaan.data.kursus;
    var idTeks = 'csv-' + o.tindakan;
    var teks = el('textarea', { id: idTeks, class: 'csv', spellcheck: 'false', placeholder: o.contoh });
    var fail = el('input', { type: 'file', accept: '.csv,.txt,text/csv,text/plain', 'aria-label': 'Pilih fail CSV untuk ' + o.tajuk.toLowerCase() });
    fail.addEventListener('change', function () {
      var f = fail.files && fail.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () { teks.value = String(r.result || ''); };
      r.onerror = function () { mesej('Fail tidak dapat dibaca.', 'ralat'); };
      r.readAsText(f, 'utf-8');
    });
    var btn = el('button', { type: 'button', class: 'btn', text: 'Import ' + o.tajuk.toLowerCase() });
    btn.addEventListener('click', function () {
      var csv = teks.value.trim();
      if (!csv) { mesej('Tampal teks CSV atau pilih fail dahulu.', 'ralat'); teks.focus(); return; }
      if (!confirm('Gantikan ' + o.tajuk.toLowerCase() + ' bagi ' + k.kod + ' dengan data ini?\n' + o.sedia + ' Penilaian yang telah diterima tidak terjejas.')) return;
      sibuk(btn, true, 'Mengimport…');
      panggil(o.tindakan, { kod_kursus: k.kod, csv: csv }).then(function (r) {
        teks.value = '';
        fail.value = '';
        mesej(r.mesej, 'ok');
        return muatKursus(k.kod);
      }).catch(ralat).finally(function () { sibuk(btn, false); });
    });
    var templat = el('button', {
      type: 'button', class: 'btn-teks', text: 'Muat turun templat',
      onclick: function () {
        muatTurun('templat-' + o.tindakan.replace('import', '').toLowerCase() + '-' + k.kod + '.csv',
          o.contoh.split('\n').map(function (l) { return l.split(','); }));
      }
    });
    return el('div', { class: 'kad' }, [
      el('h3', { text: o.tajuk }),
      el('p', null, ['Format: ', el('span', { class: 'format-csv', text: o.format })]),
      el('p', { class: 'bantuan', text: o.nota + ' ' + o.sedia }),
      el('div', { class: 'medan' }, [el('label', { for: idTeks, text: 'Teks CSV' }), teks]),
      el('div', { class: 'medan' }, [fail]),
      el('div', { class: 'baris-butang' }, [btn, templat])
    ]);
  }

  // ---------------- Borang kursus (tambah & sunting) ----------------

  function slug(s) {
    var t = String(s || '').toLowerCase();
    if (t.normalize) t = t.normalize('NFD').replace(/[̀-ͯ]/g, '');
    return t.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30).replace(/_+$/, '');
  }

  /**
   * Bina borang kursus. kursus = null untuk kursus baharu.
   * kunci = true jika kursus sudah ada penilaian (skala & kriteria dikunci).
   */
  function borangKursus(bekas, kursus, kunci, selepasSimpan) {
    kosongkan(bekas);
    var baru = !kursus;
    kursus = kursus || {
      kod: '', nama: '', skala_maks: 5, wajaran_markah: 10,
      kriteria: [{ id: '', label: '', huraian: '' }]
    };
    var senaraiKriteria = kursus.kriteria.map(function (c) { return { id: c.id, label: c.label, huraian: c.huraian }; });
    var awalan = baru ? 'baru' : 'sunting';

    var inKod = el('input', { type: 'text', id: awalan + '-kod', value: kursus.kod, autocapitalize: 'characters', spellcheck: 'false', readonly: !baru, placeholder: 'Contoh: ABC3013' });
    var inNama = el('input', { type: 'text', id: awalan + '-nama', value: kursus.nama, placeholder: 'Contoh: Teknologi dalam Pendidikan' });
    var inSkala = el('input', { type: 'number', id: awalan + '-skala', min: '2', max: '10', step: '1', value: String(kursus.skala_maks), disabled: kunci });
    var inWajaran = el('input', { type: 'number', id: awalan + '-wajaran', min: '0.5', max: '100', step: '0.5', value: String(kursus.wajaran_markah) });
    var bekasKriteria = el('div');
    var btnTambah = el('button', { type: 'button', class: 'btn btn-garis btn-kecil', text: 'Tambah kriteria', disabled: kunci });

    function lukisKriteria() {
      kosongkan(bekasKriteria);
      senaraiKriteria.forEach(function (c, i) {
        var idL = awalan + '-label-' + i, idH = awalan + '-huraian-' + i;
        var inL = el('input', { type: 'text', id: idL, value: c.label, placeholder: 'Contoh: Kandungan' });
        var inH = el('input', { type: 'text', id: idH, value: c.huraian, placeholder: 'Contoh: Ketepatan dan kedalaman isi' });
        inL.addEventListener('input', function () { c.label = inL.value; });
        inH.addEventListener('input', function () { c.huraian = inH.value; });
        var buang = el('button', {
          type: 'button', class: 'btn btn-garis btn-kecil', text: 'Buang',
          disabled: kunci || senaraiKriteria.length === 1,
          'aria-label': 'Buang kriteria ' + (i + 1),
          onclick: function () { senaraiKriteria.splice(i, 1); lukisKriteria(); }
        });
        bekasKriteria.appendChild(el('div', { class: 'baris-kriteria' }, [
          el('div', { class: 'medan' }, [el('label', { for: idL, text: 'Kriteria ' + (i + 1) }), inL]),
          el('div', { class: 'medan' }, [el('label', { for: idH, text: 'Huraian (pilihan)' }), inH]),
          buang
        ]));
      });
    }
    btnTambah.addEventListener('click', function () {
      senaraiKriteria.push({ id: '', label: '', huraian: '' });
      lukisKriteria();
      var akhir = $(awalan + '-label-' + (senaraiKriteria.length - 1));
      if (akhir) akhir.focus();
    });
    lukisKriteria();

    var btnSimpan = el('button', { type: 'submit', class: 'btn', text: baru ? 'Cipta kursus' : 'Simpan perubahan' });
    var borang = el('form', { novalidate: true }, [
      el('div', { class: 'dua-medan' }, [
        el('div', { class: 'medan' }, [
          el('label', { for: inKod.id, text: 'Kod kursus' }), inKod,
          el('p', { class: 'bantuan', text: baru ? 'Huruf, nombor, - atau _ tanpa ruang. Tidak boleh diubah selepas dicipta.' : 'Kod kursus tidak boleh diubah.' })
        ]),
        el('div', { class: 'medan' }, [el('label', { for: inNama.id, text: 'Nama kursus' }), inNama])
      ]),
      el('div', { class: 'dua-medan' }, [
        el('div', { class: 'medan' }, [
          el('label', { for: inSkala.id, text: 'Skala maksimum' }), inSkala,
          el('p', { class: 'bantuan', text: 'Skor 1 hingga nilai ini. Skala 5 dipaparkan dengan label Sangat lemah hingga Cemerlang.' })
        ]),
        el('div', { class: 'medan' }, [
          el('label', { for: inWajaran.id, text: 'Wajaran markah rakan' }), inWajaran,
          el('p', { class: 'bantuan', text: 'Contoh: 10 bermaksud markah rakan dikira daripada 10.' })
        ])
      ]),
      el('h3', { text: 'Kriteria penilaian' }),
      kunci ? el('p', { class: 'mesej mesej-info', text: 'Kursus ini sudah menerima penilaian, jadi skala dan bilangan kriteria dikunci. Anda masih boleh mengubah nama kursus, wajaran, label dan huraian kriteria.' }) : null,
      bekasKriteria,
      el('div', { class: 'medan' }, [btnTambah]),
      el('div', { class: 'baris-butang' }, [btnSimpan])
    ]);

    borang.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var digunakan = {};
      senaraiKriteria.forEach(function (c) { if (c.id) digunakan[c.id] = true; });
      var kriteria = senaraiKriteria.map(function (c, i) {
        var id = c.id;
        if (!id) {
          var asas = slug(c.label) || 'kriteria_' + (i + 1);
          id = asas; var n = 2;
          while (digunakan[id]) { id = (asas.slice(0, 27) + '_' + n); n++; }
          digunakan[id] = true;
        }
        return { id: id, label: c.label.trim(), huraian: (c.huraian || '').trim() };
      });
      var data = {
        kod_kursus: inKod.value.trim().toUpperCase(),
        nama_kursus: inNama.value.trim(),
        skala_maks: Number(inSkala.value),
        wajaran_markah: Number(inWajaran.value),
        kriteria: kriteria
      };
      sibuk(btnSimpan, true, 'Menyimpan…');
      panggil('saveCourse', { baru: baru, kursus: data }).then(function (r) {
        kriteria.forEach(function (c, i) { senaraiKriteria[i].id = c.id; });
        mesej(r.mesej, 'ok');
        selepasSimpan(r.kod);
      }).catch(ralat).finally(function () { sibuk(btnSimpan, false); });
    });

    bekas.appendChild(borang);
  }

  $('btn-kursus-baru').addEventListener('click', bukaKursusBaru);
  $('btn-kursus-pertama').addEventListener('click', bukaKursusBaru);
  $('btn-batal-baru').addEventListener('click', function () { mesej(''); tunjuk('skrin-panel'); });

  function bukaKursusBaru() {
    mesej('');
    borangKursus($('bekas-kursus-baru'), null, false, function (kod) {
      keadaan.tab = 'import';
      muatKursus(kod);
    });
    tunjuk('skrin-kursus-baru');
    window.scrollTo(0, 0);
    $('baru-kod').focus();
  }

  // ---------------- Tetapan kursus ----------------

  function paparTetapan() {
    var d = keadaan.data, k = d.kursus, p = $('panel-tetapan');
    kosongkan(p);
    var bekas = el('div');
    p.appendChild(el('div', { class: 'kad sederhana' }, [el('h2', { text: 'Sunting kursus' }), bekas]));
    borangKursus(bekas, k, d.penilaian.length > 0, function (kod) { muatKursus(kod); });

    var inSah = el('input', { type: 'text', id: 'sah-padam', autocapitalize: 'characters', spellcheck: 'false', placeholder: k.kod });
    var btnPadam = el('button', { type: 'button', class: 'btn btn-bahaya', text: 'Padam kursus ini' });
    btnPadam.addEventListener('click', function () {
      if (inSah.value.trim().toUpperCase() !== k.kod) { mesej('Taip ' + k.kod + ' dalam kotak pengesahan untuk memadam.', 'ralat'); inSah.focus(); return; }
      if (!confirm('Padam ' + k.kod + ' berserta ' + d.pelajar.length + ' pelajar, ' + d.kumpulan.length + ' kumpulan dan ' + d.penilaian.length + ' penilaian? Tindakan ini tidak boleh dibatalkan.')) return;
      sibuk(btnPadam, true, 'Memadam…');
      panggil('deleteCourse', { kod_kursus: k.kod, pengesahan: inSah.value }).then(function (r) {
        mesej(r.mesej, 'ok');
        keadaan.kod = null;
        keadaan.tab = 'ringkasan';
        storan('kekal', KUNCI_KURSUS, null);
        return muatKursus();
      }).catch(ralat).finally(function () { sibuk(btnPadam, false); });
    });
    p.appendChild(el('div', { class: 'kad sederhana zon-bahaya' }, [
      el('h2', { text: 'Padam kursus' }),
      el('p', { text: 'Memadam kursus turut memadam semua pelajar, kumpulan dan penilaiannya daripada Google Sheet. Eksport data dahulu jika perlu.' }),
      el('div', { class: 'medan' }, [el('label', { for: 'sah-padam', text: 'Taip ' + k.kod + ' untuk mengesahkan' }), inSah]),
      btnPadam
    ]));
  }

  // ---------------- Mula ----------------

  function mula() {
    if (!/^https?:\/\//.test(API_URL)) {
      tunjuk('skrin-masuk');
      $('btn-masuk').disabled = true;
      mesej('URL API belum dimasukkan dalam config.js. Lihat README.md langkah 5.', 'ralat');
      return;
    }
    keadaan.token = storan('sesi', KUNCI_TOKEN);
    if (keadaan.token) muatKursus();
    else { tunjuk('skrin-masuk'); $('input-kata').focus(); }
  }

  mula();
})();
