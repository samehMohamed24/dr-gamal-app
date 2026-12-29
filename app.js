'use strict';

/* ملفات المرضى — د. جمال أبو السعود */

const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
/* ربط آمن: لو عنصر مش موجود في النسخة الحالية من الصفحة، مايوقعش السكربت كله */
const on = (id, ev, fn, opts) => {
  const el = document.getElementById(id);
  if (el) el.addEventListener(ev, fn, opts);
  return el;
};

const APP_VERSION = 'v19';

const MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
const WEEKDAYS = ['الأحد','الاتنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
const pad2 = n => String(n).padStart(2, '0');

function uid() {
  if (window.crypto && crypto.randomUUID) { try { return crypto.randomUUID(); } catch (e) {} }
  const b = new Uint8Array(16);
  (window.crypto && crypto.getRandomValues) ? crypto.getRandomValues(b) : b.forEach((_, i) => b[i] = Math.floor(Math.random() * 256));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
}
function fmtDay(ts) {
  const d = new Date(ts), now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.getDate() + ' ' + MONTHS[d.getMonth()] + (sameYear ? '' : ' ' + d.getFullYear());
}
function fmtFullDay(ts) { const d = new Date(ts); return WEEKDAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
function fmtTime(ts) { const d = new Date(ts); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
function dayKey(ts) { const d = new Date(ts); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }
function dayLabel(ts) {
  const k = dayKey(ts), now = Date.now();
  if (k === dayKey(now)) return 'اليوم';
  if (k === dayKey(now - 86400000)) return 'أمس';
  return fmtFullDay(ts);
}
function isoDate(ts) { const d = new Date(ts); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function plural(n, one, few, many) { return n === 1 ? one : (n >= 2 && n <= 10 ? few : many); }
function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function norm(s) {
  return (s || '').replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim().toLowerCase();
}

/* ---------- IndexedDB ---------- */
let db = null;
function openDB() {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;
    const fail = err => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      reject(err instanceof Error ? err : new Error(String(err || 'خطأ غير معروف في التخزين')));
    };
    let r;
    try { r = indexedDB.open('gamal-patients', 2); }
    catch (e) { fail(e); return; }
    // لو الفتح اتعلّق (نسخة قديمة ماسكة البيانات) لازم نطلع برسالة بدل شاشة فاضية
    timer = setTimeout(() => fail(new Error('فتح التخزين واقف — يمكن في نسخة تانية من التطبيق مفتوحة وماسكة البيانات (open blocked)')), 8000);
    r.onupgradeneeded = e => {
      const d = e.target.result;
      if (!d.objectStoreNames.contains('patients')) {
        const s = d.createObjectStore('patients', { keyPath: 'id' });
        s.createIndex('updatedAt', 'updatedAt');
      }
      if (!d.objectStoreNames.contains('photos')) {
        const s = d.createObjectStore('photos', { keyPath: 'id' });
        s.createIndex('patientId', 'patientId');
        s.createIndex('ts', 'ts');
      }
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'id' });
    };
    r.onsuccess = () => {
      if (settled) { try { r.result.close(); } catch (e) {} return; }
      settled = true;
      if (timer) clearTimeout(timer);
      db = r.result;
      db.onversionchange = () => {
        try { db.close(); } catch (e) {}
        db = null;
        renderFatal('اتفتحت نسخة أحدث من التطبيق في مكان تاني، فالتطبيق ده وقف عشان البيانات ماتضيعش. اقفل النسخة التانية وافتح التطبيق من جديد.');
      };
      resolve(db);
    };
    r.onerror = () => fail(r.error || new Error('التخزين مش متاح'));
    r.onblocked = () => fail(new Error('في نسخة قديمة من التطبيق مفتوحة وماسكة البيانات (blocked). اقفل التطبيق من كل الأماكن اللي مفتوح فيها وافتحه تاني.'));
  });
}

/* شاشة خطأ مقروءة بدل صفحة فاضية — بتوري الرسالة والتفاصيل عشان نعرف السبب على التليفون */
function renderFatal(msg, err) {
  try {
    const root = document.getElementById('root');
    if (!root) return;
    const bar = document.getElementById('actionbar');
    if (bar) bar.innerHTML = '';
    const detail = [msg, err && (err.message || err), err && err.stack].filter(Boolean).join('\n\n');
    root.innerHTML = '<div class="boot-fatal">' +
      '<div class="bf-badge">!</div>' +
      '<h3>التطبيق ماقدرش يفتح</h3>' +
      '<p>ملفات المرضى محفوظة على التليفون ومفيش حاجة اتمسحت. اقفل التطبيق من كل الأماكن اللي مفتوح فيها وافتحه تاني.</p>' +
      '<button class="btn btn-primary" type="button" id="btnFatalRetry">جرّب تاني</button>' +
      '<pre class="bf-msg">' + escapeHtml(String(detail).slice(0, 900)) + '</pre>' +
      '</div>';
    on('btnFatalRetry', 'click', () => location.reload());
  } catch (e) {}
}
const rq = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function decodeList(rows, fn) {
  const out = [];
  for (const r of rows) { const d = await fn(r); if (d) out.push(d); }
  return out;
}
const DB = {
  patients: async () => decodeList(await rq(db.transaction('patients').objectStore('patients').getAll()), decodePatient),
  patient: async id => decodePatient(await rq(db.transaction('patients').objectStore('patients').get(id))),
  // مهم: التشفير بيحصل قبل فتح الـ transaction. لو فتحناها الأول وبعدين استنينا التشفير،
  // الـ transaction بتتقفل لوحدها وبعدها put بيرمي TransactionInactiveError.
  putPatient: async p => { const row = await encodePatient(p); return rq(db.transaction('patients', 'readwrite').objectStore('patients').put(row)); },
  delPatient: id => rq(db.transaction('patients', 'readwrite').objectStore('patients').delete(id)),
  photosOf: async pid => decodeList(await rq(db.transaction('photos').objectStore('photos').index('patientId').getAll(pid)), decodePhoto),
  allPhotos: async () => decodeList(await rq(db.transaction('photos').objectStore('photos').getAll()), decodePhoto),
  putPhoto: async ph => { const row = await encodePhoto(ph); return rq(db.transaction('photos', 'readwrite').objectStore('photos').put(row)); },
  delPhoto: id => rq(db.transaction('photos', 'readwrite').objectStore('photos').delete(id)),
  delPhotosOf: async pid => {
    const list = await DB.photosOf(pid);
    const st = db.transaction('photos', 'readwrite').objectStore('photos');
    await Promise.all(list.map(p => rq(st.delete(p.id))));
  }
};

/* ---------- images ---------- */
async function loadBitmap(file) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) {}
    try { return await createImageBitmap(file); } catch (e) {}
  }
  return await new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); };
    img.src = url;
  });
}
function drawTo(bitmap, maxSide) {
  const w = bitmap.width || bitmap.naturalWidth;
  const h = bitmap.height || bitmap.naturalHeight;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = cw; canvas.height = ch;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, cw, ch);
  return canvas;
}
const toBlob = (canvas, q) => new Promise(res => canvas.toBlob(res, 'image/jpeg', q));
async function processImage(file) {
  const bmp = await loadBitmap(file);
  const fullCanvas = drawTo(bmp, 1600);
  const thumbCanvas = drawTo(bmp, 420);
  const full = await toBlob(fullCanvas, 0.84);
  const thumb = await toBlob(thumbCanvas, 0.7);
  const out = { blob: full, thumb, w: fullCanvas.width, h: fullCanvas.height };
  if (bmp.close) bmp.close();
  return out;
}

/* ---------- zip ---------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; }
  return t;
})();
function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function safeName(s) { return (s || '').replace(/[\\/:*?"<>|\u0000-\u001F]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 60) || 'بدون اسم'; }

async function buildZip(entries) {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  const now = new Date();
  const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2)) & 0xFFFF;
  const dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;
  for (const e of entries) {
    const nameBytes = enc.encode(e.name);
    const data = new Uint8Array(await e.blob.arrayBuffer());
    const crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
    lh.setUint16(8, 0, true); lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
    lh.setUint16(26, nameBytes.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), nameBytes, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
    ch.setUint16(28, nameBytes.length, true); ch.setUint16(30, 0, true); ch.setUint16(32, 0, true);
    ch.setUint16(34, 0, true); ch.setUint16(36, 0, true); ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  let centralSize = 0;
  central.forEach(c => centralSize += c.length);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(8, entries.length, true); eocd.setUint16(10, entries.length, true);
  eocd.setUint32(12, centralSize, true); eocd.setUint32(16, offset, true); eocd.setUint16(20, 0, true);
  return new Blob([...parts, ...central, new Uint8Array(eocd.buffer)], { type: 'application/zip' });
}

function isIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => { const s = String(r.result || ''); resolve(s.slice(s.indexOf(',') + 1)); };
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

async function deliverFile(blob, filename, title) {
  const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
  // جوّه تطبيق الأندرويد: بنسند الملف للتنزيلات عن طريق الجسر، لأن تنزيل blob مش شغال في WebView
  if (window.AndroidBridge && window.AndroidBridge.saveFile) {
    try {
      const b64 = await blobToBase64(blob);
      const where = window.AndroidBridge.saveFile(filename, b64, blob.type || 'application/octet-stream');
      if (where) { toast('النسخة اتحفظت في ' + where, 6000); return 'downloaded'; }
      toast('مش قادر أحفظ الملف على التليفون', 6000);
      return 'failed';
    } catch (e) {
      toast('مش قادر أحفظ الملف على التليفون', 6000);
      return 'failed';
    }
  }
  // التنزيل العادي بيشتغل على أندرويد والكمبيوتر. آيفون لوحده هو اللي محتاج ورقة المشاركة،
  // ولأن ورقة المشاركة ممكن تتعلّق من غير ما ترجّع حاجة، منستخدمهاش غير على آيفون.
  const shareOk = isIOS() && navigator.canShare && navigator.canShare({ files: [file] });
  if (shareOk) {
    try { await navigator.share({ files: [file], title: title || filename }); return 'shared'; }
    catch (e) {
      if (e && e.name === 'AbortError') return 'cancelled';
      // أي خطأ تاني (زي انتهاء صلاحية اللمسة بعد تجهيز الملف) → نكمّل بتنزيل عادي
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 4000);
  return 'downloaded';
}

/* ---------- state ---------- */
const state = { screen:'list', patientId:null, query:'', patients:[], counts:{}, photos:[], editingId:null, viewerId:null, urls:[] };
function trackUrl(u) { state.urls.push(u); return u; }
function revokeUrls() { state.urls.forEach(u => URL.revokeObjectURL(u)); state.urls = []; }

const ICON = {
  search:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  camera:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1z"/><circle cx="12" cy="13.5" r="3.4"/></svg>',
  image:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="M21 16l-5-5-6 6"/></svg>',
  folder:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/></svg>',
  back:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  plus:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  download:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M4 17.5V20h16v-2.5"/></svg>',
  menu:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="19" r="1.4"/></svg>'
};

/* ---------- action bar ---------- */
function renderActionBar() {
  const bar = $('#actionbar');
  if (state.screen === 'patient') {
    bar.innerHTML = '<div class="actionbar-inner">' +
      '<button class="btn btn-primary" id="btnShoot">' + ICON.camera + ' صورة جديدة</button>' +
      '<button class="btn-square" id="btnPick" aria-label="من الاستوديو">' + ICON.image + '</button>' +
      '</div>';
    on('btnShoot', 'click', () => $('#fileCamera').click());
    on('btnPick', 'click', () => $('#fileGallery').click());
  } else if (state.screen === 'settings') {
    bar.innerHTML = '';
  } else {
    bar.innerHTML = '<div class="actionbar-inner">' +
      '<button class="btn btn-primary" id="btnNewPatient">' + ICON.plus + ' مريض جديد</button>' +
      '</div>';
    on('btnNewPatient', 'click', () => openPatientSheet(null));
  }
}

