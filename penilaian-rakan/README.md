# Penilaian Rakan Sebaya

Aplikasi web untuk pelajar menilai pembentangan kumpulan rakan mereka. Boleh digunakan untuk mana-mana kursus. Data disimpan dalam Google Sheet anda sendiri.

- **Pelajar** membuka laman utama di telefon, memilih kursus, memasukkan nombor matrik dan menilai setiap kumpulan lain.
- **Pensyarah** membuka `admin.html` untuk mencipta kursus, mengimport senarai pelajar dan kumpulan, membuka atau menutup penilaian, dan melihat markah.

Anda tidak perlu menulis kod. Ikut langkah di bawah satu demi satu (lebih kurang 20 minit).

---

## Kandungan folder

| Fail | Kegunaan |
|---|---|
| `index.html`, `app.js` | Laman pelajar |
| `admin.html`, `admin.js` | Panel pensyarah |
| `style.css` | Rupa paparan |
| `config.js` | **Satu-satunya fail yang perlu anda ubah** (URL API) |
| `Code.gs` | Kod pelayan untuk Google Apps Script |
| `netlify.toml` | Tetapan Netlify |
| `contoh/` | Fail CSV contoh untuk cuba import |
| `ujian/` | Ujian automatik (untuk pembangun sahaja; tidak diterbitkan) |

---

## Pemasangan langkah demi langkah

### Langkah 1: Cipta Google Sheet

1. Buka <https://sheets.new> (log masuk dengan akaun Google anda).
2. Namakan fail itu, contohnya **Penilaian Rakan Sebaya**.

Anda tidak perlu mencipta helaian atau tajuk lajur. Langkah 3 akan melakukannya.

### Langkah 2: Tampal `Code.gs`

1. Dalam Google Sheet tadi, klik menu **Extensions › Apps Script**. Tab baharu akan dibuka.
2. Padam semua kod yang sedia ada dalam editor (biasanya `function myFunction() {}`).
3. Buka fail `Code.gs` dari folder ini (dengan Notepad atau TextEdit), salin **semua** isinya, dan tampal ke dalam editor.
4. Klik ikon **Simpan** (gambar cakera) atau tekan Ctrl+S.

### Langkah 3: Jalankan `setup()`

1. Di bahagian atas editor, pada senarai pilihan fungsi, pilih **setup**.
2. Klik **Run**.
3. Kali pertama, Google akan meminta kebenaran:
   - Klik **Review permissions** dan pilih akaun anda.
   - Jika muncul "Google hasn't verified this app", klik **Advanced**, kemudian **Go to … (unsafe)**. Ini normal kerana skrip ini milik anda sendiri.
   - Klik **Allow**.
4. Tunggu sehingga log menunjukkan *Execution completed*. Kembali ke Google Sheet: kini ada helaian **Kursus**, **Pelajar**, **Kumpulan** dan **Penilaian**, dengan satu kursus contoh `CONTOH-101`.

`setup()` juga menetapkan kata laluan admin awal **5001**. Menjalankan `setup()` sekali lagi selamat: ia tidak memadam data dan tidak menukar kata laluan yang telah anda ubah.

**Pilihan (disyorkan):** pilih fungsi **testAll** dan klik **Run**. Log akan memaparkan senarai semakan dan baris akhir `Keputusan: 47/47 ujian lulus.` Ujian ini mencipta kursus sementara dan memadamnya sendiri selepas selesai.

### Langkah 4: Deploy sebagai Web App dan salin URL

1. Dalam editor Apps Script, klik **Deploy › New deployment**.
2. Klik ikon gear di sebelah "Select type" dan pilih **Web app**.
3. Isikan:
   - **Description:** Penilaian Rakan (bebas)
   - **Execute as:** **Me**
   - **Who has access:** **Anyone**
4. Klik **Deploy**, kemudian **Authorize access** jika diminta.
5. Salin **Web app URL**. Ia kelihatan seperti `https://script.google.com/macros/s/AKfy…/exec`.

Untuk menguji, tampal URL itu dalam pelayar. Anda patut nampak `{"ok":true,"data":{"mesej":"API Penilaian Rakan Sebaya aktif."}}`.

### Langkah 5: Masukkan URL ke `config.js`

1. Buka `config.js` dengan Notepad atau TextEdit.
2. Gantikan `TAMPAL_URL_WEB_APP_DI_SINI` dengan URL dari Langkah 4. Kekalkan tanda petikan:

   ```js
   window.PENILAIAN_CONFIG = {
     API_URL: 'https://script.google.com/macros/s/AKfy…/exec'
   };
   ```

3. Simpan fail.

### Langkah 6: Deploy ke Netlify

