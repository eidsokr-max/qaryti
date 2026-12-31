/* =========================================================
   قريتي — باب «خدمات القرية» + عداد التعهدات في الهيدر
   ملف مستقل بالكامل: بيضيف الباب والعداد من غير ما يعدل app.js.
   التخزين محلي على الجهاز (نفس أسلوب النسخة الأولى).
   ========================================================= */
(function () {
  'use strict';

  var FILE = 'data-village.json';
  var K = {
    pledge: 'qaryti.village.pledges.v1',
    sewage: 'qaryti.village.sewage.v1',
    brides: 'qaryti.village.brides.v1',
    renew: 'qaryti.village.renew.v1'
  };
  var ALL_TABS = [
    ['sewage', 'بلاغات الصرف'],
    ['hall', 'دار المناسبات'],
    ['pledges', 'التعهدات'],
    ['brides', 'تجهيز العرائس'],
    ['renewal', 'إحلال وتجديد']
  ];

  var data = null;
  var loading = false;
  var tab = 'sewage';
  var lastKey = null;
  var TAB_ROUTES = { sewage: 'sewage', hall: 'hall', pledges: 'pledges', brides: 'brides', renewal: 'renewal' };

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function num(n) {
    var v = Number(n);
    if (!isFinite(v)) return '0';
    return v.toLocaleString('en-US');
  }
  function money(n) { return num(n) + ' ج.م'; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  function dtxt(iso) {
    if (!iso) return '';
    var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    var d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(iso);
    if (isNaN(d)) return String(iso);
    try {
      return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
    } catch (e) { return d.toISOString().slice(0, 10); }
  }

  function ago(ts) {
    var s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 60) return 'الآن';
    var m = Math.floor(s / 60);
    if (m < 60) return 'منذ ' + m + ' دقيقة';
    var h = Math.floor(m / 60);
    if (h < 24) return 'منذ ' + h + ' ساعة';
    var d = Math.floor(h / 24);
    return 'منذ ' + d + ' يوم';
  }

  function read(k, fb) {
    try {
      var raw = localStorage.getItem(k);
      var v = raw ? JSON.parse(raw) : fb;
      return v === null || v === undefined ? fb : v;
    } catch (e) { return fb; }
  }
  function saveLocal(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; }
    catch (e) { return false; }
  }

  /* ---------- مزامنة أقسام القرية مع Firestore (زي الطلبات) ---------- */
  var FS_COL = {};
  FS_COL[K.sewage] = 'issues';
  FS_COL[K.pledge] = 'pledges';
  FS_COL[K.brides] = 'inkind';
  FS_COL[K.renew] = 'needs';
  var SYNCING = false;

  function write(k, v) {
    var ok = saveLocal(k, v);
    if (!SYNCING) fsPush(k, v);
    return ok;
  }

  function fsUrl() {
    var c = fbCfg();
    return 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(c.projectId) + '/databases/(default)/documents/';
  }

  function mapOut(o) {
    var c = {};
    Object.keys(o).forEach(function (k) {
      if (o[k] === undefined || o[k] === null || k === 'local') return;
      var nk = k === 'problem' ? 'details' : k === 'title' ? 'details' : k === 'by' ? 'name' : k;
      c[nk] = o[k];
    });
    return c;
  }

  function mapIn(key, x) {
    if (key === K.sewage && x.details && !x.problem) { x.problem = x.details; delete x.details; }
    if (key === K.renew) {
      if (x.details && !x.title) { x.title = x.details; delete x.details; }
      if (x.name && !x.by) { x.by = x.name; }
    }
    return x;
  }

  function toFS(o) {
    var f = {};
    Object.keys(o).forEach(function (k) {
      var v = o[k];
      if (v === undefined || v === null) return;
      if (typeof v === 'number') f[k] = { integerValue: String(Math.round(v)) };
      else if (typeof v === 'boolean') f[k] = { booleanValue: v };
      else f[k] = { stringValue: String(v) };
    });
    return f;
  }

  function fsPush(key, list) {
    var col = FS_COL[key];
    if (!col || !list || !list.length) return;
    var done = read(key + '.synced', []);
    var seen = {};
    done.forEach(function (x) { if (x) seen[x] = 1; });
    list.forEach(function (it) {
      if (!it || !it.id || seen[it.id]) return;
      if (typeof it.ts !== 'number') it.ts = Date.now();
      var rec = mapOut(it);
      var fullPhone = null;
      if (MASKED[key] && rec.phone) { fullPhone = String(rec.phone); rec.phone = maskPhone(fullPhone); }
      var body = { fields: toFS(rec) };
      var url = fsUrl() + col + '?documentId=' + encodeURIComponent(String(it.id).replace(/[^A-Za-z0-9_-]/g, '')) + '&key=' + encodeURIComponent(fbCfg().apiKey);
      fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        .then(function (r) {
          // 409 = المستند موجود بالفعل من محاولة سابقة، فمش خطأ
          if (!r.ok && r.status !== 409) throw new Error('reject ' + r.status);
          var s2 = read(key + '.synced', []);
          if (s2.indexOf(it.id) === -1) s2.push(it.id);
          saveLocal(key + '.synced', s2);
          if (fullPhone && r.ok) pushPrivate(col, it, fullPhone).catch(function () { /* الرقم محفوظ على الجهاز */ });
        })
        .catch(function (err) {
          var msg = String(err && err.message || '');
          // السيرفر بيرفض البيانات لو خرجت عن القواعد (طول، رقم، حقل مش مسموح)
          if (msg.indexOf('reject ') === 0) toast('السيرفر رفض البيانات (' + msg.slice(7) + ') — راجع الاسم والرقم وطول التفاصيل، والسجل محفوظ على جهازك بس', true);
          else toast('مش قادرين نوصل للسيرفر دلوقتي — اتسجل على جهازك بس', true);
        });
    });
  }

  function fsPull(key) {
    var col = FS_COL[key];
    if (!col) return Promise.resolve();
    return fetch(fsUrl() + col + '?pageSize=300&key=' + encodeURIComponent(fbCfg().apiKey))
      .then(function (r) { if (!r.ok) throw new Error('read ' + r.status); return r.json(); })
      .then(function (j) {
        var rem = (j.documents || []).map(fromFS).map(function (x) { return mapIn(key, x); });
        var loc = read(key, []);
        var byId = {};
        rem.forEach(function (x) { if (x && x.id) byId[x.id] = x; });
        loc.forEach(function (x) { if (x && x.id && !byId[x.id]) byId[x.id] = x; });
        var out = Object.keys(byId).map(function (k) { return byId[k]; });
        SYNCING = true;
        saveLocal(key, out);
        SYNCING = false;
      })
      .catch(function () { /* offline: نكمل باللي على الجهاز */ });
  }

  function toast(msg, warn) {
    var el = document.querySelector('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.className = 'toast' + (warn ? ' toast--warn' : '');
    el.textContent = msg;
    requestAnimationFrame(function () { el.classList.add('show'); });
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove('show'); }, 3600);
  }

  function fail(form, name, msg) {
    var field = form.querySelector('[name="' + name + '"]');
    var box = field ? field.closest('.field') : null;
    if (field) field.setAttribute('aria-invalid', 'true');
    if (box) {
      var e = document.createElement('div');
      e.className = 'err';
      e.textContent = msg;
      box.appendChild(e);
    }
    if (field && field.focus) field.focus();
    return false;
  }
  function clearErrors(form) {
    form.querySelectorAll('.err').forEach(function (n) { n.remove(); });
    form.querySelectorAll('[aria-invalid]').forEach(function (n) { n.removeAttribute('aria-invalid'); });
  }
  function val(form, name) {
    var el = form.querySelector('[name="' + name + '"]');
    return el ? String(el.value || '').trim() : '';
  }
  function phoneOk(p) {
    var d = String(p).replace(/[^\d]/g, '');
    return d.length === 11;   // موبايل مصري: 11 رقم — عشان القناع يبقى 5 نقط بالظبط
  }

  /* ---------- الخصوصية: الرقم الكامل مبيظهرش للناس ---------- */
  // الرقم في المستند العام بيتقنّع، والكامل بيروح مجموعة private (قراءتها للمالك بس)
  var MASKED = {};
  MASKED[K.sewage] = 1;
  MASKED[K.pledge] = 1;
  MASKED[K.brides] = 1;

  function maskPhone(p) {
    var raw = String(p == null ? '' : p);
    var dg = raw.replace(/[^\d]/g, '');
    if (dg.length < 7) return raw;
    var head = dg.slice(0, 4);
    var tail = dg.slice(-2);
    var n = dg.length - 6;
    if (n < 3) n = 3;
    var mid = '';
    for (var i = 0; i < n; i++) mid += '\u2022';
    return head + mid + tail;
  }

  function pushPrivate(col, it, fullPhone) {
    var pid = (col + '_' + String(it.id)).replace(/[^A-Za-z0-9_-]/g, '');
    var fields = toFS({
      col: col,
      recId: String(it.id),
      name: String(it.name || it.by || ''),
      phone: String(fullPhone),
      ts: (typeof it.ts === 'number' ? it.ts : Date.now())
    });
    var url = fsUrl() + 'private?documentId=' + encodeURIComponent(pid) + '&key=' + encodeURIComponent(fbCfg().apiKey);
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: fields }) })
      .then(function (r) { if (!r.ok) throw new Error('private ' + r.status); });
  }

  function noteBox(text) {
    return '<div class="note"><div>' + text + '</div></div>';
  }
  function emptyBox(title, text) {
    return '<div class="empty"><h4>' + esc(title) + '</h4><p>' + esc(text) + '</p></div>';
  }
  function sourcesBox(updated, sources, disclaimer) {
    var list = (sources || []).filter(function (s) { return s && s.name; });
    return '<section class="srcbox" aria-label="بياناتنا">' +
      '<h5>بياناتنا</h5>' +
      '<div>آخر تحديث: <strong>' + esc(dtxt(updated)) + '</strong></div>' +
      (list.length ? '<div style="margin-top:6px">المصادر:</div><ul>' + list.map(function (s) {
        return '<li>' + esc(s.name) + '</li>';
      }).join('') + '</ul>' : '') +
      (disclaimer ? '<div class="disc">' + esc(disclaimer) + '</div>' : '') +
      '</section>';
  }

  /* ---------- data ---------- */

  function load() {
    if (data) return Promise.resolve(data);
    if (loading) {
      return new Promise(function (resolve, reject) {
        var n = 0;
        var iv = setInterval(function () {
          n++;
          if (data) { clearInterval(iv); resolve(data); }
          else if (n > 60) { clearInterval(iv); reject(new Error('timeout')); }
        }, 100);
      });
    }
    loading = true;
    return fetch(FILE, { credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (j) { data = j; loading = false; return j; }).catch(function (e) { loading = false; throw e; });
  }

  function localPledges() { return read(K.pledge, []); }

  // نفس مشروع Firebase بتاع التطبيق (إعدادات الويب مش سر)
  var DEFAULT_FB = { apiKey: 'AIzaSyAcS7El4sjPM8rfognUXzJs4Qxa45OPF5w', projectId: 'qaryti' };

  function fbCfg() {
    try {
      if (window.QARYTI_FIREBASE && window.QARYTI_FIREBASE.apiKey && window.QARYTI_FIREBASE.projectId) return window.QARYTI_FIREBASE;
      var raw = localStorage.getItem('qaryti.firebase');
      var j = raw ? JSON.parse(raw) : null;
      return (j && j.apiKey && j.projectId) ? j : DEFAULT_FB;
    } catch (e) { return DEFAULT_FB; }
  }

  function fromFS(doc) {
    var out = {};
    var f = (doc && doc.fields) || {};
    Object.keys(f).forEach(function (k) {
      var v = f[k];
      if (!v) return;
      if ('stringValue' in v) out[k] = v.stringValue;
      else if ('integerValue' in v) out[k] = Number(v.integerValue);
      else if ('doubleValue' in v) out[k] = Number(v.doubleValue);
      else if ('booleanValue' in v) out[k] = v.booleanValue;
    });
    if (doc && doc.name) out.id = String(doc.name).split('/').pop();
    return out;
  }

  // التعهدات: من Firestore لو الربط متظبط، وإلا من الجهاز (نسخة أولى)
  var remotePledges = null;

  function loadPledges() {
    var c = fbCfg();
    if (!c) { remotePledges = localPledges(); return Promise.resolve(remotePledges); }
    return fetch('https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(c.projectId) +
        '/databases/(default)/documents/pledges?pageSize=300')
      .then(function (r) { if (!r.ok) throw new Error('read ' + r.status); return r.json(); })
      .then(function (j) { remotePledges = (j.documents || []).map(fromFS); return remotePledges; })
      .catch(function () { remotePledges = localPledges(); return remotePledges; });
  }

  function pledgeList() { return remotePledges || localPledges(); }

  // الإجمالي بيجمع كل التعهدات (مؤكدة وغير مؤكدة)، والقيد العكسي بمبلغ سالب بيقلل الإجمالي
  function pledgeTotal(list) {
    return (list || pledgeList()).reduce(function (s, p) {
      return s + (Number(p.amount) || 0);
    }, 0);
  }

  function target() {
    var c = (data && data.campaign) || {};
    return (typeof c.target === 'number' && c.target > 0) ? c.target : null;
  }

  /* ---------- عداد التعهدات في الهيدر ---------- */

  function meterHTML() {
    var c = (data && data.campaign) || {};
    var list = pledgeList();
    var total = pledgeTotal(list);
    var tgt = target();
    var pct = tgt ? Math.min(100, Math.round(total / tgt * 100)) : 0;
    var left = tgt ? Math.max(0, tgt - total) : null;
    return '<div class="v-meter" id="vMeter" data-v-root>' +
      '<a class="v-meter__top" href="#/village/pledges" aria-label="تعهدات أهل البلد">' +
        '<span class="v-meter__ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 20.2s-7.4-4.6-7.4-9.8A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.4 2.8c0 5.2-7.4 9.8-7.4 9.8z"></path></svg></span>' +
        '<span class="v-meter__txt"><b>تعهدات أهل البلد</b><small>دوس تشوف التعهدات</small></span>' +
        '<span class="v-meter__sum">' + num(total) + ' <i>ج.م</i></span>' +
      '</a>' +
      '<div class="v-bar"><span style="width:' + pct + '%"></span></div>' +
      '<div class="v-meter__legend">' +
        '<span>الهدف: ' + (tgt ? money(tgt) : esc(c.target_note ? 'لسه ما اتحددش' : '—')) + '</span>' +
        '<span>فاضل: ' + (left === null ? '—' : money(left)) + '</span>' +
      '</div>' +
      '<p class="v-meter__note">العداد بيعد كل التعهدات اللي أهل البلد كتبوها، والفلوس بتتسلم في الواقع.</p>' +
    '</div>';
  }

  function mountMeter() {
    return; // العداد اللي فوق بقى في meter.js (فلوس وصلت فعلًا، مش تعهدات)
    if (!data) return;
    var bar = document.querySelector('.topbar');
    var app = document.querySelector('.app') || document.body;
    var old = document.getElementById('vMeter');
    var holder = document.createElement('div');
    holder.innerHTML = meterHTML();
    var fresh = holder.firstChild;
    if (old && old.parentNode) old.parentNode.replaceChild(fresh, old);
    else if (bar && bar.parentNode) bar.parentNode.insertBefore(fresh, bar.nextSibling);
    else app.insertBefore(fresh, app.firstChild);
  }

  function refreshMeter() {
    return loadPledges().then(function () { mountMeter(); });
  }

  /* ---------- كارت الرئيسية ---------- */

  function mountHomeCard() {
    var cards = document.querySelector('#main .cards');
    if (!cards || document.querySelector('#main a[href="#/village"]')) return;
    var a = document.createElement('a');
    a.className = 'card card--link';
    a.href = '#/village';
    a.setAttribute('data-v-home', '');
    a.innerHTML = '<span class="card-ico"><svg viewBox="0 0 24 24" aria-hidden="true">' +
        '<rect x="4" y="4" width="6.4" height="6.4" rx="1.7"></rect><rect x="13.6" y="4" width="6.4" height="6.4" rx="1.7"></rect><rect x="4" y="13.6" width="6.4" height="6.4" rx="1.7"></rect><rect x="13.6" y="13.6" width="6.4" height="6.4" rx="1.7"></rect></svg></span>' +
      '<span class="card-body"><h3>خدمات القرية</h3>' +
        '<p>بلاغات الصرف، دار المناسبات، التعهدات، تجهيز العرائس، وإحلال وتجديد.</p>' +
        '<span class="chip chip--warn" style="margin-top:8px">جديد</span></span>' +
      '<span class="card-go" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M14 6l-6 6 6 6"></path></svg></span>';
    cards.appendChild(a);
  }

  /* ---------- panes ---------- */

  function sewagePane() {
    var d = data.sewage || {};
    var list = read(K.sewage, []);
    var rows = list.slice().reverse().map(function (r) {
      var st = r.status === 'fixed' ? 'اتحل' : (r.status === 'seen' ? 'اتشاف' : 'مفتوح');
      var cls = r.status === 'fixed' ? 'chip chip--ok' : (r.status === 'seen' ? 'chip' : 'chip chip--warn');
      return '<div class="item">' +
        '<div class="item-top"><strong>' + esc(r.area || 'المنطقة مش مكتوبة') + '</strong>' +
          '<span class="' + cls + '">' + st + '</span></div>' +
        '<p class="small" style="margin:6px 0 8px">' + esc(r.problem) + '</p>' +
        '<div class="item-foot"><span class="tiny muted">' + esc(r.name) + ' · ' + ago(r.ts) + '</span>' +
          '<span class="v-acts">' +
            (r.status !== 'fixed' ? '<button class="btn btn--sm btn--outline" type="button" data-vfix="' + esc(r.id) + '">اتحل</button>' : '') +
            '<button class="btn btn--sm btn--ghost" type="button" data-vdel="sewage:' + esc(r.id) + '">حذف</button>' +
          '</span></div>' +
      '</div>';
    }).join('');

    return noteBox(esc(d.note || '')) +
      '<form class="card stack" data-form="v-sewage" novalidate style="margin-top:12px">' +
        '<h3 class="list-title" style="margin:0">بلّغ عن مشكلة صرف</h3>' +
        '<div class="field"><label for="v-sw-name">اسمك</label><input id="v-sw-name" name="name" type="text" autocomplete="name" maxlength="60"></div>' +
        '<div class="field"><label for="v-sw-phone">رقم الموبايل</label><input id="v-sw-phone" name="phone" type="tel" inputmode="tel" placeholder="01xxxxxxxxx" autocomplete="tel" maxlength="11"></div>' +
        '<div class="field"><label for="v-sw-area">المنطقة / الشارع</label><input id="v-sw-area" name="area" type="text" placeholder="مثال: شارع المدرسة، العزبة الشرقية" maxlength="60"></div>' +
        '<div class="field"><label for="v-sw-problem">المشكلة</label><textarea id="v-sw-problem" name="problem" rows="3" placeholder="مثال: ماسورة مكسورة في الشارع والمية بتغرق الأرض" maxlength="600"></textarea></div>' +
        '<button class="btn btn--primary btn--block" type="submit">سجّل البلاغ</button>' +
      '</form>' +
      '<h3 class="list-title">البلاغات (' + list.length + ')</h3>' +
      (list.length ? '<div class="stack">' + rows + '</div>' : emptyBox('مفيش بلاغات مسجلة', 'أول بلاغ بيسجل هنا ويظهر لكل اللي يفتح التطبيق على الجهاز ده.')) +
      sourcesBox(d.updated || data.updated, d.sources, 'البلاغ مش بديل عن الاتصال بالجهة المختصة في الحالات الطارئة.');
  }

  function hallPane() {
    var d = data.hall || {};
    var stages = d.stages || [];
    var sumCost = 0, sumPaid = 0, known = 0, unknown = 0;
    stages.forEach(function (s) {
      if (typeof s.cost === 'number') { sumCost += s.cost; known++; } else unknown++;
      if (typeof s.paid === 'number') sumPaid += s.paid;
    });
    var left = Math.max(0, sumCost - sumPaid);
    var pct = sumCost > 0 ? Math.min(100, Math.round(sumPaid / sumCost * 100)) : 0;

    var rows = stages.map(function (s) {
      var confirmed = s.status && s.status !== 'unconfirmed';
      var chip = confirmed ? '<span class="chip chip--ok">' + esc(s.status) + '</span>' : '<span class="chip chip--warn">لازم تأكيد</span>';
      var cost = typeof s.cost === 'number' ? money(s.cost) : '—';
      var paid = typeof s.paid === 'number' ? money(s.paid) : '—';
      return '<li class="v-stage">' +
        '<div class="v-stage__top"><strong>' + esc(s.title) + '</strong>' + chip + '</div>' +
        '<div class="v-stage__nums"><span>التكلفة: <bdi>' + cost + '</bdi></span><span>اتدفع: <bdi>' + paid + '</bdi></span></div>' +
        (s.note ? '<p class="tiny muted" style="margin:4px 0 0">' + esc(s.note) + '</p>' : '') +
      '</li>';
    }).join('');

    var photos = (d.photos || []);
    return '<div class="progress-card">' +
        '<h3>' + esc(d.title || 'دار المناسبات') + '</h3>' +
        '<p class="lead">' + esc(d.subtitle || '') + '</p>' +
        '<div class="bar"><span style="width:' + pct + '%"></span></div>' +
        '<div class="bar-legend"><span>اتدفع: <bdi>' + (sumCost ? money(sumPaid) : '—') + '</bdi></span><span>المتبقي: <bdi>' + (sumCost ? money(left) : '—') + '</bdi></span></div>' +
        '<div class="kpi">' +
          '<div><b>' + (sumCost ? money(sumCost) : '—') + '</b><span>إجمالي التكلفة</span></div>' +
          '<div><b>' + (sumCost ? money(sumPaid) : '—') + '</b><span>المدفوع</span></div>' +
          '<div><b>' + known + '/' + stages.length + '</b><span>مراحل متسعّرة</span></div>' +
        '</div>' +
        (unknown ? '<p class="v-cardnote">فيه ' + unknown + ' مرحلة لسه من غير تكلفة مؤكدة، عشان كده الأرقام فوق ناقصة.</p>' : '') +
      '</div>' +
      '<h3 class="list-title">المراحل</h3>' +
      (stages.length ? '<ul class="v-stages">' + rows + '</ul>' : emptyBox('مفيش مراحل مسجلة', 'المراحل بتتضاف من لجنة الدار.')) +
      '<h3 class="list-title">الصور</h3>' +
      (photos.length
        ? '<div class="v-photos">' + photos.map(function (p) {
            return '<figure><img src="' + esc(p.src) + '" alt="' + esc(p.caption || 'صورة من الدار') + '" loading="lazy">' +
              (p.caption ? '<figcaption class="tiny muted">' + esc(p.caption) + '</figcaption>' : '') + '</figure>';
          }).join('') + '</div>'
        : emptyBox('مفيش صور لسه', 'صور المراحل بتترفع من اللجنة وتظهر هنا.')) +
      noteBox(esc(d.note || '')) +
      sourcesBox(d.updated || data.updated, d.sources, 'أي رقم هنا لسه ما اتأكدش بيتعرض بعلامة «لازم تأكيد».');
  }

  function pledgesPane() {
    var c = data.campaign || {};
    var list = pledgeList().slice().reverse();
    var total = pledgeTotal(list);
    var tgt = target();
    var left = tgt ? Math.max(0, tgt - total) : null;
    var pct = tgt ? Math.min(100, Math.round(total / tgt * 100)) : 0;

    var rows = list.map(function (p) {
      var st = p.status || 'pending';
      var badge = st === 'received' ? 'اتسلم' : (st === 'confirmed' ? 'مؤكد' : 'متعهد');
      return '<div class="item">' +
        '<div class="item-top"><strong>' + esc(p.name) + '</strong><span class="chip chip--type">' + money(p.amount) + '</span></div>' +
        '<div class="tiny muted" style="margin-top:4px">' + badge + '</div>' +
        (p.note ? '<p class="small" style="margin:6px 0 0">' + esc(p.note) + '</p>' : '') +
        '<div class="item-foot"><span class="tiny muted">' + esc(p.area || '') + (p.area ? ' · ' : '') + ago(p.ts) + '</span>' +
          '<button class="btn btn--sm btn--ghost" type="button" data-vdel="pledge:' + esc(p.id) + '">حذف</button></div>' +
      '</div>';
    }).join('');

    return '<div class="progress-card">' +
        '<h3>' + esc(c.title || 'تعهدات أهل البلد') + '</h3>' +
        '<p class="lead">' + esc(c.note || '') + '</p>' +
        '<div class="bar"><span style="width:' + pct + '%"></span></div>' +
        '<div class="bar-legend"><span>متعهد بيه: <bdi>' + money(total) + '</bdi></span><span>الهدف: <bdi>' + (tgt ? money(tgt) : 'لسه ما اتحددش') + '</bdi></span></div>' +
        '<div class="kpi">' +
          '<div><b>' + money(total) + '</b><span>إجمالي التعهدات</span></div>' +
          '<div><b>' + (tgt ? money(tgt) : '—') + '</b><span>الهدف</span></div>' +
          '<div><b>' + (left === null ? '—' : money(left)) + '</b><span>فاضل</span></div>' +
        '</div>' +
        '<p class="v-cardnote">العداد بيعد تعهدات بس. مفيش أي دفع على الموقع، والفلوس بتتسلم في الواقع للجنة.</p>' +
      '</div>' +
      '<form class="card stack" data-form="v-pledge" novalidate style="margin-top:12px">' +
        '<h3 class="list-title" style="margin:0">سجّل تعهدك</h3>' +
        '<p class="small muted" style="margin:0">التعهد مش دفع. بتكتب إنك هتدفع المبلغ للجنة في الواقع.</p>' +
        '<div class="field"><label for="v-pl-name">اسمك</label><input id="v-pl-name" name="name" type="text" autocomplete="name" maxlength="60"></div>' +
        '<div class="field"><label for="v-pl-phone">رقم الموبايل</label><input id="v-pl-phone" name="phone" type="tel" inputmode="tel" placeholder="01xxxxxxxxx" autocomplete="tel" maxlength="11"></div>' +
        '<div class="field"><label for="v-pl-amount">المبلغ المتعهد بيه (ج.م)</label><input id="v-pl-amount" name="amount" type="number" inputmode="numeric" min="1" step="1" placeholder="مثال: 500" max="5000000"></div>' +
        '<div class="field"><label for="v-pl-area">المنطقة (اختياري)</label><input id="v-pl-area" name="area" type="text" maxlength="60"></div>' +
        '<div class="field"><label for="v-pl-note">ملاحظة (اختياري)</label><input id="v-pl-note" name="note" type="text" placeholder="مثال: هسلمها للجنة يوم الجمعة" maxlength="600"></div>' +
        '<label class="check"><input type="checkbox" name="agree" value="1"><span>أنا متعهد أدفع المبلغ ده للجنة في الواقع، وفاهم إن الموقع مبيحصّلش فلوس.</span></label>' +
        '<button class="btn btn--primary btn--block" type="submit">سجّل التعهد</button>' +
      '</form>' +
      '<h3 class="list-title">التعهدات المسجلة (' + list.length + ')</h3>' +
      (list.length ? '<div class="stack">' + rows + '</div>' : emptyBox('مفيش تعهدات لسه', 'أول تعهد بيسجل هنا، والعداد اللي فوق بيتحدث على طول.')) +
      sourcesBox(data.updated, [{ name: 'التعهدات بتتسجل من الأهالي على جهازهم، واللجنة بتتابع التحصيل في الواقع.' }],
        'الأرقام هنا تعهدات مش مدفوعات، ومفيش أي بوابة دفع في التطبيق.');
  }

  function bridesPane() {
    var d = data.brides || {};
    var list = read(K.brides, []).slice().reverse();
    var rows = list.map(function (b) {
      return '<div class="item">' +
        '<div class="item-top"><strong>' + esc(b.kind) + '</strong><span class="chip chip--ok">مساهمة عينية</span></div>' +
        '<p class="small" style="margin:6px 0 0">' + esc(b.details) + '</p>' +
        '<div class="item-foot"><span class="tiny muted">' + esc(b.name) + (b.area ? ' · ' + esc(b.area) : '') + ' · ' + ago(b.ts) + '</span>' +
          '<button class="btn btn--sm btn--ghost" type="button" data-vdel="brides:' + esc(b.id) + '">حذف</button></div>' +
      '</div>';
    }).join('');

    var opts = (d.kinds || ['جهاز', 'ملابس', 'أدوات مطبخ', 'مفروشات']).map(function (k) {
      return '<option value="' + esc(k) + '">' + esc(k) + '</option>';
    }).join('');

    return noteBox(esc(d.note || '')) +
      '<form class="card stack" data-form="v-bride" novalidate style="margin-top:12px">' +
        '<h3 class="list-title" style="margin:0">ساهم في تجهيز عروسة</h3>' +
        '<div class="field"><label for="v-br-name">اسمك</label><input id="v-br-name" name="name" type="text" autocomplete="name" maxlength="60"></div>' +
        '<div class="field"><label for="v-br-phone">رقم الموبايل</label><input id="v-br-phone" name="phone" type="tel" inputmode="tel" placeholder="01xxxxxxxxx" autocomplete="tel" maxlength="11"></div>' +
        '<div class="field"><label for="v-br-kind">نوع المساهمة</label><select id="v-br-kind" name="kind">' + opts + '</select></div>' +
        '<div class="field"><label for="v-br-details">التفاصيل</label><input id="v-br-details" name="details" type="text" placeholder="مثال: طقم حلل 5 قطع، جديد" maxlength="600"></div>' +
        '<div class="field"><label for="v-br-area">المنطقة (اختياري)</label><input id="v-br-area" name="area" type="text" maxlength="60"></div>' +
        '<button class="btn btn--primary btn--block" type="submit">سجّل المساهمة</button>' +
      '</form>' +
      '<h3 class="list-title">المساهمات (' + list.length + ')</h3>' +
      (list.length ? '<div class="stack">' + rows + '</div>' : emptyBox('مفيش مساهمات لسه', 'المساهمة عينية بس: جهاز، ملابس، أدوات. مفيش فلوس على الموقع.')) +
      sourcesBox(d.updated || data.updated, d.sources, 'التنسيق والتسليم بيحصل في الواقع عن طريق اللجنة.');
  }

  function renewalPane() {
    var d = data.renewal || {};
    var base = (d.items || []).slice();
    var extra = read(K.renew, []);
    var all = base.concat(extra);
    var st = d.statuses || {};

    var rows = all.map(function (r) {
      var key = r.status || 'unconfirmed';
      var label = st[key] || 'لازم تأكيد';
      var cls = key === 'done' ? 'chip chip--ok' : (key === 'running' || key === 'planned' ? 'chip chip--type' : 'chip chip--warn');
      return '<li class="v-stage">' +
        '<div class="v-stage__top"><strong>' + esc(r.title) + '</strong><span class="' + cls + '">' + esc(label) + '</span></div>' +
        (r.note ? '<p class="tiny muted" style="margin:4px 0 0">' + esc(r.note) + '</p>' : '') +
        (r.local ? '<p class="tiny muted" style="margin:4px 0 0">مضاف من الأهالي' + (r.by ? ' · ' + esc(r.by) : '') + '</p>' : '') +
      '</li>';
    }).join('');

    return noteBox(esc(d.note || '')) +
      '<ul class="v-stages" style="margin-top:12px">' + rows + '</ul>' +
      '<form class="card stack" data-form="v-renew" novalidate style="margin-top:12px">' +
        '<h3 class="list-title" style="margin:0">ضيف احتياج للقائمة</h3>' +
        '<div class="field"><label for="v-rn-title">الاحتياج</label><input id="v-rn-title" name="title" type="text" placeholder="مثال: عمود نور مكسور في الشارع الغربي" maxlength="200"></div>' +
        '<div class="field"><label for="v-rn-name">اسمك (اختياري)</label><input id="v-rn-name" name="name" type="text" maxlength="60"></div>' +
        '<div class="field"><label for="v-rn-note">تفاصيل (اختياري)</label><input id="v-rn-note" name="note" type="text" maxlength="600"></div>' +
        '<button class="btn btn--outline btn--block" type="submit">ضيف للقائمة</button>' +
        '<p class="tiny muted" style="margin:0">الاحتياج اللي بتضيفه بيظهر بعلامة «مضاف من الأهالي» و«لازم تأكيد» لغاية ما اللجنة تراجعه.</p>' +
      '</form>' +
      sourcesBox(d.updated || data.updated, d.sources, 'الحالة اللي مش مؤكدة بتظهر «لازم تأكيد»، ومحدش بيعلن حاجة خلصت قبل ما تتأكد.');
  }

  function pane(t) {
    if (t === 'hall') return hallPane();
    if (t === 'pledges') return pledgesPane();
    if (t === 'brides') return bridesPane();
    if (t === 'renewal') return renewalPane();
    return sewagePane();
  }

  /* ---------- render ---------- */

  function isVillage() {
    return /^#\/village(\/|$)/.test(location.hash || '');
  }

  function hashTab() {
    var raw = (location.hash || '').replace(/^#\/?/, '');
    var segs = raw.split('?')[0].split('/').filter(Boolean);
    return TAB_ROUTES[segs[1]] || null;
  }

  function setNav() {
    document.querySelectorAll('.tabbar a').forEach(function (a) {
      if (a.dataset.nav === 'village') a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }

  function render() {
    var main = document.getElementById('main');
    if (!main) return Promise.resolve();
    tab = hashTab() || tab;

    return load().then(function () {
      var head = '<section class="section-head"><p class="eyebrow">باب ٤</p><h2>خدمات القرية</h2>' +
        '<p>' + esc(data.intro || '') + '</p></section>';

      var tabbar = '<div class="tabs v-tabs" role="tablist" aria-label="خدمات القرية">' +
        ALL_TABS.map(function (pair) {
          var id = pair[0], label = pair[1];
          return '<button type="button" role="tab" data-vt="' + id + '" aria-selected="' + (tab === id) + '">' + esc(label) + '</button>';
        }).join('') + '</div>';

      main.innerHTML = '<div data-v-root>' + head + tabbar + '<div id="vPane">' + pane(tab) + '</div></div>';
      document.title = 'خدمات القرية — قريتي';
      setNav();
      mountMeter();
      if (lastKey !== tab) { lastKey = tab; window.scrollTo(0, 0); }
    }).catch(function () {
      main.innerHTML = '<div class="card center" style="margin-top:20px">' +
        '<h3 style="color:var(--green-900);margin:0 0 6px">مش قادرين نحمل بيانات خدمات القرية</h3>' +
        '<p class="small muted" style="margin:0 0 14px">النت ضعيف أو الملف مش موجود. جرّب تاني.</p>' +
        '<button class="btn btn--primary" type="button" data-vretry>حاول تاني</button></div>';
    });
  }

  // بعض الصفحات app.js بيرسمها بعد ما يرجع من fetch، فالمراقب ده بيمنع إنه يغطي على الباب.
  function guard() {
    var n = 0;
    var iv = setInterval(function () {
      n++;
      if (!isVillage()) { clearInterval(iv); return; }
      if (!document.querySelector('#main [data-v-root]')) render();
      if (n > 30) clearInterval(iv);
    }, 120);
  }

  /* ---------- events ---------- */

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-vt]');
    if (t) {
      tab = t.getAttribute('data-vt');
      if (isVillage()) {
        history.replaceState(null, '', '#/village/' + tab);
        render();
      }
      return;
    }

    var fix = e.target.closest('[data-vfix]');
    if (fix) {
      var id = fix.getAttribute('data-vfix');
      var list = read(K.sewage, []);
      list = list.map(function (r) { return r.id === id ? Object.assign({}, r, { status: 'fixed' }) : r; });
      write(K.sewage, list);
      toast('اتعلم إنه اتحل');
      render();
      return;
    }

    var del = e.target.closest('[data-vdel]');
    if (del) {
      var parts = del.getAttribute('data-vdel').split(':');
      var kind = parts[0], did = parts.slice(1).join(':');
      var key = kind === 'pledge' ? K.pledge : kind === 'brides' ? K.brides : kind === 'sewage' ? K.sewage : K.renew;
      write(key, read(key, []).filter(function (x) { return x.id !== did; }));
      toast('اتحذف');
      render();
      return;
    }

    var retry = e.target.closest('[data-vretry]');
    if (retry) { data = null; render(); }
  });

  document.addEventListener('submit', function (e) {
    var form = e.target.closest('form[data-form]');
    if (!form) return;
    var kind = form.getAttribute('data-form');
    if (kind.indexOf('v-') !== 0) return;
    e.preventDefault();
    clearErrors(form);

    var name = val(form, 'name');
    var phone = val(form, 'phone');
    var area = val(form, 'area');

    if (kind === 'v-sewage') {
      var problem = val(form, 'problem');
      if (name.length < 2) return fail(form, 'name', 'اكتب اسمك.');
      if (!phoneOk(phone)) return fail(form, 'phone', 'اكتب رقم موبايل صحيح (11 رقم).');
      if (problem.length < 8) return fail(form, 'problem', 'اكتب المشكلة بتفصيل أكتر شوية.');
      var s = read(K.sewage, []);
      s.push({ id: uid(), name: name, phone: phone, area: area, problem: problem, status: 'open', ts: Date.now() });
      if (!write(K.sewage, s)) return toast('المتصفح مش قادر يحفظ، جرّب تاني', true);
      toast('البلاغ اتسجل');
      form.reset();
      return render();
    }

    if (kind === 'v-pledge') {
      var amount = Number(val(form, 'amount'));
      var agree = form.querySelector('[name="agree"]');
      if (name.length < 2) return fail(form, 'name', 'اكتب اسمك.');
      if (!phoneOk(phone)) return fail(form, 'phone', 'اكتب رقم موبايل صحيح (11 رقم).');
      if (!amount || amount < 1) return fail(form, 'amount', 'اكتب المبلغ اللي متعهد بيه.');
      if (amount > 5000000) return fail(form, 'amount', 'المبلغ كبير أوي، راجع الرقم.');
      if (!agree || !agree.checked) return fail(form, 'agree', 'لازم توافق إنك هتدفع المبلغ للجنة في الواقع.');
      var pl = localPledges();
      pl.push({ id: uid(), name: name, phone: phone, amount: amount, area: area, note: val(form, 'note'), ts: Date.now() });
      if (!write(K.pledge, pl)) return toast('المتصفح مش قادر يحفظ، جرّب تاني', true);
      remotePledges = null;
      refreshMeter();
      toast('التعهد اتسجل، والعداد هيتحدث بعد تأكيد اللجنة');
      form.reset();
      return render();
    }

    if (kind === 'v-bride') {
      var details = val(form, 'details');
      if (name.length < 2) return fail(form, 'name', 'اكتب اسمك.');
      if (!phoneOk(phone)) return fail(form, 'phone', 'اكتب رقم موبايل صحيح (11 رقم).');
      if (details.length < 3) return fail(form, 'details', 'اكتب تفاصيل المساهمة.');
      var b = read(K.brides, []);
      b.push({ id: uid(), name: name, phone: phone, kind: val(form, 'kind'), details: details, area: area, ts: Date.now() });
      if (!write(K.brides, b)) return toast('المتصفح مش قادر يحفظ، جرّب تاني', true);
      toast('المساهمة اتسجلت');
      form.reset();
      return render();
    }

    if (kind === 'v-renew') {
      var title = val(form, 'title');
      if (title.length < 4) return fail(form, 'title', 'اكتب الاحتياج في كلمتين على الأقل.');
      var r = read(K.renew, []);
      r.push({ id: uid(), title: title, note: val(form, 'note'), by: name, status: 'unconfirmed', local: true, ts: Date.now() });
      if (!write(K.renew, r)) return toast('المتصفح مش قادر يحفظ، جرّب تاني', true);
      toast('الاحتياج اتضاف');
      form.reset();
      return render();
    }
  });

  window.addEventListener('hashchange', function () {
    if (isVillage()) { render(); guard(); }
    else {
      var meter = document.getElementById('vMeter');
      if (meter && data) mountMeter();
      setTimeout(mountHomeCard, 60);
    }
  });

  function boot() {
    Promise.all([load()].concat(Object.keys(FS_COL).map(function (k) { return fsPull(k); }))).then(function () {
      return refreshMeter();
    }).then(function () {
      if (isVillage()) { render(); guard(); }
      else { mountHomeCard(); }
    }).catch(function () { /* العداد هيظهر لما البيانات تتحمل */ });
    // كارت الرئيسية بيتحط بعد ما app.js يرسم الرئيسية
    setTimeout(mountHomeCard, 400);
    setTimeout(mountHomeCard, 1200);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.Village = { render: render, meter: mountMeter, load: load };
})();
