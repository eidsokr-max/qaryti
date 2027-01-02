/* =========================================================
   قريتي — لوحة الإدارة (صفحة مستقلة، مش متحمّلة على الزوار)

   الدخول: Firebase Auth (إيميل وباسورد) عن طريق REST مباشر،
   من غير SDK تقيل على نت ضعيف.
   الربط: window.QARYTI_FIREBASE = { apiKey, projectId, ownerEmail }
   (أو localStorage['qaryti.firebase']). لو مش موجود، الصفحة
   بتشتغل «وضع تجربة» على بيانات محلية على الجهاز.

   أدوار: owner (كل حاجة) و treasurer (يضيف تعهدات ومصروفات
   ويشوف، ومش بيحذف ولا يوافق على صرف). باقي الحسابات read-only.

   قواعد الفلوس:
   - مفيش حذف لقيود المال. التصحيح بقيد عكسي (reversal) بسبب.
   - كل قيد فيه createdBy و createdAt.
   - المصروف لازم صورة إيصال، ولازم موافقة شخص تاني قبل «مدفوع».
   - كل تعديل بيتسجل في مجموعة audit: مين، إيه، امتى.
   ========================================================= */
(function () {
  'use strict';

  var CFG_KEY = 'qaryti.firebase';
  var TOKEN_KEY = 'qaryti.admin.token';
  var DEMO_KEY = 'qaryti.admin.demo.v1';
  var ROLE_KEY = 'qaryti.admin.role';

  /* أسماء مجموعات Firestore — لو عامل الفايربيس سمّاها غير كده، غيّرها هنا وبس */
  var C = {
    requests: 'requests',
    reports: 'issues',
    prices: 'prices',
    pledges: 'pledges',
    inkind: 'inkind',
    expenses: 'expenses',
    hall: 'hallStages',
    renewal: 'needs',
    donors: 'donors',
    scrap: 'scrap',
    ledger: 'ledger',
    audit: 'audit',
    roles: 'roles',
    PRIVATE: 'private'
  };


  var SECTIONS = [
    {
      id: 'requests', title: 'الطلبات', coll: C.requests,
      fields: [
        { k: 'kind', l: 'النوع', type: 'select', opts: ['محتاج عمال', 'عندي كومباين فاضي'] },
        { k: 'name', l: 'الاسم' },
        { k: 'phone', l: 'الموبايل', type: 'tel' },
        { k: 'area', l: 'المنطقة' },
        { k: 'details', l: 'التفاصيل', type: 'textarea' }
      ],
      statuses: [['new', 'جديد'], ['approved', 'مقبول'], ['rejected', 'مرفوض']]
    },
    {
      id: 'reports', title: 'البلاغات', coll: C.reports,
      fields: [
        { k: 'area', l: 'المنطقة' },
        { k: 'problem', l: 'المشكلة', type: 'textarea' },
        { k: 'name', l: 'الاسم' },
        { k: 'phone', l: 'الموبايل', type: 'tel' }
      ],
      statuses: [['open', 'مفتوح'], ['seen', 'اتشاف'], ['fixed', 'اتحل'], ['rejected', 'مرفوض']]
    },
    {
      id: 'prices', title: 'الأسعار', coll: C.prices,
      fields: [
        { k: 'label', l: 'البند' },
        { k: 'unit', l: 'الوحدة', placeholder: 'مثال: أردب 150 كيلو' },
        { k: 'price', l: 'السعر (ج.م)', type: 'number' },
        { k: 'priceDate', l: 'تاريخ السعر', type: 'date' },
        { k: 'sourceName', l: 'المصدر' }
      ],
      statuses: null,
      money: 'price',
      note: 'السعر من غير تاريخ ومصدر مش بيتعرض في التطبيق.'
    },
    {
      id: 'pledges', title: 'التعهدات', coll: C.pledges,
      fields: [
        { k: 'name', l: 'الاسم' },
        { k: 'phone', l: 'الموبايل', type: 'tel' },
        { k: 'amount', l: 'المبلغ (ج.م)', type: 'number' },
        { k: 'area', l: 'المنطقة' },
        { k: 'note', l: 'ملاحظة' },
        { k: 'receipt', l: 'رقم الإيصال' }
      ],
      money: 'amount', treasurerAdd: true, pledge: true
    },
    {
      id: 'inkind', title: 'تجهيز العرائس', coll: C.inkind,
      fields: [
        { k: 'name', l: 'الاسم' },
        { k: 'phone', l: 'الموبايل', type: 'tel' },
        { k: 'kind', l: 'النوع' },
        { k: 'details', l: 'التفاصيل', type: 'textarea' },
        { k: 'area', l: 'المنطقة' }
      ],
      statuses: [['pending', 'مستني تأكيد'], ['confirmed', 'مؤكد'], ['delivered', 'اتسلم']]
    },
    {
      id: 'donors', title: 'متبرعي الدم', coll: C.donors,
      fields: [
        { k: 'name', l: 'الاسم' },
        { k: 'blood', l: 'الفصيلة' },
        { k: 'area', l: 'المنطقة' },
        { k: 'phone', l: 'الموبايل', type: 'tel' }
      ],
      statuses: [['pending', 'مستني تأكيد'], ['active', 'متاح'], ['inactive', 'مش متاح']]
    },
    {
      id: 'expenses', title: 'المصروفات', coll: C.expenses,
      fields: [
        { k: 'type', l: 'النوع', type: 'select', opts: ['مصروف', 'سحب'] },
        { k: 'amount', l: 'المبلغ (ج.م)', type: 'number' },
        { k: 'to', l: 'لمين' },
        { k: 'why', l: 'على إيه / ليه' },
        { k: 'date', l: 'التاريخ', type: 'date' }
      ],
      money: 'amount', treasurerAdd: true, expense: true, needsReceipt: true,
      note: 'المصروف لازم صورة إيصال، ولازم موافقة المالك قبل ما حالته تبقى «مدفوع». مفيش حذف، التصحيح بقيد عكسي.'
    },
    {
      id: 'hall', title: 'دار المناسبات', coll: C.hall,
      fields: [
        { k: 'title', l: 'المرحلة' },
        { k: 'cost', l: 'التكلفة (ج.م)', type: 'number' },
        { k: 'paid', l: 'المدفوع (ج.م)', type: 'number' },
        { k: 'note', l: 'ملاحظة' }
      ],
      statuses: [['unconfirmed', 'لازم تأكيد'], ['planned', 'في الخطة'], ['running', 'شغال'], ['done', 'خلص']]
    },
    {
      id: 'renewal', title: 'إحلال وتجديد', coll: C.renewal,
      fields: [
        { k: 'title', l: 'الاحتياج' },
        { k: 'note', l: 'تفاصيل' }
      ],
      statuses: [['unconfirmed', 'لازم تأكيد'], ['planned', 'في الخطة'], ['running', 'شغال'], ['done', 'خلص']]
    },
    {
      id: 'ledger', title: 'المساهمات', coll: C.ledger,
      fields: [
        { k: 'amount', l: 'المبلغ (ج.م)', type: 'number' },
        { k: 'sender', l: 'الاسم أو البيان (هيظهر لكل الناس)' }
      ],
      money: 'amount',
      note: 'تحويلات فودافون كاش بتتسجل لوحدها. ضيف هنا الكاش اللي باليد بس. كل اللي في القسم ده ظاهر للناس.'
    },
    { id: 'log', title: 'السجل', coll: C.audit, log: true }
  ];

  var EXPENSE_FLOW = [['pending', 'مستني موافقة'], ['approved', 'موافق عليه'], ['paid', 'مدفوع'], ['rejected', 'مرفوض']];
  var PLEDGE_FLOW = [['pending', 'متعهد'], ['confirmed', 'مؤكد'], ['received', 'اتسلم']];

  var state = {
    mode: null, cfg: null, token: null, email: '', role: 'viewer',
    sec: 'today', docs: {}, editing: null, adding: false, receipt: null, receiptName: ''
  };

  /* ---------- helpers ---------- */

  function el(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function num(n) { var v = Number(n); return isFinite(v) ? v.toLocaleString('en-US') : '0'; }
  function money(n) { return num(n) + ' ج.م'; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  function fmtDT(v) {
    var d = v ? new Date(v) : null;
    if (!d || isNaN(d)) return '—';
    try {
      return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
    } catch (e) { return d.toISOString().slice(0, 16).replace('T', ' '); }
  }
  function fmtDay(v) {
    if (!v) return '—';
    var m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
    var d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(v);
    if (isNaN(d)) return String(v);
    try {
      return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
    } catch (e) { return d.toISOString().slice(0, 10); }
  }

  function toast(msg, warn) {
    var t = el('admToast');
    if (!t) return;
    t.textContent = msg;
    t.className = 'toast' + (warn ? ' toast--warn' : '');
    requestAnimationFrame(function () { t.classList.add('show'); });
    clearTimeout(t._t);
    t._t = setTimeout(function () { t.classList.remove('show'); }, 3200);
  }

  function sec(id) {
    for (var i = 0; i < SECTIONS.length; i++) if (SECTIONS[i].id === id) return SECTIONS[i];
    return SECTIONS[0];
  }

  var ROLE_LABEL = { owner: 'مالك', treasurer: 'أمين صندوق', viewer: 'مشاهدة فقط' };

  /* ---------- الصلاحيات ---------- */

  function can(what, s, doc) {
    var r = state.role;
    if (what === 'view') return true;
    if (r === 'viewer') return false;
    if (what === 'add') return r === 'owner' || (s && s.treasurerAdd);
    if (what === 'edit') {
      if (r === 'owner') return true;
      return !!(s && s.treasurerAdd && doc && doc.createdBy === state.email && doc.status === 'pending');
    }
    if (what === 'delete') return r === 'owner' && !(s && s.money);
    if (what === 'status') return r === 'owner' || (s && s.treasurerAdd);
    if (what === 'approve') return r === 'owner';
    if (what === 'pay') return r === 'owner';
    if (what === 'reverse') return r === 'owner';
    return r === 'owner';
  }

  /* ---------- التخزين: Firebase REST أو وضع تجربة ---------- */

  function readCfg() {
    try {
      if (window.QARYTI_FIREBASE && window.QARYTI_FIREBASE.apiKey) return window.QARYTI_FIREBASE;
      var raw = localStorage.getItem(CFG_KEY);
      var j = raw ? JSON.parse(raw) : null;
      return (j && j.apiKey && j.projectId) ? j : null;
    } catch (e) { return null; }
  }

  function fbBase() {
    return 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(state.cfg.projectId) +
      '/databases/(default)/documents';
  }

  function toFS(obj) {
    var f = {};
    Object.keys(obj || {}).forEach(function (k) {
      var v = obj[k];
      if (v === null || v === undefined || v === '') return;
      if (typeof v === 'number') f[k] = Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
      else if (typeof v === 'boolean') f[k] = { booleanValue: v };
      else f[k] = { stringValue: String(v) };
    });
    return f;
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
      else if ('timestampValue' in v) out[k] = v.timestampValue;
    });
    if (doc && doc.name) out.id = String(doc.name).split('/').pop();
    return out;
  }

  function demoDB() {
    try { return JSON.parse(localStorage.getItem(DEMO_KEY) || '{}'); } catch (e) { return {}; }
  }
  function demoSave(db) {
    try { localStorage.setItem(DEMO_KEY, JSON.stringify(db)); } catch (e) {}
  }

  var RECEIPT_STUB = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="320"><rect width="240" height="320" fill="#F7F1E3"/><rect x="18" y="18" width="204" height="284" fill="#fff" stroke="#0A3B2A" stroke-width="2"/><text x="120" y="80" text-anchor="middle" font-family="sans-serif" font-size="16" fill="#0A3B2A">إيصال</text><text x="120" y="110" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#5E6F66">صورة تجريبية</text></svg>');

  function seedDemo() {
    var db = demoDB();
    if (db.__seeded) return;
    db.__seeded = true;
    var now = Date.now();
    db[C.requests] = {
      r1: { kind: 'محتاج عمال', name: 'محمود عبد الله', phone: '01000000000', area: 'العزبة الشرقية', details: 'محتاج 6 عمال لمدة يومين في حصاد القمح', status: 'new', ts: now - 86400000, createdBy: 'treasurer@qaryti', createdAt: new Date(now - 86400000).toISOString() },
      r2: { kind: 'عندي كومباين فاضي', name: 'سيد إبراهيم', phone: '01100000000', area: 'الاتحاد', details: 'كومباين متاح من بكرة، مساحة 20 فدان', status: 'approved', ts: now - 43200000, createdBy: 'treasurer@qaryti', createdAt: new Date(now - 43200000).toISOString() }
    };
    db[C.reports] = {
      s1: { area: 'شارع المدرسة', problem: 'ماسورة مكسورة والمية بتغرق الشارع', name: 'أحمد سالم', phone: '01200000000', status: 'open', ts: now - 7200000, createdBy: 'treasurer@qaryti', createdAt: new Date(now - 7200000).toISOString() }
    };
    db[C.prices] = {
      p1: { label: 'قمح', unit: 'أردب 150 كيلو', price: 2850, priceDate: '2026-12-24', sourceName: 'وزارة التموين', createdBy: 'owner@qaryti', createdAt: new Date(now - 172800000).toISOString() },
      p2: { label: 'سماد مدعم', unit: 'طن', price: 4500, priceDate: '2026-12-24', sourceName: 'وزارة الزراعة', createdBy: 'owner@qaryti', createdAt: new Date(now - 172800000).toISOString() }
    };
    db[C.pledges] = {
      g1: { name: 'عيد محمد', phone: '01018779714', amount: 1000, area: 'الاتحاد', note: 'أسلمها للجنة يوم الجمعة', status: 'pending', ts: now - 3600000, createdBy: 'treasurer@qaryti', createdAt: new Date(now - 3600000).toISOString() },
      g2: { name: 'مصطفى حسن', phone: '01122334455', amount: 500, area: 'الاتحاد', note: '', status: 'confirmed', ts: now - 7200000, createdBy: 'treasurer@qaryti', createdAt: new Date(now - 7200000).toISOString(), confirmedBy: 'owner@qaryti', confirmedAt: new Date(now - 7000000).toISOString() }
    };
    db[C.expenses] = {
      e1: {
        type: 'مصروف', amount: 750, to: 'ورشة النور', why: 'لوحة إعلانات الباب', date: '2026-12-27',
        status: 'pending', receipt: RECEIPT_STUB, receiptName: 'receipt.jpg',
        createdBy: 'treasurer@qaryti', createdAt: new Date(now - 5400000).toISOString()
      },
      e2: {
        type: 'سحب', amount: 300, to: 'محمد الصاوي', why: 'مصاريف تنقلات اللجنة', date: '2026-12-26',
        status: 'paid', receipt: RECEIPT_STUB, receiptName: 'receipt2.jpg',
        createdBy: 'treasurer@qaryti', createdAt: new Date(now - 90000000).toISOString(),
        approvedBy: 'owner@qaryti', approvedAt: new Date(now - 80000000).toISOString(),
        paidBy: 'owner@qaryti', paidAt: new Date(now - 79000000).toISOString()
      }
    };
    db[C.hall] = {
      h1: { title: 'الأساسات والخرسانة', cost: null, paid: null, note: '', status: 'unconfirmed' },
      h2: { title: 'الحوائط والمباني', cost: null, paid: null, note: '', status: 'unconfirmed' },
      h3: { title: 'السقف والنجارة', cost: null, paid: null, note: '', status: 'unconfirmed' }
    };
    db[C.renewal] = {
      n1: { title: 'مواسير الصرف الرئيسية', note: '', status: 'unconfirmed' },
      n2: { title: 'رصف الشوارع الداخلية', note: '', status: 'unconfirmed' }
    };
    db[C.inkind] = {
      k1: { name: 'أم خالد', phone: '01033334444', kind: 'أدوات مطبخ', details: 'طقم حلل 5 قطع جديد', area: 'الاتحاد', status: 'pending', ts: now - 5000000, createdBy: 'treasurer@qaryti', createdAt: new Date(now - 5000000).toISOString() }
    };
    db[C.donors] = {
      d1: { name: 'كريم فتحي', blood: 'O+', area: 'الاتحاد', phone: '01055556666', status: 'active', ts: now - 6000000, createdBy: 'treasurer@qaryti', createdAt: new Date(now - 6000000).toISOString() }
    };
    db[C.scrap] = {
      c1: { name: 'سعاد عبد الرحمن', area: 'العزبة الشرقية', phone: '01077778888', kind: 'كانز وصفيح', weight: 40, status: 'new', ts: now - 6500000, createdBy: 'treasurer@qaryti', createdAt: new Date(now - 6500000).toISOString() }
    };
    db[C.audit] = {};
    demoSave(db);
  }

  /* ---------- الخصوصية: الأرقام ----------
     المستند العام فيه رقم مقنّع. الرقم الكامل في مجموعة private
     (قراءتها للمالك بس) واللوحة بترجع تجيبه وتعرضه للجنة. */
  var MASKED = {};
  MASKED[C.reports] = 1;
  MASKED[C.pledges] = 1;
  MASKED[C.inkind] = 1;
  MASKED[C.renewal] = 1;

  function maskPhone(p) {
    var raw = String(p == null ? '' : p);
    var dg = raw.replace(/[^\d]/g, '');
    if (dg.length < 7) return raw;
    var head = dg.slice(0, 3);
    var tail = dg.slice(-2);
    var n = dg.length - 6;
    if (n < 3) n = 3;
    var mid = '';
    for (var i = 0; i < n; i++) mid += '\u2022';
    return head + mid + tail;
  }

  var PRIVATE_CACHE = null;

  function privateMap() {
    if (state.mode === 'demo') return Promise.resolve({});
    if (PRIVATE_CACHE) return Promise.resolve(PRIVATE_CACHE);
    return fetch(fbBase() + '/' + encodeURIComponent(C.PRIVATE) + '?pageSize=300', {
      headers: { Authorization: 'Bearer ' + state.token }
    }).then(function (r) {
      if (!r.ok) throw new Error('private ' + r.status);
      return r.json();
    }).then(function (j) {
      var m = {};
      (j.documents || []).map(fromFS).forEach(function (x) {
        if (x && x.col && x.recId) m[x.col + '_' + x.recId] = x;
      });
      PRIVATE_CACHE = m;
      return m;
    }).catch(function () { return {}; });
  }

  var DB = {
    list: function (coll) {
      if (state.mode === 'demo') {
        var db = demoDB();
        var bucket = db[coll] || {};
        return Promise.resolve(Object.keys(bucket).map(function (id) {
          var d = bucket[id];
          d.id = id;
          return d;
        }));
      }
      // بنقرا كل الصفحات عشان الإجماليات متقفش عند 300 سجل
      var page = function (tok, acc) {
        return fetch(fbBase() + '/' + encodeURIComponent(coll) + '?pageSize=300' + (tok ? '&pageToken=' + encodeURIComponent(tok) : ''), {
          headers: { Authorization: 'Bearer ' + state.token }
        }).then(function (r) {
          if (!r.ok) throw new Error('read ' + r.status);
          return r.json();
        }).then(function (j) {
          acc = acc.concat((j.documents || []).map(fromFS));
          return j.nextPageToken ? page(j.nextPageToken, acc) : acc;
        });
      };
      return page('', [])
        .then(function (rows) {
          if (!MASKED[coll]) return rows;
          return privateMap().then(function (m) {
            rows.forEach(function (r) {
              var p = m[coll + '_' + r.id];
              if (p && p.phone) { r.phone = p.phone; r.phoneFromPrivate = true; }
            });
            return rows;
          });
        });
    },

    get: function (coll, id) {
      if (state.mode === 'demo') {
        var db = demoDB();
        var d = (db[coll] || {})[id];
        if (!d) return Promise.resolve(null);
        d.id = id;
        return Promise.resolve(d);
      }
      return fetch(fbBase() + '/' + encodeURIComponent(coll) + '/' + encodeURIComponent(id), {
        headers: { Authorization: 'Bearer ' + state.token }
      }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { return j ? fromFS(j) : null; })
        .then(function (doc) {
          if (!doc || !MASKED[coll]) return doc;
          return privateMap().then(function (m) {
            var p = m[coll + '_' + doc.id];
            if (p && p.phone) { doc.phone = p.phone; doc.phoneFromPrivate = true; }
            return doc;
          });
        });
    },

    save: function (coll, id, doc) {
      var clean = {};
      Object.keys(doc).forEach(function (k) { if (k !== 'id') clean[k] = doc[k]; });
      // ledger عام: منحفظش فيه إيميلات ولا أي حقل داخلي
      if (coll === C.ledger) {
        clean = {
          amount: Number(clean.amount) || 0,
          sender: clean.sender || '',
          ts: Number(clean.ts) || Date.now(),
          src: clean.src || (clean.reversalOf ? 'reversal' : 'cash')
        };
      }
      var fullPhone = null;
      if (MASKED[coll] && clean.phone) {
        var rawP = String(clean.phone);
        if (rawP.indexOf('\u2022') >= 0) {
          clean.phone = rawP;            // رقم مقنّع زي ما هو: منكتبش عليه في private
        } else {
          fullPhone = rawP.replace(/[^\d]/g, '') || rawP;
          clean.phone = maskPhone(rawP);
        }
      }
      // المصروف المدفوع (أو قيده العكسي) بيتنشر للناس من غير أسماء ولا إيميلات
      var publish = function (rid) {
        if (coll !== C.expenses || clean.status !== 'paid') return Promise.resolve(rid);
        return DB.save('spending', rid, {
          amount: Number(clean.amount) || 0,
          why: clean.why || '',
          receipt: clean.receipt || '',
          ts: Number(clean.ts) || Date.now()
        }).then(function () { return rid; });
      };
      if (state.mode === 'demo') {
        var db = demoDB();
        db[coll] = db[coll] || {};
        db[coll][id] = clean;
        demoSave(db);
        return publish(id);
      }
      return fetch(fbBase() + '/' + encodeURIComponent(coll) + '/' + encodeURIComponent(id), {
        method: 'PATCH',
        headers: { Authorization: 'Bearer ' + state.token, 'content-type': 'application/json' },
        body: JSON.stringify({ fields: toFS(clean) })
      }).then(function (r) {
        if (!r.ok) throw new Error('write ' + r.status);
        return publish(id);
      }).then(function (rid) {
        if (!fullPhone) return rid;
        PRIVATE_CACHE = null;
        return DB.save(C.PRIVATE, coll + '_' + rid, {
          col: coll, recId: rid, name: clean.name || clean.by || '', phone: fullPhone, ts: Date.now()
        }).catch(function () {}).then(function () { return rid; });
      });
    },

    remove: function (coll, id) {
      if (state.mode === 'demo') {
        var db = demoDB();
        if (db[coll]) delete db[coll][id];
        demoSave(db);
        return Promise.resolve();
      }
      return fetch(fbBase() + '/' + encodeURIComponent(coll) + '/' + encodeURIComponent(id), {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ' + state.token }
      }).then(function (r) {
        if (!r.ok && r.status !== 404) throw new Error('delete ' + r.status);
      });
    }
  };

  function log(action, s, label, reason) {
    var entry = {
      who: state.email || 'وضع تجربة',
      role: ROLE_LABEL[state.role] || state.role,
      action: action,
      section: s ? s.title : '',
      label: label || '',
      reason: reason || '',
      at: new Date().toISOString()
    };
    return DB.save(C.audit, uid(), entry).catch(function () {});
  }

  /* ---------- الدخول والأدوار ---------- */

  function loadToken() {
    try {
      var t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null');
      if (t && t.idToken && t.exp > Date.now() + 60000) return t;
    } catch (e) {}
    return null;
  }

  function signIn(email, password) {
    return fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + encodeURIComponent(state.cfg.apiKey), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: email, password: password, returnSecureToken: true })
    }).then(function (r) {
      return r.json().then(function (j) { return { ok: r.ok, j: j }; });
    }).then(function (res) {
      if (!res.ok) {
        var code = (res.j && res.j.error && res.j.error.message) || '';
        if (code.indexOf('INVALID_LOGIN') >= 0 || code.indexOf('INVALID_PASSWORD') >= 0 || code.indexOf('EMAIL_NOT_FOUND') >= 0) throw new Error('الإيميل أو الباسورد غلط.');
        if (code.indexOf('TOO_MANY') >= 0) throw new Error('محاولات كتير، استنى شوية وجرب تاني.');
        if (code.indexOf('API_KEY') >= 0) throw new Error('مفتاح المشروع غلط أو مش مفعّل.');
        throw new Error('مش قادرين ندخلك دلوقتي.');
      }
      var t = { idToken: res.j.idToken, email: res.j.email, exp: Date.now() + (Number(res.j.expiresIn) || 3600) * 1000 };
      sessionStorage.setItem(TOKEN_KEY, JSON.stringify(t));
      return t;
    });
  }

  function resolveRole(email) {
    var owner = state.cfg && state.cfg.ownerEmail;
    var lower = String(email || '').toLowerCase();
    return DB.get(C.roles, lower).then(function (doc) {
      if (doc && doc.role) return doc.role;
      if (owner && String(owner).toLowerCase() === lower) return 'owner';
      return 'viewer';
    }).catch(function () {
      return (owner && String(owner).toLowerCase() === lower) ? 'owner' : 'viewer';
    });
  }

  /* ---------- رسم الواجهة ---------- */

  function showLogin() {
    el('panel').hidden = true;
    el('login').hidden = false;
    el('demoBox').hidden = state.mode !== 'demo';
  }

  function showPanel() {
    el('login').hidden = true;
    el('panel').hidden = false;
    el('admWho').textContent = (state.email || 'وضع تجربة') + ' · ' + (ROLE_LABEL[state.role] || state.role);
    el('modeChip').textContent = state.mode === 'demo' ? 'وضع تجربة (على الجهاز)' : 'Firebase';
    el('modeChip').className = 'chip ' + (state.mode === 'demo' ? 'chip--warn' : 'chip--ok');
    renderTabs();
    openSection(state.sec);
    loadAll();
  }

  function tabsList() {
    return [{ id: 'today', title: 'النهاردة' }, { id: 'income', title: 'دخل المحل' }].concat(SECTIONS);
  }

  function renderTabs() {
    el('admTabs').innerHTML = tabsList().map(function (s) {
      var n = (s.id === 'today' || s.id === 'income') ? '' : (s.log ? '' : '<span class="count">' + ((state.docs[s.coll] || []).length) + '</span>');
      return '<button type="button" role="tab" data-sec="' + s.id + '" aria-selected="' + (state.sec === s.id) + '">' +
        esc(s.title) + n + '</button>';
    }).join('');
  }

  function loadAll() {
    return Promise.all(SECTIONS.map(function (s) {
      return DB.list(s.coll).then(function (docs) { state.docs[s.coll] = docs; }).catch(function () {});
    })).then(function () {
      renderTabs();
      if (state.sec === 'today') renderToday();
    });
  }

  function openSection(id) {
    state.sec = id;
    state.adding = false;
    state.editing = null;
    state.receipt = null;
    renderTabs();
    if (id === 'today') { renderToday(); return Promise.resolve(); }
    if (id === 'income') { renderIncome(); return Promise.resolve(); }
    var s = sec(id);
    el('admMain').innerHTML = '<div class="adm-empty">بنحمل البيانات…</div>';
    return DB.list(s.coll).then(function (docs) {
      state.docs[s.coll] = docs;
      renderTabs();
      renderSection();
    }).catch(function (e) {
      el('admMain').innerHTML = '<div class="adm-empty">مش قادرين نقرا البيانات (' + esc(e.message) + ').<br>راجع صلاحيات الحساب أو الربط.</div>';
    });
  }

  function statusLabel(list, k) {
    for (var i = 0; i < (list || []).length; i++) if (list[i][0] === k) return list[i][1];
    return k || '—';
  }
  function statusChip(list, k) {
    var ok = ['approved', 'fixed', 'done', 'received', 'confirmed', 'paid'];
    var warn = ['rejected', 'cancelled', 'unconfirmed', 'new', 'open', 'pending'];
    var cls = ok.indexOf(k) >= 0 ? 'chip chip--ok' : (warn.indexOf(k) >= 0 ? 'chip chip--warn' : 'chip');
    return '<span class="' + cls + '">' + esc(statusLabel(list, k)) + '</span>';
  }

  function flowOf(s) {
    if (s.expense) return EXPENSE_FLOW;
    if (s.pledge) return PLEDGE_FLOW;
    return s.statuses;
  }

  /* ---------- الصفوف ---------- */

  function rowHTML(s, d) {
    var flow = flowOf(s);
    var meta = (s.fields || []).filter(function (f) {
      return d[f.k] !== undefined && d[f.k] !== null && d[f.k] !== '' && f.type !== 'textarea';
    }).map(function (f) {
      var v = d[f.k];
      if (f.type === 'number') v = (s.money === f.k) ? money(v) : num(v);
      if (f.type === 'date') v = fmtDay(v);
      return '<span>' + esc(f.l) + ': <b>' + esc(v) + '</b></span>';
    }).join(' · ');

    var textarea = (s.fields || []).filter(function (f) { return f.type === 'textarea' && d[f.k]; })
      .map(function (f) { return '<div>' + esc(d[f.k]) + '</div>'; }).join('');

    var acts = '';

    if (s.expense) {
      if (d.status === 'pending' && can('approve', s, d) && d.createdBy !== state.email) {
        acts += '<button class="btn btn--sm btn--primary" type="button" data-act="approve" data-id="' + esc(d.id) + '">موافقة على الصرف</button>';
        acts += '<button class="btn btn--sm btn--outline" type="button" data-act="reject" data-id="' + esc(d.id) + '">رفض</button>';
      }
      if (d.status === 'approved' && can('pay', s, d)) {
        acts += '<button class="btn btn--sm btn--primary" type="button" data-act="pay" data-id="' + esc(d.id) + '">تم الدفع</button>';
      }
      if (d.reversalOf) acts = '<span class="chip chip--warn">قيد عكسي</span>';
    }

    if (s.pledge) {
      if (d.status === 'pending' && can('status', s, d)) {
        acts += '<button class="btn btn--sm btn--primary" type="button" data-act="status" data-id="' + esc(d.id) + '" data-status="confirmed">تأكيد التعهد</button>';
      }
      if (d.status === 'confirmed' && can('status', s, d)) {
        acts += '<button class="btn btn--sm btn--outline" type="button" data-act="status" data-id="' + esc(d.id) + '" data-status="received">اتسلم</button>';
      }
      if (d.reversalOf) acts = '<span class="chip chip--warn">قيد عكسي</span>';
    }

    if (s.statuses && !s.expense && !s.pledge) {
      acts += (s.statuses || []).filter(function (p) { return p[0] !== d.status; }).slice(0, 3).map(function (p) {
        return '<button class="btn btn--sm btn--outline" type="button" data-act="status" data-id="' + esc(d.id) + '" data-status="' + esc(p[0]) + '">' + esc(p[1]) + '</button>';
      }).join('');
    }

    if (can('edit', s, d)) acts += '<button class="btn btn--sm btn--ghost" type="button" data-act="edit" data-id="' + esc(d.id) + '">تعديل</button>';

    if (s.money && can('reverse', s, d) && !d.reversalOf) {
      acts += '<button class="btn btn--sm btn--ghost" type="button" data-act="reverse" data-id="' + esc(d.id) + '">قيد عكسي</button>';
    }
    if (can('delete', s, d)) acts += '<button class="btn btn--sm btn--ghost" type="button" data-act="del" data-id="' + esc(d.id) + '">حذف</button>';

    var receipt = '';
    if (s.needsReceipt) {
      receipt = d.receipt
        ? '<div class="adm-receipt"><img src="' + esc(d.receipt) + '" alt="إيصال" loading="lazy"><span class="tiny muted">' + esc(d.receiptName || 'إيصال') + '</span></div>'
        : '<div class="adm-receipt adm-receipt--missing">مفيش صورة إيصال</div>';
    }

    var audit = '<div class="adm-row__audit">' +
      'أنشأه: <b>' + esc(d.createdBy || '—') + '</b> · ' + fmtDT(d.createdAt) +
      (d.approvedBy ? ' · وافق: <b>' + esc(d.approvedBy) + '</b> ' + fmtDT(d.approvedAt) : '') +
      (d.paidBy ? ' · دفع: <b>' + esc(d.paidBy) + '</b> ' + fmtDT(d.paidAt) : '') +
      (d.reason ? ' · السبب: ' + esc(d.reason) : '') +
      '</div>';

    return '<article class="adm-row' + (d.reversalOf ? ' adm-row--reversal' : '') + '">' +
      '<div class="adm-row__top"><strong>' + esc(d.title || d.label || d.name || d.area || d.kind || d.to || 'بدون عنوان') + '</strong>' +
        (flow ? statusChip(flow, d.status || flow[0][0]) : '') + '</div>' +
      (meta ? '<div class="adm-row__meta">' + meta + '</div>' : '') +
      (textarea ? '<div class="adm-row__meta">' + textarea + '</div>' : '') +
      receipt + audit +
      '<div class="adm-row__acts">' + (acts || '<span class="tiny muted">مفيش إجراءات متاحة لدورك</span>') + '</div>' +
    '</article>';
  }

  /* ---------- الفورم ---------- */

  function fieldHTML(s, f, d) {
    var v = (d && d[f.k] !== undefined && d[f.k] !== null) ? d[f.k] : '';
    var id = 'f-' + s.id + '-' + f.k;
    var label = '<label for="' + id + '">' + esc(f.l) + '</label>';
    if (f.type === 'textarea') {
      return '<div class="field">' + label + '<textarea id="' + id + '" name="' + f.k + '" rows="3">' + esc(v) + '</textarea></div>';
    }
    if (f.type === 'select') {
      return '<div class="field">' + label + '<select id="' + id + '" name="' + f.k + '">' +
        (f.opts || []).map(function (o) { return '<option value="' + esc(o) + '"' + (o === v ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') +
        '</select></div>';
    }
    var type = f.type === 'number' ? 'number' : (f.type === 'date' ? 'date' : (f.type === 'tel' ? 'tel' : 'text'));
    var ph = f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : '';
    var extra = f.type === 'number' ? ' inputmode="decimal"' : (f.type === 'tel' ? ' inputmode="tel"' : '');
    return '<div class="field">' + label + '<input id="' + id + '" name="' + f.k + '" type="' + type + '"' + ph + extra + ' value="' + esc(v) + '"></div>';
  }

  function formHTML(s, d) {
    var grid = [], single = [];
    (s.fields || []).forEach(function (f) {
      var h = fieldHTML(s, f, d);
      if (f.type === 'textarea') single.push(h); else grid.push(h);
    });

    var receiptBlock = '';
    if (s.needsReceipt) {
      receiptBlock = '<div class="adm-receipt-upload">' +
        '<label class="tiny" for="adm-receipt">صورة الإيصال (لازم)</label>' +
        '<input id="adm-receipt" type="file" accept="image/*" data-receipt>' +
        '<div class="adm-receipt-preview" id="admReceiptPrev">' +
          (d && d.receipt ? '<img src="' + esc(d.receipt) + '" alt="إيصال">' : '') +
        '</div>' +
        '<p class="tiny muted" style="margin:4px 0 0">الصورة بتتصغر على جهازك قبل الحفظ.</p>' +
      '</div>';
    }

    return '<form class="adm-form" data-form="doc">' +
      '<h3>' + (d ? 'تعديل: ' + esc(d.title || d.label || d.name || '') : 'إضافة في ' + esc(s.title)) + '</h3>' +
      '<div class="grid2">' + grid.join('') + '</div>' + single.join('') + receiptBlock +
      (s.note ? '<p class="tiny muted" style="margin:6px 0 0">' + esc(s.note) + '</p>' : '') +
      '<div class="acts">' +
        '<button class="btn btn--primary" type="submit">حفظ</button>' +
        '<button class="btn btn--ghost" type="button" data-act="cancel">إلغاء</button>' +
      '</div>' +
    '</form>';
  }

  /* ---------- النهاردة ---------- */

  function renderToday() {
    var newReports = (state.docs[C.reports] || []).filter(function (d) { return (d.status || 'open') === 'open'; });
    var pendPledges = (state.docs[C.pledges] || []).filter(function (d) { return (d.status || 'pending') === 'pending'; });
    var pendExpenses = (state.docs[C.expenses] || []).filter(function (d) { return (d.status || 'pending') === 'pending'; });
    var newReq = (state.docs[C.requests] || []).filter(function (d) { return (d.status || 'new') === 'new'; });

    var sumPledges = (state.docs[C.pledges] || []).reduce(function (a, d) {
      var st = d.status || 'pending';
      return (st === 'confirmed' || st === 'received') ? a + (Number(d.amount) || 0) : a;
    }, 0);
    var sumExpenses = (state.docs[C.expenses] || []).reduce(function (a, d) {
      return a + ((d.status === 'paid') ? (Number(d.amount) || 0) : 0);
    }, 0);

    function card(title, n, sub, target) {
      return '<button class="adm-todo" type="button" data-go="' + target + '">' +
        '<span class="adm-todo__n">' + n + '</span>' +
        '<span class="adm-todo__t">' + esc(title) + '<small>' + esc(sub) + '</small></span>' +
        '<span class="adm-todo__go">افتح</span></button>';
    }

    el('admMain').innerHTML =
      '<div class="adm-bar"><h2>محتاج شغلك النهاردة</h2><span class="sum">' + fmtDay(new Date().toISOString().slice(0, 10)) + '</span></div>' +
      card('بلاغات صرف جديدة', newReports.length, 'مستنية حد يتابعها', 'reports') +
      card('تعهدات غير مؤكدة', pendPledges.length, 'مستنية تأكيد', 'pledges') +
      card('مصروفات مستنية موافقة', pendExpenses.length, 'مش هتتحول «مدفوع» قبل موافقة شخص تاني', 'expenses') +
      card('طلبات جديدة', newReq.length, 'طلبات عمال وكومباين', 'requests') +
      '<div class="adm-kpis">' +
        '<div><b>' + money(sumPledges) + '</b><span>إجمالي التعهدات</span></div>' +
        '<div><b>' + money(sumExpenses) + '</b><span>مدفوع فعلاً</span></div>' +
        '<div><b>' + money(Math.max(0, sumPledges - sumExpenses)) + '</b><span>الباقي في الصندوق</span></div>' +
      '</div>' +
      '<div class="adm-export">' +
        '<button class="btn btn--outline btn--sm" type="button" data-act="csv-all">تصدير CSV لكل الأقسام</button>' +
        '<button class="btn btn--outline btn--sm" type="button" data-act="backup">نسخة احتياطية JSON</button>' +
      '</div>' +
      '<p class="tiny muted">الأرقام دي من البيانات المحمّلة دلوقتي، وبتتحدث كل ما تفتح اللوحة.</p>';
  }

  /* ---------- سجل ---------- */

  function logHTML() {
    var docs = (state.docs[C.audit] || []).slice().sort(function (a, b) {
      return String(b.at || '').localeCompare(String(a.at || ''));
    });
    if (!docs.length) return '<div class="adm-empty">مفيش تعديلات مسجلة لسه.</div>';
    return '<ul class="adm-log">' + docs.slice(0, 200).map(function (d) {
      return '<li><b>' + esc(d.who || '—') + '</b>' + (d.role ? ' (' + esc(d.role) + ')' : '') + ' ' + esc(d.action || '') +
        (d.section ? ' في <b>' + esc(d.section) + '</b>' : '') +
        (d.label ? ' — ' + esc(d.label) : '') +
        (d.reason ? ' · السبب: ' + esc(d.reason) : '') +
        '<time>' + fmtDT(d.at) + '</time></li>';
    }).join('') + '</ul>';
  }

  /* ---------- تصدير ---------- */

  function download(name, text, type) {
    try {
      var blob = new Blob(['\ufeff' + text], { type: type || 'text/csv;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 500);
      toast('اتنزل: ' + name);
    } catch (e) { toast('التنزيل مش متاح هنا', true); }
  }

  function toCSV(s, docs) {
    var cols = (s.fields || []).map(function (f) { return f.l; }).concat(['الحالة', 'أنشأه', 'تاريخ الإنشاء']);
    var keys = (s.fields || []).map(function (f) { return f.k; }).concat(['status', 'createdBy', 'createdAt']);
    var rows = docs.map(function (d) {
      return keys.map(function (k) {
        var v = d[k] === undefined || d[k] === null ? '' : d[k];
        if (k === 'receipt') v = v ? 'موجود' : '';
        return '"' + String(v).replace(/"/g, '""') + '"';
      }).join(',');
    });
    return cols.map(function (c) { return '"' + c + '"'; }).join(',') + '\n' + rows.join('\n');
  }

  function exportSectionCSV(id) {
    var s = sec(id);
    var docs = state.docs[s.coll] || [];
    download('qaryti-' + s.coll + '-' + new Date().toISOString().slice(0, 10) + '.csv', toCSV(s, docs));
  }

  function exportAllCSV() {
    var out = [];
    SECTIONS.forEach(function (s) {
      if (s.log) return;
      out.push('### ' + s.title);
      out.push(toCSV(s, state.docs[s.coll] || []));
      out.push('');
    });
    download('qaryti-all-' + new Date().toISOString().slice(0, 10) + '.csv', out.join('\n'));
  }

  function exportBackup() {
    var payload = { app: 'qaryti', exportedAt: new Date().toISOString(), by: state.email || 'demo', role: state.role, data: {} };
    SECTIONS.forEach(function (s) { payload.data[s.coll] = state.docs[s.coll] || []; });
    download('qaryti-backup-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(payload, null, 2), 'application/json');
  }

  /* ---------- الأقسام ---------- */

  function renderSection() {
    var s = sec(state.sec);
    var docs = state.docs[s.coll] || [];

    if (s.log) {
      el('admMain').innerHTML = '<div class="adm-bar"><h2>سجل التعديلات</h2><span class="sum">' + docs.length + ' تعديل</span></div>' + logHTML();
      return;
    }

    var sorted = docs.slice().sort(function (a, b) { return (Number(b.ts) || 0) - (Number(a.ts) || 0); });
    var sum = 0;
    if (s.money) sorted.forEach(function (d) {
      if (s.pledge) {
        var st = d.status || 'pending';
        if (st !== 'confirmed' && st !== 'received') return;
      }
      sum += Number(d[s.money]) || 0;
    });

    var body = '';
    if (state.adding) body += formHTML(s, null);
    body += sorted.length
      ? sorted.map(function (d) { return (state.editing === d.id) ? formHTML(s, d) : rowHTML(s, d); }).join('')
      : '<div class="adm-empty">مفيش بيانات في القسم ده لسه.</div>';

    el('admMain').innerHTML =
      '<div class="adm-bar"><h2>' + esc(s.title) + '</h2>' +
        '<span class="sum">العدد: ' + sorted.length + (s.money ? ' · الإجمالي ' + money(sum) : '') + '</span></div>' +
      '<div class="adm-toolbar">' +
        (can('add', s) ? '<button class="btn btn--primary btn--sm" type="button" data-act="add">+ إضافة</button>' : '') +
        '<button class="btn btn--outline btn--sm" type="button" data-act="csv">CSV</button>' +
        '<button class="btn btn--outline btn--sm" type="button" data-act="backup">نسخة JSON</button>' +
        (s.money ? '<span class="tiny muted">مفيش حذف لقيود المال · التصحيح بقيد عكسي</span>' : '') +
      '</div>' +
      body;
  }

  /* ---------- الأحداث ---------- */

  el('admTabs').addEventListener('click', function (e) {
    var b = e.target.closest('[data-sec]');
    if (!b) return;
    openSection(b.getAttribute('data-sec'));
  });

  el('admMain').addEventListener('click', function (e) {
    var go = e.target.closest('[data-go]');
    if (go) { openSection(go.getAttribute('data-go')); return; }

    var b = e.target.closest('[data-act]');
    if (!b) return;
    var act = b.getAttribute('data-act');
    var id = b.getAttribute('data-id');
    var s = sec(state.sec);

    if (act === 'add') { state.adding = true; state.editing = null; state.receipt = null; renderSection(); return; }
    if (act === 'cancel') { state.adding = false; state.editing = null; state.receipt = null; renderSection(); return; }
    if (act === 'csv') { exportSectionCSV(state.sec); return; }
    if (act === 'csv-all') { exportAllCSV(); return; }
    if (act === 'backup') { exportBackup(); return; }
    if (act === 'edit') { state.editing = id; state.adding = false; state.receipt = null; renderSection(); return; }

    var doc = (state.docs[s.coll] || []).filter(function (d) { return d.id === id; })[0];
    if (!doc) return;

    function refresh() { return openSection(s.id).then(loadAll); }

    if (act === 'status') {
      var next = b.getAttribute('data-status');
      if (!can('status', s, doc)) { toast('دورك مش بيسمح بالإجراء ده', true); return; }
      var patch = Object.assign({}, doc, { status: next });
      if (s.pledge) { patch.confirmedBy = state.email || 'demo'; patch.confirmedAt = new Date().toISOString(); }
      DB.save(s.coll, id, patch)
        .then(function () { return log('تغيير الحالة إلى «' + statusLabel(flowOf(s), next) + '»', s, doc.name || doc.title || id); })
        .then(refresh)
        .then(function () { toast('اتحفظ'); })
        .catch(function (err) { toast('مش قادرين نحفظ: ' + err.message, true); });
      return;
    }

    if (act === 'approve') {
      if (!can('approve', s, doc)) { toast('الموافقة على الصرف للمالك بس', true); return; }
      if (doc.createdBy === state.email) { toast('مينفعش توافق على قيد انت اللي أنشأته', true); return; }
      if (!doc.receipt) { toast('مفيش صورة إيصال، مش هينفع يتوافق عليه', true); return; }
      var ap = Object.assign({}, doc, { status: 'approved', approvedBy: state.email || 'demo', approvedAt: new Date().toISOString() });
      DB.save(s.coll, id, ap)
        .then(function () { return log('موافقة على صرف', s, doc.to || doc.why || id, money(doc.amount)); })
        .then(refresh)
        .then(function () { toast('اتوافق عليه'); })
        .catch(function (err) { toast('مش قادرين نحفظ: ' + err.message, true); });
      return;
    }

    if (act === 'reject') {
      if (!can('approve', s, doc)) { toast('الرفض للمالك بس', true); return; }
      var why = window.prompt('سبب الرفض؟');
      if (!why) return;
      var rj = Object.assign({}, doc, { status: 'rejected', reason: why, approvedBy: state.email || 'demo', approvedAt: new Date().toISOString() });
      DB.save(s.coll, id, rj)
        .then(function () { return log('رفض صرف', s, doc.to || id, why); })
        .then(refresh)
        .then(function () { toast('اترفض'); })
        .catch(function (err) { toast('مش قادرين نحفظ: ' + err.message, true); });
      return;
    }

    if (act === 'pay') {
      if (!can('pay', s, doc)) { toast('تسجيل الدفع للمالك بس', true); return; }
      if (doc.status !== 'approved') { toast('لازم موافقة الأول', true); return; }
      var pd = Object.assign({}, doc, { status: 'paid', paidBy: state.email || 'demo', paidAt: new Date().toISOString() });
      DB.save(s.coll, id, pd)
        .then(function () { return log('تسجيل دفع', s, doc.to || id, money(doc.amount)); })
        .then(refresh)
        .then(function () { toast('اتسجل مدفوع'); })
        .catch(function (err) { toast('مش قادرين نحفظ: ' + err.message, true); });
      return;
    }

    if (act === 'reverse') {
      if (!can('reverse', s, doc)) { toast('القيد العكسي للمالك بس', true); return; }
      var reason = window.prompt('سبب القيد العكسي؟ (لازم)');
      if (!reason) return;
      var rev = {};
      (s.fields || []).forEach(function (f) { rev[f.k] = doc[f.k]; });
      rev.amount = -(Number(doc.amount) || 0);
      rev.status = s.expense ? 'paid' : 'received';
      rev.reversalOf = doc.id;
      rev.reason = reason;
      rev.createdBy = state.email || 'demo';
      rev.createdAt = new Date().toISOString();
      rev.ts = Date.now();
      if (s.expense) { rev.approvedBy = state.email || 'demo'; rev.approvedAt = rev.createdAt; rev.paidBy = state.email || 'demo'; rev.paidAt = rev.createdAt; }
      DB.save(s.coll, uid(), rev)
        .then(function () { return log('قيد عكسي', s, (doc.name || doc.to || doc.id) + ' · ' + money(doc.amount), reason); })
        .then(refresh)
        .then(function () { toast('اتسجل القيد العكسي'); })
        .catch(function (err) { toast('مش قادرين نحفظ: ' + err.message, true); });
      return;
    }

    if (act === 'del') {
      if (!can('delete', s, doc)) { toast('الحذف للمالك بس، ومش على قيود المال', true); return; }
      if (!window.confirm('متأكد تحذف العنصر ده؟')) return;
      DB.remove(s.coll, id)
        .then(function () { return log('حذف', s, doc.name || doc.title || doc.label || id); })
        .then(refresh)
        .then(function () { toast('اتحذف'); })
        .catch(function (err) { toast('مش قادرين نحذف: ' + err.message, true); });
    }
  });

  el('admMain').addEventListener('change', function (e) {
    var input = e.target.closest('[data-receipt]');
    if (!input) return;
    var file = input.files && input.files[0];
    if (!file) return;
    if (!/^image\//.test(file.type)) { toast('اختار صورة بس', true); return; }
    shrinkImage(file, 1000, 0.7).then(function (dataUrl) {
      if (dataUrl.length > 500000) { toast('الصورة كبيرة، جرّب صورة أصغر', true); return; }
      state.receipt = dataUrl;
      state.receiptName = file.name;
      var prev = el('admReceiptPrev');
      if (prev) prev.innerHTML = '<img src="' + dataUrl + '" alt="إيصال">';
      toast('الصورة اتجهزت');
    }).catch(function () { toast('مش قادرين نقرا الصورة دي', true); });
  });

  function shrinkImage(file, maxW, quality) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var scale = Math.min(1, maxW / img.width);
          var canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  el('admMain').addEventListener('submit', function (e) {
    var form = e.target.closest('form[data-form="doc"]');
    if (!form) return;
    e.preventDefault();
    var s = sec(state.sec);
    var existing = state.editing ? (state.docs[s.coll] || []).filter(function (d) { return d.id === state.editing; })[0] : null;

    if (existing ? !can('edit', s, existing) : !can('add', s)) { toast('دورك مش بيسمح بالإجراء ده', true); return; }

    var doc = Object.assign({}, existing || {});
    (s.fields || []).forEach(function (f) {
      var input = form.querySelector('[name="' + f.k + '"]');
      if (!input) return;
      var raw = String(input.value || '').trim();
      doc[f.k] = (f.type === 'number') ? (raw === '' ? null : Number(raw)) : raw;
    });

    var first = (s.fields || [])[0];
    if (first && (doc[first.k] === '' || doc[first.k] === null || doc[first.k] === undefined)) {
      toast('لازم تكتب ' + first.l, true); return;
    }
    if (s.money && !(Math.abs(Number(doc[s.money])) > 0)) { toast('لازم رقم ' + s.money + ' أكبر من صفر', true); return; }

    if (s.needsReceipt) {
      var rec = state.receipt || (existing && existing.receipt) || '';
      if (!rec) { toast('المصروف لازم صورة إيصال', true); return; }
      doc.receipt = rec;
      doc.receiptName = state.receiptName || (existing && existing.receiptName) || 'receipt.jpg';
    }

    var isNew = !existing;
    if (isNew) {
      doc.ts = Date.now();
      doc.createdBy = state.email || 'demo';
      doc.createdAt = new Date().toISOString();
      if (s.expense) doc.status = 'pending';
      else if (s.pledge) doc.status = 'pending';
      else if (s.statuses) doc.status = s.statuses[0][0];
    }

    var id = existing ? existing.id : uid();
    DB.save(s.coll, id, doc)
      .then(function () { return log(isNew ? 'إضافة' : 'تعديل', s, doc.name || doc.title || doc.label || doc.to || id, s.money ? money(doc[s.money]) : ''); })
      .then(function () {
        state.adding = false; state.editing = null; state.receipt = null;
        toast('اتحفظ');
        return openSection(s.id).then(loadAll);
      })
      .catch(function (err) { toast('مش قادرين نحفظ: ' + err.message, true); });
  });

  el('logoutBtn').addEventListener('click', function () {
    sessionStorage.removeItem(TOKEN_KEY);
    state.token = null; state.email = ''; state.role = 'viewer';
    showLogin();
  });

  el('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var err = el('loginErr');
    err.hidden = true;
    var email = String(el('adm-email').value || '').trim();
    var pass = String(el('adm-pass').value || '');
    if (!email || !pass) { err.textContent = 'اكتب الإيميل والباسورد.'; err.hidden = false; return; }
    var btn = el('loginBtn');
    btn.disabled = true; btn.textContent = 'بيدخل…';
    signIn(email, pass).then(function (t) {
      state.token = t.idToken; state.email = t.email;
      return resolveRole(t.email).then(function (role) {
        state.role = role;
        if (role === 'viewer') { toast('الحساب ده للمشاهدة بس. لو المفروض يكون مالك، حدّد ownerEmail في الربط.', true); }
        showPanel();
      });
    }).catch(function (e2) {
      err.textContent = e2.message; err.hidden = false;
    }).then(function () {
      btn.disabled = false; btn.textContent = 'دخول';
    });
  });

  el('demoBox').addEventListener('click', function (e) {
    var b = e.target.closest('[data-role]');
    if (!b) return;
    seedDemo();
    state.mode = 'demo';
    state.role = b.getAttribute('data-role');
    state.email = state.role === 'owner' ? 'owner@qaryti' : 'treasurer@qaryti';
    showPanel();
  });

  /* ---------- بدء ---------- */

  function boot() {
    state.cfg = readCfg();
    state.mode = state.cfg ? 'fb' : 'demo';
    var q = location.search || '';
    var t = state.cfg ? loadToken() : null;

    if (t) {
      state.token = t.idToken; state.email = t.email;
      resolveRole(t.email).then(function (r) { state.role = r; showPanel(); });
      return;
    }

    if (state.mode === 'demo' && q.indexOf('demo=1') >= 0) {
      seedDemo();
      state.role = q.indexOf('role=owner') >= 0 ? 'owner' : 'treasurer';
      state.email = state.role === 'owner' ? 'owner@qaryti' : 'treasurer@qaryti';
      showPanel();
      var m = q.match(/sec=([a-z]+)/);
      if (m && (m[1] === 'today' || sec(m[1]).id === m[1])) openSection(m[1]);
      return;
    }
    showLogin();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* ---------- دخل المحل (عداد فودافون كاش) ---------- */
  var INC = { timer: null, key: null, keyLoaded: false };

  function incDayKey(ms) {
    var p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms));
    var o = {};
    p.forEach(function (x) { o[x.type] = x.value; });
    return o.year + '-' + o.month + '-' + o.day;
  }
  function incParse(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var s = String(v == null ? '' : v).replace(/[\u0660-\u0669]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); }).replace(/[^\d.]/g, '');
    var n = Number(s);
    return isFinite(n) ? n : 0;
  }
  function incMoney(n) { return (new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })).format(n || 0); }
  function incTime(ms) { return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date(ms)); }
  function incDayLabel(ms) { return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(ms)); }

  function incStyle() {
    if (document.getElementById('incStyle')) return;
    var st = document.createElement('style');
    st.id = 'incStyle';
    st.textContent =
      '.inc{display:grid;gap:14px}' +
      '.inc-hero{background:linear-gradient(160deg,#0B3225,#06251B 60%);color:#fff;border-radius:20px;padding:22px 20px 18px;box-shadow:var(--shadow-md);border:1px solid rgba(217,180,74,.25);position:relative;overflow:hidden}' +
      '.inc-hero__l{font-size:15px;color:#C6D8CE}' +
      '.inc-hero__n{font-size:clamp(40px,8vw,64px);font-weight:800;line-height:1.15;color:#D9B44A;font-variant-numeric:tabular-nums;direction:ltr;text-align:right}' +
      '.inc-hero__n small{font-size:.3em;font-weight:700;color:#E9D9A8;margin-inline-start:.2em}' +
      '.inc-hero__m{display:flex;gap:16px;flex-wrap:wrap;font-size:13.5px;color:#B9CDC3;margin-top:4px}' +
      '.inc-hero__m b{color:#fff}' +
      '.inc-hero__note{margin-top:12px;padding-top:10px;border-top:1px dashed rgba(217,180,74,.28);font-size:12.5px;color:#A9C0B4}' +
      '.inc-card{background:var(--card);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow-sm);overflow:hidden}' +
      '.inc-card>h3{margin:0;padding:13px 16px;border-bottom:1px solid var(--line);font-size:15.5px;color:var(--green-900);display:flex;gap:8px;align-items:baseline}' +
      '.inc-card>h3 span{font-size:12.5px;color:var(--muted);font-weight:500;margin-inline-start:auto}' +
      '.inc-row{display:flex;align-items:center;gap:12px;padding:11px 16px;border-bottom:1px solid var(--line)}' +
      '.inc-row:last-child{border-bottom:0}' +
      '.inc-row--rev{background:#FFFBF2}' +
      '.inc-row__t{font-size:13px;color:var(--muted);min-width:72px;font-variant-numeric:tabular-nums;direction:ltr;text-align:right}' +
      '.inc-row__m{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:1px}' +
      '.inc-row__a{font-weight:800;color:var(--green-900);font-variant-numeric:tabular-nums;direction:ltr}' +
      '.inc-row__s{font-size:12.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}' +
      '.inc-tag{font-size:11.5px;font-weight:700;color:var(--gold-deep);background:rgba(217,180,74,.16);border-radius:999px;padding:3px 9px;white-space:nowrap}' +
      '.inc-empty{padding:22px 16px;text-align:center;color:var(--muted);font-size:14px}' +
      '.inc-hist{list-style:none;margin:0;padding:0}' +
      '.inc-hist li{display:flex;align-items:center;gap:10px;padding:10px 16px;border-bottom:1px solid var(--line);font-size:14px}' +
      '.inc-hist li:last-child{border-bottom:0}' +
      '.inc-hist .d{flex:1}' +
      '.inc-hist .n{font-size:12.5px;color:var(--muted)}' +
      '.inc-hist .t{font-weight:800;color:var(--green-800);font-variant-numeric:tabular-nums;direction:ltr}' +
      '.inc-setup{padding:14px 16px;font-size:13.5px;color:var(--muted)}' +
      '.inc-setup h4{margin:14px 0 6px;font-size:13.5px;color:var(--green-900)}' +
      '.inc-setup p{margin:0 0 8px}' +
      '.inc-pre{margin:0 0 8px;padding:11px 13px;border-radius:11px;background:#0B3225;color:#E7F1EA;font-size:12.5px;line-height:1.6;direction:ltr;text-align:left;white-space:pre-wrap;word-break:break-all;font-family:ui-monospace,Menlo,Consolas,monospace;overflow:auto}';
    document.head.appendChild(st);
  }

  function renderIncome() {
    incStyle();
    el('admMain').innerHTML =
      '<div class="inc">' +
        '<div class="inc-hero">' +
          '<div class="inc-hero__l">دخل النهاردة</div>' +
          '<div class="inc-hero__n" id="incTotal">0<small>ج.م</small></div>' +
          '<div class="inc-hero__m"><span>عدد التحويلات: <b id="incCount">0</b></span><span>آخر تحديث: <b id="incSync">—</b></span></div>' +
          '<div class="inc-hero__note">العداد بيبدأ من صفر كل يوم الساعة ١٢ بالليل — الأيام اللي فاتت محفوظة تحت ومفيش حاجة بتتمسح.</div>' +
        '</div>' +
        '<div class="inc-card"><h3>تحويلات النهاردة</h3><div id="incToday"><div class="inc-empty">بنحمل…</div></div></div>' +
        '<div class="inc-card"><h3>سجل الأيام <span>آخر ٣٠ يوم</span></h3><div id="incHist"><div class="inc-empty">بنحمل…</div></div></div>' +
        '<div class="inc-card"><h3>ربط الموبايل <span>مرة واحدة — MacroDroid</span></h3><div class="inc-setup" id="incSetup"><p>الموبايل اللي فيه خط فودافون كاش هو اللي بيبعت الدخل هنا.</p><button class="btn btn--sm" type="button" id="incSetupBtn">اظهر التعليمات</button></div></div>' +
      '</div>';
    el('incSetupBtn').addEventListener('click', function () { incSetup(); });
    incLoad();
    if (INC.timer) clearInterval(INC.timer);
    INC.timer = setInterval(function () {
      if (state.sec !== 'income') { clearInterval(INC.timer); INC.timer = null; return; }
      if (state.editing || state.adding) return;
      incLoad();
    }, 5000);
  }

  function incLoad() {
    return DB.list('income').then(function (docs) {
      state.docs.income = docs || [];
      incPaint();
    }).catch(function (e) {
      var t = el('incToday');
      if (t) t.innerHTML = '<div class="inc-empty">مش قادرين نقرا البيانات (' + esc(e.message) + ').</div>';
    });
  }

  function incPaint() {
    var docs = state.docs.income || [];
    var today = incDayKey(Date.now());
    var byDay = {}, order = [];
    docs.forEach(function (d) {
      var ts = Number(d.ts) || 0;
      if (!ts) return;
      var k = incDayKey(ts);
      if (!byDay[k]) { byDay[k] = { total: 0, count: 0, items: [] }; order.push(k); }
      byDay[k].items.push(d);
      byDay[k].count++;
      byDay[k].total += incParse(d.amount);
    });
    order.sort().reverse();
    var t = byDay[today] || { total: 0, count: 0, items: [] };
    if (el('incTotal')) el('incTotal').innerHTML = incMoney(t.total) + '<small>ج.م</small>';
    if (el('incCount')) el('incCount').textContent = t.count;
    if (el('incSync')) el('incSync').textContent = incTime(Date.now());

    var items = t.items.slice().sort(function (a, b) { return (Number(b.ts) || 0) - (Number(a.ts) || 0); });
    if (el('incToday')) el('incToday').innerHTML = !items.length
      ? '<div class="inc-empty">لسه مفيش تحويلات النهاردة.<br>أول ما حد يحوّل على فودافون كاش، السطر بيظهر هنا لوحده.</div>'
      : items.map(function (d) {
          var amt = incParse(d.amount), rev = !(amt > 0), sub = [];
          if (d.sender) sub.push('من ' + esc(d.sender));
          if (rev && d.raw) sub.push(esc(String(d.raw).slice(0, 120)));
          return '<div class="inc-row' + (rev ? ' inc-row--rev' : '') + '">' +
            '<span class="inc-row__t">' + esc(incTime(Number(d.ts))) + '</span>' +
            '<span class="inc-row__m"><span class="inc-row__a">' + (rev ? '—' : incMoney(amt) + ' ج.م') + '</span>' +
            (sub.length ? '<span class="inc-row__s">' + sub.join(' · ') + '</span>' : '') + '</span>' +
            (rev ? '<span class="inc-tag">محتاج مراجعة</span>' : '') + '</div>';
        }).join('');

    var past = order.filter(function (k) { return k !== today; }).slice(0, 30);
    if (el('incHist')) el('incHist').innerHTML = !past.length
      ? '<div class="inc-empty">أول يوم يخلص هتلاقي مجموع هنا.</div>'
      : '<ul class="inc-hist">' + past.map(function (k) {
          return '<li><span class="d">' + esc(incDayLabel(new Date(k + 'T12:00:00').getTime())) + '</span>' +
            '<span class="n">' + byDay[k].count + ' عملية</span>' +
            '<span class="t">' + incMoney(byDay[k].total) + ' ج.م</span></li>';
        }).join('') + '</ul>';
  }

  function incSetup() {
    var box = el('incSetup');
    if (!box) return;
    if (INC.keyLoaded) { incDrawSetup(box, INC.key); return; }
    box.innerHTML = '<p>بنقرا الإعدادات…</p>';
    DB.get('incomeSetup', 'main').then(function (d) {
      INC.key = d && d.key ? String(d.key) : '';
      INC.keyLoaded = true;
      incDrawSetup(box, INC.key);
    }).catch(function () {
      box.innerHTML = '<p>مش قادرين نقرا الإعدادات دلوقتي.</p>';
    });
  }

  function incDrawSetup(box, key) {
    if (!key) { box.innerHTML = '<p>مفتاح الربط مش متظبط في قاعدة البيانات.</p>'; return; }
    var url = fbBase() + '/income?key=' + encodeURIComponent(state.cfg.apiKey);
    var body = '{"fields":{' +
      '"key":{"stringValue":"' + key + '"},' +
      '"amount":{"stringValue":"{v=amount}"},' +
      '"sender":{"stringValue":"{sms_number}"},' +
      '"raw":{"stringValue":"{v=sms_clean}"},' +
      '"ts":{"integerValue":"{system_time_ms}"},' +
      '"src":{"stringValue":"sms"}}}';
    box.innerHTML =
      '<h4>١) Trigger</h4><p>SMS Received — وفيه شرط Contains: مبلغ</p>' +
      '<h4>٢) Text Manipulation (تنضيف النص)</h4>' +
      '<p>Replace all على {sms_message} — النمط <span dir="ltr">["\\r\\n\\t]</span> — بمسافة — في متغير <b>sms_clean</b></p>' +
      '<h4>٣) Text Manipulation (قراءة المبلغ)</h4>' +
      '<p>Extract text من {sms_message} — Group 1 — في متغير <b>amount</b></p>' +
      '<div class="inc-pre">' + esc('مبلغ[^0-9٠-٩]{0,8}([0-9٠-٩][0-9٠-٩.,]*)') + '</div>' +
      '<h4>٤) HTTP Request</h4><p>Method: <b>POST</b> — Content type: <b>application/json</b></p>' +
      '<div class="inc-pre">' + esc(url) + '</div>' +
      '<p>Body (الصقه زي ما هو):</p>' +
      '<div class="inc-pre">' + esc(body) + '</div>' +
      '<p>لو رجع 200 يبقى تمام. لو 403 يبقى المفتاح غلط أو ساعة الموبايل مش مظبوطة.</p>';
  }

  window.QarytiAdmin = { state: state, DB: DB, open: openSection };
})();
