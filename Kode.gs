/***************************************************************
 * BUKU KAS — Backend v2 (token auth + versi data + backup harian)
 *
 * - Data terenkripsi (format "BK2.") disimpan di Drive: BukuKas_Database_E2EE.txt
 * - Baca/tulis WAJIB memakai token turunan PIN (server hanya menyimpan SHA-256 token).
 * - Perangkat pertama yang membuka aplikasi setelah deploy akan mendaftarkan token.
 * - Revisi data mencegah HP & laptop saling menimpa.
 * - Backup harian otomatis di Drive (30 terakhir disimpan).
 * - Endpoint harga (?prices=1) tidak berubah.
 ****************************************************************/

var DATA_SHEET   = 'Data';
var PRICE_SHEET  = '_prices';
var DRIVE_FILE   = 'BukuKas_Database_E2EE.txt';
var BACKUP_PREFIX = 'BukuKas_Backup_';
var KEEP_BACKUPS = 30;
var MAX_FAILS = 10, LOCK_MINUTES = 15;

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.prices) return _json(getPrices_());
  if (p.a === 'get') {
    var st = authState_(p.t);
    if (st === 'setup') return _json({ ok: true, setup: true });
    if (st !== 'ok') return _json({ ok: false, err: st });
    return _json({ ok: true, rev: getRev_(), data: readData_() });
  }
  // Endpoint lama (tanpa token) ditutup.
  return _json({ ok: false, err: 'auth' });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var body = (e && e.postData && e.postData.contents) ? e.postData.contents : '';
    var req;
    try { req = JSON.parse(body); } catch (x) { return _json({ ok: false, err: 'format' }); }
    var props = PropertiesService.getScriptProperties();

    if (req.a === 'init') {
      if (props.getProperty('AUTH_HASH')) return _json({ ok: false, err: 'exists' });
      if (!/^[0-9a-f]{64}$/.test(req.t || '')) return _json({ ok: false, err: 'format' });
      props.setProperty('AUTH_HASH', sha_(req.t));
      return _json({ ok: true });
    }

    var st = authState_(req.t);
    if (st !== 'ok') return _json({ ok: false, err: st });

    if (req.a === 'set' || req.a === 'rekey') {
      var cur = getRev_();
      if ((req.rev | 0) !== cur) return _json({ ok: false, err: 'conflict', rev: cur, data: readData_() });
      if (typeof req.data !== 'string' || req.data.indexOf('BK2.') !== 0) return _json({ ok: false, err: 'format' });
      if (req.a === 'rekey' && !/^[0-9a-f]{64}$/.test(req.nt || '')) return _json({ ok: false, err: 'format' });
      backup_();
      writeData_(req.data);
      props.setProperty('REV', String(cur + 1));
      if (req.a === 'rekey') props.setProperty('AUTH_HASH', sha_(req.nt));
      return _json({ ok: true, rev: cur + 1 });
    }
    return _json({ ok: false, err: 'action' });
  } catch (err) {
    return _json({ ok: false, err: 'server' });
  } finally {
    lock.releaseLock();
  }
}

/* ---------- auth ---------- */
function authState_(t) {
  var props = PropertiesService.getScriptProperties();
  var hash = props.getProperty('AUTH_HASH');
  if (!hash) return 'setup';
  var until = Number(props.getProperty('LOCK_UNTIL') || 0);
  if (until && Date.now() < until) return 'locked';
  if (!t) return 'auth'; // tanpa token (perangkat belum login): tolak tanpa menghitung percobaan
  if (sha_(t) === hash) {
    if (props.getProperty('FAILS')) props.deleteProperty('FAILS');
    return 'ok';
  }
  var fails = Number(props.getProperty('FAILS') || 0) + 1;
  props.setProperty('FAILS', String(fails));
  if (fails >= MAX_FAILS) {
    props.setProperty('LOCK_UNTIL', String(Date.now() + LOCK_MINUTES * 60000));
    props.setProperty('FAILS', '0');
  }
  return 'auth';
}
function sha_(s) {
  var b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8);
  return b.map(function (x) { return ('0' + (x & 0xff).toString(16)).slice(-2); }).join('');
}
function getRev_() { return Number(PropertiesService.getScriptProperties().getProperty('REV') || 0); }

/* ---------- storage ---------- */
function readData_() {
  var files = DriveApp.getFilesByName(DRIVE_FILE);
  if (files.hasNext()) return files.next().getBlob().getDataAsString();
  // fallback lama: sheet 'Data'
  var sh = _sheet(DATA_SHEET), lastRow = sh.getLastRow();
  if (lastRow > 0) return sh.getRange(1, 1, lastRow, 1).getValues().map(function (r) { return r[0]; }).join('');
  return null;
}
function writeData_(s) {
  var files = DriveApp.getFilesByName(DRIVE_FILE);
  if (files.hasNext()) files.next().setContent(s);
  else DriveApp.createFile(DRIVE_FILE, s, MimeType.PLAIN_TEXT);
}
function backup_() {
  var cur = readData_();
  if (!cur) return;
  var name = BACKUP_PREFIX + Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd') + '.txt';
  if (DriveApp.getFilesByName(name).hasNext()) return; // sudah ada backup hari ini
  DriveApp.createFile(name, cur, MimeType.PLAIN_TEXT);
  // simpan hanya KEEP_BACKUPS terbaru
  var list = [], it = DriveApp.searchFiles("title contains '" + BACKUP_PREFIX + "'");
  while (it.hasNext()) { var f = it.next(); list.push(f); }
  list.sort(function (a, b) { return a.getName() < b.getName() ? 1 : -1; });
  for (var i = KEEP_BACKUPS; i < list.length; i++) list[i].setTrashed(true);
}

/* ---------- harga saham (tidak berubah) ---------- */
function getPrices_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ps = ss.getSheetByName(PRICE_SHEET);
  if (!ps) return { ok: true, kurs: null, prices: {}, missing: [] };
  var data = ps.getDataRange().getValues();
  var out = { ok: true, kurs: null, prices: {}, missing: [] };
  for (var i = 0; i < data.length; i++) {
    var ticker = String(data[i][0]).toUpperCase().trim();
    var val = data[i][1];
    if (ticker === 'JPYIDR' || ticker === 'KURS') {
      out.kurs = parseFloat(val) || null;
    } else if (ticker && ticker !== 'TICKER') {
      if (typeof val === 'number' && val > 0) out.prices[ticker] = val;
      else out.missing.push(ticker);
    }
  }
  return out;
}

/* ---------- helpers ---------- */
function _sheet(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  return sh;
}
function _json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* Jalankan manual dari editor bila perlu mendaftar ulang perangkat (mis. lupa PIN & reset):
   menghapus token tersimpan → perangkat berikutnya yang membuka aplikasi menjadi pemilik baru. */
function resetAuth() {
  var p = PropertiesService.getScriptProperties();
  p.deleteProperty('AUTH_HASH'); p.deleteProperty('FAILS'); p.deleteProperty('LOCK_UNTIL');
}
