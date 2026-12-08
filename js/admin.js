// =========================================================
// หน้าหลังบ้าน (admin.html) — ใช้แทนการแก้ชีต Google Sheets เอง
// ข้อมูลทั้งหมดอ่าน/เขียนผ่าน Google Apps Script (google-apps-script/Code.gs ส่วน "หลังบ้าน")
// ต้องเข้าสู่ระบบด้วย PIN (เจ้าของตั้งใน Script properties ชื่อ ADMIN_PIN)
// =========================================================

// ลิงก์เดียวกับ js/booking.js
const API_URL = 'https://script.google.com/macros/s/AKfycbyCUEb3YTKm6_LoUal5cvBmZZR_-fhcYULSRiH2WDNnSgPOlHGDjqgYY8-Y7ID8rUvWVg/exec';

// คำในชีต — ต้องตรงกับ STATUS / BALANCE / REFUND / PAY_TYPES ใน Code.gs
const ST = { PENDING: 'รอชำระเงิน', CONFIRMED: 'ยืนยันแล้ว', CANCELLED: 'ยกเลิก', EXPIRED: 'หมดเวลา' };
const BAL = { UNPAID: 'ยังไม่ชำระ', CASH: 'เงินสด', TRANSFER: 'โอนหน้าเคาน์เตอร์' };
const REFUND_DONE = 'คืนเงินแล้ว';
const PAY_FULL = 'เต็มจำนวน';
const HOUSE_ORDER = ['lagoon-1', 'lagoon-2', 'lagoon-3', 'studio', 'family-1', 'family-2'];
const CAL_DAYS = 30;
const STORE_KEY = 'lagoonAdminToken';

// ข้อความเมื่อมีปัญหา (รหัสตรงกับ Code.gs)
const ERRORS = {
  bad_pin: 'รหัสไม่ถูกต้อง ลองใหม่อีกครั้ง',
  locked: 'ใส่รหัสผิดหลายครั้งเกินไป ระบบล็อกไว้ 1 ชั่วโมง กรุณารอแล้วค่อยลองใหม่',
  not_configured: 'ยังไม่ได้ตั้งรหัส PIN ในระบบ (ให้เจ้าของตั้ง ADMIN_PIN อย่างน้อย 6 ตัว)',
  network: 'เชื่อมต่อไม่ได้ เช็กอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง',
  auth: 'กรุณาเข้าสู่ระบบอีกครั้ง',
  bad_dates: 'วันที่ไม่ถูกต้อง (วันออกต้องหลังวันเข้า และหลังวันนี้)',
  too_long: 'ช่วงวันยาวเกินไป (ไม่เกิน 90 คืน)',
  bad_house: 'กรุณาเลือกบ้านหรือเต็นท์อย่างน้อย 1 อย่าง',
  bad_tent: 'จำนวนเต็นท์ไม่ถูกต้อง',
  bad_guests: 'จำนวนคนไม่ถูกต้อง',
  bad_name: 'กรุณาใส่ชื่อลูกค้า',
  bad_phone: 'เบอร์โทรยาวเกินไป',
  bad_note: 'หมายเหตุยาวเกินไป',
  bad_total: 'ยอดรวมต้องเป็นตัวเลขเต็ม ไม่ติดลบ',
  not_found: 'ไม่พบการจองนี้ในชีตแล้ว ลองกดโหลดใหม่',
  need_total: 'เหมาลาน: กรุณาใส่ราคาที่ตกลงกับลูกค้า (ใส่ 0 ได้ถ้ายังไม่ตกลง)',
  tent_booked: 'เหมาลานไม่ได้: ช่วงนี้มีลูกค้าจองเต็นท์อยู่แล้ว',
  field_closed: 'จองเต็นท์ไม่ได้: ช่วงนี้มีคนเหมาลานแล้ว',
  server: 'ระบบมีปัญหา ลองใหม่อีกครั้ง',
  no_name: 'ใส่ชื่อของคุณที่ด้านบนก่อน แล้วกดใหม่อีกครั้ง',
  bad_extras: 'รายการเสริมไม่ถูกต้อง (ต้องมีชื่อ ราคาเป็นตัวเลขเต็ม จำนวน 1–100)',
};
const errText = (code) => ERRORS[code] || 'ทำไม่สำเร็จ ลองใหม่อีกครั้ง';
// รหัสการจองที่ชนกัน (เหมาลาน ↔ เต็นท์) ต่อท้ายข้อความ
const idsText = (out) => (Array.isArray(out.ids) && out.ids.length ? ` (รหัส ${out.ids.join(', ')})` : '');

// ---------- ตัวช่วย ----------
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const baht = (n) => Number(n || 0).toLocaleString('th-TH');
const pad = (n) => String(n).padStart(2, '0');
const TH_M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const TH_D = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const TH_M_FULL = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const dp = { month: '', step: 'in' }; // month = 'YYYY-MM' ที่โชว์อยู่ · step = แตะครั้งต่อไปเป็นวันเข้าหรือวันออก
const isISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const utc = (iso) => new Date(iso + 'T00:00:00Z');
const addDays = (iso, n) => { const t = utc(iso); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const nightsBetween = (a, b) => Math.round((utc(b) - utc(a)) / 86400000);
const bangkokToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
const bangkokTime = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
// "ส. 18 ต.ค." (ปีอื่นต่อท้าย พ.ศ. 2 หลัก)
function thDate(iso) {
  if (!isISO(iso)) return esc(iso || '-');
  const t = utc(iso);
  const y = t.getUTCFullYear();
  const thisYear = Number(state.today.slice(0, 4));
  return `${TH_D[t.getUTCDay()]} ${t.getUTCDate()} ${TH_M[t.getUTCMonth()]}${y !== thisYear ? ' ' + String(y + 543).slice(2) : ''}`;
}
const dateRange = (b) => `${thDate(b.checkin)} – ${thDate(b.checkout)} · ${b.nights} คืน`;
// "2026-10-03 16:30" (เวลาไทย) → Date
const deadlineDate = (s) => new Date(String(s).replace(' ', 'T') + ':00+07:00');
function countdown(s) {
  const ms = deadlineDate(s) - Date.now();
  if (!(ms > 0)) return 'เลยเวลาแล้ว';
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return `เหลือ ${h ? h + ' ชม. ' : ''}${m} นาที`;
}
// ชื่อแอดมินในเครื่องนี้ (ส่งไปกับทุกคำสั่งที่แก้ชีต · Code.gs บันทึกในช่อง 'แอดมินผู้ทำรายการ')
const NAME_KEY = 'lagoonAdminName';
let nameMem = '';
const cleanName = (s) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 30);
const myName = {
  get() { try { return cleanName(localStorage.getItem(NAME_KEY)) || nameMem; } catch (e) { return nameMem; } },
  set(v) { nameMem = cleanName(v); try { localStorage.setItem(NAME_KEY, nameMem); } catch (e) { /* ไม่เป็นไร */ } },
};

const store = {
  get() { try { return JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { return null; } },
  set(v) { try { v ? localStorage.setItem(STORE_KEY, JSON.stringify(v)) : localStorage.removeItem(STORE_KEY); } catch (e) { /* ไม่เป็นไร */ } },
};

// ---------- สถานะของหน้า ----------
const state = {
  token: '', data: null, tab: 'calendar', loading: false, loadedAt: 0,
  today: bangkokToday(), focus: '', addHouses: new Set(), blockHouses: new Set(),
  pick: null, // ช่วงวันที่เลือกในปฏิทิน
  editId: '', // กำลังแก้การจองรหัสนี้ในฟอร์ม (ว่าง = เพิ่มการจองใหม่)
  extras: [], // รายการเสริมในฟอร์ม [{ name, price, qty }]
};
const bookings = () => (state.data ? state.data.bookings : []);
const houseIds = () => HOUSE_ORDER.filter((h) => state.data && state.data.houses[h]);
const FIELD = 'field'; // รหัสบ้านของแถวเหมาลานใน Code.gs (FIELD_ROW)
const houseName = (id) => (id === FIELD ? 'ลาน (มีคนเหมาลาน)' : state.data && state.data.houses[id] ? state.data.houses[id].name : id);
// การจองที่ยังล็อกบ้านอยู่
const isActive = (b) => b.status === ST.CONFIRMED || b.status === ST.PENDING;
// เต็นท์เช่า: rent = หลังใหญ่ · rentSmall = หลังเล็ก (หลังละ 2 ท่านทั้งคู่ · ระบบเก่ายังไม่ส่ง rentSmall = 0)
const rentAll = (b) => (Number(b.rent) || 0) + (Number(b.rentSmall) || 0);
const people = (b) => (Number(b.guests) || 0) + (Number(b.tent) || 0) + rentAll(b) * 2;
const byId = (id) => bookings().find((b) => b.id === id);

// ---------- เรียก Google Apps Script ----------
// ส่งแบบไม่ใส่ Content-Type (เป็น text/plain) เหมือน js/booking.js — ไม่ติด CORS
async function api(action, payload = {}) {
  let out;
  const by = myName.get();
  if (action !== 'login' && action !== 'list' && !by) { showNameForm(); return { ok: false, error: 'no_name' }; }
  try {
    const res = await fetch(API_URL, { method: 'POST', body: JSON.stringify({ admin: action, token: state.token, by, ...payload }) });
    out = await res.json();
  } catch (err) {
    return { ok: false, error: 'network' };
  }
  if (!out || typeof out !== 'object') return { ok: false, error: 'server' };
  if (out.error === 'auth' || (out.error === 'not_configured' && action !== 'login')) logout(errText(out.error));
  return out;
}

// ---------- เข้าสู่ระบบ / ออก ----------
function showLogin(msg = '') {
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#login-error').textContent = msg;
  $('#pin').value = '';
  $('#admin-name').value = myName.get();
  (myName.get() ? $('#pin') : $('#admin-name')).focus();
}
function logout(msg = '') {
  state.token = '';
  state.data = null;
  store.set(null);
  showLogin(msg);
}
$('#show-pin').addEventListener('change', (e) => { $('#pin').type = e.target.checked ? 'text' : 'password'; });
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pin = $('#pin').value.replace(/\s/g, '');
  const errEl = $('#login-error');
  const name = cleanName($('#admin-name').value);
  if (!name) { errEl.textContent = 'กรุณาใส่ชื่อของคุณ'; $('#admin-name').focus(); return; }
  if (!pin) { errEl.textContent = 'กรุณาใส่รหัส PIN'; return; }
  myName.set(name);
  const btn = e.target.querySelector('button[type=submit]');
  btn.disabled = true;
  btn.textContent = 'กำลังเข้าสู่ระบบ…';
  errEl.textContent = '';
  const out = await api('login', { pin });
  btn.disabled = false;
  btn.textContent = 'เข้าสู่ระบบ';
  if (!out.ok) {
    // ระบบจองเวอร์ชันเก่ายังไม่รู้จักคำสั่ง login จะตอบเป็น error ของการจอง (เช่น bad_house)
    const loginCodes = ['bad_pin', 'locked', 'not_configured', 'network', 'server'];
    errEl.textContent = loginCodes.includes(out.error) ? errText(out.error)
      : 'ระบบหลังบ้านยังไม่เปิดใช้งาน (ต้องอัปเดตระบบจองใน Apps Script ก่อน)';
    $('#pin').select();
    return;
  }
  state.token = out.token;
  store.set({ token: out.token, exp: out.exp });
  startApp();
});
$('#logout').addEventListener('click', () => logout('ออกจากระบบแล้ว'));

