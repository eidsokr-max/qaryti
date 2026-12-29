'use strict';

/* =========================================================
   قريتي — منطق التطبيق (بدون أي مكتبات خارجية)
   البيانات في ملفات JSON في المستودع. التخزين المحلي للطلبات
   والتسجيلات في النسخة الأولى.
   ========================================================= */

const FILES = {
  site: 'data-site.json',
  prices: 'data-prices.json',
  agriculture: 'data-agriculture.json',
  health: 'data-health.json',
  drugs: 'data-drugs.json',
  scrap: 'data-scrap.json',
  numbers: 'data-numbers.json',
  places: 'data-places.json',
  season: 'data-season.json'
};

const KEYS = {
  requests: 'qaryti.requests.v1',
  donors: 'qaryti.donors.v1',
  scrap: 'qaryti.scrap.v1'
};

const cache = {};
const state = {
  site: null,
  route: 'home',
  tab: { fadan: 'prices', seha: 'donors' },
  blood: 'all',
  photo: null
};

/* ---------------- utils ---------------- */

const esc = (s) => String(s === null || s === undefined ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const fmtNum = (n) => Number(n).toLocaleString('en-US');

function fmtDate(iso) {
  if (!iso || iso === '—') return '—';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(iso);
  if (isNaN(d)) return String(iso);
  try {
    return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  } catch (e) {
    return d.toISOString().slice(0, 10);
  }
}

function ago(ts) {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return 'الآن';
  const m = Math.floor(s / 60);
  if (m < 60) return m === 1 ? 'منذ دقيقة' : (m === 2 ? 'منذ دقيقتين' : (m <= 10 ? 'منذ ' + m + ' دقايق' : 'منذ ' + m + ' دقيقة'));
  const h = Math.floor(m / 60);
  if (h < 24) return h === 1 ? 'منذ ساعة' : (h === 2 ? 'منذ ساعتين' : (h <= 10 ? 'منذ ' + h + ' ساعات' : 'منذ ' + h + ' ساعة'));
  const d = Math.floor(h / 24);
  if (d < 30) return d === 1 ? 'منذ يوم' : (d === 2 ? 'منذ يومين' : (d <= 10 ? 'منذ ' + d + ' أيام' : 'منذ ' + d + ' يوم'));
  return fmtDate(new Date(ts).toISOString().slice(0, 10));
}

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const telHref = (p) => 'tel:' + String(p).replace(/[^\d+]/g, '');

async function get(key) {
  if (cache[key]) return cache[key];
  const res = await fetch(FILES[key], { credentials: 'same-origin' });
  if (!res.ok) throw new Error('تعذر تحميل ' + FILES[key]);
  const json = await res.json();
  cache[key] = json;
  return json;
}

const store = {
  read(k, fallback) {
    try {
      const raw = localStorage.getItem(k);
      const val = raw ? JSON.parse(raw) : fallback;
      return val === null || val === undefined ? fallback : val;
    } catch (e) { return fallback; }
  },
  write(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; }
    catch (e) { return false; }
  }
};

/* ---------------- icons ---------------- */

const ICONS = {
  wheat: '<path d="M12 21V8.5"></path><path d="M12 9.2c0-2.2 1.6-3.9 3.9-3.9M12 9.2c0-2.2-1.6-3.9-3.9-3.9M12 13.6c0-2.2 1.6-3.9 3.9-3.9M12 13.6c0-2.2-1.6-3.9-3.9-3.9M12 18c0-2.2 1.6-3.9 3.9-3.9M12 18c0-2.2-1.6-3.9-3.9-3.9"></path>',
  heart: '<path d="M12 20.2s-7.4-4.6-7.4-9.8A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.4 2.8c0 5.2-7.4 9.8-7.4 9.8z"></path>',
  box: '<path d="M3.6 8.6 12 4.3l8.4 4.3v6.8L12 19.7l-8.4-4.3z"></path><path d="M3.6 8.6 12 12.9l8.4-4.3M12 12.9v6.8"></path>',
  info: '<circle cx="12" cy="12" r="9"></circle><path d="M12 11v5.5M12 7.6v.6"></path>',
  phone: '<path d="M6.6 3.8h2.7l1.4 3.4-1.9 1.4a11 11 0 0 0 5.6 5.6l1.4-1.9 3.4 1.4v2.7a2 2 0 0 1-2.2 2A16 16 0 0 1 4.6 6a2 2 0 0 1 2-2.2z"></path>',
  boxEmpty: '<path d="M3.6 8.6 12 4.3l8.4 4.3v6.8L12 19.7l-8.4-4.3z"></path><path d="M3.6 8.6 12 12.9l8.4-4.3M12 12.9v6.8"></path>'
};

const svg = (name, cls) => '<svg viewBox="0 0 24 24" class="' + (cls || '') + '" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';

/* ---------------- small components ---------------- */

function noteBox(text) {
  return '<div class="note">' + svg('info') + '<div>' + text + '</div></div>';
}

function emptyBox(title, text) {
  return '<div class="empty">' + svg('boxEmpty') + '<h4>' + esc(title) + '</h4><p>' + esc(text) + '</p></div>';
}

