'use strict';
/* قريتي — الربط بـFirestore (مشروع qaryti). لو النت وقع، التطبيق يفضل شغال على الجهاز. */
(function () {
    var CFG = { apiKey: "AIzaSyAcS7El4sjPM8rfognUXzJs4Qxa45OPF5w", authDomain: "qaryti.firebaseapp.com", projectId: "qaryti", storageBucket: "qaryti.firebasestorage.app", messagingSenderId: "623360122182", appId: "1:623360122182:web:c7beb04c6cd277d0ac9947" };
  var MAP = [{ k: KEYS.requests, c: "requests" }, { k: KEYS.donors, c: "donors" }, { k: KEYS.scrap, c: "scrap" }];
  var S = { on: false, db: null, fs: null, pend: {} };
  window.QS_CLOUD = { get on() { return S.on; } };
  var ow = store.write.bind(store);
  store.write = function (k, v) {
    var prev = store.read(k, []);
        var ok = ow(k, v);
        var m = null;    MAP.forEach(function (x) { if (x.k === k) m = x; });
        if (!m || !S.on) return ok;
        var ids = {};
        prev.forEach(function (x) { if (x && x.id) ids[x.id] = 1; });
        v.forEach(function (it) { if (it && it.id && !ids[it.id]) push(m, it); });
        return ok;
  };
  function push(m, it) {
        S.pend[m.c] = S.pend[m.c] || [];
        S.pend[m.c].push(it);
        S.fs.setDoc(S.fs.doc(S.db, m.c, String(it.id)), it).then(function () {
      S.pend[m.c] = S.pend[m.c].filter(function (x) { return x.id !== it.id; });
        }).catch(function (e) { banner(e); });
}
  function listen(m) {
    S.fs.onSnapshot(S.fs.query(S.fs.collection(S.db, m.c), S.fs.orderBy("ts", "asc")), function (snap) {      var rem = snap.docs.map(function (d) { var o = d.data(); o.id = d.id; return o; });
                                                                                                                    var pd = S.pend[m.c] || [];
                                                                                                                    ow(m.k, rem.concat(pd.filter(function (p) { return !rem.some(function (r) { return r.id === p.id; }); })));
                                                                                                                    render();
                                                                                                              }, function () { S.on = false; banner(); });
  }
      function render() {
            var a = document.activeElement;
            if (a && a.closest && a.closest("#main") && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.value) return;
            setTimeout(function () { route(); }, 150);
      }
      function banner(e) {
            var rejected = !!(e && (e.code === "permission-denied" || /permission|insufficient/i.test(String(e.message || ""))));
            var el = document.getElementById("qcloud");
            if (el) {
      // لو البانر موجود برسالة تانية، الرسالة الأهم (الرفض) بتحل محلها
      if (rejected) el.textContent = "السيرفر رفض البيانات — راجع الاسم والرقم وطول التفاصيل. الطلب متحفظ على جهازك بس.";
      return;
            }
            var b = document.createElement("div");
            b.id = "qcloud";    b.style.cssText = "position:fixed;inset-inline:0;bottom:64px;z-index:99;background:#B3261E;color:#fff;font:14px/1.5 system-ui;padding:10px 14px;text-align:center";
            b.textContent = rejected
      ? "السيرفر رفض البيانات — راجع الاسم والرقم وطول التفاصيل. الطلب متحفظ على جهازك بس."
      : "مفيش اتصال بالسيرفر دلوقتي — الطلبات بتتحفظ على جهازك بس.";
            document.body.appendChild(b);
      }
      function fix(h) {
            return h.replace(/<button[^>]*data-del=[^>]*>[^<]*<\/button>/g, "")
              .replace(/الطلبات في النسخة دي بتتحفظ على[\s\S]*?لباقي الناس لسه\./, "الطلبات بتوصل لكل الناس على النت — أي حد يفتح التطبيق يشوفها.")
              .replace(/الطلبات وتسجيلات الدم بتتحفظ على[\s\S]*?كل البلد\./, "الطلبات وتسجيلات الدم بتوصل لكل البلد على النت.")
              .replace(/أول طلب تنشره هيظهر هنا على جهازك\./, "أول طلب ينشر هيظهر هنا لكل الناس.");
      }  ["requestsPane", "donorsPane", "kanzPane"].forEach(function (n) {
    var o = window[n];
            if (typeof o !== "function") return;
            window[n] = function () {
      var s = this, a = arguments;
var r = o.apply(s, a); if (r && r.then) return r.then(function (h) { return S.on ? fix(h) : h; }); return S.on ? fix(r) : r;
            };
      });
      var ot = window.toast;
      window.toast = function (m, w) {
    if (S.on && typeof m === "string") {
      m = m.replace("تم نشر الطلب على الجهاز ده", "تم نشر الطلب — ظاهر لكل الناس").replace("اتسجل في سجل المتبرعين", "اتسجلت في السجل — ظاهر لكل الناس");
    }
            return ot(m, w);
      };
      Promise.all([
            import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js"),
            import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js")  ]).then(function (r) {
    S.db = r[1].getFirestore(r[0].initializeApp(CFG));
            S.fs = r[1];
            S.on = true;
            MAP.forEach(listen);
      }).catch(function () { S.on = false; banner(); });
  })();