// ปุ่มโหมดสว่าง/มืด (ภูมิขอ 8 ธ.ค. 2569) · จำค่าในเครื่อง ใช้ค่าเดียวกับหน้าเว็บลูกค้า (lagoon-theme)
// ยังไม่เคยกด = ตามการตั้งค่าเครื่อง
const THEME_KEY = 'lagoon-theme';
const darkMq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const isDark = () => {
  const t = document.documentElement.getAttribute('data-theme');
  return t ? t === 'dark' : !!(darkMq && darkMq.matches);
};
function syncTheme() {
  const dark = isDark();
  $('#theme-btn').textContent = dark ? '☀️ โหมดสว่าง' : '🌙 โหมดมืด';
  $('#theme-btn').setAttribute('aria-label', dark ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#10130f' : '#1f3b2c');
}
$('#theme-btn').addEventListener('click', () => {
  const next = isDark() ? 'light' : 'dark';
  const sys = darkMq && darkMq.matches ? 'dark' : 'light';
  // ตรงกับเครื่องอยู่แล้ว = ไม่ต้องจำ (เปลี่ยนเครื่องทีหลังจะตามได้)
  if (next === sys) document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', next);
  try { next === sys ? localStorage.removeItem(THEME_KEY) : localStorage.setItem(THEME_KEY, next); } catch (e) { /* ไม่เป็นไร */ }
  syncTheme();
});
if (darkMq && darkMq.addEventListener) darkMq.addEventListener('change', syncTheme);
syncTheme();

// ชื่อแอดมินบนหัวหน้า (ไม่มีปุ่มเปลี่ยนชื่อแล้ว) (เครื่องที่เคยเข้าไว้ก่อนมีช่องชื่อ จะขึ้นฟอร์มให้ใส่ก่อน)
function showName() {
  const n = myName.get();
  $('#me-name').textContent = n || 'ยังไม่ใส่ชื่อ';
  if (!n) showNameForm();
}
function showNameForm() {
  const f = $('#name-form');
  f.hidden = false;
  $('#name-input').value = myName.get();
  $('#name-input').focus();
}
$('#name-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const n = cleanName($('#name-input').value);
  if (!n) { $('#name-input').focus(); return; }
  myName.set(n);
  $('#name-form').hidden = true;
  showName();
  toast('บันทึกชื่อแล้ว: ' + n);
});

function startApp() {
  $('#login').hidden = true;
  $('#app').hidden = false;
  showName();
  if (state.tab === 'add') openAdd(); else setTab(state.tab, false);
  load();
}

// ---------- โหลดข้อมูล ----------
async function load() {
  if (state.loading || !state.token) return;
  state.loading = true;
  const btn = $('#refresh');
  btn.disabled = true;
  btn.textContent = 'กำลังโหลด…';
  const out = await api('list');
  state.loading = false;
  btn.disabled = false;
  btn.textContent = '↻ โหลดใหม่';
  if (!state.token) return; // ถูกออกจากระบบระหว่างโหลด
  const errEl = $('#load-error');
  if (!out.ok) {
    errEl.hidden = false;
    errEl.textContent = 'โหลดข้อมูลไม่สำเร็จ: ' + errText(out.error);
    return;
  }
  errEl.hidden = true;
  state.data = out;
  state.today = out.today || bangkokToday();
  state.loadedAt = Date.now();
  $('#updated').textContent = `อัปเดตล่าสุด ${bangkokTime()} น.`;
  render();
  if (state.focus) openBooking(state.focus);
}
$('#refresh').addEventListener('click', load);
// กลับมาที่หน้านี้ (สลับแอป/เปิดจอ) → โหลดใหม่ ถ้าโหลดไว้นานกว่า 30 วินาที
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.token && Date.now() - state.loadedAt > 30000) load();
});
// นับถอยหลังเวลาชำระทุก 30 วินาที (เปลี่ยนแค่ตัวเลข ไม่วาดการ์ดใหม่)
setInterval(() => {
  document.querySelectorAll('[data-countdown]').forEach((el) => { el.textContent = countdown(el.dataset.countdown); });
}, 30000);

// ---------- แท็บ ----------
const TABS = ['add', 'today', 'pending', 'upcoming', 'calendar', 'all'];
function setTab(tab, scroll = true) {
  state.tab = TABS.includes(tab) ? tab : 'today';
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === state.tab)));
  TABS.forEach((t) => { $('#v-' + t).hidden = t !== state.tab; });
  renderView();
  if (scroll) window.scrollTo(0, 0);
}
document.querySelector('.tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (!b) return;
  if (b.dataset.tab === 'add') openAdd();
  else setTab(b.dataset.tab);
});

function render() {
  const pending = bookings().filter((b) => b.status === ST.PENDING && !b.blocked).length;
  const count = $('#pending-count');
  count.hidden = !pending;
  count.textContent = pending;
  renderView();
}
function renderView() {
  if (!state.data) return;
  ({ today: renderToday, pending: renderPending, upcoming: renderUpcoming, calendar: renderCalendar, all: renderAll, add: refreshAdd })[state.tab]();
}

// ---------- การ์ดการจอง ----------
function statusClass(b) {
  if (b.blocked && b.status === ST.CONFIRMED) return 'blocked';
  return { [ST.PENDING]: 'pending', [ST.CONFIRMED]: 'confirmed', [ST.CANCELLED]: 'cancelled', [ST.EXPIRED]: 'expired' }[b.status] || 'other';
}
function itemsText(b) {
  const parts = b.field ? ['🎪 เหมาลานทั้งลาน'] : [];
  if (b.houseNames.length) parts.push(b.houseNames.join(', '));
  if (b.tent) parts.push(`เต็นท์มาเอง ${b.tent} ท่าน`);
  if (b.rent) parts.push(`เช่าเต็นท์หลังใหญ่ ${b.rent} หลัง`);
  if (b.rentSmall) parts.push(`เช่าเต็นท์หลังเล็ก ${b.rentSmall} หลัง`);
  return parts.join(' + ') || 'ลานกางเต็นท์';
}
// ยอดที่ยังต้องเก็บ = ยอดรวม − ที่จ่ายมาแล้ว
const remaining = (b) => Math.max(0, (Number(b.total) || 0) - (Number(b.due) || 0));
// ยกเลิกแล้วไม่คืนมัดจำ 50% ทุกกรณี (เจ้าของยืนยัน 4 ต.ค. 2569)
// - ชำระเต็มจำนวน (มีมัดจำ 50% อยู่ในนั้น) → โอนคืนส่วนที่เกินมัดจำ = 50% ของยอดจอง
// - มัดจำ 50% → ไม่คืน · คืนได้เฉพาะเหตุฉุกเฉินที่เจ้าของตัดสินใจเอง (ไม่มียอดอัตโนมัติ)
const paidSomething = (b) => (b.payType === PAY_FULL || /มัดจำ/.test(b.payType || '')) && Number(b.due) > 0;
// เงินที่ยังต้องเก็บจากแขก (เหมือนบรรทัด "ยังต้องเก็บอีก" บนการ์ด)
const refundAmount = (b) => Math.floor((Number(b.total) || 0) / 2);
const fullRefund = (b) => b.payType === PAY_FULL && paidSomething(b);
// รายการเสริม (จ่ายเพิ่ม · แยกจากค่าที่พัก) · Code.gs ตั้ง 'ยังไม่ชำระ' ให้เองเมื่อมีค่าเสริมที่ยังไม่ได้เก็บ
const extrasList = (b) => (Array.isArray(b.extras) ? b.extras : []);
const extrasTotal = (b) => extrasList(b).reduce((s, x) => s + (Number(x.price) || 0) * (Number(x.qty) || 0), 0);
const extrasDue = (b) => Math.max(0, extrasTotal(b) - (Number(b.extrasPaid) || 0));
const owed = (b) => (!b.blocked && b.status === ST.CONFIRMED && b.balance === BAL.UNPAID ? remaining(b) + extrasDue(b) : 0);
const extraLine = (x) => `${x.name} × ${x.qty} = ${baht(x.price * x.qty)} บาท`;

// ---------- ข้อความส่งลูกค้าทาง LINE ----------
// ข้อมูลร้านทั้งหมดมาจากหน้าเว็บ (booking.html / stay.html) — ห้ามแต่งเพิ่ม
const SHOP = {
  name: 'The Lagoon Camping Resort',
  promptpay: '090-936-5562',
  phone: '081-930-4969',
  map: 'https://goo.gl/maps/8mGhpGAEaRzAJNGq6',
  times: 'เช็กอินได้ตั้งแต่ 11:00 น. และเช็กเอาต์ก่อน 12:00 น.', // stay.html
  noRefund: 'หากยกเลิก จะไม่มีการคืนมัดจำให้ ทุกกรณี', // แม่แบบที่แอดมินใช้อยู่ (ข้อมูลรีสอร์ท)
  quiet: 'ขอความกรุณางดเสียงดังหลัง 22.00 น. นะคะ', // แม่แบบที่แอดมินใช้อยู่ (ข้อมูลรีสอร์ท)
  payLater: 'เงินสดหรือโอนหน้าเคาน์เตอร์',
};
const TH_DAY_FULL = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
// "เสาร์ 18 ต.ค. 2569" (ข้อความธรรมดา ไม่ใช่ HTML)
function msgDate(iso) {
  if (!isISO(iso)) return String(iso || '-');
  const t = utc(iso);
  return `${TH_DAY_FULL[t.getUTCDay()]} ${t.getUTCDate()} ${TH_M[t.getUTCMonth()]} ${t.getUTCFullYear() + 543}`;
}
// ยืนยันแล้ว + เข้าพักพรุ่งนี้ → ใช้ข้อความเตือนก่อนมา
const isReminder = (b) => !!b && !b.blocked && b.status === ST.CONFIRMED && b.checkin === addDays(state.today, 1);
const msgLabel = (b) => (isReminder(b) ? '📋 คัดลอกข้อความเตือนก่อนมา' : '📋 คัดลอกข้อความส่งลูกค้า');
function messageFor(b) {
  if (!b || b.blocked) return '';
  const name = b.name ? `คุณ${b.name}` : 'คุณลูกค้า';
  const stay = [
    `รหัสการจอง: ${b.id}`,
    `ที่พัก: ${itemsText(b)}`,
    `เข้าพัก: ${msgDate(b.checkin)}`,
    `วันออก: ${msgDate(b.checkout)} (${b.nights} คืน)`,
  ];
  if (people(b)) stay.push(`จำนวน: ${people(b)} ท่าน`);
  if (extrasList(b).length) stay.push(`รายการเสริม: ${extrasList(b).map(extraLine).join(' · ')}`);
  const due = owed(b);
  const payLine = due ? (Number(b.due) > 0
    ? `ชำระแล้ว ${baht(b.due)} บาท · ส่วนที่เหลือ ${baht(due)} บาท ชำระวันเช็กอิน (${SHOP.payLater})`
    : `ยอดที่ต้องชำระวันเช็กอิน ${baht(due)} บาท (${SHOP.payLater})`) : 'ชำระครบแล้ว ✓';

  if (b.status === ST.PENDING) {
    const lines = [`สวัสดี${name} 🙏`, `${SHOP.name} ได้รับการจองแล้ว`, '', ...stay, `ยอดรวม: ${baht(b.total)} บาท`, ''];
    lines.push(`💰 ยอดที่ต้องโอน: ${baht(b.due)} บาท${b.payType ? ` (${b.payType})` : ''}`);
    if (b.deadline) {
      const [d, t] = String(b.deadline).split(' ');
      lines.push(`กรุณาโอนภายใน ${msgDate(d)}${t ? ` เวลา ${t} น.` : ''}`);
    }
    lines.push(`พร้อมเพย์ ${SHOP.promptpay}`, 'โอนแล้วส่งสลิปในแชตนี้ได้เลย');
    if (b.payType !== PAY_FULL && remaining(b) > 0) lines.push(`(ส่วนที่เหลือ ${baht(remaining(b))} บาท ชำระวันเช็กอิน ${SHOP.payLater})`);
    return lines.join('\n');
  }
  if (b.status === ST.CONFIRMED && b.checkin === state.today) {
    const lines = [`สวัสดี${name} 🙏`, `พบกันวันนี้ที่ ${SHOP.name}`, `ที่พัก: ${itemsText(b)} (${b.nights} คืน)`, SHOP.times];
    if (due) lines.push(`ยอดที่ต้องชำระวันนี้ ${baht(due)} บาท (${SHOP.payLater})`);
    lines.push(`แผนที่: ${SHOP.map}`, `หาทางไม่เจอ โทร ${SHOP.phone}`);
    return lines.join('\n');
  }
  // เตือนก่อนมา 1 วัน (เข้าพักพรุ่งนี้)
  if (isReminder(b)) {
    return [`สวัสดี${name} 🙏`, `พรุ่งนี้พบกันที่ ${SHOP.name} นะคะ`, '', ...stay, payLine, '',
      SHOP.times, SHOP.quiet, `แผนที่: ${SHOP.map}`, `หาทางไม่เจอ โทร ${SHOP.phone}`].join('\n');
  }
  if (b.status === ST.CONFIRMED) {
    return [`ยืนยันการจองแล้ว ✅`, `${name}`, '', ...stay, `ยอดรวม: ${baht(b.total)} บาท`, payLine, '',
      SHOP.times, SHOP.noRefund, SHOP.quiet, `แผนที่: ${SHOP.map}`, `สอบถาม โทร ${SHOP.phone}`, `ขอบคุณที่ใช้บริการ ${SHOP.name} 🙏`].join('\n');
  }
  if (b.status === ST.CANCELLED) {
    const lines = [`สวัสดี${name}`, `ยกเลิกการจองเรียบร้อยแล้ว`, `รหัสการจอง: ${b.id}`,
      `ที่พัก: ${itemsText(b)}`, `วันที่: ${msgDate(b.checkin)} – ${msgDate(b.checkout)}`];
    // ชำระเต็มจำนวน → คืน 50% ของยอดจอง · มัดจำ → ไม่คืน (เว้นแต่กรณีฉุกเฉินที่แอดมินกด "คืนเงินแล้ว")
    if (fullRefund(b)) {
      lines.push(b.refund === REFUND_DONE
        ? `โอนเงินคืน 50% ของยอดจอง ${baht(refundAmount(b))} บาท เรียบร้อยแล้ว`
        : `ได้รับเงินคืน 50% ของยอดจอง = ${baht(refundAmount(b))} บาท (แอดมินโอนคืนให้)`);
    } else if (b.refund === REFUND_DONE) lines.push('โอนเงินคืนให้เรียบร้อยแล้ว (กรณีพิเศษ)');
    else if (paidSomething(b)) lines.push('ตามเงื่อนไขการจอง ไม่คืนมัดจำ');
    lines.push(`ขอบคุณที่ติดต่อ ${SHOP.name} 🙏`);
    return lines.join('\n');
  }
  return '';
}