/* ---------- list ---------- */
function renderList() {
  const root = $('#root');
  const q = norm(state.query);
  const rows = state.patients.filter(p => !q || norm(p.name).includes(q) || norm(p.dx).includes(q) || norm(p.phone).includes(q));
  const total = state.patients.length;
  revokeUrls();

  let html = '<div class="screen">';
  html += '<div class="search">' + ICON.search +
    '<input id="searchInput" type="search" placeholder="ابحث باسم المريض أو الحالة" value="' +
    (state.query ? escapeHtml(state.query) : '') + '" aria-label="بحث"></div>';

  if (!isStandalone() && !installDismissed()) html += installCardHtml();

  html += backupNudgeHtml();

  if (!total) {
    html += '<div class="empty"><div class="empty-badge">' + ICON.folder + '</div>' +
      '<h3>ابدأ بأول مريض</h3><p>اضغط «مريض جديد»، اكتب الاسم والحالة، وبعدها ضيف صور المريض من الكاميرا.</p>' +
      '<button class="btn btn-ghost empty-import" id="btnImportEmpty" type="button">' + ICON.download + ' عندي نسخة احتياطية</button></div>';
  } else if (!rows.length) {
    html += '<div class="empty"><h3>مفيش نتيجة</h3><p>جرّب اسم تاني أو امسح البحث.</p></div>';
  } else {
    html += '<div class="section-head"><span class="section-title">المرضى</span><span class="section-count">' + rows.length + ' من ' + total + '</span></div><div class="list">';
    for (const p of rows) {
      const c = state.counts[p.id] || { n: 0, last: 0 };
      const thumb = c.thumb ? trackUrl(URL.createObjectURL(c.thumb)) : null;
      html += '<button class="row" data-open="' + p.id + '">' +
        '<span class="avatar">' + (thumb ? '<img src="' + thumb + '" alt="">' : escapeHtml((p.name || '؟').trim().charAt(0))) + '</span>' +
        '<span class="row-main"><span class="row-name">' + escapeHtml(p.name) + '</span>' +
        '<span class="row-case">' + escapeHtml(p.dx || 'بدون تشخيص مسجّل') + '</span></span>' +
        '<span class="row-side">' + (c.last ? '<span class="row-when">' + fmtDay(c.last) + '</span>' : '') +
        (c.n ? '<span class="count-pill">' + c.n + ' ' + plural(c.n, 'صورة', 'صور', 'صورة') + '</span>' : '<span class="row-when">بدون صور</span>') + '</span></button>';
    }
    html += '</div>';
  }
  html += '</div>';
  root.innerHTML = html;
  renderActionBar();

  const input = $('#searchInput');
  if (input) input.addEventListener('input', e => {
    state.query = e.target.value;
    const pos = e.target.selectionStart;
    renderList();
    const again = $('#searchInput');
    if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (err) {} }
  });
  $$('[data-open]', root).forEach(el => el.addEventListener('click', () => goPatient(el.dataset.open)));
  const dismiss = $('#dismissInstall');
  if (dismiss) dismiss.addEventListener('click', () => { localStorage.setItem('installHintDismissed', '1'); renderList(); });
  const how = $('#installHow');
  if (how) how.addEventListener('click', openInfo);
  const impEmpty = $('#btnImportEmpty');
  if (impEmpty) impEmpty.addEventListener('click', () => { if (!importing) $('#fileImport').click(); });
  bindNudge();
}

/* ---------- اختيار نوع النسخة قبل التصدير ---------- */
function openBackupSheet() {
  $('#bkPw').value = '';
  $('#bkPw2').value = '';
  $('#bkErr').textContent = '';
  showSheet('bkScrim', 'bkSheet');
}
on('btnBackupCancel', 'click', () => hideSheet('bkScrim', 'bkSheet'));
on('bkScrim', 'click', () => hideSheet('bkScrim', 'bkSheet'));
on('btnBackupProtected', 'click', async () => {
  const a = $('#bkPw').value, b = $('#bkPw2').value;
  if (a.length < 6) { $('#bkErr').textContent = 'كلمة السر ٦ حروف على الأقل'; return; }
  if (a !== b) { $('#bkErr').textContent = 'الكلمتين مش زي بعض'; return; }
  hideSheet('bkScrim', 'bkSheet');
  await exportAll({ password: a });
});
on('btnBackupPlain', 'click', async () => {
  if (!confirm('النسخة العادية مفتوحة لأي حد يلاقي الملف: أسماء المرضى والتشخيصات والتليفونات والصور كلها مقروءة من غير كلمة سر. تكمّل؟')) return;
  hideSheet('bkScrim', 'bkSheet');
  await exportAll({ plain: true });
});

/* ---------- تنبيه النسخة الاحتياطية ---------- */
function daysSince(ts) { return Math.max(0, Math.floor((Date.now() - ts) / 86400000)); }

function backupAge() {
  const last = parseInt(localStorage.getItem('backup.last') || '0', 10);
  if (last) return { days: daysSince(last), ever: true };
  if (!state.patients.length) return null;
  const oldest = state.patients.reduce((m, p) => Math.min(m, p.createdAt || p.updatedAt || Date.now()), Date.now());
  return { days: daysSince(oldest), ever: false };
}

function nudgeSnoozed() {
  const until = parseInt(localStorage.getItem('backup.snooze') || '0', 10);
  return !!until && Date.now() < until;
}

function backupNudgeHtml() {
  if (nudgeSnoozed() || !state.patients.length) return '';
  const a = backupAge();
  if (!a || a.days < 7) return '';
  const strong = a.days >= 30;
  const head = !a.ever ? 'لسه ما عملتش نسخة احتياطية'
    : (strong ? 'بقالك شهر من غير نسخة احتياطية' : 'النسخة الاحتياطية قديمة');
  const body = strong
    ? 'كل ملفات المرضى وصورهم على التليفون ده بس. لو باظ أو ضاع، الشغل كله يضيع معاه. النسخة بتطلع في دقيقة.'
    : (!a.ever ? 'شغل المرضى محفوظ على التليفون ده بس. خد نسخة عشان يبقى عندك نسخة تانية.'
      : 'آخر نسخة كانت من ' + a.days + ' يوم. خد نسخة دلوقتي عشان شغلك يبقى في أمان.');
  return '<div class="nudge' + (strong ? ' nudge-strong' : '') + '">' +
    '<div class="nudge-tx"><b>' + head + '</b><small>' + body + '</small></div>' +
    '<div class="nudge-acts">' +
    '<button class="btn btn-primary" id="btnNudgeNow" type="button">اعمل نسخة</button>' +
    '<button class="btn btn-ghost" id="btnNudgeLater" type="button">بعدين</button>' +
    '</div></div>';
}

function bindNudge() {
  const now = $('#btnNudgeNow');
  if (now) now.addEventListener('click', () => openBackupSheet());
  const later = $('#btnNudgeLater');
  if (later) later.addEventListener('click', () => {
    const a = backupAge();
    const days = a && a.days >= 30 ? 1 : 3;
    localStorage.setItem('backup.snooze', String(Date.now() + days * 86400000));
    renderList();
  });
}

/* ---------- patient ---------- */
async function renderPatient() {
  const root = $('#root');
  const p = await DB.patient(state.patientId);
  if (!p) { goList(); return; }
  const photos = await DB.photosOf(p.id);
  photos.sort((a, b) => b.ts - a.ts);
  state.photos = photos;
  revokeUrls();
  const latestThumb = photos.length ? trackUrl(URL.createObjectURL(photos[0].thumb || photos[0].blob)) : null;

  let html = '<div class="screen">';
  html += '<button class="back" id="btnBack">' + ICON.back + ' كل المرضى</button>';
  html += '<div class="patient-id-row">' +
    '<span class="patient-avatar">' + (latestThumb ? '<img src="' + latestThumb + '" alt="">' : escapeHtml((p.name || '؟').trim().charAt(0))) + '</span>' +
    '<span class="patient-head-tx"><span class="patient-name">' + escapeHtml(p.name) + '</span>' +
    (p.dx ? '<span class="patient-case">' + escapeHtml(p.dx) + '</span>' : '') + '</span>' +
    '<button class="iconbtn" id="btnMenu" aria-label="ملف المريض" style="margin-inline-start:auto">' + ICON.menu + '</button>' +
    '</div>';

  const chips = [];
  if (p.age) chips.push('<span class="meta-chip">' + escapeHtml(p.age) + ' سنة</span>');
  chips.push('<span class="meta-chip">' + photos.length + ' ' + plural(photos.length, 'صورة', 'صور', 'صورة') + '</span>');
  if (photos.length) chips.push('<span class="meta-chip">آخر صورة ' + fmtDay(photos[0].ts) + '</span>');
  if (p.phone) chips.push('<a class="meta-chip link" href="tel:' + escapeHtml(p.phone) + '">' + escapeHtml(p.phone) + '</a>');
  html += '<div class="patient-meta">' + chips.join('') + '</div>';
  if (p.notes) html += '<div class="patient-notes">' + escapeHtml(p.notes) + '</div>';

  if (!photos.length) {
    html += '<div class="section-head"><span class="section-title">صور المريض</span></div>';
    html += '<button class="photos-empty" id="emptyShoot">' + ICON.camera + '<b>مفيش صور للمريض ده</b><span>اضغط هنا وصوّر أول صورة للملف</span></button>';
  } else {
    let lastKey = null;
    for (const ph of photos) {
      const k = dayKey(ph.ts);
      if (k !== lastKey) {
        if (lastKey !== null) html += '</div>';
        html += '<div class="day-head"><span>' + dayLabel(ph.ts) + '</span></div><div class="grid">';
        lastKey = k;
      }
      const src = trackUrl(URL.createObjectURL(ph.thumb || ph.blob));
      html += '<button class="cell" data-photo="' + ph.id + '"><img src="' + src + '" alt="" loading="lazy">' +
        '<span class="cell-time">' + fmtTime(ph.ts) + '</span>' + (ph.note ? '<span class="cell-note"></span>' : '') + '</button>';
    }
    html += '</div>';
  }
  html += '</div>';
  root.innerHTML = html;
  renderActionBar();

  on('btnBack', 'click', () => history.back());
  on('btnMenu', 'click', openMenu);
  const es = $('#emptyShoot');
  if (es) es.addEventListener('click', () => $('#fileCamera').click());
  $$('[data-photo]', root).forEach(el => el.addEventListener('click', () => openViewer(el.dataset.photo)));
}

/* ---------- navigation ---------- */
function goList(push = true) {
  state.screen = 'list'; state.patientId = null;
  if (push) history.pushState({ screen: 'list' }, '', location.pathname);
  renderList();
}
function goPatient(id, push = true) {
  state.screen = 'patient'; state.patientId = id;
  if (push) history.pushState({ screen: 'patient', id }, '', '#p/' + id);
  renderPatient();
}
function goSettings(push = true) {
  state.screen = 'settings'; state.patientId = null;
  if (push) history.pushState({ screen: 'settings' }, '', '#settings');
  renderSettings();
}
window.addEventListener('popstate', ev => {
  const st = ev.state || { screen: 'list' };
  if (state.viewerId) closeViewer(false);
  if (st.screen === 'patient' && st.id) { state.screen = 'patient'; state.patientId = st.id; renderPatient(); }
  else if (st.screen === 'settings') { state.screen = 'settings'; state.patientId = null; renderSettings(); }
  else { state.screen = 'list'; state.patientId = null; renderList(); }
});

