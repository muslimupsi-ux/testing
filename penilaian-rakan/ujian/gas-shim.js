/*
 * Peniru ringkas perkhidmatan Google Apps Script untuk ujian setempat.
 * Memuatkan Code.gs sebenar ke dalam konteks VM supaya logik pelayan
 * yang sama diuji tanpa perlu deploy.
 *
 * Tingkah laku Sheet yang ditiru dengan teliti:
 *  - getRange di luar sempadan helaian → ralat (seperti Sheets sebenar)
 *  - teks berawalan ' disimpan sebagai teks (awalan dibuang)
 *  - teks nombor tanpa awalan ditukar kepada nombor (sifar hadapan hilang)
 *  - teks bermula "=" tanpa awalan → ralat (kesan suntikan formula)
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

function nilaiSel(v) {
  if (typeof v === 'string') {
    if (v.startsWith("'")) return v.slice(1);
    if (v.startsWith('=')) throw new Error('SHIM: formula ditulis ke sel tanpa awalan: ' + v);
    if (/^-?\d+(\.\d+)?$/.test(v.trim()) && v.trim() !== '') return Number(v);
  }
  return v;
}

class Range {
  constructor(sheet, r, c, nr, nc) {
    if (!(r >= 1 && c >= 1 && nr >= 1 && nc >= 1)) throw new Error('SHIM: koordinat julat tidak sah ' + [r, c, nr, nc]);
    if (r + nr - 1 > sheet.maxRows || c + nc - 1 > sheet.maxCols) {
      throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
    }
    Object.assign(this, { sheet, r, c, nr, nc });
  }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = this.sheet.data[this.r - 1 + i] || [];
      const o = [];
      for (let j = 0; j < this.nc; j++) {
        const v = row[this.c - 1 + j];
        o.push(v === undefined || v === null ? '' : v);
      }
      out.push(o);
    }
    return out;
  }
  setValues(vals) {
    if (vals.length !== this.nr || vals.some((r) => r.length !== this.nc)) {
      throw new Error('SHIM: dimensi setValues tidak sepadan');
    }
    for (let i = 0; i < this.nr; i++) {
      const idx = this.r - 1 + i;
      while (this.sheet.data.length <= idx) this.sheet.data.push([]);
      for (let j = 0; j < this.nc; j++) this.sheet.data[idx][this.c - 1 + j] = nilaiSel(vals[i][j]);
    }
    return this;
  }
  setValue(v) { return this.setValues([[v]]); }
  clearContent() {
    for (let i = 0; i < this.nr; i++) {
      const row = this.sheet.data[this.r - 1 + i];
      if (!row) continue;
      for (let j = 0; j < this.nc; j++) row[this.c - 1 + j] = '';
    }
    return this;
  }
  setFontWeight() { return this; }
  setNumberFormat() { return this; }
}

class Sheet {
  constructor(name) { this.name = name; this.data = []; this.maxRows = 1000; this.maxCols = 26; }
  getName() { return this.name; }
  getLastRow() {
    for (let i = this.data.length - 1; i >= 0; i--) {
      if ((this.data[i] || []).some((v) => v !== '' && v !== undefined && v !== null)) return i + 1;
    }
    return 0;
  }
  getMaxRows() { return this.maxRows; }
  insertRowsAfter(after, n) { this.maxRows += n; }
  getRange(r, c, nr, nc) { return new Range(this, r, c, nr === undefined ? 1 : nr, nc === undefined ? 1 : nc); }
  deleteRow(i) {
    if (i < 1 || i > this.maxRows) throw new Error('SHIM: deleteRow di luar julat');
    this.data.splice(i - 1, 1);
    this.maxRows -= 1;
  }
  setFrozenRows() {}
}

class Spreadsheet {
  constructor() { this.sheets = [new Sheet('Sheet1')]; }
  getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; }
  insertSheet(n) { const s = new Sheet(n); this.sheets.push(s); return s; }
  getSheets() { return this.sheets.slice(); }
}

function cipta({ senyap = false } = {}) {
  const ss = new Spreadsheet();
  const props = new Map();
  const cache = new Map();
  let kunciDipegang = false;

  const ctx = {
    console: senyap ? { log() {}, error() {}, warn() {} } : console,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {} },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (props.has(k) ? props.get(k) : null),
        setProperty: (k, v) => { props.set(k, String(v)); },
        deleteProperty: (k) => { props.delete(k); }
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => {
          const e = cache.get(k);
          if (!e) return null;
          if (e.tamat < Date.now()) { cache.delete(k); return null; }
          return e.v;
        },
        put: (k, v, s) => {
          if (typeof v !== 'string') throw new Error('SHIM: nilai cache mesti string');
          if (k.length > 250) throw new Error('SHIM: kunci cache terlalu panjang');
          cache.set(k, { v, tamat: Date.now() + (s || 600) * 1000 });
        },
        remove: (k) => { cache.delete(k); }
      })
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => { if (kunciDipegang) return false; kunciDipegang = true; return true; },
        waitLock: () => { kunciDipegang = true; },
        releaseLock: () => { kunciDipegang = false; },
        hasLock: () => kunciDipegang
      })
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (s) => ({ setMimeType() { return this; }, getContent: () => s })
    },
    Utilities: { getUuid: () => crypto.randomUUID() },
    Logger: { log: (...a) => { if (!senyap) console.log(...a); } }
  };
  vm.createContext(ctx);
  const kod = fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8');
  vm.runInContext(kod, ctx, { filename: 'Code.gs' });
  return { ctx, ss, props, cache, kunci: () => kunciDipegang };
}

module.exports = { cipta };