Cara paling mudah (tanpa akaun GitHub):

1. Buka <https://app.netlify.com/drop> dan log masuk atau daftar (percuma).
2. Seret **keseluruhan folder `penilaian-rakan`** ke dalam kotak di halaman itu.
3. Selepas beberapa saat, Netlify memberi alamat seperti `https://nama-rawak-123.netlify.app`. Anda boleh menukar nama ini di **Site configuration › Change site name**.

Laman pelajar: `https://nama-anda.netlify.app/`
Panel pensyarah: `https://nama-anda.netlify.app/admin.html`

Untuk mengemas kini laman kemudian: buka laman anda di Netlify, tab **Deploys**, dan seret folder itu sekali lagi.

> Jika anda menggunakan GitHub: sambungkan repositori di Netlify dan tetapkan **Base directory** kepada `penilaian-rakan`. Tiada arahan build diperlukan.

### Langkah 7: Cipta kursus dan import CSV melalui panel admin

1. Buka `…/admin.html` dan log masuk dengan kata laluan **5001**.
2. Klik **Tambah kursus**. Isikan kod kursus, nama, skala maksimum (biasanya 5), wajaran markah rakan (contohnya 10) dan kriteria. Klik **Cipta kursus**.
3. Anda akan dibawa ke tab **Import CSV**:
   - **Senarai pelajar**: tampal CSV atau pilih fail, kemudian klik **Import senarai pelajar**.
   - **Senarai kumpulan**: sama, untuk kumpulan dan tajuk pembentangan.
   - Anda juga boleh menyalin terus dari Excel atau Google Sheets dan menampalnya.
4. Klik **Buka penilaian**. Semua kumpulan dibuka serentak.

Kursus contoh `CONTOH-101` boleh dicuba dengan fail dalam folder `contoh/`, kemudian dipadam di tab **Tetapan kursus**.

### Langkah 8: Uji dengan satu nombor matrik

1. Buka laman pelajar di telefon anda.
2. Pilih kursus dan masukkan satu nombor matrik daripada senarai yang diimport.
3. Nilai satu kumpulan dan hantar.
4. Di panel admin, klik **Muat semula**. Penilaian itu muncul di tab **Ringkasan** dan **Semua penilaian**.
5. Padam penilaian ujian itu di tab **Semua penilaian** sebelum memberi pautan kepada pelajar.

### Langkah 9: Tukar kata laluan admin (sangat disyorkan)

Kata laluan `5001` pendek dan mudah diteka. Untuk menukarnya:

1. Dalam editor Apps Script, klik ikon gear **Project Settings** di sebelah kiri.
2. Tatal ke **Script Properties** dan klik **Edit script properties**.
3. Tukar nilai `ADMIN_PASSWORD` kepada kata laluan baharu dan klik **Save script properties**.

Perubahan berkuat kuasa serta-merta; tiada deploy semula diperlukan.

---

## Format CSV

**Senarai pelajar:**

```
kod_kursus,matrik,nama,kumpulan
ABC3013,L20252005894,Nama Pelajar,K1
ABC3013,L20252005895,Nama Pelajar Lain,
```

- Lajur `kumpulan` boleh kosong. Pelajar tanpa kumpulan boleh menilai semua kumpulan.
- Baris tajuk adalah pilihan. Titik koma (`;`) dan tab juga diterima sebagai pemisah.
- Import **menggantikan** senarai pelajar kursus itu sahaja. Kursus lain dan penilaian yang telah diterima tidak terjejas.
- Jika ada ralat (contohnya matrik berulang atau kod kursus lain), import dibatalkan dan nombor baris yang bermasalah dipaparkan.

**Senarai kumpulan:**

```
kod_kursus,kumpulan,tajuk
ABC3013,K1,Tajuk pembentangan kumpulan 1
ABC3013,K2,"Tajuk yang mengandungi koma, perlu dalam petikan"
```

Kumpulan yang ada dalam senarai pelajar tetapi tiada dalam senarai kumpulan tetap dipaparkan, tanpa tajuk.

---

## Peraturan yang dikuatkuasakan oleh pelayan