/* ---------- patient sheet ---------- */
function openPatientSheet(p) {
  state.editingId = p ? p.id : null;
  $('#sheetTitle').textContent = p ? 'تعديل بيانات المريض' : 'مريض جديد';
  $('#fName').value = p ? p.name : '';
  $('#fAge').value = p && p.age ? p.age : '';
  $('#fPhone').value = p && p.phone ? p.phone : '';
  $('#fDx').value = p && p.dx ? p.dx : '';
  $('#fNotes').value = p && p.notes ? p.notes : '';
  $('#sheetScrim').hidden = false;
  $('#patientSheet').hidden = false;
  requestAnimationFrame(() => { $('#sheetScrim').classList.add('show'); $('#patientSheet').classList.add('show'); });
  setTimeout(() => $('#fName').focus(), 280);
}
function closePatientSheet() {
  $('#sheetScrim').classList.remove('show');
  $('#patientSheet').classList.remove('show');
  setTimeout(() => { $('#sheetScrim').hidden = true; $('#patientSheet').hidden = true; }, 240);
}
on('btnCancelSheet', 'click', closePatientSheet);
on('sheetScrim', 'click', closePatientSheet);

on('patientForm', 'submit', async e => {
  e.preventDefault();
  const name = $('#fName').value.trim();
  if (!name) { $('#fName').focus(); return; }
  const now = Date.now();
  let p;
  if (state.editingId) { p = await DB.patient(state.editingId); if (!p) return; }
  else { p = { id: uid(), createdAt: now }; }
  p.name = name;
  p.age = $('#fAge').value.trim();
  p.phone = $('#fPhone').value.trim();
  p.dx = $('#fDx').value.trim();
  p.notes = $('#fNotes').value.trim();
  p.updatedAt = now;
  await DB.putPatient(p);
  const wasEditing = !!state.editingId;
  closePatientSheet();
  await loadPatients();
  if (state.screen === 'patient' && state.patientId === p.id) renderPatient();
  else { state.query = ''; renderList(); }
  toast(wasEditing ? 'تم حفظ التعديلات' : 'تمت إضافة ' + p.name);
  state.editingId = null;
  if (navigator.vibrate) navigator.vibrate(12);
});

/* ---------- patient menu ---------- */
function openMenu() {
  $('#menuScrim').hidden = false;
  $('#menuSheet').hidden = false;
  requestAnimationFrame(() => { $('#menuScrim').classList.add('show'); $('#menuSheet').classList.add('show'); });
}
function closeMenu() {
  $('#menuScrim').classList.remove('show');
  $('#menuSheet').classList.remove('show');
  setTimeout(() => { $('#menuScrim').hidden = true; $('#menuSheet').hidden = true; }, 240);
}
on('menuScrim', 'click', closeMenu);
on('btnCloseMenu', 'click', closeMenu);
on('menuList', 'click', async e => {
  const btn = e.target.closest('.menu-item');
  if (!btn) return;
  const act = btn.dataset.act;
  const id = state.patientId;
  closeMenu();
  if (act === 'export') {
    const p = await DB.patient(id);
    if (p) exportPatient(p);
  } else if (act === 'edit') {
    const p = await DB.patient(id);
    if (p) setTimeout(() => openPatientSheet(p), 260);
  } else if (act === 'delete') {
    const p = await DB.patient(id);
    if (!p) return;
    if (!confirm('حذف «' + p.name + '» وكل صوره نهائي؟ مفيش رجوع بعد كده.')) return;
    await DB.delPhotosOf(id);
    await DB.delPatient(id);
    await loadPatients();
    goList();
    toast('تم حذف المريض');
  }
});

/* ---------- photos ---------- */
async function handleFiles(fileList) {
  const files = Array.from(fileList || []).filter(f => f.type.startsWith('image/'));
  if (!files.length || !state.patientId) return;
  const saving = $('#saving');
  $('#savingText').textContent = 'جاري حفظ ' + files.length + ' ' + plural(files.length, 'صورة', 'صور', 'صورة') + '…';
  saving.hidden = false;
  let ok = 0, failed = 0;
  for (const f of files) {
    try {
      const img = await processImage(f);
      await DB.putPhoto({ id: uid(), patientId: state.patientId, ts: Date.now(), note: '', blob: img.blob, thumb: img.thumb, w: img.w, h: img.h });
      ok++;
    } catch (err) { failed++; }
  }
  const p = await DB.patient(state.patientId);
  if (p) { p.updatedAt = Date.now(); await DB.putPatient(p); }
  await refreshCounts();
  if (state.screen === 'patient') await renderPatient();
  saving.hidden = true;
  toast(failed ? ('تم حفظ ' + ok + ' وفشل ' + failed) : ('تم حفظ ' + ok + ' ' + plural(ok, 'صورة', 'صور', 'صورة')));
  if (navigator.vibrate) navigator.vibrate([10, 40, 14]);
}
on('fileCamera', 'change', async e => { await handleFiles(e.target.files); e.target.value = ''; });
on('fileGallery', 'change', async e => { await handleFiles(e.target.files); e.target.value = ''; });

/* ---------- viewer ---------- */
function showPhoto(photoId) {
  const ph = state.photos.find(x => x.id === photoId);
  if (!ph) return;
  state.viewerId = photoId;
  $('#viewerImg').src = URL.createObjectURL(ph.blob);
  $('#viewerDate').textContent = fmtFullDay(ph.ts) + ' · ' + fmtTime(ph.ts);
  const i = state.photos.findIndex(x => x.id === photoId);
  $('#viewerCount').textContent = (i + 1) + ' / ' + state.photos.length;
  $('#viewerNote').value = ph.note || '';
  $('#viewerMenu').hidden = true;
  $('#btnPrevPhoto').disabled = i <= 0;
  $('#btnNextPhoto').disabled = i >= state.photos.length - 1;
}
function stepPhoto(dir) {
  const i = state.photos.findIndex(x => x.id === state.viewerId);
  const j = i + dir;
  if (j < 0 || j >= state.photos.length) return;
  showPhoto(state.photos[j].id);
}
function openViewer(photoId) {
  const ph = state.photos.find(x => x.id === photoId);
  if (!ph) return;
  showPhoto(photoId);
  $('#viewer').hidden = false;
  history.pushState({ screen: 'patient', id: state.patientId, viewer: photoId }, '');
}
function closeViewer(useHistory = true) {
  state.viewerId = null;
  $('#viewer').hidden = true;
  $('#viewerImg').src = '';
  if (useHistory) history.back();
}
on('btnPrevPhoto', 'click', () => stepPhoto(-1));
on('btnNextPhoto', 'click', () => stepPhoto(1));
on('btnViewerClose', 'click', () => closeViewer());
on('btnViewerMenu', 'click', () => { const m = $('#viewerMenu'); m.hidden = !m.hidden; });
(function () {
  const stage = document.querySelector('.viewer-stage');
  let sx = 0, sy = 0, tracking = false;
  stage.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) return;
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; tracking = true;
  }, { passive: true });
  stage.addEventListener('touchend', e => {
    if (!tracking) return;
    tracking = false;
    const t = e.changedTouches[0];
    const dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) stepPhoto(dx < 0 ? 1 : -1);
  }, { passive: true });
})();
on('viewerNote', 'change', async e => {
  const ph = state.photos.find(x => x.id === state.viewerId);
  if (!ph) return;
  ph.note = e.target.value.trim();
  await DB.putPhoto(ph);
  if (state.screen === 'patient') renderPatient();
});
on('btnViewerShare', 'click', async () => {
  const ph = state.photos.find(x => x.id === state.viewerId);
  if (!ph) return;
  const p = await DB.patient(ph.patientId);
  const name = safeName(p.name) + ' - ' + isoDate(ph.ts) + ' - ' + fmtTime(ph.ts).replace(':', '') + '.jpg';
  const res = await deliverFile(ph.blob, name, p.name);
  if (res === 'downloaded') toast('اتحفظت على الجهاز');
});
on('btnViewerDelete', 'click', async () => {
  const ph = state.photos.find(x => x.id === state.viewerId);
  if (!ph) return;
  if (!confirm('حذف الصورة دي؟')) return;
  await DB.delPhoto(ph.id);
  closeViewer();
  await refreshCounts();
  if (state.screen === 'patient') renderPatient();
  toast('تم حذف الصورة');
});
on('viewerMenu', 'click', async e => {
  const btn = e.target.closest('button');
  if (!btn) return;
  const act = btn.dataset.act;
  const ph = state.photos.find(x => x.id === state.viewerId);
  if (!ph) return;
  $('#viewerMenu').hidden = true;
  if (act === 'save') {
    const p = await DB.patient(ph.patientId);
    await deliverFile(ph.blob, safeName(p.name) + ' - ' + isoDate(ph.ts) + ' - ' + fmtTime(ph.ts).replace(':', '') + '.jpg', p.name);
  } else if (act === 'rotate') {
    const bmp = await loadBitmap(ph.blob);
    const c = document.createElement('canvas');
    c.width = bmp.height; c.height = bmp.width;
    const ctx = c.getContext('2d');
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
    ph.blob = await toBlob(c, 0.86);
    ph.w = c.width; ph.h = c.height;
    await DB.putPhoto(ph);
    $('#viewerImg').src = URL.createObjectURL(ph.blob);
    if (state.screen === 'patient') renderPatient();
    toast('اتلفّت الصورة');
  }
});