function sourcesBox(opts) {
  const site = state.site || {};
  const updated = opts.updated || site.updated;
  const disc = opts.disclaimer || '';
  const sources = (opts.sources || []).filter(s => s && s.name);
  return '<section class="srcbox" aria-label="بياناتنا">' +
    '<h5>' + svg('info') + ' بياناتنا</h5>' +
    '<div>آخر تحديث: <strong>' + esc(fmtDate(updated)) + '</strong></div>' +
    (sources.length ? '<div style="margin-top:6px">المصادر:</div><ul>' + sources.map(s => {
      const dateTxt = (s.date && s.date !== '—') ? ' <span class="muted">(' + esc(fmtDate(s.date)) + ')</span>' : '';
      const label = esc(s.name) + dateTxt;
      return '<li>' + (s.url ? '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + label + '</a>' : label) + '</li>';
    }).join('') + '</ul>' : '') +
    (disc ? '<div class="disc">' + esc(disc) + '</div>' : '') +
    '</section>';
}

function tabs(section, items) {
  return '<div class="tabs" role="tablist" aria-label="أقسام الباب">' + items.map(([id, label]) =>
    '<button type="button" role="tab" data-tab="' + section + ':' + id + '" aria-selected="' + (state.tab[section] === id) + '">' + esc(label) + '</button>'
  ).join('') + '</div>';
}

function toast(msg, warn) {
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.className = 'toast' + (warn ? ' toast--warn' : '');
  el.textContent = msg;
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 3600);
}

/* ---------------- validation ---------------- */

function clearErrors(form) {
  form.querySelectorAll('.err').forEach(n => n.remove());
  form.querySelectorAll('[aria-invalid]').forEach(n => n.removeAttribute('aria-invalid'));
}

function fail(form, name, msg) {
  const field = form.querySelector('[name="' + name + '"]');
  const box = field ? field.closest('.field') : null;
  if (field) field.setAttribute('aria-invalid', 'true');
  if (box) {
    const e = document.createElement('div');
    e.className = 'err';
    e.textContent = msg;
    box.appendChild(e);
  }
  if (field && field.focus) field.focus();
  return false;
}

const val = (form, name) => {
  const el = form.querySelector('[name="' + name + '"]');
  return el ? String(el.value || '').trim() : '';
};

function checkPhone(p) {
  const digits = p.replace(/[^\d]/g, '');
  return digits.length >= 10 && digits.length <= 12;
}

/* ---------------- views ---------------- */

function viewHome(site) {
  const cards = [
    ['fadan', 'wheat', 'الفدان', 'أسعار النهاردة، طلبات العمال والكومباين، ومشاكل الزراعة وحلولها.', 'أسعار + 10 حلول'],
    ['seha', 'heart', 'صحة البلد', 'سجل متبرعي الدم، دليل المستشفيات والإسعاف، ودليل الأدوية.', 'دم + دليل'],
    ['kanz', 'box', 'كنز البيت', 'خردة البيت بتتجمع وتتباع حملة واحدة، والفلوس بترجع لأهلها.', 'حملة مفتوحة']
  ];

  return '' +
  '<section class="hero">' +
    '<span class="hero-kicker"><span class="dot"></span>' + esc(site.home.kicker) + '</span>' +
    '<h1>' + site.home.title + '</h1>' +
    '<p>' + esc(site.home.lead) + '</p>' +
    '<div class="hero-actions">' +
      '<a class="btn btn--gold" href="#/fadan">شوف أسعار النهاردة</a>' +
      '<a class="btn btn--ghost" href="#/kanz">كنز البيت</a>' +
    '</div>' +
  '</section>' +
  '<div class="cards">' + cards.map(([routeName, icon, title, desc, chip]) =>
    '<a class="card card--link" href="#/' + routeName + '">' +
      '<span class="card-ico">' + svg(icon) + '</span>' +
      '<span class="card-body"><h3>' + esc(title) + '</h3><p>' + esc(desc) + '</p>' +
      '<span class="chip" style="margin-top:8px">' + esc(chip) + '</span></span>' +
      '<span class="card-go" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M14 6l-6 6 6 6"></path></svg></span>' +
    '</a>').join('') + '</div>' +
  '<div class="card" style="margin-top:14px">' +
    '<div class="row-between"><div><strong style="color:var(--green-900)">آخر تحديث للبيانات</strong>' +
    '<div class="small muted">' + esc(fmtDate(site.updated)) + '</div></div>' +
    '<span class="chip chip--ok">' + esc(site.version || 'نسخة أولى') + '</span></div>' +
    '<div class="small muted" style="margin-top:8px">كل رقم في التطبيق جنبه مصدره وتاريخه. اللي لسه ما اتأكدش مكتوب جنبه «لازم تأكيد».</div>' +
  '</div>' +
  noteBox('الطلبات وتسجيلات الدم بتتحفظ على <strong>جهازك انت</strong> في النسخة الأولى. النسخة اللي بعدها هتوصل كل البلد.') +
  sourcesBox({ sources: site.sources, disclaimer: 'التطبيق ده خدمة أهلية لصان الحجر القبلية. البيانات للاسترشاد، والمرجع الرسمي هو الجهة اللي مكتوبة جنب كل معلومة.' });
}

async function fadanPane() {
  const tab = state.tab.fadan;
  if (tab === 'prices') return pricesPane();
  if (tab === 'requests') return requestsPane();
  if (tab === 'season') return seasonPane();
  return agriPane();
}

async function pricesPane() {
  const d = await get('prices');
  const rows = d.items.map(it => {
    const priced = typeof it.price === 'number';
    return '<li class="price-row">' +
      '<div class="price-name">' + esc(it.label) + '<span class="price-unit">' + esc(it.unit) + '</span></div>' +
      '<div class="price-side">' +
        (priced
          ? '<span class="price-val">' + fmtNum(it.price) + ' <small>ج.م</small></span><span class="chip chip--ok">' + esc(it.kind || 'مسجل') + '</span>'
          : '<span class="price-val" style="color:var(--muted)">—</span><span class="chip chip--empty">لسه</span>') +
      '</div>' +
      (priced && it.sourceName
        ? '<div class="price-src">' + esc(fmtDate(it.priceDate)) + ' — ' + esc(it.sourceName) + '</div>'
        : '') +
      '</li>';
  }).join('');

  return '<div class="card board" style="padding:0">' +
      '<div class="board-head">' +
        '<h3>' + esc(d.section) + '</h3>' +
        '<p>لوحة أسعار بتتحدث من مصادر مكتوبة، مش أرقام من الدماغ.</p>' +
        '<div class="board-meta"><span class="chip">آخر تحديث: ' + esc(fmtDate(d.updated)) + '</span><span class="chip">' + d.items.length + ' بنود</span></div>' +
      '</div>' +
      '<ul class="price-list">' + rows + '</ul>' +
    '</div>' +
    '<div style="margin-top:12px">' + noteBox(esc(d.note)) + '</div>' +
    '<div class="card" style="margin-top:12px"><h4 style="margin:0 0 6px;color:var(--green-900)">ملاحظات على الأرقام</h4>' +
      '<ul class="small muted" style="margin:0;padding-inline-start:18px">' + d.notes.map(n => '<li>' + esc(n) + '</li>').join('') + '</ul></div>' +
    sourcesBox({ updated: d.updated, sources: d.sources, disclaimer: state.site.disclaimers.fadan });
}