function moneyHtml(b) {
  if (b.blocked) return '';
  const lines = [];
  if (b.status === ST.PENDING) {
    lines.push(`<b>ต้องโอน ${baht(b.due)} บาท</b> (${esc(b.payType || '-')}) · ยอดรวม ${baht(b.total)} บาท`);
    if (b.deadline) {
      const [d, t] = b.deadline.split(' ');
      lines.push(`โอนภายใน ${thDate(d)} ${esc(t || '')} น. · <b class="warn" data-countdown="${esc(b.deadline)}">${countdown(b.deadline)}</b>`);
    }
  } else if (b.status === ST.CANCELLED) {
    lines.push(`ยอดรวม ${baht(b.total)} บาท · ${esc(b.payType || '-')}`);
    if (fullRefund(b)) {
      lines.push(b.refund === REFUND_DONE ? `<b class="ok">✓ โอนคืนแล้ว ${baht(refundAmount(b))} บาท</b>` : `<b class="warn">ต้องโอนคืน 50% = ${baht(refundAmount(b))} บาท</b>`);
    } else if (b.refund === REFUND_DONE) lines.push('<b class="ok">✓ คืนเงินแล้ว (กรณีฉุกเฉิน)</b>');
    else if (paidSomething(b)) lines.push('ไม่คืนมัดจำ (ตามเงื่อนไข) · เหตุฉุกเฉินให้เจ้าของตัดสินใจ');
  } else if (b.status === ST.EXPIRED) {
    lines.push(`ไม่ได้โอนภายในเวลา · ยอดที่ต้องโอน ${baht(b.due)} บาท (${esc(b.payType || '-')})`);
  } else {
    const ex = extrasTotal(b);
    lines.push(`${ex ? 'ค่าที่พัก' : 'ยอดรวม'} <b>${baht(b.total)} บาท</b>${b.payType ? ' · ' + esc(b.payType) : ''}`);
    if (ex) {
      lines.push(`➕ รายการเสริม ${baht(ex)} บาท<br><small>${extrasList(b).map((x) => esc(extraLine(x))).join('<br>')}</small>`);
      lines.push(`รวมทั้งหมด <b>${baht(Number(b.total) + ex)} บาท</b>`);
    }
    if (b.balance === BAL.UNPAID) lines.push(`<b class="warn">ยังต้องเก็บอีก ${baht(owed(b))} บาท</b>${b.due ? ` (จ่ายแล้ว ${baht(Number(b.due) + (Number(b.extrasPaid) || 0))})` : ''}`);
    else if (b.balance) lines.push(`<b class="ok">✓ เก็บส่วนที่เหลือแล้ว (${esc(b.balance)})</b>`);
    else if (b.payType === PAY_FULL) lines.push('<b class="ok">✓ จ่ายครบแล้ว</b>');
  }
  return `<div class="money">${lines.map((l) => `<p>${l}</p>`).join('')}</div>`;
}

// ปุ่มตามสถานะ: [รหัสคำสั่ง, ข้อความปุ่ม, คำถามยืนยัน, แบบปุ่ม]
function actionsFor(b) {
  const a = [];
  if (b.blocked) {
    if (b.status === ST.CONFIRMED) a.push(['cancel', 'เปิดให้จองได้', `เปิดบ้านให้รับจองช่วง ${dateRange(b)} ใช่ไหม?`, 'danger']);
    else a.push(['reopen', 'ปิดบ้านอีกครั้ง', 'ปิดบ้านช่วงนี้อีกครั้งใช่ไหม?', 'link']);
    return a;
  }
  if (b.status === ST.PENDING || b.status === ST.EXPIRED) {
    a.push(['confirm', 'ได้รับเงินแล้ว ยืนยัน', `ได้รับเงิน ${baht(b.due)} บาทแล้ว ใช่ไหม? (เช็กสลิปแล้ว)`, 'primary']);
    a.push(['cancel', 'ยกเลิก', 'ยกเลิกการจองนี้ใช่ไหม? บ้านจะว่างให้คนอื่นจองได้', 'danger']);
  } else if (b.status === ST.CONFIRMED) {
    if (b.balance === BAL.UNPAID) {
      a.push(['cash', 'รับเงินสด', `ได้รับเงินสด ${baht(owed(b))} บาทแล้ว ใช่ไหม?`, 'primary']);
      a.push(['transfer', 'รับโอน', `ได้รับเงินโอน ${baht(owed(b))} บาทแล้ว ใช่ไหม?`, 'primary']);
    } else if (b.balance === BAL.CASH || b.balance === BAL.TRANSFER) {
      a.push(['unpaid', 'แก้: ยังไม่ได้รับเงิน', 'เปลี่ยนกลับเป็น “ยังไม่ได้รับเงินส่วนที่เหลือ” ใช่ไหม?', 'link']);
    }
    a.push(['cancel', 'ยกเลิกการจอง', fullRefund(b)
      ? `ยกเลิกการจองนี้ใช่ไหม? ลูกค้าจ่ายเต็มจำนวน ต้องโอนคืน 50% = ${baht(refundAmount(b))} บาท`
      : 'ยกเลิกการจองนี้ใช่ไหม? (ตามเงื่อนไข ไม่คืนมัดจำ ยกเว้นเหตุฉุกเฉินที่เจ้าของอนุมัติ)', 'danger']);
  } else if (b.status === ST.CANCELLED) {
    // ชำระเต็มจำนวน → โอนคืน 50% ของยอดจอง · มัดจำ → คืนเฉพาะเหตุฉุกเฉิน (เจ้าของตัดสินใจ ไม่มียอดอัตโนมัติ)
    if (fullRefund(b)) {
      if (b.refund === REFUND_DONE) a.push(['unrefund', 'แก้: ยังไม่ได้โอนคืน', 'เปลี่ยนกลับเป็น “ยังไม่ได้โอนคืน” ใช่ไหม?', 'link']);
      else a.push(['refund', `โอนคืนแล้ว ${baht(refundAmount(b))} บาท`, `โอนคืนลูกค้า 50% = ${baht(refundAmount(b))} บาทแล้ว ใช่ไหม?`, 'primary']);
    } else if (b.refund === REFUND_DONE) a.push(['unrefund', 'แก้: ยังไม่ได้คืนเงิน', 'เปลี่ยนกลับเป็น “ยังไม่ได้คืนเงิน” ใช่ไหม?', 'link']);
    else if (paidSomething(b)) a.push(['refund', 'คืนเงินแล้ว (กรณีฉุกเฉิน)', 'บันทึกว่าโอนคืนลูกค้าแล้ว (เหตุฉุกเฉิน เจ้าของอนุมัติแล้ว) ใช่ไหม?', 'link']);
    a.push(['reopen', 'ยกเลิกผิด? เปิดการจองนี้อีกครั้ง', 'เปิดการจองนี้กลับมาเป็น “ยืนยันแล้ว” ใช่ไหม?', 'link']);
  }
  return a;
}