/* ---------- export ---------- */
function photoFileName(patient, ph, index) {
  return safeName(patient.name) + ' - ' + isoDate(ph.ts) + ' - ' + fmtTime(ph.ts).replace(':', '') + ' - ' + pad2(index) + '.jpg';
}
async function exportPatient(p) {
  const photos = await DB.photosOf(p.id);
  photos.sort((a, b) => a.ts - b.ts);
  toast('جاري تجهيز الملف…', 8000);
  const folder = safeName(p.name);
  const entries = [];
  const manifest = { patient: { name: p.name, age: p.age || '', phone: p.phone || '', case: p.dx || '', notes: p.notes || '' }, exportedAt: new Date().toISOString(), photos: [] };
  photos.forEach((ph, i) => {
    const n = photoFileName(p, ph, i + 1);
    entries.push({ name: folder + '/' + n, blob: ph.blob });
    manifest.photos.push({ file: folder + '/' + n, date: isoDate(ph.ts), time: fmtTime(ph.ts), note: ph.note || '' });
  });
  entries.push({ name: folder + '/بيانات المريض.json', blob: new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' }) });
  const zip = await buildZip(entries);
  const res = await deliverFile(zip, folder + ' - ' + isoDate(Date.now()) + '.zip', 'ملف ' + p.name);
  if (res === 'downloaded') toast('اتحفظ ملف المريض');
}
async function exportAll(opts) {
  const o = opts || {};
  toast('جاري تجهيز نسخة احتياطية…', 20000);
  const patients = await DB.patients();
  const all = await DB.allPhotos();
  const entries = [];
  const index = { exportedAt: new Date().toISOString(), patients: [] };
  for (const p of patients) {
    const photos = all.filter(x => x.patientId === p.id).sort((a, b) => a.ts - b.ts);
    const folder = safeName(p.name);
    index.patients.push({ name: p.name, age: p.age || '', phone: p.phone || '', case: p.dx || '', notes: p.notes || '', photos: photos.length });
    photos.forEach((ph, i) => entries.push({ name: folder + '/' + photoFileName(p, ph, i + 1), blob: ph.blob }));
  }
  entries.push({ name: 'index.json', blob: new Blob([JSON.stringify(index, null, 2)], { type: 'application/json' }) });
  const zip = await buildZip(entries);
  let outBlob = zip, outName = 'نسخة احتياطية - ملفات المرضى - ' + isoDate(Date.now()) + '.zip';
  if (o.password) {
    const enc = await encryptBackup(await zip.arrayBuffer(), o.password);
    outBlob = new Blob([enc], { type: 'application/octet-stream' });
    outName = 'نسخة محمية - ملفات المرضى - ' + isoDate(Date.now()) + '.gpbackup';
  }
  const res = await deliverFile(outBlob, outName, o.password ? 'نسخة محمية' : 'نسخة احتياطية');
  if (res !== 'cancelled') {
    localStorage.setItem('backup.last', String(Date.now()));
    localStorage.setItem('backup.count', String(patients.length));
    localStorage.removeItem('backup.snooze');
    if (state.screen === 'settings') renderSettings();
    else if (state.screen === 'list') renderList();
  }
  if (res === 'downloaded') toast('اتحفظت النسخة الاحتياطية');
}

/* ---------- info ---------- */
async function openInfo() {
  const patients = await DB.patients();
  const photos = await DB.allPhotos();
  let usage = 0, quota = 0, persistent = false;
  if (navigator.storage && navigator.storage.estimate) { try { const e = await navigator.storage.estimate(); usage = e.usage || 0; quota = e.quota || 0; } catch (e) {} }
  if (navigator.storage && navigator.storage.persisted) { try { persistent = await navigator.storage.persisted(); } catch (e) {} }
  const mb = b => (b / (1024 * 1024)).toFixed(b > 10485760 ? 0 : 1) + ' م.ب';
  $('#infoBody').innerHTML =
    '<div class="stat"><span>عدد المرضى</span><span>' + patients.length + '</span></div>' +
    '<div class="stat"><span>عدد الصور</span><span>' + photos.length + '</span></div>' +
    '<div class="stat"><span>المساحة المستخدمة</span><span>' + mb(usage) + (quota ? ' من ' + mb(quota) : '') + '</span></div>' +
    '<div class="stat"><span>حماية البيانات</span><span>' + (persistent ? 'محمية من المسح التلقائي' : 'على الجهاز') + '</span></div>' +
    '<div class="info-note">الصور والبيانات على التليفون ده بس — مفيش رفع لأي سيرفر، والتطبيق شغال من غير نت. ' +
    'خد نسخة احتياطية كل فترة: لو التطبيق اتشال أو بيانات المتصفح اتمسحت، الصور تروح معاها.</div>';
  const ib = $('#installBlock');
  if (isStandalone()) ib.hidden = true;
  else {
    ib.hidden = false;
    ib.innerHTML = '<h4>تثبيت التطبيق على الشاشة الرئيسية</h4>' +
      '<p><b>أندرويد:</b> افتح اللينك في كروم ← النقط التلاتة ← «تثبيت التطبيق».</p>' +
      '<p><b>آيفون:</b> افتح اللينك في سفاري ← زرار المشاركة ← «إضافة إلى الشاشة الرئيسية».</p>' +
      '<p>بعد كده بيفتح من الأيقونة زي أي أبليكيشن، ومن غير نت.</p>';
  }
  renderOpenWithNote();
  renderLockBlock();
  $('#infoScrim').hidden = false;
  $('#infoSheet').hidden = false;
  requestAnimationFrame(() => { $('#infoScrim').classList.add('show'); $('#infoSheet').classList.add('show'); });
}
function closeInfo() {
  $('#infoScrim').classList.remove('show');
  $('#infoSheet').classList.remove('show');
  setTimeout(() => { $('#infoScrim').hidden = true; $('#infoSheet').hidden = true; }, 240);
}
on('btnInfo', 'click', openInfo);
on('btnSettings', 'click', () => { if (state.screen !== 'settings') goSettings(); });
on('btnCloseInfo', 'click', closeInfo);
on('infoScrim', 'click', closeInfo);
on('btnBackupAll', 'click', () => openBackupSheet());

/* ---------- install hint ---------- */
function isStandalone() { return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
function installDismissed() { return localStorage.getItem('installHintDismissed') === '1'; }
function installCardHtml() {
  return '<div class="install-card"><span class="ic">' + ICON.download + '</span>' +
    '<span class="tx"><b>ثبّت التطبيق على الشاشة الرئيسية</b><small>يفتح من غير نت ويحفظ كل حاجة على الجهاز</small></span>' +
    '<button class="link" id="installHow" type="button">إزاي</button>' +
    '<button class="x" id="dismissInstall" type="button" aria-label="إخفاء">✕</button></div>';
}

/* ---------- data ---------- */
async function refreshCounts() {
  const all = await DB.allPhotos();
  const counts = {};
  for (const ph of all) {
    const c = counts[ph.patientId] || (counts[ph.patientId] = { n: 0, last: 0, thumb: null });
    c.n++;
    if (ph.ts > c.last) { c.last = ph.ts; c.thumb = ph.thumb || ph.blob; }
  }
  state.counts = counts;
}
async function loadPatients() {
  const list = await DB.patients();
  list.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
  state.patients = list;
  await refreshCounts();
}

/* ---------- toast ---------- */
let toastTimer = null;
function toast(msg, ms = 2400) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.remove('show'); setTimeout(() => { t.hidden = true; }, 200); }, ms);
}

/* ---------- boot ---------- */
/* ---------- قفل التطبيق (تشفير الملفات برقم سري) ---------- */
const LK = {
  salt: 'lock.salt', iter: 'lock.iter', wrapped: 'lock.wrapped', len: 'lock.len',
  auto: 'lock.auto', pending: 'lock.pending', fails: 'lock.fails', until: 'lock.until'
};
const VERIFIER_TEXT = 'gamal-patients-ok';
const CRYPTO = { key: null };
let idleTimer = null, hiddenAt = 0, pinState = null, pinBusy = false, appStarted = false;

function b64of(bytes) {
  let s = '';
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s);
}
function unb64(s) {
  const bin = atob(s);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}
const LOCK = { salt: '', iter: 150000, wrapped: '', len: 4, auto: 3 };
async function loadLockMeta() {
  let row = null;
  try { row = await rq(db.transaction('meta').objectStore('meta').get('lock')); } catch (e) {}
  if (row) {
    LOCK.salt = row.salt || '';
    LOCK.iter = row.iter || 150000;
    LOCK.wrapped = row.wrapped || '';
    LOCK.len = row.len || 4;
    LOCK.auto = (typeof row.auto === 'number') ? row.auto : 3;
    return;
  }
  const w = localStorage.getItem('lock.wrapped');
  if (!w) return;
  LOCK.salt = localStorage.getItem('lock.salt') || '';
  LOCK.iter = parseInt(localStorage.getItem('lock.iter') || '150000', 10);
  LOCK.wrapped = w;
  LOCK.len = parseInt(localStorage.getItem('lock.len') || '4', 10);
  const a = localStorage.getItem('lock.auto');
  LOCK.auto = a === null ? 3 : parseInt(a, 10);
  await saveLockMeta();
  [LK.salt, LK.iter, LK.wrapped, LK.len, LK.auto].forEach(k => localStorage.removeItem(k));
}
async function saveLockMeta() {
  await rq(db.transaction('meta', 'readwrite').objectStore('meta').put({
    id: 'lock', salt: LOCK.salt, iter: LOCK.iter, wrapped: LOCK.wrapped, len: LOCK.len, auto: LOCK.auto
  }));
}
function lockEnabled() { return !!LOCK.wrapped; }
function lockLen() { const n = LOCK.len || 4; return n >= 4 && n <= 8 ? n : 4; }
function autoLockMin() { const n = LOCK.auto; return typeof n === 'number' ? n : 3; }

async function kekFromPin(pin, saltB64, iter) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: unb64(saltB64), iterations: iter, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
  );
}
async function encBytes(key, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv, 0); out.set(ct, iv.length);
  return out;
}
async function decBytes(key, buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const iv = u8.slice(0, 12), ct = u8.slice(12);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct));
}
async function newDek() {
  const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', k));
  return { key: k, raw: raw };
}
async function unwrapDek(pin) {
  const salt = LOCK.salt, wrapped = LOCK.wrapped, iter = LOCK.iter;
  if (!salt || !wrapped) return null;
  const kek = await kekFromPin(pin, salt, iter);
  try {
    const raw = await decBytes(kek, unb64(wrapped));
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', true, ['encrypt', 'decrypt']);
    return { key: key, raw: raw };
  } catch (e) {
    return null;
  }
}
async function wrapWithPin(pin, rawDek) {
  const salt = b64of(crypto.getRandomValues(new Uint8Array(16)));
  const iter = 150000;
  const kek = await kekFromPin(pin, salt, iter);
  const wrapped = b64of(await encBytes(kek, rawDek));
  return { salt: salt, iter: iter, wrapped: wrapped };
}

/* ---------- تشفير/فك سجلات قاعدة البيانات ---------- */
async function encodePatient(p) {
  if (!CRYPTO.key) return p;
  const json = JSON.stringify({ name: p.name || '', age: p.age || '', phone: p.phone || '', dx: p.dx || '', notes: p.notes || '' });
  return {
    id: p.id, createdAt: p.createdAt || 0, updatedAt: p.updatedAt || 0,
    enc: new Blob([await encBytes(CRYPTO.key, new TextEncoder().encode(json))])
  };
}
async function decodePatient(row) {
  if (!row) return row;
  if (!row.enc) return row;
  if (!CRYPTO.key) return null;
  try {
    const obj = JSON.parse(new TextDecoder().decode(await decBytes(CRYPTO.key, await row.enc.arrayBuffer())));
    return { id: row.id, createdAt: row.createdAt, updatedAt: row.updatedAt, name: obj.name, age: obj.age, phone: obj.phone, dx: obj.dx, notes: obj.notes };
  } catch (e) {
    return null;
  }
}
async function encodePhoto(ph) {
  if (!CRYPTO.key) return ph;
  const imgBytes = new Uint8Array(await ph.blob.arrayBuffer());
  const thumbSrc = ph.thumb || ph.blob;
  const thumbBytes = new Uint8Array(await thumbSrc.arrayBuffer());
  return {
    id: ph.id, patientId: ph.patientId, ts: ph.ts, w: ph.w || 0, h: ph.h || 0, locked: 1,
    encImg: new Blob([await encBytes(CRYPTO.key, imgBytes)]),
    encThumb: new Blob([await encBytes(CRYPTO.key, thumbBytes)]),
    encNote: ph.note ? new Blob([await encBytes(CRYPTO.key, new TextEncoder().encode(ph.note))]) : null
  };
}
async function decodePhoto(row) {
  if (!row) return row;
  if (!row.locked) return row;
  if (!CRYPTO.key) return null;
  try {
    const blob = new Blob([await decBytes(CRYPTO.key, await row.encImg.arrayBuffer())], { type: 'image/jpeg' });
    const thumb = row.encThumb
      ? new Blob([await decBytes(CRYPTO.key, await row.encThumb.arrayBuffer())], { type: 'image/jpeg' })
      : blob;
    const note = row.encNote ? new TextDecoder().decode(await decBytes(CRYPTO.key, await row.encNote.arrayBuffer())) : '';
    return { id: row.id, patientId: row.patientId, ts: row.ts, w: row.w, h: row.h, blob: blob, thumb: thumb, note: note };
  } catch (e) {
    return null;
  }
}