- Nombor matrik dibaca dalam huruf besar tanpa ruang, dan `20252005894` dianggap sama dengan `L20252005894`.
- Pelajar hanya boleh menilai kumpulan dalam kursus yang sama dan **tidak boleh menilai kumpulan sendiri**.
- Satu penilaian sahaja bagi setiap pelajar untuk setiap kumpulan. Tiada suntingan selepas dihantar. Pensyarah boleh memadam penilaian supaya pelajar menilai semula.
- Semua kriteria wajib diisi dengan nombor bulat 1 hingga skala maksimum. Komen pilihan, maksimum 500 aksara.
- Penilaian hanya diterima ketika status kursus **BUKA**.
- Selepas kursus menerima penilaian pertama, skala dan bilangan kriteria dikunci supaya markah kekal konsisten. Label, huraian, nama kursus dan wajaran masih boleh diubah.
- Penghantaran serentak diselaraskan dengan `LockService` supaya tiada rekod berganda.
- Panel admin memerlukan token yang sah selama 6 jam. Selepas 10 cubaan kata laluan salah, log masuk admin disekat selama 15 minit.

## Pengiraan markah rakan

```
markah rakan = (purata jumlah ÷ (bilangan kriteria × skala maksimum)) × wajaran markah
```

Contoh: 3 kriteria, skala 5, wajaran 10. Purata jumlah kumpulan 13.5 daripada 15 memberi (13.5 ÷ 15) × 10 = **9.00**. Markah dibundarkan kepada 2 tempat perpuluhan.

## Tab dalam panel admin

| Tab | Isi |
|---|---|
| Ringkasan | Setiap kumpulan: penilai / layak menilai, purata setiap kriteria, purata jumlah, markah rakan dan butang untuk membaca komen. Eksport CSV ringkasan. |
| Belum menilai | Pelajar yang belum menilai semua kumpulan, dan kumpulan yang tertinggal. |
| Penilai luar biasa | Pelajar yang memberi skor sama untuk semua kriteria kepada semua kumpulan yang dinilainya (contohnya semua 1 atau semua 5). Paparan sahaja; tiada pengecualian automatik. |
| Semua penilaian | Data mentah, tapisan, butang padam dan eksport CSV data mentah. |
| Import CSV | Import senarai pelajar dan kumpulan. |
| Tetapan kursus | Sunting kursus dan kriteria, atau padam kursus. |

---

## Mengemas kini `Code.gs` selepas deploy

Jika anda menukar `Code.gs`, URL Web App boleh dikekalkan:

1. **Deploy › Manage deployments**.
2. Klik ikon pensel pada deployment yang sedia ada.
3. Pada **Version**, pilih **New version** dan klik **Deploy**.

Jangan pilih *New deployment* kerana itu menghasilkan URL baharu yang perlu dimasukkan semula ke `config.js`.

## Penyelesaian masalah

| Masalah | Penyelesaian |
|---|---|
| "Aplikasi belum disambungkan ke pelayan" | `config.js` masih mengandungi `TAMPAL_URL_WEB_APP_DI_SINI`. Ulang Langkah 5 dan 6. |
| "Respons pelayan tidak sah" | URL dalam `config.js` salah, atau Web App tidak ditetapkan kepada *Anyone*. Ulang Langkah 4. |
| Senarai kursus kosong di laman pelajar | Tiada kursus berstatus BUKA. Klik **Buka penilaian** di panel admin. |
| "Nombor matrik tidak dijumpai" | Matrik tiada dalam senarai pelajar kursus itu. Semak dan import semula CSV. |
| "Pelayan sedang sibuk" | Ramai pelajar menghantar pada saat yang sama. Minta pelajar tekan Hantar sekali lagi; penilaian tidak akan direkod dua kali. |
| "Helaian … tidak dijumpai" | `setup()` belum dijalankan, atau helaian telah dinamakan semula. Jalankan `setup()` sekali lagi. |

## Had yang perlu diketahui

- Pelajar log masuk dengan nombor matrik sahaja, tanpa kata laluan. Sesiapa yang mengetahui nombor matrik orang lain boleh menilai bagi pihaknya. Untuk kegunaan bilik kuliah ini biasanya memadai; semak tab **Semua penilaian** jika ada aduan.
- Google Apps Script mengehadkan bilangan permintaan serentak. Kelas sehingga beberapa ratus pelajar tidak bermasalah; jika ramai menghantar pada saat yang sama, sesetengahnya mungkin perlu menekan Hantar sekali lagi.

---

## Untuk pembangun: ujian setempat

Memerlukan Node.js. Ujian menjalankan `Code.gs` sebenar melalui peniru perkhidmatan Google (`ujian/gas-shim.js`).

```bash
node ujian/jalankan-ujian.js
```

```bash
node ujian/pelayan-setempat.js 8080
```

Kemudian buka <http://localhost:8080> (pelajar) atau <http://localhost:8080/admin.html> (kata laluan 5001). Data disimpan dalam memori sahaja.

Ujian antara muka hujung ke hujung pada saiz telefon (Playwright, pelayan setempat mesti sedang berjalan):

```bash
node ujian/ujian-ui.js
```
