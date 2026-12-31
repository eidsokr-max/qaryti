/* قريتي — عداد مساهمات أهل القرية (بيقرا ledger و spending بس) */
(function () {
  'use strict';
  var CFG = { apiKey: 'AIzaSyAcS7El4sjPM8rfognUXzJs4Qxa45OPF5w', projectId: 'qaryti', appId: '1:623360122182:web:c7beb04c6cd277d0ac9947' };
  var DEMO = /[?&]demo=1/.test(location.search);
  var LEN = 2 * Math.PI * 94;
  var target = 0, ledger = null, spending = null, failed = false, showAll = false;

  var box = document.createElement('section');
  box.className = 'cm';
  box.setAttribute('aria-label', 'مساهمات أهل القرية');
  box.innerHTML =
    (DEMO ? '<p class="cm-demo">بيانات تجريبية للعرض بس</p>' : '') +
    '<h2>مساهمات أهل القرية</h2>' +
    '<svg viewBox="0 0 220 220" aria-hidden="true"><circle class="cm-track" cx="110" cy="110" r="94"/>' +
    '<circle class="cm-fill" cx="110" cy="110" r="94" stroke-dasharray="' + LEN + '" stroke-dashoffset="' + LEN + '" transform="rotate(-90 110 110)"/>' +
    '<text class="cm-total" x="110" y="110">—</text><text class="cm-target" x="110" y="134"></text><text class="cm-pct" x="110" y="160"></text></svg>' +
    '<p class="cm-status" aria-live="polite">بنحمّل…</p>' +
    '<div class="cm-grid"><div><small>المصروف</small><b class="cm-spent">—</b></div><div><small>المتبقي في الصندوق</small><b class="cm-bal">—</b></div></div>' +
    '<h3>آخر المساهمات</h3><ul class="cm-in"></ul><button type="button" class="cm-more" hidden></button>' +
    '<h3>المصروفات</h3><ul class="cm-out"></ul>';

  function q(s) { return box.querySelector(s); }
  function fmt(n) { return (Math.round(n * 100) / 100).toLocaleString('en-US'); }
  function sum(a) { return a.reduce(function (s, x) { return s + (Number(x.amount) || 0); }, 0); }
  function when(ts) { return new Date(Number(ts)).toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }
  function el(tag, text, cls) { var e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
  function newest(a) { return a.slice().sort(function (x, y) { return y.ts - x.ts; }); }

  function row(title, sub, amount) {
    var li = el('li'), left = el('div');
    left.appendChild(el('span', title));
    left.appendChild(el('small', sub));
    li.appendChild(left);
    li.appendChild(el('b', fmt(amount) + ' ج.م', amount < 0 ? 'neg' : ''));
    return li;
  }

  function paint() {
    if (failed) { q('.cm-status').textContent = 'مش قادرين نعرض الأرقام دلوقتي، جرّب تاني بعد شوية.'; return; }
    if (!ledger || !spending) return;
    var total = sum(ledger), spent = sum(spending);
    var p = target ? Math.max(0, Math.min(total / target, 1)) : 0;
    q('.cm-total').textContent = fmt(total);
    q('.cm-target').textContent = target ? 'جنيه من ' + fmt(target) : 'جنيه';
    q('.cm-pct').textContent = target ? Math.floor(total / target * 100) + '%' : '';
    q('.cm-fill').setAttribute('stroke-dashoffset', LEN * (1 - p));
    q('.cm-fill').style.visibility = p ? 'visible' : 'hidden';
    q('.cm-status').textContent = ledger.length ? '' : 'لسه مفيش مساهمات متسجلة.';
    q('.cm-spent').textContent = fmt(spent);
    q('.cm-bal').textContent = fmt(total - spent);

    var inList = q('.cm-in'); inList.textContent = '';
    newest(ledger).slice(0, showAll ? ledger.length : 5).forEach(function (x) {
      var who = x.src === 'sms' ? (x.sender || 'تحويل') : (x.sender || 'كاش');
      inList.appendChild(row(who, when(x.ts), Number(x.amount)));
    });
    var more = q('.cm-more');
    more.hidden = ledger.length <= 5;
    more.textContent = showAll ? 'اعرض آخر 5 بس' : 'اعرض الكل (' + ledger.length + ')';

    var out = q('.cm-out'); out.textContent = '';
    if (!spending.length) out.appendChild(el('li', 'لسه مفيش مصروفات.'));
    newest(spending).forEach(function (x) {
      var li = row(x.why || 'مصروف', when(x.ts), Number(x.amount));
      if (/^data:image\/(jpeg|png|webp);base64,/.test(x.receipt || '')) {
        var d = el('details'), img = el('img');
        d.appendChild(el('summary', 'صورة الإيصال'));
        img.src = x.receipt; img.alt = 'إيصال'; img.loading = 'lazy';
        d.appendChild(img);
        li.firstChild.appendChild(d);
      }
      out.appendChild(li);
    });
  }

  function place() {
    var main = document.getElementById('main');
    if (!main) return;
    if (!box.parentNode) main.parentNode.insertBefore(box, main);
    box.hidden = !/^(#\/?(home)?)?$/.test(location.hash);
  }

  q('.cm-more').addEventListener('click', function () { showAll = !showAll; paint(); });
  window.addEventListener('hashchange', place);
  place();

  fetch('data-village.json').then(function (r) { return r.json(); })
    .then(function (j) { target = Number(j.campaign && j.campaign.target) || 0; paint(); })
    .catch(function () {});

  if (DEMO) {
    var now = Date.now();
    ledger = [{ amount: 500, sender: '010******21', src: 'sms', ts: now - 60000 }, { amount: 200, sender: '011******07', src: 'sms', ts: now - 3600000 }, { amount: 6145, src: 'cash', ts: now - 86400000 }];
    spending = [{ amount: 1500, why: 'مواسير (مثال)', ts: now - 7200000 }];
    paint();
    return;
  }

  Promise.all([
    import('https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js')
  ]).then(function (m) {
    var fs = m[1], db = fs.getFirestore(m[0].initializeApp(CFG, 'meter'));
    function listen(name, set) {
      fs.onSnapshot(fs.collection(db, name), function (snap) {
        // نسخة فاضية من الكاش معناها إن السيرفر لسه ما ردش، فمنعرضش صفر
        if (snap.empty && snap.metadata.fromCache) return;
        failed = false;
        set(snap.docs.map(function (d) { return d.data(); }));
        paint();
      }, function () { failed = true; paint(); });
    }
    listen('ledger', function (a) { ledger = a; });
    listen('spending', function (a) { spending = a; });
  }).catch(function () { failed = true; paint(); });
})();