/* ---------- تأمين الملفات القديمة بعد أول رقم سري ---------- */
function lockProgress(text) {
  const s = $('#saving');
  if (!text) { s.hidden = true; return; }
  $('#savingText').textContent = text;
  s.hidden = false;
}
async function migrateEncrypt() {
  const rowsP = await rq(db.transaction('patients').objectStore('patients').getAll());
  const rowsF = await rq(db.transaction('photos').objectStore('photos').getAll());
  const todo = rowsP.filter(r => !r.enc).length + rowsF.filter(r => !r.locked).length;
  if (!todo) { localStorage.removeItem(LK.pending); return 0; }
  let done = 0;
  for (const row of rowsP) {
    if (row.enc) continue;
    lockProgress('جاري تأمين الملفات… ' + (done + 1) + ' من ' + todo);
    const enc = await encodePatient(row);
    await rq(db.transaction('patients', 'readwrite').objectStore('patients').put(enc));
    done++;
  }
  for (const row of rowsF) {
    if (row.locked) continue;
    lockProgress('جاري تأمين الصور… ' + (done + 1) + ' من ' + todo);
    const enc = await encodePhoto(row);
    await rq(db.transaction('photos', 'readwrite').objectStore('photos').put(enc));
    done++;
  }
  lockProgress(null);
  localStorage.removeItem(LK.pending);
  return done;
}
async function migrateDecrypt() {
  const rowsP = await rq(db.transaction('patients').objectStore('patients').getAll());
  const rowsF = await rq(db.transaction('photos').objectStore('photos').getAll());
  const todo = rowsP.filter(r => r.enc).length + rowsF.filter(r => r.locked).length;
  let done = 0;
  for (const row of rowsP) {
    if (!row.enc) continue;
    lockProgress('جاري فك التأمين… ' + (done + 1) + ' من ' + todo);
    const plain = await decodePatient(row);
    if (plain) await rq(db.transaction('patients', 'readwrite').objectStore('patients').put(plain));
    done++;
  }
  for (const row of rowsF) {
    if (!row.locked) continue;
    lockProgress('جاري فك تأمين الصور… ' + (done + 1) + ' من ' + todo);
    const plain = await decodePhoto(row);
    if (plain) await rq(db.transaction('photos', 'readwrite').objectStore('photos').put(plain));
    done++;
  }
  lockProgress(null);
}

/* ---------- شاشة الرقم السري ---------- */
function pinDotsHtml(len, total) {
  let out = '';
  const n = Math.max(total || 4, len, 1);
  for (let i = 0; i < n; i++) out += '<span class="pin-dot' + (i < len ? ' on' : '') + '"></span>';
  return out;
}
function pinOpen(mode, opts) {
  pinState = { mode: mode, step: 0, value: '', first: '', raw: null, opts: opts || {} };
  const scr = $('#pinScreen');
  scr.hidden = false;
  requestAnimationFrame(() => scr.classList.add('show'));
  $('#pinCancel').hidden = (mode === 'unlock');
  $('#pinForgot').hidden = (mode !== 'unlock');
  pinSync();
}
function pinClose() {
  const scr = $('#pinScreen');
  scr.classList.remove('show');
  setTimeout(() => { scr.hidden = true; }, 200);
  pinState = null;
}
function pinTitles() {
  const s = pinState;
  if (s.mode === 'unlock') return 'ادخل الرقم السري';
  if (s.mode === 'set') return s.step === 0 ? 'اختار رقم سري (٤ أرقام على الأقل)' : 'أكد الرقم السري';
  if (s.mode === 'change') {
    if (s.step === 0) return 'ادخل الرقم السري الحالي';
    if (s.step === 1) return 'الرقم السري الجديد';
    return 'أكد الرقم الجديد';
  }
  return '';
}
function pinSync() {
  if (!pinState) return;
  $('#pinTitle').textContent = pinTitles();
  $('#pinDots').innerHTML = pinDotsHtml(pinState.value.length, pinState.mode === 'unlock' ? lockLen() : 4);
  const ok = $('#pinOk');
  if (ok) ok.disabled = pinState.value.length < 4;
  $('#pinErr').textContent = pinState.error || '';
}
function pinError(msg) {
  if (!pinState) return;
  pinState.error = msg || '';
  pinState.value = '';
  pinSync();
  if (navigator.vibrate) navigator.vibrate(60);
}
function lockWaitLeft() {
  const until = parseInt(localStorage.getItem(LK.until) || '0', 10);
  return Math.max(0, until - Date.now());
}
async function pinSubmit() {
  const s = pinState;
  if (!s || pinBusy) return;
  const pin = s.value;
  if (pin.length < 4) return;
  pinBusy = true;
  try {
    if (s.mode === 'unlock') {
      const left = lockWaitLeft();
      if (left > 0) { pinError('استنى ' + Math.ceil(left / 1000) + ' ثانية وجرّب تاني'); return; }
      $('#pinTitle').textContent = 'بيفتح…';
      const r = await unwrapDek(pin);
      if (!r) {
        const fails = parseInt(localStorage.getItem(LK.fails) || '0', 10) + 1;
        localStorage.setItem(LK.fails, String(fails));
        if (fails >= 5) localStorage.setItem(LK.until, String(Date.now() + (fails >= 10 ? 300000 : 30000)));
        pinError('الرقم غلط — جرّب تاني');
        return;
      }
      CRYPTO.key = r.key;
      localStorage.removeItem(LK.fails);
      localStorage.removeItem(LK.until);
      pinClose();
      if (localStorage.getItem(LK.pending) === '1') await migrateEncrypt();
      await startApp();
      startIdleWatch();
      return;
    }
    if (s.mode === 'set') {
      if (s.step === 0) { s.first = pin; s.step = 1; s.value = ''; pinSync(); return; }
      if (pin !== s.first) { s.step = 0; s.first = ''; pinError('الرقمين مش زي بعض — جرّب تاني'); return; }
      $('#pinTitle').textContent = 'جاري التأمين…';
      const dek = await newDek();
      const w = await wrapWithPin(pin, dek.raw);
      CRYPTO.key = dek.key;
      LOCK.salt = w.salt; LOCK.iter = w.iter; LOCK.wrapped = w.wrapped; LOCK.len = pin.length;
      await saveLockMeta();
      localStorage.setItem(LK.pending, '1');
      pinClose();
      const n = await migrateEncrypt();
      await loadPatients();
      if (state.screen === 'settings') renderSettings(); else renderList();
      toast(n ? 'اتقفل التطبيق واتأمّنت ' + n + ' ملف' : 'اتقفل التطبيق', 3200);
      startIdleWatch();
      return;
    }
    if (s.mode === 'change') {
      if (s.step === 0) {
        const r = await unwrapDek(pin);
        if (!r) { pinError('الرقم الحالي غلط'); return; }
        s.raw = r.raw; s.step = 1; s.value = ''; pinSync(); return;
      }
      if (s.step === 1) { s.first = pin; s.step = 2; s.value = ''; pinSync(); return; }
      if (pin !== s.first) { s.step = 1; s.first = ''; pinError('الرقمين مش زي بعض — جرّب تاني'); return; }
      $('#pinTitle').textContent = 'بيتغيّر…';
      const w = await wrapWithPin(pin, s.raw);
      LOCK.salt = w.salt; LOCK.iter = w.iter; LOCK.wrapped = w.wrapped; LOCK.len = pin.length;
      await saveLockMeta();
      pinClose();
      renderLockBlock();
      toast('اتغيّر الرقم السري');
      return;
    }
  } catch (e) {
    pinError('حصلت مشكلة — جرّب تاني');
  } finally {
    pinBusy = false;
  }
}
function pinKey(k) {
  const s = pinState;
  if (!s || pinBusy) return;
  if (k === 'del') { s.value = s.value.slice(0, -1); s.error = ''; pinSync(); return; }
  if (k === 'ok') { pinSubmit(); return; }
  if (s.value.length >= 8) return;
  s.value += k;
  s.error = '';
  pinSync();
  if (s.mode === 'unlock' && s.value.length === lockLen()) setTimeout(() => pinSubmit(), 120);
}

/* ---------- القفل التلقائي ---------- */
function lockNow() {
  if (!lockEnabled()) return;
  CRYPTO.key = null;
  clearTimeout(idleTimer);
  closeAllSheets();
  if (state.viewerId) { try { closeViewer(false); } catch (e) {} }
  revokeUrls();
  state.patients = []; state.photos = []; state.counts = {};
  state.patientId = null; state.screen = 'list'; state.query = '';
  $('#root').innerHTML = '';
  $('#actionbar').innerHTML = '';
  $('#saving').hidden = true;
  pinOpen('unlock');
}
function noteActivity() {
  clearTimeout(idleTimer);
  const m = autoLockMin();
  if (!CRYPTO.key || m <= 0) return;
  idleTimer = setTimeout(lockNow, m * 60000);
}
let idleWatched = false;
function startIdleWatch() {
  noteActivity();
  if (idleWatched) return;
  idleWatched = true;
  ['pointerdown', 'keydown', 'touchstart', 'wheel'].forEach(ev => window.addEventListener(ev, noteActivity, { passive: true }));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    const m = autoLockMin();
    if (hiddenAt && CRYPTO.key && m > 0 && Date.now() - hiddenAt >= m * 60000) lockNow();
    hiddenAt = 0;
    noteActivity();
  });
}

/* ---------- إعدادات القفل ---------- */
function renderLockBlock() {
  const el = $('#lockBlock');
  if (!el) return;
  if (!lockEnabled()) {
    el.innerHTML = '<div class="lock-row"><div class="lock-tx"><b>مفيش رقم سري</b>' +
      '<small>أي حد يفتح التليفون يشوف ملفات المرضى</small></div>' +
      '<button class="btn btn-secondary" id="btnSetPin" type="button">تعيين رقم</button></div>';
    const b = $('#btnSetPin');
    if (b) b.addEventListener('click', () => { closeInfo(); setTimeout(() => pinOpen('set'), 260); });
    return;
  }
  const m = autoLockMin();
  const opts = [[1, 'يقفل بعد دقيقة'], [3, 'يقفل بعد ٣ دقايق'], [5, 'يقفل بعد ٥ دقايق'], [15, 'يقفل بعد ربع ساعة'], [0, 'ميقفلش لوحده']];
  el.innerHTML = '<div class="lock-row"><div class="lock-tx"><b>القفل شغال</b>' +
    '<small>الملفات مشفّرة بالرقم السري — من غيره مفيش حد يقراها</small></div>' +
    '<button class="btn btn-secondary" id="btnChangePin" type="button">تغيير الرقم</button></div>' +
    '<div class="lock-row2">' +
    '<select id="autoLockSel" class="select" aria-label="وقت القفل التلقائي">' +
    opts.map(o => '<option value="' + o[0] + '"' + (o[0] === m ? ' selected' : '') + '>' + o[1] + '</option>').join('') +
    '</select>' +
    '<button class="btn btn-ghost" id="btnLockNow" type="button">اقفل دلوقتي</button>' +
    '</div>' +
    '<button class="btn btn-ghost btn-block lock-remove" id="btnRemoveLock" type="button">إلغاء القفل وفك التشفير</button>';
  on('btnChangePin', 'click', () => { closeInfo(); setTimeout(() => pinOpen('change'), 260); });
  on('btnLockNow', 'click', () => { closeInfo(); setTimeout(lockNow, 260); });
  on('autoLockSel', 'change', async e => {
    LOCK.auto = parseInt(e.target.value, 10) || 0;
    await saveLockMeta();
    renderLockBlock();
    noteActivity();
  });
  on('btnRemoveLock', 'click', async () => {
    if (!confirm('إلغاء القفل هيفك التشفير عن كل الملفات، وأي حد يفتح التليفون هيشوفها. تكمّل؟')) return;
    closeInfo();
    await migrateDecrypt();
    LOCK.salt = ''; LOCK.wrapped = ''; LOCK.len = 4;
    await saveLockMeta();
    [LK.pending, LK.fails, LK.until].forEach(k => localStorage.removeItem(k));
    CRYPTO.key = null;
    clearTimeout(idleTimer);
    await loadPatients();
    if (state.screen === 'settings') renderSettings(); else renderList();
    toast('اتلغى القفل — الملفات بقت من غير تشفير', 3200);
  });
}
function openForgot() {
  showSheet('forgotScrim', 'forgotSheet');
}
async function hardReset() {
  if (!confirm('ده هيمسح كل المرضى والصور من التليفون نهائي. متأكد؟')) return;
  if (!confirm('آخر تأكيد: مفيش رجوع غير باستيراد نسخة احتياطية. نمسح؟')) return;
  try { db.close(); } catch (e) {}
  await new Promise(res => {
    const q = indexedDB.deleteDatabase('gamal-patients');
    q.onsuccess = () => res(); q.onerror = () => res(); q.onblocked = () => res();
    setTimeout(res, 3000);
  });
  localStorage.clear();
  location.replace(location.pathname);
}