function requestsPane() {
  const list = store.read(KEYS.requests, []);
  const LABEL = { 'needs-workers': 'محتاج عمال', 'has-combine': 'عندي كومباين فاضي' };

  const items = list.slice().sort((a, b) => b.ts - a.ts).map(r =>
    '<article class="item">' +
      '<div class="item-top"><span class="chip chip--type">' + esc(LABEL[r.kind] || 'طلب') + '</span>' +
      '<span class="tiny muted">' + esc(ago(r.ts)) + '</span></div>' +
      '<h4>' + esc(r.name) + (r.area ? ' — ' + esc(r.area) : '') + '</h4>' +
      '<p>' + esc(r.details) + '</p>' +
      '<div class="item-foot">' +
        '<a class="call" href="' + telHref(r.phone) + '">' + svg('phone') + esc(r.phone) + '</a>' +
        '<button type="button" class="btn btn--sm btn--outline" data-del="request:' + esc(r.id) + '">حذف</button>' +
      '</div>' +
    '</article>').join('');

  return noteBox('الطلبات في النسخة دي بتتحفظ على <strong>جهازك انت</strong> — مش بتوصل لباقي الناس لسه.') +
    '<form class="card stack" data-form="request" novalidate style="margin-top:12px">' +
      '<div class="field"><span class="field-label">نوع الطلب</span>' +
        '<div class="typepick">' +
          '<input type="radio" id="rk1" name="kind" value="needs-workers" checked><label for="rk1">محتاج عمال</label>' +
          '<input type="radio" id="rk2" name="kind" value="has-combine"><label for="rk2">عندي كومباين فاضي</label>' +
        '</div>' +
      '</div>' +
      '<div class="field"><label for="rq-name">اسمك</label><input id="rq-name" name="name" type="text" autocomplete="name" placeholder="مثال: محمود من العزبة"></div>' +
      '<div class="field"><label for="rq-phone">رقم الموبايل</label><input id="rq-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="01xxxxxxxxx"><span class="hint">الرقم ده اللي الناس هتكلم عليه.</span></div>' +
      '<div class="field"><label for="rq-area">المنطقة / العزبة</label><input id="rq-area" name="area" type="text" placeholder="مثال: صان الحجر القبلية"></div>' +
      '<div class="field"><label for="rq-details">تفاصيل الطلب</label><textarea id="rq-details" name="details" placeholder="مثال: محتاج 5 عمال لمدة 3 أيام لحصاد الطماطم، الأجر باليوم."></textarea></div>' +
      '<button class="btn btn--primary btn--block" type="submit">انشر الطلب</button>' +
    '</form>' +
    '<h3 class="list-title">الطلبات (' + list.length + ')</h3>' +
    (list.length ? '<div class="stack">' + items + '</div>' : emptyBox('مفيش طلبات لسه', 'أول طلب تنشره هيظهر هنا على جهازك.')) +
    sourcesBox({ sources: [{ name: 'الطلبات دي مكتوبة من أهل البلد — مفيش جهة رسمية بتدققها' }], disclaimer: state.site.disclaimers.fadan });
}