// ปุ่มคัดลอก/ดูข้อความ (ใช้ทั้งในการ์ด และรายการ "พรุ่งนี้")
function msgButtons(b) {
  if (!messageFor(b)) return '';
  return `<div class="msg-acts">
      <button type="button" class="msg-copy" data-msg-copy>${msgLabel(b)}</button>
      <button type="button" class="link" data-msg-view aria-expanded="false">ดูข้อความ</button>
    </div>
    <div class="msg-box" hidden><textarea readonly rows="8" aria-label="ข้อความส่งลูกค้า"></textarea></div>`;
}
function card(b) {
  const cls = statusClass(b);
  const pill = cls === 'blocked' ? 'ปิดบ้าน' : (b.status || 'ไม่มีสถานะ');
  const phone = String(b.phone || '').replace(/[^\d+]/g, '');
  const who = b.blocked ? '' : `<p class="who"><b>${esc(b.name || '-')}</b>${people(b) ? ` · ${b.field ? 'แขกประมาณ ' : ''}${people(b)} ท่าน` : ''}${b.guests && (b.tent || rentAll(b)) ? ` (ในบ้าน ${b.guests})` : ''}</p>`;
  return `
  <article class="bk st-${cls}${b.field ? ' is-field' : ''}" id="b-${esc(b.id)}" data-id="${esc(b.id)}">
    <div class="bk-top"><span class="pill">${esc(pill)}</span>${b.field ? '<span class="field-badge">🎪 เหมาลาน</span>' : ''}${b.lineLinked && !b.blocked ? '<span class="line-badge" title="ลูกค้าทัก LINE พร้อมเลขการจองแล้ว กดยืนยันแล้วระบบส่งใบยืนยันเข้า LINE ให้">LINE ✓</span>' : ''}<span class="bk-id">${esc(b.id)}</span></div>
    <h3>${b.blocked ? 'ปิดบ้าน: ' : ''}${esc(b.blocked ? b.houseNames.join(', ') : itemsText(b))}</h3>
    <p class="dates">${dateRange(b)}</p>
    ${who}
    ${b.note ? `<p class="bk-note">📝 ${esc(b.note)}</p>` : ''}
    ${moneyHtml(b)}
    ${logHtml(b)}
    ${phone.length >= 9 && !b.blocked ? `<a class="btn-call" href="tel:${esc(phone)}">📞 โทร ${esc(b.phone)}</a>` : (b.phone ? `<p>📞 ${esc(b.phone)}</p>` : '')}
    ${msgButtons(b)}
    <p class="edit-row"><button type="button" class="link" data-edit>✏️ ${b.blocked ? 'แก้ช่วงปิดบ้าน' : 'แก้ไขการจอง'}</button></p>
    <div class="acts">${actionsFor(b).map(([act, label, ask, kind]) =>
      `<button type="button" class="${kind}" data-act="${act}" data-ask="${esc(ask)}">${esc(label)}</button>`).join('')}</div>
    <div class="ask" hidden>
      <p class="ask-q"></p>
      <div class="acts"><button type="button" class="primary" data-yes>ใช่</button><button type="button" class="ghost" data-no>ไม่ใช่</button></div>
    </div>
    <p class="error card-error" role="alert"></p>
  </article>`;
}
// ใครทำอะไรล่าสุด (Code.gs ส่ง log มา ล่าสุดก่อน · ระบบเก่าไม่ส่ง = ไม่แสดง)
function logHtml(b) {
  const log = Array.isArray(b.log) ? b.log : [];
  if (!log.length) return '';
  if (log.length === 1) return `<p class="bk-log">👤 ${esc(log[0])}</p>`;
  return `<details class="bk-log"><summary>👤 ${esc(log[0])}</summary><ul>${log.slice(1).map((l) => `<li>${esc(l)}</li>`).join('')}</ul></details>`;
}
const cards = (list, empty) => (list.length ? list.map(card).join('') : `<p class="empty">${empty}</p>`);

// กดปุ่มบนการ์ด → ถามยืนยันในการ์ดก่อน → กด "ใช่" ค่อยทำจริง
const ACTIONS = {
  confirm: ['setStatus', { status: 'CONFIRMED' }, 'ยืนยันการจองแล้ว'],
  reopen: ['setStatus', { status: 'CONFIRMED' }, 'เปิดกลับมาแล้ว'],
  cancel: ['setStatus', { status: 'CANCELLED' }, 'ยกเลิกแล้ว'],
  cash: ['setBalance', { value: 'CASH' }, 'บันทึกรับเงินสดแล้ว'],
  transfer: ['setBalance', { value: 'TRANSFER' }, 'บันทึกรับโอนแล้ว'],
  unpaid: ['setBalance', { value: 'UNPAID' }, 'แก้เป็นยังไม่ได้รับเงินแล้ว'],
  refund: ['setRefund', { done: true }, 'บันทึกคืนเงินแล้ว'],
  unrefund: ['setRefund', { done: false }, 'แก้เป็นยังไม่ได้คืนเงินแล้ว'],
};
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act], [data-yes], [data-no]');
  const c = el && el.closest('.bk');
  if (!c) return;
  const ask = c.querySelector('.ask');
  const errEl = c.querySelector('.card-error');
  if (el.dataset.act) {
    c.dataset.pending = el.dataset.act;
    ask.querySelector('.ask-q').textContent = el.dataset.ask;
    ask.hidden = false;
    errEl.textContent = '';
    ask.querySelector('[data-yes]').focus();
    return;
  }
  if (el.hasAttribute('data-no')) { ask.hidden = true; return; }
  const [action, extra, done] = ACTIONS[c.dataset.pending] || [];
  if (!action) return;
  c.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  el.textContent = 'กำลังบันทึก…';
  const out = await api(action, { id: c.dataset.id, ...extra });
  if (!state.token) return;
  if (!out.ok) {
    c.querySelectorAll('button').forEach((b) => { b.disabled = false; });
    el.textContent = 'ใช่';
    ask.hidden = true;
    errEl.textContent = out.error === 'booked'
      ? `ทำไม่ได้: ${out.houses.map(houseName).join(', ')} มีคนอื่นจองช่วงนี้ไปแล้ว`
      : errText(out.error) + idsText(out);
    return;
  }
  // ยืนยันแล้ว: Code.gs ส่งใบยืนยันเข้า LINE ลูกค้าให้เอง ถ้าลูกค้าเคยทัก LINE พร้อมเลขการจอง (out.pushed)
  if (out.pushed === true) toast('ยืนยันแล้ว · ส่งใบยืนยันเข้า LINE ลูกค้าแล้ว');
  else if (out.pushed === false && c.dataset.pending === 'confirm') toast('ยืนยันแล้ว · ลูกค้าไม่ได้ทัก LINE ใช้ปุ่มคัดลอกข้อความส่งเองได้');
  else toast(done);
  await load();
  if (c.isConnected) renderView(); // โหลดใหม่ไม่สำเร็จ: วาดการ์ดใหม่ ให้ปุ่มกดได้อีก
});

// ปุ่ม "คัดลอกข้อความส่งลูกค้า" / "ดูข้อความ"
function showMsg(c, text, open) {
  const box = c.querySelector('.msg-box');
  const area = box.querySelector('textarea');
  const view = c.querySelector('[data-msg-view]');
  area.value = text;
  box.hidden = !open;
  view.setAttribute('aria-expanded', String(open));
  view.textContent = open ? 'ซ่อนข้อความ' : 'ดูข้อความ';
  if (open) area.style.height = area.scrollHeight + 4 + 'px';
  return area;
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-msg-copy], [data-msg-view]');
  const c = el && el.closest('.bk, .tm-bk');
  if (!c) return;
  const text = messageFor(byId(c.dataset.id));
  if (!text) return;
  if (el.hasAttribute('data-msg-view')) { showMsg(c, text, c.querySelector('.msg-box').hidden); return; }
  // คัดลอกไม่ได้ (เบราว์เซอร์เก่า/ไม่อนุญาต) → เปิดข้อความให้กดค้างเลือกคัดลอกเอง
  const fallback = () => {
    const area = showMsg(c, text, true);
    area.focus();
    area.select();
    toast('คัดลอกอัตโนมัติไม่ได้ กดค้างที่ข้อความแล้วเลือก “คัดลอก”');
  };
  try {
    navigator.clipboard.writeText(text).then(() => toast('คัดลอกแล้ว วางในแชต LINE ได้เลย'), fallback);
  } catch (err) {
    fallback();
  }
});

// ---------- ปุ่ม "ทำความสะอาดแล้ว" (เก็บในเครื่องนี้เท่านั้น ไม่ส่งไปชีต) ----------
// คีย์ 'lagoon-clean-YYYY-MM-DD' = รายการรหัสบ้านที่ทำความสะอาดแล้ววันนั้น
const CLEAN_KEY = 'lagoon-clean-';
const cleanMem = {}; // สำรอง ถ้าเครื่องไม่ให้ใช้ localStorage (โหมดส่วนตัว) ยังกดได้จนกว่าจะปิดหน้า
function cleanGet(day) {
  try {
    const v = JSON.parse(localStorage.getItem(CLEAN_KEY + day) || 'null');
    if (Array.isArray(v)) return v;
  } catch (e) { /* ใช้ค่าสำรอง */ }
  return cleanMem[day] || [];
}
function cleanSet(day, list) {
  cleanMem[day] = list;
  try { list.length ? localStorage.setItem(CLEAN_KEY + day, JSON.stringify(list)) : localStorage.removeItem(CLEAN_KEY + day); } catch (e) { /* ไม่เป็นไร */ }
}
// ลบของเก่ากว่า 7 วัน
function cleanPrune(today) {
  const oldest = addDays(today, -7);
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CLEAN_KEY) && k.slice(CLEAN_KEY.length) < oldest) localStorage.removeItem(k);
    }
  } catch (e) { /* ไม่เป็นไร */ }
}
function cleanLi(h, done, mustFirst) {
  return `<li class="clean-item${done ? ' is-done' : ''}" data-house="${esc(h)}">
    <span class="clean-text">${done ? '✓' : '🧹'} ทำความสะอาด <b>${esc(houseName(h))}</b> (แขกออกวันนี้)${mustFirst && !done ? ' <b class="warn">⚠️ ต้องเสร็จก่อนแขกเข้า</b>' : ''}${done ? ' <b class="clean-ok">เสร็จแล้ว</b>' : ''}</span>
    <button type="button" class="clean-btn${done ? ' undo' : ''}" data-clean aria-pressed="${done}">${done ? 'ยกเลิก' : '✓ ทำความสะอาดแล้ว'}</button>
  </li>`;
}
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-clean]');
  const li = btn && btn.closest('.clean-item');
  if (!li) return;
  const day = state.today;
  const h = li.dataset.house;
  const list = cleanGet(day).filter((x) => x !== h);
  const done = !li.classList.contains('is-done');
  if (done) list.push(h);
  cleanSet(day, list);
  const mustFirst = bookings().some((b) => isActive(b) && !b.blocked && b.checkin === day && b.houses.includes(h));
  li.outerHTML = cleanLi(h, done, mustFirst);
  const box = $('#today-body');
  const count = box.querySelector('.clean-count b');
  if (count) count.textContent = `${box.querySelectorAll('.clean-item.is-done').length}/${box.querySelectorAll('.clean-item').length}`;
  const again = [...box.querySelectorAll('.clean-item')].find((x) => x.dataset.house === h);
  if (again) again.querySelector('[data-clean]').focus();
  toast(done ? `✓ ${houseName(h)} ทำความสะอาดแล้ว` : `ยกเลิกแล้ว ${houseName(h)} ยังไม่ได้ทำความสะอาด`);
});