on('pinPad', 'click', e => {
  const b = e.target.closest('[data-k]');
  if (b) pinKey(b.dataset.k);
});
on('pinCancel', 'click', () => { pinClose(); });
on('pinForgot', 'click', () => openForgot());
on('btnCloseForgot', 'click', () => hideSheet('forgotScrim', 'forgotSheet'));
on('forgotScrim', 'click', () => hideSheet('forgotScrim', 'forgotSheet'));
on('btnHardReset', 'click', () => hardReset());

/* ---------- شاشة الإعدادات ---------- */
async function renderSettings() {
  const root = $('#root');
  const patients = await DB.patients();
  const photos = await DB.allPhotos();
  let usage = 0, quota = 0, persistent = false;
  if (navigator.storage && navigator.storage.estimate) {
    try { const e = await navigator.storage.estimate(); usage = e.usage || 0; quota = e.quota || 0; } catch (e) {}
  }
  if (navigator.storage && navigator.storage.persisted) { try { persistent = await navigator.storage.persisted(); } catch (e) {} }
  const mb = b => (b / (1024 * 1024)).toFixed(b > 10485760 ? 0 : 1) + ' م.ب';
  const pct = quota ? Math.max(1, Math.min(100, Math.round(usage / quota * 100))) : 0;
  const last = parseInt(localStorage.getItem('backup.last') || '0', 10);
  const lastTxt = last ? fmtFullDay(last) : 'ما فيش نسخة احتياطية لسه';
  const free = quota ? Math.max(0, quota - usage) : 0;

  let html = '<div class="screen">';
  html += '<button class="back" id="btnBackSettings">' + ICON.back + ' كل المرضى</button>';
  html += '<h2 class="settings-h">الإعدادات</h2>';

  html += '<div class="set-card"><div class="set-title">قفل التطبيق</div><div class="lock-block" id="lockBlock"></div></div>';

  html += '<div class="set-card"><div class="set-title">النسخة الاحتياطية</div>' +
    '<div class="stat"><span>آخر نسخة</span><span>' + escapeHtml(lastTxt) + '</span></div>' +
    '<div class="set-actions">' +
    '<button class="btn btn-secondary" id="btnSetExport" type="button">تصدير نسخة</button>' +
    '<button class="btn btn-ghost" id="btnSetImport" type="button">استيراد نسخة</button>' +
    '</div>' +
    '<div class="info-note">النسخة المحمية بتتقفل بكلمة سر بتكتبها انت — دي اللي ننصح بيها. النسخة العادية (zip) مفتوحة لأي حد يلاقي الملف: أسماء المرضى والتشخيصات والتليفونات والصور. لو التليفون باظ، النسخة هي اللي ترجّع الشغل.</div></div>';

  html += '<div class="set-card"><div class="set-title">المساحة والتخزين</div>' +
    '<div class="stat"><span>عدد المرضى</span><span>' + patients.length + '</span></div>' +
    '<div class="stat"><span>عدد الصور</span><span>' + photos.length + '</span></div>' +
    '<div class="stat"><span>المستخدم</span><span>' + mb(usage) + (quota ? ' من ' + mb(quota) : '') + '</span></div>' +
    (quota ? '<div class="meter"><span style="width:' + pct + '%"></span></div>' : '') +
    (quota ? '<div class="stat"><span>الفاضي</span><span>' + mb(free) + '</span></div>' : '') +
    '<div class="stat"><span>الإصدار</span><span>' + escapeHtml(appVersionText()) + '</span></div>' +
    '<div class="stat"><span>حماية البيانات</span><span>' + (persistent ? 'محمية من المسح التلقائي' : 'على الجهاز') + '</span></div>' +
    '<div class="info-note">' + storageHint(usage, quota) + '</div></div>';

  html += '</div>';
  root.innerHTML = html;
  renderActionBar();
  on('btnBackSettings', 'click', () => history.back());
  on('btnSetExport', 'click', () => openBackupSheet());
  on('btnSetImport', 'click', () => { if (!importing) $('#fileImport').click(); });
  renderLockBlock();
}

function appVersionText() {
  let v = APP_VERSION;
  try { if (window.AndroidBridge && window.AndroidBridge.version) v = window.AndroidBridge.version() + ' — ' + APP_VERSION; } catch (e) {}
  return v;
}

function storageHint(usage, quota) {
  if (!quota) return 'المتصفح مش بيقول لنا المساحة المتاحة على الجهاز ده.';
  const pct = usage / quota;
  if (pct > 0.85) return 'المساحة على وشك تخلص. اعمل نسخة احتياطية وامسح صور قديمة مش محتاجها.';
  if (pct > 0.7) return 'المساحة بدأت تقل. خد نسخة احتياطية كل فترة.';
  return 'المساحة كافية. الصور بتتصغر تلقائي لحوالي ١٦٠٠ بكسل عشان تاخد مساحة أقل.';
}

/* ---------- شاشة البداية ---------- */
function showSplash(done) {
  const el = $('#splash');
  if (!el) { done(); return; }
  el.hidden = false;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    el.classList.add('hide');
    setTimeout(() => { el.style.display = 'none'; el.hidden = true; el.remove(); }, 320);
    done();
  };
  el.addEventListener('click', finish);
  el.addEventListener('touchstart', finish, { passive: true });
  setTimeout(finish, 1500);
}

let swReloaded = false;
async function boot() {
  if ('serviceWorker' in navigator) {
    const hadController = !!navigator.serviceWorker.controller;
    const register = () => navigator.serviceWorker.register('sw.js').then(reg => {
      reg.update().catch(() => {});
    }).catch(() => {});
    // لما نسخة جديدة تاخد السيطرة، نعيد تحميل مرة واحدة عشان مفيش خلط بين بناء قديم وجديد
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (swReloaded || !hadController) return;
      swReloaded = true;
      if (navigator.serviceWorker.controller) location.reload();
    });
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register);
  }
  document.addEventListener('keydown', e => {
    if (state.viewerId && e.key === 'ArrowLeft') { stepPhoto(1); return; }
    if (state.viewerId && e.key === 'ArrowRight') { stepPhoto(-1); return; }
    if (e.key === 'Escape') {
      if (state.viewerId) closeViewer();
      else if (!$('#patientSheet').hidden) closePatientSheet();
      else if (!$('#menuSheet').hidden) closeMenu();
      else if (!$('#infoSheet').hidden) closeInfo();
    }
  });
  try {
    try { await openDB(); }
    catch (e) { renderFatal('مش قادر أفتح مساحة التخزين', e); return; }
    if (navigator.storage && navigator.storage.persist) { try { await navigator.storage.persist(); } catch (e) {} }
    await loadLockMeta();
    showSplash(async () => {
      try {
        if (lockEnabled()) { pinOpen('unlock'); return; }
        await startApp();
        startIdleWatch();
      } catch (e) { renderFatal('حصل خطأ وانا بفتح قائمة المرضى', e); }
    });
  } catch (e) {
    renderFatal('حصل خطأ وانا بفتح التطبيق', e);
  }
}
async function startApp() {
  if (appStarted) { renderList(); return; }
  appStarted = true;
  await loadPatients();
  const hash = location.hash.match(/^#p\/(.+)$/);
  if (hash) {
    history.replaceState({ screen: 'patient', id: hash[1] }, '', location.hash);
    state.screen = 'patient'; state.patientId = hash[1];
    renderPatient();
  } else {
    history.replaceState({ screen: 'list' }, '', location.pathname);
    renderList();
  }
}
/* ---------- import / restore ---------- */
const ZIP_LOCAL = 0x04034b50, ZIP_CENTRAL = 0x02014b50, ZIP_EOCD = 0x06054b50;
const MANIFEST_FILE = 'بيانات المريض.json';
const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
let importing = false;
let pendingImport = null;

function digits(s) { return String(s == null ? '' : s).replace(/\D/g, ''); }
function samePerson(a, b) {
  const an = norm(a.name), bn = norm(b.name);
  if (an && an === bn) return true;
  const ap = digits(a.phone), bp = digits(b.phone);
  return !!(ap && bp && ap.length >= 7 && ap === bp);
}
function mimeOf(path) {
  const p = String(path || '').toLowerCase();
  if (p.endsWith('.png')) return 'image/png';
  if (p.endsWith('.webp')) return 'image/webp';
  if (p.endsWith('.heic')) return 'image/heic';
  return 'image/jpeg';
}
function tsFromName(path) {
  const m = String(path || '').match(/(\d{4})-(\d{2})-(\d{2})[ _-]+(\d{2})(\d{2})/);
  if (!m) return 0;
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime();
}
function tsFromParts(date, time) {
  const d = String(date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!d) return 0;
  const t = String(time || '').match(/^(\d{1,2}):(\d{2})/);
  return new Date(+d[1], +d[2] - 1, +d[3], t ? +t[1] : 12, t ? +t[2] : 0).getTime();
}
function dosTs(d, t) {
  if (!d) return 0;
  return new Date(1980 + ((d >> 9) & 0x7f), ((d >> 5) & 0x0f) - 1, d & 0x1f, (t >> 11) & 0x1f, (t >> 5) & 0x3f).getTime();
}
function importErrorText(err) {
  const c = err && err.message;
  if (c === 'zip') return 'الملف مش صالح — مش مقروء كـ zip. نزّله تاني من واتساب أو درايف وجرّب.';
  if (c === 'notours') return 'الملف ده مش نسخة احتياطية من التطبيق.';
  if (c === 'badjson') return 'بيانات الملف مكسورة ومش مفهومة.';
  if (c === 'crc') return 'الملف ناقص أو اتغيّر وهو بينتقل. نزّله تاني وجرّب.';
  if (c === 'deflate') return 'المتصفح مش قادر يفك ضغط الملف ده.';
  if (c === 'nopatients') return 'الملف مفيش فيه أي مريض.';
  if (c === 'empty') return 'الملف فاضي.';
  if (c === 'nopassword') return 'النسخة دي محمية بكلمة سر، ومفيش استيراد من غيرها.';
  if (c === 'badpassword') return 'كلمة سر النسخة غلط — الملف مفتوح بكلمة تانية.';
  return 'حصلت مشكلة في قراءة الملف.';
}
function freeName(name, taken) {
  const base = String(name || '').trim() || 'بدون اسم';
  for (let i = 2; i < 100; i++) {
    const n = base + ' (' + String(i).split('').map(c => AR_DIGITS[+c]).join('') + ')';
    if (!taken.has(norm(n))) return n;
  }
  return base + ' (' + Date.now() + ')';
}

function zipParse(buf) {
  const dv = new DataView(buf);
  let eocd = -1;
  const stop = Math.max(0, dv.byteLength - 66000);
  for (let i = dv.byteLength - 22; i >= stop; i--) {
    if (dv.getUint32(i, true) === ZIP_EOCD) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('zip');
  const total = dv.getUint16(eocd + 10, true);
  const cdOff = dv.getUint32(eocd + 16, true);
  if (!total || cdOff + 46 > dv.byteLength) throw new Error('zip');
  const u8 = new Uint8Array(buf), dec = new TextDecoder('utf-8');
  const out = [];
  let p = cdOff;
  for (let i = 0; i < total; i++) {
    if (p + 46 > dv.byteLength || dv.getUint32(p, true) !== ZIP_CENTRAL) throw new Error('zip');
    const method = dv.getUint16(p + 10, true);
    const dosTime = dv.getUint16(p + 12, true), dosDate = dv.getUint16(p + 14, true);
    const crc = dv.getUint32(p + 16, true);
    const csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    if (p + 46 + nlen > dv.byteLength) throw new Error('zip');
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    const lo = dv.getUint32(p + 42, true);
    if (lo + 30 > dv.byteLength || dv.getUint32(lo, true) !== ZIP_LOCAL) throw new Error('zip');
    const dataStart = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
    if (dataStart + csize > dv.byteLength) throw new Error('zip');
    out.push({ name, method, crc, csize, usize, dosTime, dosDate, dataStart, dir: name.endsWith('/') });
    p += 46 + nlen + elen + clen;
  }
  return out;
}

async function zipBytes(buf, e) {
  const raw = new Uint8Array(buf, e.dataStart, e.csize);
  let data;
  if (e.method === 0) data = raw.slice();
  else if (e.method === 8) {
    if (typeof DecompressionStream === 'undefined') throw new Error('deflate');
    const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    data = new Uint8Array(await new Response(stream).arrayBuffer());
  } else throw new Error('zip');
  if (e.crc && crc32(data) !== e.crc) throw new Error('crc');
  return data;
}

/* يقرا الملف ويطلع خطة استرجاع — من غير ما يلمس البيانات الموجودة */
/* ---------- النسخة الاحتياطية المحمية بكلمة سر ---------- */
const BACKUP_MAGIC = 'GPBK1';
const BACKUP_ITER = 150000;

async function pwKey(password, salt, iter) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt, iterations: iter, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
  );
}