async function agriPane() {
  const d = await get('agriculture');
  const cards = d.cards.map(c =>
    '<details class="item agri">' +
      '<summary><h4>' + esc(c.title) + '</h4><span class="chev" aria-hidden="true"></span></summary>' +
      '<div class="agri-body">' +
        '<p>' + esc(c.problem) + '</p>' +
        (c.actions && c.actions.length ? '<div class="agri-block"><h5>اعمل إيه</h5><ul>' + c.actions.map(a => '<li>' + esc(a) + '</li>').join('') + '</ul></div>' : '') +
        (c.help && c.help.length ? '<div class="agri-block"><h5>مين يساعدك</h5><ul>' + c.help.map(hh => '<li>' + esc(hh) + '</li>').join('') + '</ul></div>' : '') +
        '<div class="agri-src"><strong>المصدر:</strong> ' + (c.sources || []).map(s =>
          (s.url ? '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.name) + '</a>' : esc(s.name)) +
          (s.date && s.date !== '—' ? ' <span class="muted">(' + esc(fmtDate(s.date)) + ')</span>' : '')
        ).join(' — ') + '</div>' +
      '</div>' +
    '</details>').join('');

  return noteBox('كل مشكلة هنا بمصدرها وتاريخها، والأرقام بتاريخها. أي رقم من غير تاريخ مش بننشره.') +
    '<div class="stack" style="margin-top:12px">' + cards + '</div>' +
    sourcesBox({
      updated: d.updated,
      sources: [
        { name: 'مديرية الزراعة بالشرقية', url: 'http://sharkia.gov.eg/modiriat/Agriculture/default.aspx' },
        { name: 'وزارة الزراعة — الأسعار اليومية (سوق العبور)', url: 'https://agri.gov.eg/databases/83' },
        { name: 'بوابة الأسعار المحلية والعالمية', url: 'https://agriprice.gov.eg' },
        { name: 'الخط الساخن لوزارة الزراعة: 15500' }
      ],
      disclaimer: state.site.disclaimers.fadan
    });
}

async function sehaPane() {
  const tab = state.tab.seha;
  if (tab === 'donors') return donorsPane();
  if (tab === 'numbers') return numbersPane();
  if (tab === 'places') return placesPane();
  return drugsPane();
}

async function donorsPane() {
  const d = await get('health');
  const list = store.read(KEYS.donors, []);
  const filtered = state.blood === 'all' ? list : list.filter(x => x.blood === state.blood);

  const chips = '<div class="chips-scroll">' +
    ['all'].concat(d.blood.types).map(t =>
      '<button type="button" class="chip' + (state.blood === t ? ' chip--type' : '') + '" data-blood="' + esc(t) + '">' + (t === 'all' ? 'الكل' : '<bdi dir="ltr">' + esc(t) + '</bdi>') + '</button>'
    ).join('') + '</div>';

  const items = filtered.slice().sort((a, b) => b.ts - a.ts).map(x =>
    '<article class="item">' +
      '<div class="item-top"><span class="chip chip--type" style="background:#B3261E"><bdi dir="ltr">' + esc(x.blood) + '</bdi></span>' +
      '<span class="tiny muted">' + esc(ago(x.ts)) + '</span></div>' +
      '<h4>' + esc(x.name) + (x.area ? ' — ' + esc(x.area) : '') + '</h4>' +
      '<div class="item-foot"><a class="call" href="' + telHref(x.phone) + '">' + svg('phone') + esc(x.phone) + '</a>' +
      '<button type="button" class="btn btn--sm btn--outline" data-del="donor:' + esc(x.id) + '">حذف</button></div>' +
    '</article>').join('');

  return noteBox(esc(d.blood.note)) +
    '<form class="card stack" data-form="donor" novalidate style="margin-top:12px">' +
      '<div class="field"><label for="dn-name">الاسم</label><input id="dn-name" name="name" type="text" autocomplete="name"></div>' +
      '<div class="field"><span class="field-label">فصيلة الدم</span>' +
        '<div class="bloodpick">' + d.blood.types.map((t, i) =>
          '<input type="radio" id="bt' + i + '" name="blood" value="' + esc(t) + '"><label for="bt' + i + '"><bdi dir="ltr">' + esc(t) + '</bdi></label>'
        ).join('') + '</div>' +
      '</div>' +
      '<div class="field"><label for="dn-area">المنطقة</label><input id="dn-area" name="area" type="text" placeholder="مثال: صان الحجر القبلية"></div>' +
      '<div class="field"><label for="dn-phone">رقم الموبايل</label><input id="dn-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="01xxxxxxxxx"></div>' +
      '<label class="check"><input type="checkbox" name="consent" value="1"><span>' + esc(d.blood.consent) + '</span></label>' +
      '<button class="btn btn--primary btn--block" type="submit">سجّلني في السجل</button>' +
    '</form>' +
    '<h3 class="list-title">المتبرعين (' + list.length + ')</h3>' +
    chips +
    (filtered.length ? '<div class="stack" style="margin-top:10px">' + items + '</div>'
      : emptyBox('مفيش متبرعين هنا لسه', 'سجّل نفسك، وخلي حد يعرف إن فيه دم في البلد.')) +
    sourcesBox({ updated: d.updated, sources: d.sources.slice(0, 2), disclaimer: state.site.disclaimers.seha });
}

const NUM_ORDER = ['طوارئ', 'مرافق', 'صحة', 'دم', 'أمن', 'خدمات', 'حكومة', 'زراعة', 'تموين', 'بيطري'];

function firstPhone(s) {
  const m = String(s || '').match(/\d[\d\s-]{1,}/);
  if (!m) return '';
  const digits = m[0].replace(/[^\d]/g, '');
  return digits.length >= 2 ? digits : '';
}

function statusChip(status) {
  return status === 'needs_confirmation'
    ? '<span class="chip chip--warn">لازم تأكيد</span>'
    : '<span class="chip chip--ok">متأكد</span>';
}

async function numbersPane() {
  const d = await get('numbers');
  const emergency = d.entries.filter(x => x.category === 'طوارئ');
  const rest = d.entries.filter(x => x.category !== 'طوارئ');

  const cats = NUM_ORDER.filter(c => rest.some(x => x.category === c));
  rest.forEach(x => { if (cats.indexOf(x.category) < 0) cats.push(x.category); });

  const group = (cat) => {
    const rows = rest.filter(x => x.category === cat);
    return '<h3 class="list-title">' + esc(cat) + '</h3>' +
      '<div class="stack">' + rows.map(x => {
        const tel = firstPhone(x.number);
        const hasNum = x.number && x.number !== '—';
        return '<article class="num-row">' +
          '<div class="num-main">' +
            '<div class="num-label">' + esc(x.label_ar) + '</div>' +
            (x.note ? '<div class="num-note">' + esc(x.note) + '</div>' : '') +
            '<div class="num-src">' + (x.source_url
              ? '<a href="' + esc(x.source_url) + '" target="_blank" rel="noopener noreferrer">' + esc(x.source_name || 'المصدر') + '</a>'
              : esc(x.source_name || '')) + (x.source_date ? ' — ' + esc(x.source_date) : '') + '</div>' +
          '</div>' +
          '<div class="num-right">' +
            (hasNum ? '<bdi dir="ltr" class="num-val">' + esc(x.number) + '</bdi>' : '<span class="num-val num-val--na">مش متاح</span>') +
            statusChip(x.status) +
            (tel ? '<a class="call" href="tel:' + esc(tel) + '">' + svg('phone') + 'اتصل</a>' : '') +
          '</div>' +
        '</article>';
      }).join('') + '</div>';
  };

  return '<div class="emrow">' + emergency.map(x => {
      const tel = firstPhone(x.number);
      return '<a class="emtile" href="tel:' + esc(tel) + '">' +
        '<bdi dir="ltr" class="em-num">' + esc(x.number) + '</bdi>' +
        '<span class="em-lbl">' + esc(x.label_ar) + '</span>' +
      '</a>';
    }).join('') + '</div>' +
    '<div style="margin-top:12px">' + noteBox('الرقم اللي جنبه «لازم تأكيد» معناه إنه من مصدر مش رسمي أو لسه ما اتأكدش من الجهة نفسها — اتصل وجرّب قبل ما تعتمد عليه.') + '</div>' +
    cats.map(group).join('') +
    sourcesBox({
      updated: d.updated,
      sources: [
        { name: 'بوابة مشروعات محافظة الشرقية — أرقام الطوارئ', url: 'https://projects.sharkia.gov.eg/portal/emergency' },
        { name: 'مديرية الزراعة بالشرقية', url: 'http://sharkia.gov.eg/modiriat/Agriculture/default.aspx' },
        { name: 'مديرية الصحة بالشرقية — تليفونات المستشفيات', url: 'http://www.sharkia.gov.eg/modiriat/Health/Telephone.aspx' }
      ],
      disclaimer: state.site.disclaimers.seha
    });
}

async function placesPane() {
  const d = await get('places');
  return noteBox('العناوين من صفحات رسمية. المواعيد مش متأكدة، فاتصل قبل ما تروح.') +
    '<div class="stack" style="margin-top:12px">' + d.places.map(p => {
      const tel = firstPhone(p.phone);
      return '<article class="item">' +
        '<div class="fac-head"><h4>' + esc(p.name) + '</h4>' + statusChip(p.status) + '</div>' +
        '<div class="fac-meta">' + esc(p.service || '') + '</div>' +
        (p.address ? '<p class="small" style="margin:6px 0 0">' + esc(p.address) + '</p>' : '') +
        '<div class="item-foot">' +
          (p.phone ? '<bdi dir="ltr" class="place-phone">' + esc(p.phone) + '</bdi>' : '<span class="chip chip--empty">الرقم مش متاح</span>') +
          (tel ? '<a class="call" href="tel:' + esc(tel) + '">' + svg('phone') + 'اتصل</a>' : '') +
        '</div>' +
        '<div class="tiny muted" style="margin-top:8px">المواعيد: مش متأكدة — اتصل قبل ما تروح.</div>' +
        (p.source ? '<div class="num-src"><a href="' + esc(p.source) + '" target="_blank" rel="noopener noreferrer">المصدر</a></div>' : '') +
      '</article>';
    }).join('') + '</div>' +
    sourcesBox({ updated: d.updated, sources: [{ name: 'صفحات محافظة الشرقية ومديرياتها' }], disclaimer: state.site.disclaimers.seha });
}

async function seasonPane() {
  const d = await get('season');
  return noteBox('التقويم ده من مصادر إرشادية، والمواعيد بتختلف شوية من أرض لأرض. اسأل جمعيتك قبل ما تحدد.') +
    '<div class="stack" style="margin-top:12px">' + d.crops.map(c =>
      '<details class="item agri">' +
        '<summary><h4>' + esc(c.crop) + '</h4><span class="chev" aria-hidden="true"></span></summary>' +
        '<div class="agri-body">' +
          '<div class="agri-block"><h5>ميعاد الزراعة</h5><p class="agri-p">' + esc(c.planting) + '</p></div>' +
          '<div class="agri-block"><h5>الحصاد</h5><p class="agri-p">' + esc(c.harvest) + '</p></div>' +
          (c.cautions && c.cautions.length ? '<div class="agri-block"><h5>خد بالك</h5><ul>' + c.cautions.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div>' : '') +
          '<div class="agri-src"><strong>المصدر:</strong> ' + (c.sources || []).map(s =>
            (s.url ? '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.name) + '</a>' : esc(s.name)) +
            (s.date ? ' <span class="muted">(' + esc(fmtDate(s.date)) + ')</span>' : '')
          ).join(' — ') + '</div>' +
        '</div>' +
      '</details>').join('') + '</div>' +
    sourcesBox({
      updated: d.updated,
      sources: [
        { name: 'مديرية الزراعة بالشرقية', url: 'http://sharkia.gov.eg/modiriat/Agriculture/default.aspx' },
        { name: 'وزارة الزراعة — الأسعار اليومية', url: 'https://agri.gov.eg/databases/83' }
      ],
      disclaimer: state.site.disclaimers.fadan
    });
}

async function drugsPane() {
  const d = await get('drugs');
  return '<div class="card">' +
      '<h3 style="margin:0 0 6px;color:var(--green-900);font-size:1.05rem">إزاي تعرف السعر الرسمي للدوا؟</h3>' +
      '<ol class="steps">' +
        '<li>شوف السعر المطبوع على العلبة، أو امسح كود QR اللي عليها.</li>' +
        '<li>اسأل الصيدلي وقارن بسعر العلبة.</li>' +
        '<li>لو اتبعت بأكتر من السعر الجبري: بلّغ على <a href="tel:15301">15301</a>.</li>' +
      '</ol>' +
      '<div class="note" style="margin-top:10px">' + svg('info') + '<div>مفيش قائمة أسعار رسمية منشورة نقدر ننقلها. عشان كده مفيش رقم سعر في الصفحة دي — السعر الرسمي هو اللي على العلبة.</div></div>' +
    '</div>' +
    '<div class="field" style="margin-top:14px"><label for="med-q">دوّر على دوا بالاسم</label>' +
      '<input id="med-q" type="text" inputmode="search" placeholder="مثال: بنادول أو باراسيتامول" data-filter="drug"></div>' +
    '<h3 class="list-title">دليل الأدوية الشائعة (' + d.rows.length + ')</h3>' +
    '<ul class="med-list">' + d.rows.map(r =>
      '<li class="med-row" data-drug-row data-search="' + esc((r.brand_ar + ' ' + r.generic_ar).toLowerCase()) + '">' +
        '<div><strong>' + esc(r.brand_ar) + '</strong>' +
        '<div class="tiny muted">' + esc([r.generic_ar, r.strength, r.form, r.pack].filter(Boolean).join(' • ')) + '</div></div>' +
        '<span class="chip chip--empty">السعر على العلبة</span>' +
      '</li>').join('') + '</ul>' +
    '<div class="card center" id="medEmpty" hidden><p class="muted small" style="margin:0">مفيش دوا بالاسم ده في الدليل.</p></div>' +
    sourcesBox({
      updated: d.updated,
      sources: [
        { name: 'هيئة الدواء المصرية — قواعد البيانات', url: 'https://www.edaegypt.gov.eg/en/services/databases/' },
        { name: 'قرار رئيس هيئة الدواء 480/2026 (إطار التسعير الجبري)', url: 'https://www.edaegypt.gov.eg/media/rqeezbh5/480-2026-ar.pdf' },
        { name: 'اليوم السابع — التسعير الجبري مستمر والسعر المطبوع', url: 'https://www.youm7.com/story/2026/8/5/', date: '2026-08-05' }
      ],
      disclaimer: state.site.disclaimers.seha
    });
}

async function kanzPane() {
  const d = await get('scrap');
  const c = d.campaign;
  const list = store.read(KEYS.scrap, []);
  const total = list.reduce((s, x) => s + (Number(x.kg) || 0), 0);
  const pct = Math.min(100, Math.round((total / (c.targetKg || 1)) * 100));

  const items = list.slice().sort((a, b) => b.ts - a.ts).map(x => {
    const t = d.types.find(y => y.id === x.type);
    return '<article class="item">' +
      '<div class="item-top"><span class="chip chip--type">' + esc(t ? t.label : x.type) + '</span><span class="tiny muted">' + esc(ago(x.ts)) + '</span></div>' +
      '<h4>' + esc(x.name) + (x.area ? ' — ' + esc(x.area) : '') + '</h4>' +
      '<p>حوالي <strong>' + fmtNum(x.kg) + ' كيلو</strong>' + (x.note ? ' — ' + esc(x.note) : '') + '</p>' +
      (x.photo ? '<img class="item-photo" src="' + x.photo + '" alt="صورة الخردة اللي اتسجلت" loading="lazy">' : '') +
      '<div class="item-foot"><a class="call" href="' + telHref(x.phone) + '">' + svg('phone') + esc(x.phone) + '</a>' +
      '<button type="button" class="btn btn--sm btn--outline" data-del="scrap:' + esc(x.id) + '">حذف</button></div>' +
    '</article>';
  }).join('');

  return '<div class="progress-card">' +
      '<h3>' + esc(c.title) + '</h3>' +
      '<p class="lead">' + esc(c.lead) + '</p>' +
      '<div class="bar"><span style="width:' + pct + '%"></span></div>' +
      '<div class="bar-legend"><span>متسجل: <bdi>' + fmtNum(total) + '</bdi> كيلو</span><span>الهدف: <bdi>' + fmtNum(c.targetKg) + '</bdi> كيلو</span></div>' +
      '<div class="kpi">' +
        '<div><b>' + (c.pricePerKg ? fmtNum(c.pricePerKg) + ' ج' : 'لسه') + '</b><span>سعر الكيلو</span></div>' +
        '<div><b>' + list.length + '</b><span>بيوت سجلت</span></div>' +
        '<div><b>' + pct + '%</b><span>من الحملة</span></div>' +
      '</div>' +
      '<p class="small" style="margin:12px 0 0;color:rgba(255,255,255,.8)">' + esc(c.priceNote) + '</p>' +
    '</div>' +
    noteBox('التسجيل هنا بيتحفظ على <strong>جهازك انت</strong> في النسخة الأولى.') +
    '<form class="card stack" data-form="scrap" novalidate style="margin-top:12px">' +
      '<div class="field"><label for="sc-type">نوع الخردة</label><select id="sc-type" name="type">' +
        d.types.map(t => '<option value="' + esc(t.id) + '">' + esc(t.label) + '</option>').join('') + '</select></div>' +
      '<div class="field"><label for="sc-kg">الكيلو التقريبي</label><input id="sc-kg" name="kg" type="number" inputmode="decimal" min="1" step="1" placeholder="مثال: 25"></div>' +
      '<div class="field"><span class="field-label">صورة (اختياري)</span>' +
        '<div class="upload">' +
          '<input id="sc-photo" class="sr-only" type="file" accept="image/*" data-photo="scrap">' +
          '<label for="sc-photo" class="btn btn--outline btn--sm">اختار صورة</label>' +
          '<span class="upload-name" id="sc-file-name">مفيش صورة</span>' +
          '<img id="sc-prev" class="upload-prev" alt="" hidden>' +
        '</div>' +
        '<span class="hint">الصورة بتتصغر على جهازك قبل الحفظ.</span></div>' +
      '<div class="field"><label for="sc-name">اسمك</label><input id="sc-name" name="name" type="text"></div>' +
      '<div class="field"><label for="sc-area">المنطقة</label><input id="sc-area" name="area" type="text" placeholder="مثال: العزبة الشرقية"></div>' +
      '<div class="field"><label for="sc-phone">رقم الموبايل</label><input id="sc-phone" name="phone" type="tel" inputmode="tel" placeholder="01xxxxxxxxx"></div>' +
      '<div class="field"><label for="sc-note">ملاحظة (اختياري)</label><input id="sc-note" name="note" type="text" placeholder="مثال: متاح بعد العصر"></div>' +
      '<button class="btn btn--primary btn--block" type="submit">سجّل اللي عندي</button>' +
    '</form>' +
    '<h3 class="list-title">اللي متسجل (' + list.length + ')</h3>' +
    (list.length ? '<div class="stack">' + items + '</div>' : emptyBox('مفيش حاجة متسجلة لسه', 'سجّل اللي عندك من خردة، والحملة بتكبر لما البلد كلها تشترك.')) +
    '<div class="card" style="margin-top:14px"><h4 style="margin:0 0 8px;color:var(--green-900)">الحملة ماشية إزاي</h4>' +
      '<ol class="steps">' + d.steps.map(s => '<li><strong>' + esc(s.t) + '</strong> — ' + esc(s.d) + '</li>').join('') + '</ol></div>' +
    sourcesBox({
      updated: d.updated,
      sources: [{ name: 'بيانات الحملة مكتوبة بإدارة التطبيق — سعر الكيلو هيتسجل من تاجر معتمد بتاريخه' }],
      disclaimer: state.site.disclaimers.kanz
    });
}

/* ---------------- router ---------------- */

let lastRoute = null;

async function route() {
  const main = document.getElementById('main');
  if (!main) return;
  const raw = (location.hash || '#/home').replace(/^#\/?/, '');
  const segs = (raw.split('?')[0] || 'home').split('/').filter(Boolean);
  const name = segs[0] || 'home';
  const known = ['home', 'fadan', 'seha', 'kanz'];
  state.route = known.indexOf(name) >= 0 ? name : 'home';
  const TABS = { fadan: ['prices', 'requests', 'agri', 'season'], seha: ['donors', 'numbers', 'places', 'drugs'] };
  if (segs[1] && TABS[state.route] && TABS[state.route].indexOf(segs[1]) >= 0) state.tab[state.route] = segs[1];

  document.querySelectorAll('.tabbar a').forEach(a => {
    if (a.dataset.nav === state.route) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });

  try {
    if (!state.site) {
      state.site = await get('site');
      const stamp = document.getElementById('topStamp');
      if (stamp) stamp.textContent = 'تحديث ' + fmtDate(state.site.updated);
      document.title = 'قريتي — خدمات أهل صان الحجر';
    }

    let html = '';
    if (state.route === 'home') {
      html = viewHome(state.site);
    } else if (state.route === 'fadan') {
      html = '<section class="section-head"><p class="eyebrow">باب ١</p><h2>الفدان</h2>' +
        '<p>أسعار النهاردة، طلبات العمال والكومباين، ومشاكل الزراعة وحلولها.</p></section>' +
        tabs('fadan', [['prices', 'الأسعار'], ['requests', 'الطلبات'], ['agri', 'مشاكل وحلول'], ['season', 'الموسم']]) +
        '<div id="pane">' + (await fadanPane()) + '</div>';
      document.title = 'الفدان — قريتي';
    } else if (state.route === 'seha') {
      html = '<section class="section-head"><p class="eyebrow">باب ٢</p><h2>صحة البلد</h2>' +
        '<p>متبرعي الدم، أرقام الطوارئ والجهات، وفين تروح، ودليل الأدوية.</p></section>' +
        tabs('seha', [['donors', 'متبرعين الدم'], ['numbers', 'أرقام مهمة'], ['places', 'فين أروح'], ['drugs', 'أدوية']]) +
        '<div id="pane">' + (await sehaPane()) + '</div>';
      document.title = 'صحة البلد — قريتي';
    } else {
      html = '<section class="section-head"><p class="eyebrow">باب ٣</p><h2>كنز البيت</h2>' +
        '<p>حملة تجميع الخردة: البيت يسجل، والعربية تلف البلد مرة واحدة.</p></section>' +
        '<div id="pane">' + (await kanzPane()) + '</div>';
      document.title = 'كنز البيت — قريتي';
    }

    main.innerHTML = html;
    state.photo = null;
    if (lastRoute !== state.route) {
      window.scrollTo(0, 0);
      lastRoute = state.route;
    }
  } catch (err) {
    main.innerHTML = '<div class="card center" style="margin-top:20px">' +
      '<h3 style="color:var(--green-900);margin:0 0 6px">مش قادرين نحمل البيانات</h3>' +
      '<p class="small muted" style="margin:0 0 14px">النت ضعيف أو الملف مش موجود. جرّب تاني.</p>' +
      '<button class="btn btn--primary" type="button" data-retry>حاول تاني</button></div>';
    console.warn(err);
  }
}

/* ---------------- form handlers ---------------- */

function handleRequest(form) {
  clearErrors(form);
  const name = val(form, 'name');
  const phone = val(form, 'phone');
  const area = val(form, 'area');
  const details = val(form, 'details');
  const kindEl = form.querySelector('[name="kind"]:checked');
  const kind = kindEl ? kindEl.value : 'needs-workers';

  if (name.length < 2) return fail(form, 'name', 'اكتب اسمك.');
  if (!checkPhone(phone)) return fail(form, 'phone', 'اكتب رقم موبايل صحيح (11 رقم).');
  if (details.length < 6) return fail(form, 'details', 'اكتب تفاصيل أكتر شوية (6 حروف على الأقل).');

  const list = store.read(KEYS.requests, []);
  list.push({ id: uid(), kind, name, phone, area, details, ts: Date.now() });
  const ok = store.write(KEYS.requests, list);
  if (!ok) { toast('مش قادرين نحفظ على الجهاز. جرّب تاني.', true); return false; }
  toast('تم نشر الطلب على الجهاز ده');
  route();
  return false;
}

function handleDonor(form) {
  clearErrors(form);
  const name = val(form, 'name');
  const phone = val(form, 'phone');
  const area = val(form, 'area');
  const bloodEl = form.querySelector('[name="blood"]:checked');
  const consent = form.querySelector('[name="consent"]');

  if (name.length < 2) return fail(form, 'name', 'اكتب اسمك.');
  if (!bloodEl) return fail(form, 'blood', 'اختار فصيلة الدم.');
  if (!checkPhone(phone)) return fail(form, 'phone', 'اكتب رقم موبايل صحيح (11 رقم).');
  if (!consent || !consent.checked) {
    toast('لازم توافق على ظهور اسمك ورقمك في السجل', true);
    if (consent) consent.focus();
    return false;
  }

  const list = store.read(KEYS.donors, []);
  list.push({ id: uid(), name, phone, area, blood: bloodEl.value, ts: Date.now() });
  const ok = store.write(KEYS.donors, list);
  if (!ok) { toast('مش قادرين نحفظ على الجهاز. جرّب تاني.', true); return false; }
  toast('اتسجلت في سجل المتبرعين');
  route();
  return false;
}

function handleScrap(form) {
  clearErrors(form);
  const type = val(form, 'type');
  const kg = Number(val(form, 'kg'));
  const name = val(form, 'name');
  const area = val(form, 'area');
  const phone = val(form, 'phone');
  const note = val(form, 'note');

  if (!type) return fail(form, 'type', 'اختار نوع الخردة.');
  if (!kg || kg <= 0) return fail(form, 'kg', 'اكتب الكيلو التقريبي (رقم أكبر من صفر).');
  if (name.length < 2) return fail(form, 'name', 'اكتب اسمك.');
  if (!checkPhone(phone)) return fail(form, 'phone', 'اكتب رقم موبايل صحيح (11 رقم).');

  const entry = { id: uid(), type, kg: Math.round(kg), name, area, phone, note, photo: state.photo || null, ts: Date.now() };
  const list = store.read(KEYS.scrap, []);
  list.push(entry);
  let ok = store.write(KEYS.scrap, list);
  let dropped = false;
  if (!ok && entry.photo) {
    entry.photo = null;
    dropped = true;
    ok = store.write(KEYS.scrap, list);
  }
  if (!ok) { toast('مش قادرين نحفظ على الجهاز. جرّب تاني.', true); return false; }
  toast(dropped ? 'اتسجل بدون صورة (المساحة امتلت على الجهاز)' : 'اتسجل. شكرًا يا ' + name, dropped);
  route();
  return false;
}

/* ---------------- photo shrink ---------------- */

async function shrinkImage(file, maxSide, quality) {
  const dataUrl = await new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(new Error('read failed'));
    fr.readAsDataURL(file);
  });

  const img = await new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('decode failed'));
    im.src = dataUrl;
  });

  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', quality || 0.72);
}