// ---------- แท็บ "วันนี้" ----------
function renderToday() {
  const t = state.today;
  const act = bookings().filter((b) => isActive(b) && !b.blocked);
  const arrive = act.filter((b) => b.checkin === t);
  const stay = act.filter((b) => b.checkin < t && b.checkout > t);
  const leave = act.filter((b) => b.checkout === t);
  const tonight = arrive.concat(stay);
  // บ้านว่างคืนนี้ = ไม่มีการจอง/ปิดบ้านที่ครอบคืนนี้
  const used = new Set(bookings().filter((b) => isActive(b) && b.checkin <= t && b.checkout > t).flatMap((b) => b.houses));
  const free = houseIds().filter((h) => !used.has(h)).map(houseName);
  const pending = bookings().filter((b) => b.status === ST.PENDING && !b.blocked).length;

  // งานวันนี้: เงินที่ต้องเก็บ (ยืนยันแล้ว ยังไม่ได้รับส่วนที่เหลือ)
  const collect = tonight.filter((b) => owed(b) > 0);
  const collectSum = collect.reduce((s, b) => s + owed(b), 0);
  // เตรียมงาน
  const arriveHouses = new Set(arrive.flatMap((b) => b.houses));
  const clean = [...new Set(leave.flatMap((b) => b.houses))];
  const rentTonight = tonight.reduce((s, b) => s + rentAll(b), 0);
  const rentNew = arrive.reduce((s, b) => s + rentAll(b), 0);
  const rentSmallTonight = tonight.reduce((s, b) => s + (Number(b.rentSmall) || 0), 0);
  const ownTent = arrive.reduce((s, b) => s + (Number(b.tent) || 0), 0);
  const blocks = bookings().filter((b) => b.blocked && b.status === ST.CONFIRMED && b.checkin === t);
  cleanPrune(t);
  const doneSet = new Set(cleanGet(t));
  const cleanItems = clean.map((h) => cleanLi(h, doneSet.has(h), arriveHouses.has(h)));
  const cleanDoneN = clean.filter((h) => doneSet.has(h)).length;
  const prep = [];
  if (rentTonight) prep.push(`⛺ เต็นท์เช่าคืนนี้ <b>${rentTonight} หลัง</b>${rentSmallTonight ? ` (ใหญ่ ${rentTonight - rentSmallTonight} · เล็ก ${rentSmallTonight})` : ''}${rentNew ? ` (ต้องกางใหม่วันนี้ ${rentNew} หลัง)` : ' (กางไว้แล้ว)'}`);
  if (ownTent) prep.push(`🏕️ แขกนำเต็นท์มาเอง เข้าวันนี้ <b>${ownTent} ท่าน</b>`);
  const fields = tonight.filter((b) => b.field);
  fields.forEach((b) => prep.push(`🎪 คืนนี้เหมาลาน: <b>${esc(b.name || '-')}</b>${people(b) ? ` · แขกประมาณ ${people(b)} ท่าน` : ''}${b.houseNames.length ? ` · รวมบ้าน ${esc(b.houseNames.join(', '))}` : ''}`));
  blocks.forEach((b) => prep.push(`🔒 ปิดบ้านวันนี้: <b>${esc(b.houseNames.join(', '))}</b>${b.note ? ` (${esc(b.note)})` : ''}`));

  // พรุ่งนี้
  const tm = addDays(t, 1);
  // คนเข้าพักพรุ่งนี้มีปุ่มคัดลอกข้อความเตือนก่อนมา (รอชำระ = ข้อความทวงโอน)
  const row = (b, copy) => `<li${copy ? ` class="tm-bk" data-id="${esc(b.id)}"` : ''}><b>${esc(itemsText(b))}</b> · ${esc(b.name || '-')}${people(b) ? ` · ${people(b)} ท่าน` : ''}${b.status === ST.PENDING ? ' <span class="warn">(รอชำระ)</span>' : ''}${copy ? msgButtons(b) : ''}</li>`;
  const list = (arr, empty, copy = false) => (arr.length ? `<ul class="mini">${arr.map((b) => row(b, copy)).join('')}</ul>` : `<p class="muted">${empty}</p>`);
  const inTm = act.filter((b) => b.checkin === tm);
  const outTm = act.filter((b) => b.checkout === tm);

  $('#h-today').textContent = `วันนี้ ${thDate(t)}`;
  $('#today-body').innerHTML = `
    <div class="stats">
      <div class="stat"><span>แขกคืนนี้</span><b>${tonight.reduce((s, b) => s + people(b), 0)}</b><small>ท่าน · ${tonight.length} การจอง</small></div>
      <div class="stat"><span>บ้านว่างคืนนี้</span><b>${free.length}/${houseIds().length}</b><small>${free.length ? esc(free.join(', ')) : 'เต็มทุกหลัง'}</small></div>
      <div class="stat${fields.length ? ' is-field' : ''}"><span>ลานคืนนี้</span><b>${fields.length ? '🎪' : '⛺'}</b><small>${fields.length ? 'เหมาลาน ปิดรับเต็นท์' : 'เปิดรับเต็นท์ปกติ'}</small></div>
      <button type="button" class="stat${pending ? ' is-due' : ''}" data-goto="pending"><span>รอชำระ</span><b>${pending}</b><small>${pending ? 'กดดูรายการ →' : 'ไม่มีค้าง 👍'}</small></button>
    </div>
    <div class="work">
      <h2>งานวันนี้</h2>
      <p class="collect ${collectSum ? 'is-due' : 'is-done'}">${collectSum
        ? `💵 ต้องเก็บเงินวันนี้ รวม <b>${baht(collectSum)} บาท</b> (${collect.length} การจอง)`
        : '✓ ไม่มีเงินต้องเก็บวันนี้'}</p>
      <h3>เตรียมงาน${clean.length ? ` <span class="clean-count">· ทำความสะอาดแล้ว <b>${cleanDoneN}/${clean.length}</b></span>` : ''}</h3>
      ${cleanItems.length + prep.length ? `<ul class="prep">${cleanItems.join('')}${prep.map((p) => `<li>${p}</li>`).join('')}</ul>` : '<p class="muted">ไม่มีงานต้องเตรียม</p>'}
    </div>
    <h2 class="sub">เข้าพักวันนี้ (${arrive.length})</h2>${cards(arrive, 'ไม่มีคนเข้าพักวันนี้')}
    <h2 class="sub">พักต่อคืนนี้ (${stay.length})</h2>${cards(stay, 'ไม่มี')}
    <h2 class="sub">ออกวันนี้ (${leave.length})</h2>${cards(leave, 'ไม่มีคนออกวันนี้')}
    <div class="tomorrow">
      <h2>พรุ่งนี้ ${thDate(tm)}</h2>
      <h3>เข้าพัก (${inTm.length})</h3>${list(inTm, 'ไม่มีคนเข้าพัก', true)}
      <h3>ออก (${outTm.length})</h3>${list(outTm, 'ไม่มีคนออก')}
    </div>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-goto]');
  if (b) setTab(b.dataset.goto);
});

// ---------- แท็บ "รอชำระ" ----------
function renderPending() {
  const t = state.today;
  const pending = bookings().filter((b) => b.status === ST.PENDING && !b.blocked)
    .sort((a, b) => (a.deadline < b.deadline ? -1 : 1));
  const late = bookings().filter((b) => b.status === ST.EXPIRED && !b.blocked && b.checkout > t)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  $('#pending-body').innerHTML = cards(pending, 'ไม่มีการจองที่รอชำระเงิน 👍')
    + (late.length ? `<h2 class="sub">หมดเวลาแล้ว ยังไม่ได้รับเงิน (${late.length})</h2>
${cards(late, '')}` : '');
}

// ---------- แท็บ "กำลังจะมา" ----------
function renderUpcoming() {
  const list = bookings().filter((b) => b.status === ST.CONFIRMED && !b.blocked && b.checkin > state.today);
  $('#upcoming-body').innerHTML = cards(list, 'ยังไม่มีการจองที่ยืนยันแล้วในวันข้างหน้า');
}

// ---------- แท็บ "ค้นหา/ย้อนหลัง" ----------
function renderAll() {
  const q = $('#search').value.trim().toLowerCase();
  const digits = q.replace(/\D/g, '');
  const list = bookings().slice().reverse().filter((b) => !q
    || [b.name, b.id, b.note, b.houseNames.join(' ')].join(' ').toLowerCase().includes(q)
    || (digits.length >= 3 && String(b.phone).replace(/\D/g, '').includes(digits)));
  $('#all-body').innerHTML = cards(list.slice(0, 150), q ? 'ไม่พบการจองที่ตรงกับคำค้นหา' : 'ยังไม่มีการจอง');
}
$('#search').addEventListener('input', renderAll);

// ---------- แท็บ "ปฏิทิน" ----------
// การจองที่ครอบคืน day ของบ้าน h (ยืนยันแล้ว > ปิดบ้าน > รอชำระ)
function cellBooking(h, day) {
  const list = bookings().filter((b) => isActive(b) && b.houses.includes(h) && b.checkin <= day && b.checkout > day);
  const rank = (b) => (b.status === ST.CONFIRMED ? (b.blocked ? 1 : 0) : 2);
  return list.sort((a, b) => rank(a) - rank(b))[0];
}
function renderCalendar() {
  const days = Array.from({ length: CAL_DAYS }, (_, i) => addDays(state.today, i));
  checkPick();
  const head = days.map((d) => {
    const t = utc(d);
    const dow = t.getUTCDay();
    return `<th scope="col" class="${dow === 6 || dow === 5 ? 'wkend' : ''}">${TH_D[dow]}<b>${t.getUTCDate()}</b>${t.getUTCDate() === 1 || d === state.today ? TH_M[t.getUTCMonth()] : ''}</th>`;
  }).join('');
  // ช่องว่าง (เลือกวันเข้า-ออกได้ · ช่วงที่เลือกเป็นสีส้ม)
  const freeCell = (row, d, label, extra = '') => {
    const s = selOf(row, d);
    const word = { in: 'เข้า', out: 'ออก' }[s] || '';
    return `<td><button type="button" class="c-free${extra}${s ? ` sel sel-${s}` : ''}" ${row === 'field' ? 'data-free-field' : `data-free="${row}"`} data-row="${row}" data-day="${d}" aria-label="${esc(label)} ว่าง${word ? ` (วัน${word})` : ''} แตะเพื่อเลือกวัน">${word}</button></td>`;
  };
  const outCls = (row, d) => (selOf(row, d) === 'out' ? ' sel-out' : '');
  const rows = houseIds().map((h) => `<tr><th scope="row">${esc(houseName(h))}</th>${days.map((d) => {
    const b = cellBooking(h, d);
    const label = `${houseName(h)} ${thDate(d)}`;
    if (!b) return freeCell(h, d, label);
    const kind = b.blocked ? 'blocked' : b.status === ST.PENDING ? 'pending' : b.field ? 'field' : 'booked';
    const word = { blocked: 'ปิดบ้าน', pending: 'รอชำระ', booked: 'จองแล้ว', field: 'เหมาลาน' }[kind];
    const start = b.checkin === d || d === state.today;
    return `<td><button type="button" class="c-${kind}${outCls(h, d)}" data-open="${esc(b.id)}" data-row="${h}" data-day="${d}" aria-label="${esc(label)} ${word}: ${esc(b.name)}">${start ? esc(b.blocked ? 'ปิด' : b.name) : ''}</button></td>`;
  }).join('')}</tr>`).join('');
  // แถวเต็นท์ใต้บ้าน: จำนวนต่อคืน (นับเฉพาะที่ยังไม่ยกเลิก เหมือนบ้าน · 0 = ว่างเปล่า)
  const night = bookings().filter((b) => isActive(b) && !b.blocked);
  const tentRow = (label, unit, count, cls = '') => `<tr class="${cls}"><th scope="row">${label} <small>(${unit})</small></th>${days.map((d) => {
    const n = night.filter((b) => b.checkin <= d && b.checkout > d).reduce((s, b) => s + count(b), 0);
    return `<td class="c-num"${n ? ` aria-label="${esc(`${label} ${thDate(d)} ${n} ${unit}`)}"` : ''}>${n || ''}</td>`;
  }).join('')}</tr>`;
  const tents = tentRow('เต็นท์เช่า', 'หลัง', rentAll, 'c-sep') + tentRow('เต็นท์มาเอง', 'ท่าน', (b) => Number(b.tent) || 0);
  // แถวเหมาลาน: ว่าง = เลือกวันเหมาลานได้เหมือนบ้าน · มีงาน = กดดูการจอง
  const fieldRow = `<tr class="c-sep"><th scope="row">🎪 เหมาลาน</th>${days.map((d) => {
    const b = fieldNight(d);
    const label = `เหมาลาน ${thDate(d)}`;
    if (!b) return freeCell('field', d, label, ' c-field-free');
    const start = b.checkin === d || d === state.today;
    return `<td><button type="button" class="c-field${b.status === ST.PENDING ? ' is-pending' : ''}${outCls('field', d)}" data-open="${esc(b.id)}" data-row="field" data-day="${d}" aria-label="${esc(label)}: ${esc(b.name)}">${start ? esc(b.name) : ''}</button></td>`;
  }).join('')}</tr>`;
  // เก็บตำแหน่งที่เลื่อนไว้ ไม่ให้ตารางเด้งกลับไปวันแรกทุกครั้งที่แตะ
  const scroller = $('#cal-scroll');
  const x = scroller.scrollLeft;
  scroller.innerHTML = `<table class="cal"><thead><tr><th class="corner">บ้าน</th>${head}</tr></thead><tbody>${rows}${fieldRow}${tents}</tbody></table>`;
  scroller.scrollLeft = x;
  renderPickBar();
  const blocks = bookings().filter((b) => b.blocked && b.status === ST.CONFIRMED && b.checkout > state.today);
  $('#blocks-body').innerHTML = cards(blocks, 'ไม่มีบ้านที่ปิดอยู่');
  const shown = $('#cal-detail').dataset.id;
  if (shown) showCalDetail(shown, false);
  renderPicks('#block-houses', state.blockHouses);
}
function showCalDetail(id, scroll = true) {
  const b = byId(id);
  const box = $('#cal-detail');
  box.dataset.id = b ? id : '';
  box.innerHTML = b ? `<h2 class="sub">การจองที่เลือก <button type="button" class="link" data-close-detail>ปิด</button></h2>${card(b)}` : '';
  if (b && scroll) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- เลือกวันเข้า-ออกในปฏิทิน (แบบจองตั๋วเครื่องบิน · ภูมิขอ 8 ธ.ค. 2569) ----------
// state.pick = { row: รหัสบ้าน หรือ 'field' (เหมาลาน), from: วันเข้า, to: วันออก ('' = ยังไม่เลือก) }
// แตะช่องว่าง = วันเข้า → แตะช่องหลังจากนั้นในแถวเดียวกัน = วันออก (คืนวันออกไม่นับ เลยแตะช่องสีได้)
function fieldNight(d) {
  return bookings().find((b) => isActive(b) && !b.blocked && b.field && b.checkin <= d && b.checkout > d);
}
const nightBusy = (row, d) => (row === 'field' ? !!fieldNight(d) : !!cellBooking(row, d));
function rangeFree(row, from, to) {
  for (let d = from; d < to; d = addDays(d, 1)) if (nightBusy(row, d)) return false;
  return true;
}
function selOf(row, d) {
  const p = state.pick;
  if (!p || p.row !== row) return '';
  if (d === p.from) return 'in';
  if (p.to && d === p.to) return 'out';
  return p.to && d > p.from && d < p.to ? 'mid' : '';
}
// หลังโหลดข้อมูลใหม่: ถ้าช่วงที่เลือกไว้ไม่ว่างแล้ว หรือเลยวันไปแล้ว ให้ล้างทิ้ง
function checkPick() {
  const p = state.pick;
  if (!p) return;
  const okRow = p.row === 'field' || houseIds().includes(p.row);
  if (!okRow || p.from < state.today || !rangeFree(p.row, p.from, p.to || addDays(p.from, 1))) state.pick = null;
}
function setPick(p) {
  state.pick = p;
  renderCalendar();
}
// คืนค่า true = จัดการแล้ว (ไม่ต้องเปิดดูการจอง)
function pickTap(row, day, free) {
  const p = state.pick;
  if (p && p.row === row && !p.to) {
    if (day === p.from) { setPick(null); return true; } // แตะวันเข้าซ้ำ = ยกเลิก
    if (day > p.from) {
      if (rangeFree(row, p.from, day)) { setPick({ ...p, to: day }); return true; }
      toast('ช่วงนี้มีคืนที่ไม่ว่างคั่นอยู่');
      if (!free) return true;
    }
  }
  if (!free) return false;
  setPick({ row, from: day, to: '' });
  return true;
}
function renderPickBar() {
  const p = state.pick;
  const bar = $('#cal-pick');
  bar.hidden = !p;
  if (!p) { bar.innerHTML = ''; return; }
  const to = p.to || addDays(p.from, 1);
  const n = nightsBetween(p.from, to);
  const name = p.row === 'field' ? '🎪 เหมาลาน' : esc(houseName(p.row));
  bar.innerHTML = `<p class="cp-sum"><b>${name}</b>
    <span>${p.to ? `${thDate(p.from)} → ${thDate(p.to)} · <b>${n} คืน</b>` : `เข้า ${thDate(p.from)} · <em>แตะวันออกในแถวเดียวกัน</em>`}</span></p>
  <div class="cp-acts">
    <button type="button" class="ghost" data-pick-clear>ยกเลิก</button>
    <button type="button" class="primary" data-pick-go>${p.to ? 'จองช่วงนี้' : 'จอง 1 คืน'} →</button>
  </div>`;
}
$('#cal-pick').addEventListener('click', (e) => {
  const p = state.pick;
  if (!p) return;
  if (e.target.closest('[data-pick-clear]')) { setPick(null); return; }
  if (!e.target.closest('[data-pick-go]')) return;
  const go = { checkin: p.from, checkout: p.to || addDays(p.from, 1) };
  if (p.row === 'field') go.field = true; else go.house = p.row;
  state.pick = null;
  renderPickBar();
  openAdd(go);
});
$('#cal-scroll').addEventListener('click', (e) => {
  const cell = e.target.closest('[data-row]');
  if (!cell) return;
  if (pickTap(cell.dataset.row, cell.dataset.day, !cell.dataset.open)) return;
  showCalDetail(cell.dataset.open);
});
$('#cal-detail').addEventListener('click', (e) => {
  if (e.target.closest('[data-close-detail]')) showCalDetail('', false);
});

// ---------- ปุ่มเลือกบ้าน (ใช้ทั้งฟอร์มเพิ่มการจองและปิดบ้าน) ----------
// taken = { houseId: ชื่อคนที่จองอยู่ } บ้านที่ไม่ว่างในช่วงวันที่เลือก
function renderPicks(sel, set, taken = {}) {
  if (!state.data) return;
  $(sel).innerHTML = houseIds().map((h) => {
    const info = state.data.houses[h];
    const busy = Object.prototype.hasOwnProperty.call(taken, h);
    if (busy) set.delete(h);
    return `<button type="button" class="pick${busy ? ' is-taken' : ''}" data-house="${h}" aria-pressed="${set.has(h)}" ${busy ? 'disabled' : ''}>
      <b>${esc(info.name)}</b><span>${busy ? `ไม่ว่าง · ${esc(taken[h])}` : `${baht(info.price)} บาท · ${info.guests} ท่าน`}</span></button>`;
  }).join('');
}
function bindPicks(sel, set, after) {
  $(sel).addEventListener('click', (e) => {
    const b = e.target.closest('[data-house]');
    if (!b || b.disabled) return;
    set.has(b.dataset.house) ? set.delete(b.dataset.house) : set.add(b.dataset.house);
    b.setAttribute('aria-pressed', String(set.has(b.dataset.house)));
    if (after) after();
  });
}
// บ้านที่ถูกจองในช่วง from–to (ใช้ข้อมูลล่าสุดที่โหลดมา Google เช็กซ้ำอีกรอบตอนบันทึก)
// exceptId = ไม่นับการจองที่กำลังแก้อยู่ (บ้านเดิมของตัวเองต้องเลือกได้)
function takenBetween(from, to, exceptId = '') {
  const taken = {};
  if (!isISO(from) || !isISO(to) || to <= from) return taken;
  bookings().filter((b) => b.id !== exceptId && isActive(b) && b.checkin < to && b.checkout > from)
    .forEach((b) => b.houses.forEach((h) => { taken[h] = b.blocked ? 'ปิดบ้าน' : b.name; }));
  return taken;
}

// ---------- ฟอร์ม "เพิ่มการจอง" ----------
const addForm = $('#add-form');
const F = (name) => addForm.elements[name];
const intVal = (name) => Math.max(0, Math.floor(Number(F(name).value)) || 0);

// ข้อความหัวฟอร์มตามแบบ: เพิ่มการจอง / แก้การจอง / แก้ช่วงปิดบ้าน
function setFormMode(mode, b) {
  addForm.dataset.mode = mode;
  $('#h-add').textContent = mode === 'add' ? 'เพิ่มการจอง' : mode === 'block' ? 'แก้ช่วงปิดบ้าน' : 'แก้ไขการจอง';
  $('#add-hint').hidden = mode === 'add';
  $('#add-hint').textContent = mode === 'add' ? '' : `รหัส ${b.id} · ${b.blocked ? 'ปิดบ้าน' : b.status}`;
  $('#note-label').textContent = mode === 'block' ? 'เหตุผลที่ปิด' : 'หมายเหตุ (ไม่คิดเงิน)';
  addForm.querySelector('[type=submit]').textContent = mode === 'add' ? 'บันทึกการจอง' : 'บันทึกการแก้ไข';
  setKind(b && b.field ? 'field' : 'normal');
}
// แบบการจอง: normal = บ้าน/เต็นท์ · field = เหมาลาน (ซ่อนช่องเต็นท์ ต้องใส่ราคาที่ตกลงเอง)
const isField = () => addForm.dataset.kind === 'field';
function setKind(kind) {
  addForm.dataset.kind = kind === 'field' ? 'field' : 'normal';
  addForm.querySelector(`[name=kind][value=${addForm.dataset.kind}]`).checked = true;
  const field = isField();
  const mode = addForm.dataset.mode;
  F('guests').max = field ? 2000 : 30;
  $('#guests-label').textContent = field ? 'จำนวนแขกในงาน (โดยประมาณ)' : 'คนพักในบ้าน (ท่าน)';
  $('#name-label').textContent = field ? 'ชื่อลูกค้า / เจ้าภาพงาน' : 'ชื่อลูกค้า';
  $('#total-label').textContent = field ? 'ราคาเหมา (ต้องใส่)'
    : mode === 'add' ? 'ยอดรวม (เว้นว่าง = ราคาระบบ)' : 'ยอดรวม (บาท)';
  if (field) { F('tentGuests').value = 0; F('tentRentals').value = 0; F('tentRentalsSmall').value = 0; }
  if (state.data) refreshAdd();
}
addForm.addEventListener('change', (e) => { if (e.target.name === 'kind') setKind(e.target.value); });
$('#pick-all').addEventListener('click', () => {
  const taken = takenBetween(F('checkin').value, F('checkout').value, state.editId);
  houseIds().filter((h) => !taken[h]).forEach((h) => state.addHouses.add(h));
  refreshAdd();
});
// เตือนในฟอร์ม (Google เช็กซ้ำตอนบันทึก): เหมาลานทับการจองเต็นท์ · จองเต็นท์ทับคืนที่เหมาลาน · เหมาลานซ้อนกัน
function fieldWarnText(from, to, exceptId = '') {
  if (!isISO(from) || !isISO(to) || to <= from) return '';
  const near = bookings().filter((b) => b.id !== exceptId && isActive(b) && !b.blocked && b.checkin < to && b.checkout > from);
  const tents = intVal('tentGuests') + intVal('tentRentals') + intVal('tentRentalsSmall');
  if (isField()) {
    const other = near.find((b) => b.field);
    if (other) return `ช่วงนี้มีคนเหมาลานแล้ว: ${other.name} (${other.id})`;
    const tentBk = near.filter((b) => !b.field && (Number(b.tent) || rentAll(b)));
    if (tentBk.length) return `ช่วงนี้มีลูกค้าจองเต็นท์อยู่ ${tentBk.length} การจอง (${tentBk.map((b) => `${b.name} ${b.id}`).join(', ')}) ต้องย้ายหรือยกเลิกก่อนถึงจะเหมาลานได้`;
    return '';
  }
  const ev = tents && near.find((b) => b.field);
  return ev ? `จองเต็นท์ไม่ได้: ช่วงนี้มีคนเหมาลาน (${ev.name} ${ev.id})` : '';
}

function openAdd(prefill = {}) {
  addForm.reset();
  state.editId = '';
  setFormMode('add');
  // ล้างของเดิมใน Set ตัวเดิม (ห้ามสร้าง Set ใหม่: ปุ่มเลือกบ้านผูกกับ Set ตัวนี้ไว้ตั้งแต่เปิดหน้า)
  state.addHouses.clear();
  if (prefill.house) state.addHouses.add(prefill.house);
  state.extras = [];
  renderExtras();
  F('checkin').value = prefill.checkin || state.today;
  F('checkout').value = prefill.checkout || addDays(state.today, 1);
  dpReset();
  F('guests').value = prefill.house && state.data ? state.data.houses[prefill.house].guests : 2;
  $('#add-error').textContent = '';
  if (prefill.field) { setKind('field'); F('guests').value = 0; }
  setTab('add');
}
// ปุ่ม "แก้ไขการจอง" บนการ์ด → ฟอร์มเดียวกับเพิ่มการจอง ใส่ข้อมูลเดิมไว้ให้
function openEdit(id) {
  const b = byId(id);
  if (!b) { toast(ERRORS.not_found); return; }
  addForm.reset();
  state.editId = id;
  setFormMode(b.blocked ? 'block' : 'edit', b);
  state.addHouses.clear();
  b.houses.filter((h) => state.data.houses[h]).forEach((h) => state.addHouses.add(h));
  F('checkin').value = b.checkin;
  F('checkout').value = b.checkout;
  dpReset();
  F('guests').value = Number(b.guests) || 0;
  F('tentGuests').value = Number(b.tent) || 0;
  F('tentRentals').value = Number(b.rent) || 0;
  F('tentRentalsSmall').value = Number(b.rentSmall) || 0;
  F('name').value = b.name || '';
  F('phone').value = b.phone || '';
  F('note').value = b.note || '';
  state.extras = extrasList(b).map((x) => ({ name: x.name, price: Number(x.price) || 0, qty: Number(x.qty) || 1 }));
  renderExtras();
  F('total').value = b.blocked ? '' : String(Number(b.total) || 0);
  $('#add-error').textContent = '';
  setTab('add');
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-edit]');
  const c = el && el.closest('.bk');
  if (c) openEdit(c.dataset.id);
});
$('#edit-cancel').addEventListener('click', () => {
  const id = state.editId;
  openAdd();
  openBooking(id);
});
$('#use-system-price').addEventListener('click', () => {
  F('total').value = String(estimate().total);
  updateEstimate();
});
function refreshAdd() {
  const from = F('checkin').value;
  const to = F('checkout').value;
  F('checkout').min = isISO(from) ? addDays(from, 1) : '';
  const editing = state.editId && byId(state.editId);
  // แก้การจองที่ยกเลิก/หมดเวลาไปแล้ว: ไม่ล็อกบ้าน ไม่ต้องเช็กว่าว่าง (เปิดกลับมาค่อยเช็กตอนกดปุ่มบนการ์ด)
  renderPicks('#add-houses', state.addHouses, editing && !isActive(editing) ? {} : takenBetween(from, to, state.editId));
  updateEstimate();
}
function updateFieldWarn() {
  const editing = state.editId && byId(state.editId);
  const off = addForm.dataset.mode === 'block' || (editing && !isActive(editing));
  $('#field-warn').textContent = off ? '' : fieldWarnText(F('checkin').value, F('checkout').value, state.editId);
}
function estimate() {
  const n = isISO(F('checkin').value) && isISO(F('checkout').value) ? nightsBetween(F('checkin').value, F('checkout').value) : 0;
  if (!state.data || n <= 0) return { n, total: 0 };
  const per = [...state.addHouses].reduce((s, h) => s + state.data.houses[h].price, 0)
    + intVal('tentGuests') * state.data.tentPrice + intVal('tentRentals') * state.data.tentRent
    + intVal('tentRentalsSmall') * (state.data.tentRentSmall || 1000); // 1000 = ราคาเต็นท์เล็ก (เผื่อ Code.gs ยังเป็นเวอร์ชันเก่า)
  return { n, total: per * n };
}
// ---------- รายการเสริมในฟอร์ม ----------
const extrasSumForm = () => state.extras.reduce((s, x) => s + (Math.floor(Number(x.price)) || 0) * (Math.floor(Number(x.qty)) || 0), 0);
function renderExtras() {
  $('#extra-list').innerHTML = state.extras.map((x, i) => `
    <li class="extra-row" data-i="${i}">
      <input type="text" class="ex-name" value="${esc(x.name)}" maxlength="60" placeholder="ชื่อรายการ" aria-label="ชื่อรายการเสริม">
      <div class="ex-nums">
        <label>ราคา<input type="number" class="ex-price" value="${esc(x.price)}" placeholder="0" min="0" max="100000" inputmode="numeric"></label>
        <span class="ex-x">×</span>
        <label>จำนวน<input type="number" class="ex-qty" value="${esc(x.qty)}" min="1" max="100" inputmode="numeric"></label>
        <b class="ex-line">${baht((Math.floor(Number(x.price)) || 0) * (Math.floor(Number(x.qty)) || 0))}</b>
        <button type="button" class="ex-del" aria-label="ลบรายการนี้">✕</button>
      </div>
    </li>`).join('');
  updateExtrasSum();
}
function updateExtrasSum() {
  const sum = extrasSumForm();
  $('#extra-sum').innerHTML = state.extras.length ? `รวม <b>${baht(sum)} บาท</b>` : '';
}
$('#extra-add').addEventListener('click', () => {
  state.extras.push({ name: '', price: '', qty: 1 });
  renderExtras();
  updateEstimate();
  const rows = $('#extra-list').querySelectorAll('.extra-row');
  const last = rows[rows.length - 1];
  last.querySelector('.ex-name').focus();
});
$('#extra-list').addEventListener('input', (e) => {
  const li = e.target.closest('.extra-row');
  if (!li) return;
  const x = state.extras[Number(li.dataset.i)];
  if (e.target.classList.contains('ex-name')) x.name = e.target.value;
  if (e.target.classList.contains('ex-price')) x.price = e.target.value;
  if (e.target.classList.contains('ex-qty')) x.qty = e.target.value;
  li.querySelector('.ex-line').textContent = baht((Math.floor(Number(x.price)) || 0) * (Math.floor(Number(x.qty)) || 0));
  updateExtrasSum();
  updateEstimate();
});
$('#extra-list').addEventListener('click', (e) => {
  const li = e.target.closest('.ex-del') && e.target.closest('.extra-row');
  if (!li) return;
  state.extras.splice(Number(li.dataset.i), 1);
  renderExtras();
  updateEstimate();
});
// ส่งให้ Code.gs: ตัดแถวว่าง (ไม่มีชื่อและราคา 0) · ผิดแบบ = คืน null ให้ฟอร์มเตือน
function extrasPayload() {
  const out = [];
  for (const x of state.extras) {
    const name = String(x.name || '').trim();
    const price = Number(x.price);
    const qty = Number(x.qty);
    if (!name && !price) continue;
    if (!name || !Number.isInteger(price) || price < 0 || !Number.isInteger(qty) || qty < 1 || qty > 100) return null;
    out.push({ name, price, qty });
  }
  return out;
}
// บรรทัดท้ายสรุปเงินในฟอร์ม: ค่าที่พัก + รายการเสริม
function extrasEstimate(sum) {
  const ex = extrasSumForm();
  return ex ? `<br>➕ รายการเสริม ${baht(ex)} · รวมทั้งหมด <b>${baht(sum + ex)} บาท</b>` : '';
}

function updateEstimate() {
  renderDP();
  updateFieldWarn();
  const { n, total } = estimate();
  $('#add-nights').textContent = n > 0 ? `${thDate(F('checkin').value)} – ${thDate(F('checkout').value)} · ${n} คืน` : 'วันออกต้องหลังวันเข้า';
  F('total').placeholder = total ? String(total) : '';
  const typed = F('total').value.trim();
  const sum = typed === '' ? total : Math.floor(Number(typed)) || 0;
  const paid = addForm.querySelector('[name=paid]:checked').value;
  const rate = state.data ? state.data.depositRate || 0.5 : 0.5;
  const dep = Math.ceil(sum * rate);
  const b = state.editId && byId(state.editId);
  if (isField()) {
    // เหมาลาน: ไม่มีราคาตามระบบ (ตกลงรายกรณี) · บ้านที่เลือกแสดงราคาปกติไว้ให้ดูประกอบ
    const paidNow = b ? Number(b.due) || 0 : paid === 'none' ? 0 : paid === 'deposit' ? dep : sum;
    $('#add-estimate').innerHTML = `🎪 ราคาเหมาลานตกลงเป็นรายกรณี${total ? ` · ราคาบ้านที่เลือกตามปกติ ${baht(total)} บาท (ไว้ดูประกอบ)` : ''}<br>`
      + (typed === '' ? '<b class="warn">ยังไม่ได้ใส่ราคาเหมา</b>'
        : `ยอดรวม <b>${baht(sum)} บาท</b> · จ่ายแล้ว ${baht(paidNow)} บาท · ต้องเก็บเพิ่ม ${baht(Math.max(0, sum - paidNow))} บาท`)
      + extrasEstimate(sum);
    return;
  }
  if (b) {
    // แก้การจอง: รอชำระ = ยอดที่ลูกค้าต้องโอนคิดใหม่ (Code.gs คิดแบบเดียวกัน) · อื่นๆ = จ่ายมาแล้วเท่าเดิม
    const due = b.payType === PAY_FULL ? sum : dep;
    const paidNow = Number(b.due) || 0;
    $('#add-estimate').innerHTML = `ราคาตามระบบ: <b>${baht(total)} บาท</b> · ยอดรวมที่จะบันทึก: <b>${baht(sum)} บาท</b><br>`
      + (b.status === ST.PENDING && b.payType
        ? `ลูกค้าต้องโอน ${baht(due)} บาท (${esc(b.payType)})${due !== paidNow ? ` · เดิม ${baht(paidNow)} บาท` : ''}`
        : `จ่ายมาแล้ว ${baht(paidNow)} บาท · ส่วนที่เหลือ ${baht(Math.max(0, sum - paidNow))} บาท`)
      + extrasEstimate(sum);
    return;
  }
  $('#add-estimate').innerHTML = `ราคาตามระบบ: <b>${baht(total)} บาท</b>`
    + (typed !== '' ? ` · ใช้ยอดที่แก้: <b>${baht(sum)} บาท</b>` : '')
    + '<br>' + (paid === 'none' ? `ต้องเก็บเงินทั้งหมด ${baht(sum)} บาท`
      : paid === 'deposit' ? `มัดจำ ${baht(dep)} บาท · ต้องเก็บเพิ่มวันเข้าพัก ${baht(sum - dep)} บาท`
        : 'จ่ายครบแล้ว ไม่ต้องเก็บเพิ่ม')
    + extrasEstimate(sum);
}
bindPicks('#add-houses', state.addHouses, updateEstimate);
['checkin', 'checkout'].forEach((n) => F(n).addEventListener('change', () => {
  if (n === 'checkin' && isISO(F('checkin').value) && !(F('checkout').value > F('checkin').value)) F('checkout').value = addDays(F('checkin').value, 1);
  refreshAdd();
}));

// ---------- ปฏิทินเลือกวันเข้า-ออกในฟอร์ม (แบบจองตั๋วเครื่องบิน · ภูมิขอ 8 ธ.ค. 2569) ----------
// แตะวันแรก = วันเข้า → แตะวันหลังจากนั้น = วันออก · ค่าเก็บในช่องวันที่เดิม (ซ่อนไว้) แล้วส่ง change ให้ระบบคำนวณต่อเหมือนเดิม
function dpReset() { dp.month = ''; dp.step = 'in'; }
function setDateField(name, v) {
  F(name).value = v;
  F(name).dispatchEvent(new Event('change', { bubbles: true }));
}
function renderDP() {
  const from = F('checkin').value;
  const to = F('checkout').value;
  if (!/^\d{4}-\d{2}$/.test(dp.month)) dp.month = (isISO(from) ? from : state.today).slice(0, 7);
  const [y, m] = dp.month.split('-').map(Number);
  $('#dp-in').textContent = isISO(from) ? thDate(from) : '-';
  $('#dp-out').textContent = isISO(to) ? thDate(to) : '-';
  document.querySelectorAll('[data-dp-step]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.dpStep === dp.step)));
  $('#dp-hint').textContent = dp.step === 'in' ? 'แตะวันเข้าพัก' : 'แตะวันออก (วันที่ลูกค้ากลับ)';
  $('#dp-month').textContent = `${TH_M_FULL[m - 1]} ${y + 543}`;
  // วันไหนบ้านที่เลือกไม่ว่าง ขีดฆ่าไว้ (ยังแตะได้ ระบบเช็กซ้ำตอนบันทึก)
  const editing = state.editId && byId(state.editId);
  const allowPast = !!editing; // แก้การจองเก่าได้ · เพิ่มใหม่ห้ามย้อนหลัง
  const picks = [...state.addHouses];
  const first = `${dp.month}-01`;
  const lead = utc(first).getUTCDay();
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let html = TH_D.map((d) => `<span class="dp-dow">${d}</span>`).join('') + '<span></span>'.repeat(lead);
  for (let i = 1; i <= days; i++) {
    const d = `${dp.month}-${String(i).padStart(2, '0')}`;
    const past = d < state.today && !allowPast;
    const taken = picks.length && state.data ? takenBetween(d, addDays(d, 1), state.editId) : {};
    const busy = picks.some((h) => Object.prototype.hasOwnProperty.call(taken, h));
    const cls = [d === from ? 'in' : '', d === to ? 'out' : '', d > from && d < to ? 'mid' : '', d === state.today ? 'today' : '', busy ? 'busy' : ''].filter(Boolean).join(' ');
    html += `<button type="button" class="dp-day ${cls}" data-dp-day="${d}" ${past ? 'disabled' : ''} aria-label="${esc(thDate(d))}${busy ? ' (บ้านที่เลือกไม่ว่าง)' : ''}">${i}</button>`;
  }
  $('#dp-grid').innerHTML = html;
}
$('#dp').addEventListener('click', (e) => {
  const move = e.target.closest('[data-dp-move]');
  if (move) {
    const [y, m] = dp.month.split('-').map(Number);
    const t = new Date(Date.UTC(y, m - 1 + Number(move.dataset.dpMove), 1));
    dp.month = t.toISOString().slice(0, 7);
    renderDP();
    return;
  }
  const step = e.target.closest('[data-dp-step]');
  if (step) { dp.step = step.dataset.dpStep; renderDP(); return; }
  const day = e.target.closest('[data-dp-day]');
  if (!day || day.disabled) return;
  const d = day.dataset.dpDay;
  if (dp.step === 'out' && d > F('checkin').value) {
    dp.step = 'in';
    setDateField('checkout', d);
  } else {
    dp.step = 'out';
    F('checkout').value = addDays(d, 1); // ชั่วคราว 1 คืน จนกว่าจะแตะวันออก
    setDateField('checkin', d);
  }
});
addForm.addEventListener('input', (e) => { if (['tentGuests', 'tentRentals', 'tentRentalsSmall', 'total', 'paid'].includes(e.target.name)) updateEstimate(); });
addForm.addEventListener('change', (e) => { if (e.target.name === 'paid') updateEstimate(); });
// ปุ่ม − / +
addForm.addEventListener('click', (e) => {
  const b = e.target.closest('[data-step]');
  if (!b) return;
  const input = F(b.dataset.step);
  input.value = Math.min(Number(input.max), Math.max(0, (Number(input.value) || 0) + Number(b.dataset.d)));
  updateEstimate();
});

addForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = $('#add-error');
  errEl.textContent = '';
  const checkin = F('checkin').value;
  const checkout = F('checkout').value;
  const houses = [...state.addHouses];
  const name = F('name').value.trim();
  if (!isISO(checkin) || !isISO(checkout) || checkout <= checkin) { errEl.textContent = 'วันออกต้องหลังวันเข้า'; return; }
  const editing = state.editId ? byId(state.editId) : null;
  const sameDates = editing && editing.checkin === checkin && editing.checkout === checkout;
  if (checkout <= state.today && !sameDates) { errEl.textContent = 'วันออกต้องหลังวันนี้'; return; }
  if (editing && editing.blocked) { saveEdit(editing, { houses, checkin, checkout, note: F('note').value.trim() }); return; }
  const field = isField();
  if (!field && !houses.length && !intVal('tentGuests') && !intVal('tentRentals') && !intVal('tentRentalsSmall')) { errEl.textContent = ERRORS.bad_house; return; }
  if (!name) { errEl.textContent = ERRORS.bad_name; F('name').focus(); return; }
  const busy = editing && !isActive(editing) ? [] : houses.filter((h) => takenBetween(checkin, checkout, state.editId)[h]);
  if (busy.length) { errEl.textContent = `${busy.map(houseName).join(', ')} ไม่ว่างในวันที่เลือก`; return; }
  const typed = F('total').value.trim();
  if (typed !== '' && !(Number.isInteger(Number(typed)) && Number(typed) >= 0)) { errEl.textContent = ERRORS.bad_total; return; }
  if (field && typed === '') { errEl.textContent = ERRORS.need_total; F('total').focus(); return; }
  const warn = editing && !isActive(editing) ? '' : fieldWarnText(checkin, checkout, state.editId);
  if (warn) { errEl.textContent = warn; return; }
  const guests = houses.length || field ? intVal('guests') : 0;
  const extras = extrasPayload();
  if (!extras) { errEl.textContent = ERRORS.bad_extras; $('#extras-box').scrollIntoView({ block: 'center' }); return; }
  if (editing) {
    saveEdit(editing, {
      houses, checkin, checkout, field,
      guests,
      tentGuests: intVal('tentGuests'),
      tentRentals: intVal('tentRentals'),
      tentRentalsSmall: intVal('tentRentalsSmall'),
      name,
      phone: F('phone').value.trim(),
      note: F('note').value.trim(),
      extras,
      total: typed === '' ? estimate().total : Number(typed),
    });
    return;
  }

  const btn = addForm.querySelector('[type=submit]');
  btn.disabled = true;
  btn.textContent = 'กำลังบันทึก…';
  const out = await api('addBooking', {
    houses, checkin, checkout, field,
    guests,
    tentGuests: intVal('tentGuests'),
    tentRentals: intVal('tentRentals'),
    tentRentalsSmall: intVal('tentRentalsSmall'),
    name,
    phone: F('phone').value.trim(),
    note: F('note').value.trim(),
    paid: addForm.querySelector('[name=paid]:checked').value,
    extras,
    total: typed === '' ? '' : Number(typed),
  });
  btn.disabled = false;
  btn.textContent = 'บันทึกการจอง';
  if (!state.token) return;
  if (!out.ok) {
    if (out.error === 'booked') {
      errEl.textContent = `${out.houses.map(houseName).join(', ')} เพิ่งมีคนจองไป กรุณาเลือกบ้านอื่น`;
      await load();
    } else {
      errEl.textContent = errText(out.error) + idsText(out);
    }
    return;
  }
  toast(`บันทึกการจองแล้ว (รหัส ${out.id})`);
  state.addHouses.clear();
  addForm.reset();
  state.extras = [];
  renderExtras();
  state.focus = out.id;
  await load();
});

// บันทึกการแก้ไข → กลับไปที่การ์ดของการจองนั้น
async function saveEdit(b, payload) {
  const errEl = $('#add-error');
  const btn = addForm.querySelector('[type=submit]');
  btn.disabled = true;
  btn.textContent = 'กำลังบันทึก…';
  const out = await api('editBooking', { id: b.id, ...payload });
  btn.disabled = false;
  btn.textContent = 'บันทึกการแก้ไข';
  if (!state.token) return;
  if (!out.ok) {
    if (out.error === 'booked') {
      errEl.textContent = `${out.houses.map(houseName).join(', ')} มีคนอื่นจองช่วงนี้แล้ว เลือกบ้านหรือวันอื่น`;
      await load();
    } else {
      errEl.textContent = out.error === 'bad_request' ? 'ระบบยังแก้การจองไม่ได้ (ต้องอัปเดต Apps Script ก่อน)' : errText(out.error) + idsText(out);
    }
    return;
  }
  toast(b.blocked ? 'แก้ช่วงปิดบ้านแล้ว' : 'บันทึกการแก้ไขแล้ว');
  state.addHouses.clear();
  addForm.reset();
  state.extras = [];
  renderExtras();
  state.editId = '';
  setFormMode('add');
  state.focus = out.id;
  await load();
}

// ---------- ฟอร์ม "ปิดบ้าน" ----------
const blockForm = $('#block-form');
bindPicks('#block-houses', state.blockHouses);
$('#block-box').addEventListener('toggle', () => {
  if (!$('#block-box').open) return;
  if (!blockForm.elements.from.value) blockForm.elements.from.value = state.today;
  if (!blockForm.elements.to.value) blockForm.elements.to.value = addDays(state.today, 1);
});
blockForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = $('#block-error');
  errEl.textContent = '';
  const from = blockForm.elements.from.value;
  const to = blockForm.elements.to.value;
  const houses = [...state.blockHouses];
  if (!houses.length) { errEl.textContent = 'กรุณาเลือกบ้านที่จะปิด'; return; }
  if (!isISO(from) || !isISO(to) || to <= from || to <= state.today) { errEl.textContent = 'วันที่ไม่ถูกต้อง (วันเปิดรับต้องหลังวันเริ่มปิด และหลังวันนี้)'; return; }
  const btn = blockForm.querySelector('[type=submit]');
  btn.disabled = true;
  btn.textContent = 'กำลังบันทึก…';
  const out = await api('block', { houses, from, to, reason: blockForm.elements.reason.value.trim() });
  btn.disabled = false;
  btn.textContent = 'ปิดบ้าน';
  if (!state.token) return;
  if (!out.ok) {
    errEl.textContent = out.error === 'booked'
      ? `${out.houses.map(houseName).join(', ')} มีการจองอยู่ในช่วงนี้ ปิดไม่ได้ (ยกเลิกหรือย้ายการจองก่อน)`
      : errText(out.error);
    return;
  }
  toast('ปิดบ้านแล้ว ลูกค้าจะจองช่วงนี้ไม่ได้');
  state.blockHouses.clear();
  blockForm.reset();
  $('#block-box').open = false;
  await load();
});

// ---------- เปิดการจองจากลิงก์ (admin.html#LG...) ----------
function openBooking(id) {
  state.focus = '';
  const b = byId(id);
  if (!b) { toast('ไม่พบการจองนี้ (อาจเก่ากว่า 60 วัน หรือถูกลบจากชีต)'); return; }
  if (b.status === ST.PENDING && !b.blocked) setTab('pending', false);
  else { $('#search').value = ''; setTab('all', false); }
  const el = document.getElementById('b-' + id);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.add('flash');
  setTimeout(() => el.classList.remove('flash'), 2500);
}
function readHash() {
  const id = decodeURIComponent(location.hash.slice(1));
  return /^(LG|BLK|ROW)[\w-]{1,30}$/.test(id) ? id : '';
}
window.addEventListener('hashchange', () => {
  const id = readHash();
  if (!id) return;
  if (state.data) openBooking(id); else state.focus = id;
});

// ---------- ข้อความแจ้งสั้นๆ ด้านล่าง ----------
let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
}

// ---------- เริ่ม ----------
state.focus = readHash();
const saved = store.get();
if (saved && saved.token && Number(saved.exp) > Date.now()) {
  state.token = saved.token;
  startApp();
} else {
  store.set(null);
  showLogin();
}