function isProtectedBackup(buf) {
  if (!buf || buf.byteLength < 40) return false;
  try { return new TextDecoder().decode(new Uint8Array(buf, 0, 5)) === BACKUP_MAGIC; } catch (e) { return false; }
}

async function encryptBackup(zipBuf, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await pwKey(password, salt, BACKUP_ITER);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, zipBuf));
  const out = new Uint8Array(5 + 16 + 12 + 4 + ct.length);
  out.set(new TextEncoder().encode(BACKUP_MAGIC), 0);
  out.set(salt, 5);
  out.set(iv, 21);
  new DataView(out.buffer).setUint32(33, BACKUP_ITER);
  out.set(ct, 37);
  return out;
}

async function decryptBackup(buf, password) {
  const u = new Uint8Array(buf);
  const salt = u.slice(5, 21), iv = u.slice(21, 33);
  const iter = new DataView(u.buffer, u.byteOffset).getUint32(33) || BACKUP_ITER;
  const key = await pwKey(password, salt, iter);
  let pt;
  try { pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, u.slice(37)); }
  catch (e) { throw new Error('badpassword'); }
  return pt;
}

let pwResolver = null;
function askBackupPassword(fileName, errText) {
  return new Promise(resolve => {
    $('#pwInput').value = '';
    $('#pwErr').textContent = errText || '';
    $('#pwFile').textContent = fileName ? ('الملف: ' + String(fileName).slice(0, 46)) : '';
    showSheet('pwScrim', 'pwSheet');
    setTimeout(() => { try { $('#pwInput').focus(); } catch (e) {} }, 260);
    pwResolver = resolve;
  });
}
function pwFinish(val) {
  if (!pwResolver) return;
  const done = pwResolver; pwResolver = null;
  hideSheet('pwScrim', 'pwSheet');
  done(val);
}
on('btnPwOpen', 'click', () => {
  const v = $('#pwInput').value;
  if (!v) { $('#pwErr').textContent = 'اكتب كلمة السر الأول'; return; }
  pwFinish(v);
});
on('pwInput', 'keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#btnPwOpen').click(); } });
on('btnPwCancel', 'click', () => pwFinish(null));
on('pwScrim', 'click', () => pwFinish(null));

async function readBackup(file) {
  let buf = await file.arrayBuffer();
  if (isProtectedBackup(buf)) {
    let plain = null, lastErr = '';
    for (let attempt = 0; attempt < 3 && !plain; attempt++) {
      const pw = await askBackupPassword(file.name, lastErr);
      if (!pw) throw new Error('nopassword');
      try { plain = await decryptBackup(buf, pw); }
      catch (e) { lastErr = 'كلمة السر غلط — جرّب تاني'; }
    }
    if (!plain) throw new Error('badpassword');
    buf = plain;
  }
  const entries = zipParse(buf);
  const files = entries.filter(e => !e.dir && !/(^|\/)(__MACOSX|\.DS_Store)/i.test(e.name));
  if (!files.length) throw new Error('empty');
  const base = n => n.split('/').pop();
  const isImg = n => /\.(jpe?g|png|webp|heic)$/i.test(n);
  const indexEntry = files.find(f => base(f.name).toLowerCase() === 'index.json');
  const manifests = files.filter(f => base(f.name) === MANIFEST_FILE);
  if (!indexEntry && !manifests.length) throw new Error('notours');

  const anchor = indexEntry || manifests[0];
  const root = anchor.name.includes('/') ? anchor.name.slice(0, anchor.name.lastIndexOf('/') + 1) : '';
  const rel = e => (root && e.name.startsWith(root)) ? e.name.slice(root.length) : e.name;
  const dec = new TextDecoder('utf-8');
  const plan = [];
  let missing = 0;

  if (indexEntry) {
    let index;
    try { index = JSON.parse(dec.decode(await zipBytes(buf, indexEntry))); } catch (e) { throw new Error('badjson'); }
    if (!index || !Array.isArray(index.patients)) throw new Error('notours');
    const used = new Set();
    for (const p of index.patients) {
      if (!p || !String(p.name || '').trim()) continue;
      const folder = safeName(p.name) + '/';
      const photos = [];
      for (const f of files) {
        const r = rel(f);
        if (isImg(r) && r.startsWith(folder) && !used.has(r)) { used.add(r); photos.push({ entry: f, path: r }); }
      }
      if (typeof p.photos === 'number' && p.photos > photos.length) missing += p.photos - photos.length;
      plan.push({ name: p.name, age: p.age || '', phone: p.phone || '', dx: p.case || p.dx || '', notes: p.notes || '', photos });
    }
    for (const f of files) {
      const r = rel(f);
      if (!isImg(r) || used.has(r)) continue;
      const seg = r.includes('/') ? r.split('/')[0] : '';
      let t = plan.find(x => safeName(x.name) === seg);
      if (!t) { t = { name: seg || 'بدون اسم', age: '', phone: '', dx: '', notes: '', photos: [] }; plan.push(t); }
      t.photos.push({ entry: f, path: r });
    }
  } else {
    for (const m of manifests) {
      let data;
      try { data = JSON.parse(dec.decode(await zipBytes(buf, m))); } catch (e) { throw new Error('badjson'); }
      const p = data && data.patient;
      if (!p || !String(p.name || '').trim()) throw new Error('notours');
      const dir = m.name.includes('/') ? m.name.slice(0, m.name.lastIndexOf('/') + 1) : '';
      const photos = [];
      const listed = new Set();
      for (const item of (data.photos || [])) {
        if (!item || !item.file) continue;
        const f = files.find(x => x.name === dir + item.file) || files.find(x => x.name === item.file) || files.find(x => rel(x) === item.file);
        if (!f) { missing++; continue; }
        listed.add(f.name);
        photos.push({ entry: f, path: item.file, ts: tsFromParts(item.date, item.time), note: item.note || '' });
      }
      const folder = safeName(p.name) + '/';
      for (const f of files) {
        if (listed.has(f.name) || !isImg(f.name)) continue;
        const inDir = dir ? f.name.startsWith(dir) : !f.name.includes('/');
        if (inDir || rel(f).startsWith(folder)) { listed.add(f.name); photos.push({ entry: f, path: rel(f) }); }
      }
      plan.push({ name: p.name, age: p.age || '', phone: p.phone || '', dx: p.case || p.dx || '', notes: p.notes || '', photos });
    }
  }

  const merged = [];
  for (const item of plan) {
    const hit = merged.find(x => norm(x.name) === norm(item.name));
    if (hit) {
      hit.photos = hit.photos.concat(item.photos);
      hit.age = hit.age || item.age;
      hit.phone = hit.phone || item.phone;
      hit.dx = hit.dx || item.dx;
      hit.notes = hit.notes || item.notes;
    } else merged.push(item);
  }
  if (!merged.length) throw new Error('nopatients');
  return { buf, plan: merged, missing };
}

async function rollbackImport(j) {
  for (const id of j.photos) { try { await DB.delPhoto(id); } catch (e) {} }
  for (const id of j.patients) { try { await DB.delPatient(id); } catch (e) {} }
  for (const t of j.touched) { try { await DB.putPatient(t.prev); } catch (e) {} }
}

async function applyImport(buf, plan, mode) {
  const existing = await DB.patients();
  const res = { patients: 0, merged: 0, photos: 0, skipped: 0, failed: 0, missing: 0 };
  const journal = { patients: [], photos: [], touched: [] };
  const taken = new Set(existing.map(p => norm(p.name)));
  const byName = new Map(existing.map(p => [norm(p.name), p]));
  const byPhone = new Map();
  for (const p of existing) { const d = digits(p.phone); if (d && d.length >= 7) byPhone.set(d, p); }

  try {
    for (let i = 0; i < plan.length; i++) {
      const item = plan[i];
      $('#savingText').textContent = 'استرجاع ' + (i + 1) + ' من ' + plan.length + '…';
      const hitName = byName.get(norm(item.name));
      const hitPhone = digits(item.phone) ? byPhone.get(digits(item.phone)) : null;
      const match = hitName || hitPhone || null;
      let target = null;

      if (match && mode === 'merge') {
        target = match;
        res.merged++;
        const prev = Object.assign({}, target);
        let changed = false;
        if (!target.age && item.age) { target.age = item.age; changed = true; }
        if (!target.phone && item.phone) { target.phone = item.phone; changed = true; }
        if (!target.dx && item.dx) { target.dx = item.dx; changed = true; }
        if (!target.notes && item.notes) { target.notes = item.notes; changed = true; }
        if (changed) journal.touched.push({ id: target.id, prev });
      } else {
        let name = item.name;
        if (taken.has(norm(name))) name = freeName(name, taken);
        const stamps = item.photos.map(ph => ph.ts || tsFromName(ph.path) || dosTs(ph.entry.dosDate, ph.entry.dosTime) || 0).filter(Boolean);
        const rec = {
          id: uid(),
          name: name,
          age: item.age || '',
          phone: item.phone || '',
          dx: item.dx || '',
          notes: item.notes || '',
          createdAt: stamps.length ? Math.min.apply(null, stamps) : Date.now(),
          updatedAt: stamps.length ? Math.max.apply(null, stamps) : Date.now()
        };
        await DB.putPatient(rec);
        journal.patients.push(rec.id);
        taken.add(norm(name));
        byName.set(norm(name), rec);
        target = rec;
        res.patients++;
      }

      const have = await DB.photosOf(target.id);
      const seen = new Set(have.map(ph => ph.ts));
      let maxTs = target.updatedAt || 0;
      for (const ph of item.photos) {
        let bmp = null;
        try {
          const bytes = await zipBytes(buf, ph.entry);
          const blob = new Blob([bytes], { type: mimeOf(ph.path) });
          bmp = await loadBitmap(blob);
          const ts = ph.ts || tsFromName(ph.path) || dosTs(ph.entry.dosDate, ph.entry.dosTime) || Date.now();
          if (seen.has(ts)) { res.skipped++; continue; }
          const thumb = await toBlob(drawTo(bmp, 420), 0.7);
          const id = uid();
          await DB.putPhoto({ id, patientId: target.id, ts, note: ph.note || '', blob, thumb: thumb || blob, w: bmp.width, h: bmp.height });
          journal.photos.push(id);
          seen.add(ts);
          res.photos++;
          if (ts > maxTs) maxTs = ts;
        } catch (e) {
          res.failed++;
        } finally {
          if (bmp && bmp.close) bmp.close();
        }
      }
      if (maxTs > (target.updatedAt || 0)) {
        if (!journal.touched.some(t => t.id === target.id)) journal.touched.push({ id: target.id, prev: Object.assign({}, target) });
        target.updatedAt = maxTs;
        await DB.putPatient(target);
      }
    }
  } catch (err) {
    await rollbackImport(journal);
    throw err;
  }
  return res;
}