/* ---------------- events ---------------- */

document.addEventListener('click', (e) => {
  const tabBtn = e.target.closest('[data-tab]');
  if (tabBtn) {
    const parts = tabBtn.dataset.tab.split(':');
    state.tab[parts[0]] = parts[1];
    try { history.replaceState(null, '', '#/' + parts[0] + '/' + parts[1]); } catch (err) {}
    route();
    const bar = document.querySelector('.tabs');
    if (bar) window.scrollTo({ top: Math.max(0, bar.offsetTop - 70), behavior: 'smooth' });
    return;
  }

  const bloodBtn = e.target.closest('[data-blood]');
  if (bloodBtn) {
    state.blood = bloodBtn.dataset.blood;
    route();
    return;
  }

  const del = e.target.closest('[data-del]');
  if (del) {
    const parts = del.dataset.del.split(':');
    const kind = parts[0];
    const id = parts.slice(1).join(':');
    const key = kind === 'request' ? KEYS.requests : kind === 'donor' ? KEYS.donors : KEYS.scrap;
    store.write(key, store.read(key, []).filter(x => x.id !== id));
    toast('اتحذف');
    route();
    return;
  }

  const retry = e.target.closest('[data-retry]');
  if (retry) {
    state.site = null;
    Object.keys(cache).forEach(k => delete cache[k]);
    route();
  }
});

