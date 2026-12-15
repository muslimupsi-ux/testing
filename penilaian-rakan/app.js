/* Penilaian Rakan Sebaya — aplikasi pelajar */
(function () {
  'use strict';

  var API_URL = (window.PENILAIAN_CONFIG && window.PENILAIAN_CONFIG.API_URL) || '';
  var LABEL_5 = ['Sangat lemah', 'Lemah', 'Sederhana', 'Baik', 'Cemerlang'];
  var KUNCI_SIMPAN = 'penilaianRakan.pengguna';
  var MAKS_KOMEN = 500;

  var keadaan = {
    kursus: [],
    profil: null,
    kumpulan: null,  // kumpulan yang sedang dinilai
    skor: {},
    sedangHantar: false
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
        else if (attr[k] === true) e.setAttribute(k, '');
        else if (attr[k] !== false && attr[k] !== null && attr[k] !== undefined) e.setAttribute(k, attr[k]);
      });
    }
    (anak || []).forEach(function (c) {
      if (c === null || c === undefined) return;
      e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return e;
  }

  function kosongkan(e) { while (e.firstChild) e.removeChild(e.firstChild); }

  function simpan(data) {
    try {
      if (data) localStorage.setItem(KUNCI_SIMPAN, JSON.stringify(data));
      else localStorage.removeItem(KUNCI_SIMPAN);
    } catch (e) { /* storan tidak tersedia: abaikan */ }
  }

  function bacaSimpanan() {
    try {
      var x = JSON.parse(localStorage.getItem(KUNCI_SIMPAN) || 'null');
      return x && x.kod && x.matrik ? x : null;
    } catch (e) { return null; }
  }

  function apiSedia() {
    return /^https?:\/\//.test(API_URL);
  }

  function panggil(action, data) {
    if (!apiSedia()) {
      return Promise.reject(new Error('Aplikasi belum disambungkan ke pelayan. Pensyarah perlu memasukkan URL API dalam config.js.'));
    }
    var badan = JSON.stringify(Object.assign({ action: action }, data || {}));
    var pengawal = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var pemasa = pengawal ? setTimeout(function () { pengawal.abort(); }, 45000) : null;
    return fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: badan,
      signal: pengawal ? pengawal.signal : undefined
    }).then(function (res) {
      if (!res.ok) throw new Error('Pelayan tidak dapat dihubungi (kod ' + res.status + '). Sila cuba lagi.');
      return res.json().catch(function () {
        throw new Error('Respons pelayan tidak sah. Pastikan URL API dalam config.js betul.');
      });
    }, function (err) {
      if (err && err.name === 'AbortError') throw new Error('Sambungan terlalu perlahan. Sila cuba lagi.');
      throw new Error('Tiada sambungan ke pelayan. Semak internet anda dan cuba lagi.');
    }).then(function (json) {
      if (!json || json.ok !== true) {
        var e = new Error((json && json.error) || 'Ralat tidak diketahui.');
        e.kod = json && json.kod;
        throw e;
      }
      return json.data;
    }).finally(function () {
      if (pemasa) clearTimeout(pemasa);
    });
  }

  // ---------------- Mesej & skrin ----------------

  function mesej(teks, jenis) {
    var m = $('mesej');
    kosongkan(m);
    if (!teks) return;
    m.appendChild(el('div', { class: 'mesej mesej-' + (jenis || 'info'), text: teks }));
    m.scrollIntoView({ block: 'nearest' });
  }

  var SKRIN = ['skrin-masuk', 'skrin-senarai', 'skrin-borang', 'skrin-sahkan', 'memuat'];

  function tunjuk(id) {
    SKRIN.forEach(function (s) { $(s).hidden = s !== id; });
    window.scrollTo(0, 0);
  }

  function memuat(teks) {
    $('memuat').textContent = teks || 'Memuatkan…';
    tunjuk('memuat');
  }

  function setButangSibuk(btn, sibuk, teksSibuk) {
    if (sibuk) {
      if (!btn.disabled) btn.dataset.asal = btn.textContent;
      btn.disabled = true;
      kosongkan(btn);
      btn.appendChild(el('span', { class: 'pemutar', 'aria-hidden': 'true' }));
      btn.appendChild(document.createTextNode(teksSibuk || 'Sila tunggu…'));
    } else {
      btn.disabled = false;
      if (btn.dataset.asal) btn.textContent = btn.dataset.asal;
    }
  }

  // ---------------- Log masuk ----------------

  function isiPilihanKursus(pilih) {
    var s = $('pilih-kursus');
    kosongkan(s);
    if (!keadaan.kursus.length) {
      s.appendChild(el('option', { value: '', text: 'Tiada kursus dibuka buat masa ini' }));
      s.disabled = true;
      return;
    }
    s.disabled = false;
    if (keadaan.kursus.length > 1) s.appendChild(el('option', { value: '', text: 'Pilih kursus' }));
    keadaan.kursus.forEach(function (k) {
      s.appendChild(el('option', { value: k.kod, text: k.kod + ' — ' + k.nama }));
    });
    if (pilih) s.value = pilih;
  }

  function mulakan() {
    if (!apiSedia()) {
      tunjuk('skrin-masuk');
      $('pilih-kursus').disabled = true;
      $('btn-masuk').disabled = true;
      mesej('Aplikasi belum disambungkan ke pelayan. Pensyarah perlu memasukkan URL API dalam config.js.', 'ralat');
      return;
    }
    memuat('Memuatkan senarai kursus…');
    var tersimpan = bacaSimpanan();
    panggil('getCourses').then(function (senarai) {
      keadaan.kursus = senarai || [];
      if (tersimpan && keadaan.kursus.some(function (k) { return k.kod === tersimpan.kod; })) {
        isiPilihanKursus(tersimpan.kod);
        $('input-matrik').value = tersimpan.matrik;
        return masuk(tersimpan.kod, tersimpan.matrik, true);
      }
      isiPilihanKursus(tersimpan && tersimpan.kod);
      if (tersimpan) $('input-matrik').value = tersimpan.matrik;
      tunjuk('skrin-masuk');
      if (tersimpan && !keadaan.kursus.some(function (k) { return k.kod === tersimpan.kod; })) {
        mesej('Penilaian bagi kursus ' + tersimpan.kod + ' tidak dibuka sekarang.', 'info');
      }
    }).catch(function (e) {
      tunjuk('skrin-masuk');
      isiPilihanKursus();
      mesej(e.message + '\nMuat semula halaman untuk mencuba lagi.', 'ralat');
    });
  }

  function masuk(kod, matrik, automatik) {
    var btn = $('btn-masuk');
    if (!automatik) setButangSibuk(btn, true, 'Menyemak…');
    else memuat('Memuatkan maklumat anda…');
    return panggil('login', { kod_kursus: kod, matrik: matrik }).then(function (profil) {
      keadaan.profil = profil;
      simpan({ kod: profil.kod_kursus, matrik: profil.matrik });
      mesej('');
      paparSenarai();
    }).catch(function (e) {
      tunjuk('skrin-masuk');
      mesej(e.message, 'ralat');
      if (e.kod === 'TIADA_PELAJAR') $('input-matrik').focus();
    }).finally(function () {
      setButangSibuk(btn, false);
    });
  }

  $('borang-masuk').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var kod = $('pilih-kursus').value;
    var matrik = $('input-matrik').value.trim();
    if (!kod) { mesej('Sila pilih kursus.', 'ralat'); $('pilih-kursus').focus(); return; }
    if (!matrik) { mesej('Sila masukkan nombor matrik.', 'ralat'); $('input-matrik').focus(); return; }
    masuk(kod, matrik, false);
  });

  // ---------------- Senarai kumpulan ----------------

  function paparSenarai() {
    var p = keadaan.profil;
    $('kepala-kursus').textContent = p.nama_kursus + ' (' + p.kod_kursus + ')';
    $('salam').textContent = 'Selamat datang, ' + p.nama + (p.kumpulan ? ' (' + p.kumpulan + ')' : '');
    $('info-kursus').textContent = p.kumpulan
      ? 'Pilih kumpulan untuk dinilai. Kumpulan anda sendiri tidak disenaraikan.'
      : 'Pilih kumpulan untuk dinilai.';

    var dinilai = p.bil_dinilai, jumlah = p.bil_jumlah;
    $('kemajuan-teks').textContent = jumlah
      ? dinilai + ' daripada ' + jumlah + ' kumpulan dinilai'
      : 'Tiada kumpulan untuk dinilai buat masa ini.';
    var seg = $('kemajuan-segmen');
    kosongkan(seg);
    p.kumpulan_list.forEach(function (g) { seg.appendChild(el('span', { class: g.sudah ? 'siap' : '' })); });
    $('selesai-semua').hidden = !(jumlah > 0 && dinilai === jumlah);

    var ul = $('senarai-kumpulan');
    kosongkan(ul);
    p.kumpulan_list.forEach(function (g) {
      var btn = el('button', {
        type: 'button',
        class: 'kad-kumpulan' + (g.sudah ? ' siap' : ''),
        disabled: g.sudah,
        'aria-label': 'Kumpulan ' + g.kumpulan + (g.tajuk ? ', ' + g.tajuk : '') + ', ' + (g.sudah ? 'sudah dinilai' : 'belum dinilai'),
        onclick: function () { bukaBorang(g); }
      }, [
        el('span', { class: 'nombor', text: g.kumpulan }),
        el('span', { class: 'tajuk', text: g.tajuk || 'Kumpulan ' + g.kumpulan }),
        el('span', { class: 'status', text: g.sudah ? '✓ Sudah dinilai' : 'Belum dinilai' })
      ]);
      ul.appendChild(el('li', null, [btn]));
    });
    tunjuk('skrin-senarai');
  }

  $('btn-tukar').addEventListener('click', function () {
    simpan(null);
    keadaan.profil = null;
    $('input-matrik').value = '';
    $('kepala-kursus').textContent = '';
    mesej('');
    tunjuk('skrin-masuk');
    $('input-matrik').focus();
  });

  $('btn-muat-semula').addEventListener('click', function () {
    var p = keadaan.profil;
    if (p) masuk(p.kod_kursus, p.matrik, true);
  });

  // ---------------- Borang penilaian ----------------

  function bukaBorang(g) {
    keadaan.kumpulan = g;
    keadaan.skor = {};
    $('input-komen').value = '';
    kemasKiniKiraan();
    binaBorang();
    mesej('');
    tunjuk('skrin-borang');
    history.pushState({ skrin: 'borang' }, '');
  }

  function binaBorang() {
    var p = keadaan.profil, g = keadaan.kumpulan;
    $('borang-tajuk').textContent = 'Kumpulan ' + g.kumpulan;
    $('borang-subtajuk').textContent = g.tajuk || '';
    $('borang-subtajuk').hidden = !g.tajuk;

    var bekas = $('senarai-kriteria');
    kosongkan(bekas);
    var berlabel = p.skala_maks === 5;
    p.kriteria.forEach(function (c, i) {
      var nama = 'k_' + i;
      var skala = el('div', { class: 'skala ' + (berlabel ? 'berlabel' : 'nombor-sahaja') });
      for (var n = 1; n <= p.skala_maks; n++) {
        var id = nama + '_' + n;
        var input = el('input', { type: 'radio', name: nama, id: id, value: String(n) });
        input.addEventListener('change', (function (cid, nilai) {
          return function () {
            keadaan.skor[cid] = nilai;
            $('kriteria-' + cid).classList.remove('ralat');
            kemasKiniStatusIsi();
          };
        })(c.id, n));
        var label = el('label', { for: id }, [
          el('span', { class: 'angka', text: String(n) }),
          berlabel ? el('span', { text: LABEL_5[n - 1] }) : null
        ]);
        skala.appendChild(input);
        skala.appendChild(label);
      }
      var fs = el('fieldset', { class: 'kriteria', id: 'kriteria-' + c.id }, [
        el('legend', { text: (i + 1) + '. ' + c.label }),
        c.huraian ? el('p', { class: 'huraian', text: c.huraian }) : el('div'),
        skala,
        berlabel ? null : el('div', { class: 'hujung-skala' }, [
          el('span', { text: '1 = Paling lemah' }),
          el('span', { text: p.skala_maks + ' = Paling cemerlang' })
        ])
      ]);
      bekas.appendChild(fs);
    });
    kemasKiniStatusIsi();
  }

  function bilDiisi() {
    return keadaan.profil.kriteria.filter(function (c) { return keadaan.skor[c.id]; }).length;
  }

  function kemasKiniStatusIsi() {
    $('status-isi').textContent = bilDiisi() + '/' + keadaan.profil.kriteria.length + ' diisi';
  }

  function kemasKiniKiraan() {
    var n = $('input-komen').value.length;
    var k = $('kiraan-komen');
    k.textContent = n + ' / ' + MAKS_KOMEN;
    k.classList.toggle('lebih', n > MAKS_KOMEN);
  }
  $('input-komen').addEventListener('input', kemasKiniKiraan);

  $('btn-kembali-senarai').addEventListener('click', function () { history.back(); });

  $('btn-semak').addEventListener('click', function () {
    var p = keadaan.profil;
    var pertamaKosong = null;
    p.kriteria.forEach(function (c) {
      var kosong = !keadaan.skor[c.id];
      $('kriteria-' + c.id).classList.toggle('ralat', kosong);
      if (kosong && !pertamaKosong) pertamaKosong = c;
    });
    if (pertamaKosong) {
      var fs = $('kriteria-' + pertamaKosong.id);
      fs.scrollIntoView({ block: 'center' });
      var r = fs.querySelector('input');
      if (r) r.focus({ preventScroll: true });
      var baki = p.kriteria.length - bilDiisi();
      $('status-isi').textContent = baki + ' kriteria belum diisi';
      return;
    }
    if ($('input-komen').value.trim().length > MAKS_KOMEN) {
      mesej('Komen terlalu panjang. Maksimum ' + MAKS_KOMEN + ' aksara.', 'ralat');
      return;
    }
    paparPengesahan();
  });

  // ---------------- Pengesahan & hantar ----------------

  function paparPengesahan() {
    var p = keadaan.profil, g = keadaan.kumpulan;
    $('sahkan-subtajuk').textContent = 'Kumpulan ' + g.kumpulan + (g.tajuk ? ': ' + g.tajuk : '');
    var tb = $('sahkan-jadual');
    kosongkan(tb);
    var jumlah = 0;
    p.kriteria.forEach(function (c) {
      var n = keadaan.skor[c.id];
      jumlah += n;
      var label = p.skala_maks === 5 ? n + ' (' + LABEL_5[n - 1] + ')' : n + ' / ' + p.skala_maks;
      tb.appendChild(el('tr', null, [el('td', { text: c.label }), el('td', { class: 'skor', text: label })]));
    });
    tb.appendChild(el('tr', { class: 'jumlah' }, [
      el('td', { text: 'Jumlah' }),
      el('td', { class: 'skor', text: jumlah + ' / ' + (p.kriteria.length * p.skala_maks) })
    ]));
    var komen = $('input-komen').value.trim();
    $('sahkan-komen').textContent = komen;
    $('sahkan-komen-bekas').hidden = !komen;
    mesej('');
    tunjuk('skrin-sahkan');
    history.pushState({ skrin: 'sahkan' }, '');
  }

  $('btn-ubah').addEventListener('click', function () { history.back(); });

  $('btn-hantar').addEventListener('click', function () {
    if (keadaan.sedangHantar) return;
    keadaan.sedangHantar = true;
    var btn = $('btn-hantar');
    var btnUbah = $('btn-ubah');
    setButangSibuk(btn, true, 'Menghantar…');
    btnUbah.disabled = true;
    var p = keadaan.profil, g = keadaan.kumpulan;
    panggil('submit', {
      kod_kursus: p.kod_kursus,
      matrik: p.matrik,
      kumpulan_dinilai: g.kumpulan,
      skor: keadaan.skor,
      komen: $('input-komen').value.trim()
    }).then(function (hasil) {
      keadaan.profil = hasil.profil;
      selesaiHantar(hasil.mesej, 'ok');
    }).catch(function (e) {
      if (e.kod === 'SUDAH_DINILAI') {
        return panggil('login', { kod_kursus: p.kod_kursus, matrik: p.matrik }).then(function (profil) {
          keadaan.profil = profil;
          selesaiHantar(e.message, 'info');
        }, function () { selesaiHantar(e.message, 'info'); });
      }
      if (e.kod === 'DITUTUP') {
        keluarKeMasuk(e.message);
        return;
      }
      mesej(e.message + (/sambungan|perlahan/i.test(e.message)
        ? '\nJika anda tidak pasti sama ada penilaian telah diterima, tekan Hantar sekali lagi. Sistem tidak akan merekod penilaian yang sama dua kali.'
        : ''), 'ralat');
    }).finally(function () {
      keadaan.sedangHantar = false;
      setButangSibuk(btn, false);
      btnUbah.disabled = false;
    });
  });

  function selesaiHantar(teks, jenis) {
    // Buang entri borang/pengesahan daripada sejarah supaya butang Back tidak kembali ke borang.
    keadaan.kumpulan = null;
    history.replaceState({ skrin: 'senarai' }, '');
    paparSenarai();
    mesej(teks, jenis);
  }

  function keluarKeMasuk(teks) {
    keadaan.profil = null;
    $('kepala-kursus').textContent = '';
    history.replaceState({ skrin: 'senarai' }, '');
    mulakan();
    setTimeout(function () { mesej(teks, 'ralat'); }, 0);
  }

  // Butang Back telefon: borang → senarai, pengesahan → borang
  window.addEventListener('popstate', function (ev) {
    if (keadaan.sedangHantar) { history.pushState({ skrin: 'sahkan' }, ''); return; }
    var s = ev.state && ev.state.skrin;
    if (s === 'borang' && keadaan.kumpulan) { mesej(''); tunjuk('skrin-borang'); return; }
    if (keadaan.profil) { mesej(''); paparSenarai(); }
  });

  history.replaceState({ skrin: 'senarai' }, '');
  mulakan();
})();