function showSheet(scrimId, sheetId) {
  const s = $('#' + scrimId), sh = $('#' + sheetId);
  s.hidden = false; sh.hidden = false;
  requestAnimationFrame(() => { s.classList.add('show'); sh.classList.add('show'); });
}
function hideSheet(scrimId, sheetId) {
  const s = $('#' + scrimId), sh = $('#' + sheetId);
  s.classList.remove('show'); sh.classList.remove('show');
  setTimeout(() => { s.hidden = true; sh.hidden = true; }, 240);
}

function showDup(list) {
  const head = list.length + ' ' + plural(list.length, 'ملف موجود', 'ملفات موجودة', 'ملف موجود') + ' عندك بالفعل بنفس الاسم أو نفس التليفون:';
  $('#dupBody').innerHTML =
    '<div class="info-note">' + head + '</div>' +
    list.slice(0, 12).map(x => '<div class="stat"><span>' + escapeHtml(x.name) + '</span><span>' +
      (x.photos.length ? x.photos.length + ' صورة' : 'بدون صور') + '</span></div>').join('') +
    (list.length > 12 ? '<div class="info-note">و' + (list.length - 12) + ' كمان…</div>' : '') +
    '<div class="info-note">«ادمج» تضيف الصور على الملفات الموجودة ومش بتعمل ملفات مكررة. «ملفات جديدة» تعملهم ملفات منفصلة جنب الموجود.</div>';
  showSheet('dupScrim', 'dupSheet');
}

function showResult(res) {
  const rows = [['مرضى اتضافوا', res.patients], ['اتحفظوا في ملفات موجودة', res.merged], ['صور رجعت', res.photos]];
  if (res.skipped) rows.push(['صور اتخطيت (موجودة قبل كده)', res.skipped]);
  if (res.failed) rows.push(['صور مش رجعت (تالفة)', res.failed]);
  if (res.missing) rows.push(['صور مش موجودة في الملف', res.missing]);
  $('#resultBody').innerHTML =
    rows.map(r => '<div class="stat"><span>' + r[0] + '</span><span>' + r[1] + '</span></div>').join('') +
    '<div class="info-note">' + ((res.patients + res.merged)
      ? 'اللي كان على التليفون زي ما هو — الاستيراد بيضيف بس ومش بيمسح حاجة.'
      : 'مفيش حاجة اتضافت.') + '</div>';
  showSheet('resultScrim', 'resultSheet');
}

async function runImport(parsed, mode) {
  const saving = $('#saving');
  saving.hidden = false;
  $('#savingText').textContent = 'جاري استرجاع البيانات…';
  try {
    const res = await applyImport(parsed.buf, parsed.plan, mode);
    res.missing = (res.missing || 0) + (parsed.missing || 0);
    await loadPatients();
    if (state.screen !== 'list') {
      state.screen = 'list'; state.patientId = null;
      history.replaceState({ screen: 'list' }, '', location.pathname);
    }
    renderList();
    showResult(res);
  } catch (err) {
    await loadPatients();
    renderList();
    toast('الاستيراد وقف ورجّعت كل حاجة زي ما كانت. ' + importErrorText(err), 7000);
  } finally {
    saving.hidden = true;
    importing = false;
  }
}

async function beginImport(file) {
  if (importing) return;
  importing = true;
  const saving = $('#saving');
  $('#savingText').textContent = 'جاري قراءة الملف…';
  saving.hidden = false;
  try {
    const parsed = await readBackup(file);
    saving.hidden = true;
    const existing = await DB.patients();
    const dup = parsed.plan.filter(item => existing.some(p => samePerson(p, item)));
    if (dup.length) { pendingImport = parsed; importing = false; showDup(dup); return; }
    await runImport(parsed, 'merge');
  } catch (err) {
    saving.hidden = true;
    importing = false;
    toast(importErrorText(err), 6500);
  }
}

on('btnImport', 'click', () => { if (!importing) $('#fileImport').click(); });
on('fileImport', 'change', async e => {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  closeInfo();
  await beginImport(f);
});
on('btnDupMerge', 'click', () => {
  const p = pendingImport; pendingImport = null; hideSheet('dupScrim', 'dupSheet');
  if (p) runImport(p, 'merge');
});
on('btnDupNew', 'click', () => {
  const p = pendingImport; pendingImport = null; hideSheet('dupScrim', 'dupSheet');
  if (p) runImport(p, 'new');
});
on('btnDupCancel', 'click', () => { pendingImport = null; hideSheet('dupScrim', 'dupSheet'); });
on('dupScrim', 'click', () => { pendingImport = null; hideSheet('dupScrim', 'dupSheet'); });
on('btnCloseResult', 'click', () => hideSheet('resultScrim', 'resultSheet'));
on('resultScrim', 'click', () => hideSheet('resultScrim', 'resultSheet'));

/* ---------- open-with (file handling) ---------- */
function openWithSupported() {
  return typeof window.launchQueue !== 'undefined' && typeof window.LaunchParams !== 'undefined';
}
function isInstalled() {
  return isStandalone() || !!(window.matchMedia && window.matchMedia('(display-mode: minimal-ui)').matches);
}
async function whenDbReady() {
  for (let i = 0; i < 120 && !db; i++) await new Promise(r => setTimeout(r, 50));
  return !!db;
}
function closeAllSheets() {
  ['sheetScrim:patientSheet', 'menuScrim:menuSheet', 'infoScrim:infoSheet', 'dupScrim:dupSheet', 'resultScrim:resultSheet', 'confirmScrim:confirmSheet', 'bkScrim:bkSheet', 'pwScrim:pwSheet'].forEach(pair => {
    const parts = pair.split(':');
    const s = $('#' + parts[0]), sh = $('#' + parts[1]);
    if (!s || !sh) return;
    s.classList.remove('show'); sh.classList.remove('show');
    s.hidden = true; sh.hidden = true;
  });
}

let pendingConfirm = null;

/* ملف وصل من بره (فتح بملف / سحب وإفلات) — بيعدي على نفس القراءة والتأكيد والفحص */
async function handleIncomingFile(file) {
  if (!file || typeof file.arrayBuffer !== 'function') return;
  await whenDbReady();
  closeAllSheets();
  const saving = $('#saving');
  $('#savingText').textContent = 'جاري قراءة الملف…';
  saving.hidden = false;
  let parsed;
  try {
    parsed = await readBackup(file);
  } catch (err) {
    saving.hidden = true;
    toast(importErrorText(err), 6500);
    return;
  }
  saving.hidden = true;
  const totalPhotos = parsed.plan.reduce((n, x) => n + x.photos.length, 0);
  pendingConfirm = parsed;
  $('#confirmBody').innerHTML =
    '<div class="stat"><span>الملف</span><span>' + escapeHtml(String(file.name || 'نسخة احتياطية').slice(0, 42)) + '</span></div>' +
    '<div class="stat"><span>مرضى في الملف</span><span>' + parsed.plan.length + '</span></div>' +
    '<div class="stat"><span>صور في الملف</span><span>' + totalPhotos + '</span></div>' +
    '<div class="info-note">الاستيراد بيضيف على اللي موجود ومش بيمسح حاجة. لو فيه مريض بنفس الاسم أو التليفون هيسألك تدمج ولا تعمل ملف جديد.</div>';
  showSheet('confirmScrim', 'confirmSheet');
}

/* بعد التأكيد: نفس سؤال التكرار اللي في الاستيراد اليدوي */
async function continueImport(parsed) {
  const existing = await DB.patients();
  const dup = parsed.plan.filter(item => existing.some(p => samePerson(p, item)));
  if (dup.length) { pendingImport = parsed; showDup(dup); return; }
  await runImport(parsed, 'merge');
}

function setupFileHandling() {
  if (typeof window.launchQueue === 'undefined' || !window.launchQueue || !window.launchQueue.setConsumer) return false;
  try {
    window.launchQueue.setConsumer(async params => {
      if (!params || !params.files || !params.files.length) return;
      await handleIncomingFile(params.files[0]);
    });
    return true;
  } catch (e) {
    return false;
  }
}

function setupDrop() {
  const overlay = $('#dropOverlay');
  const hasFiles = e => !!(e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0);
  window.addEventListener('dragover', e => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (overlay) overlay.hidden = false;
  });
  window.addEventListener('dragleave', e => {
    if (e.relatedTarget) return;
    if (overlay) overlay.hidden = true;
  });
  window.addEventListener('drop', async e => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (overlay) overlay.hidden = true;
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) await handleIncomingFile(f);
  });
}

function renderOpenWithNote() {
  const el = $('#openWithNote');
  if (!el) return;
  if (!openWithSupported()) {
    el.innerHTML = '<b>الفتح المباشر للملف مش متاح في المتصفح ده</b>' +
      'بيشتغل على أندرويد (كروم) بعد تثبيت التطبيق على الشاشة الرئيسية. على المتصفح ده استخدم زرار «استيراد نسخة احتياطية» فوق.';
  } else if (!isInstalled()) {
    el.innerHTML = '<b>الفتح المباشر بيشتغل بعد التثبيت</b>' +
      'ثبّت التطبيق على الشاشة الرئيسية الأول. بعدها افتح ملف النسخة الاحتياطية من تطبيق الملفات على التليفون، اختار «ملفات المرضى»، والتطبيق هيفتح لوحده ويسألك قبل ما يستورد.';
  } else {
    el.innerHTML = '<b>الفتح المباشر شغال على الجهاز ده</b>' +
      'افتح ملف النسخة الاحتياطية من تطبيق الملفات على التليفون، اختار «ملفات المرضى»، والتطبيق هيفتح لوحده ويسألك قبل ما يستورد.';
  }
}

setupFileHandling();
setupDrop();

on('btnConfirmImport', 'click', () => {
  const p = pendingConfirm;
  pendingConfirm = null;
  hideSheet('confirmScrim', 'confirmSheet');
  if (!p) return;
  importing = true;
  continueImport(p);
});
on('btnCancelConfirm', 'click', () => { pendingConfirm = null; hideSheet('confirmScrim', 'confirmSheet'); });
on('confirmScrim', 'click', () => { pendingConfirm = null; hideSheet('confirmScrim', 'confirmSheet'); });

boot();