document.addEventListener('submit', (e) => {
  const form = e.target.closest('form[data-form]');
  if (!form) return;
  e.preventDefault();
  if (form.dataset.form === 'request') handleRequest(form);
  else if (form.dataset.form === 'donor') handleDonor(form);
  else if (form.dataset.form === 'scrap') handleScrap(form);
});

document.addEventListener('input', (e) => {
  const q = e.target.closest('[data-filter="drug"]');
  if (!q) return;
  const term = q.value.trim().toLowerCase();
  let shown = 0;
  document.querySelectorAll('[data-drug-row]').forEach(row => {
    const hit = !term || (row.dataset.search || '').indexOf(term) >= 0;
    row.hidden = !hit;
    if (hit) shown++;
  });
  const empty = document.getElementById('medEmpty');
  if (empty) empty.hidden = shown > 0;
});

document.addEventListener('change', async (e) => {
  const input = e.target.closest('[data-photo="scrap"]');
  if (!input) return;
  const file = input.files && input.files[0];
  if (!file) return;
  if (!/^image\//.test(file.type)) { toast('اختار صورة بس', true); return; }
  if (file.size > 12 * 1024 * 1024) { toast('الصورة كبيرة جدًا (أقصى 12 ميجا)', true); return; }
  try {
    const small = await shrinkImage(file, 900, 0.72);
    state.photo = small;
    const prev = document.getElementById('sc-prev');
    if (prev) { prev.src = small; prev.hidden = false; }
    const nm = document.getElementById('sc-file-name');
    if (nm) nm.textContent = file.name.length > 22 ? file.name.slice(0, 20) + '…' : file.name;
  } catch (err) {
    toast('مش قادرين نقرا الصورة دي', true);
  }
});

window.addEventListener('hashchange', route);
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', route);
else route();
