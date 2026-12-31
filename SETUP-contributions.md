# تشغيل عداد مساهمات أهل القرية

## ١) القواعد (Firebase Console ← Firestore ← Rules)
انسخ `firestore.rules`، وقبل النشر:
- اكتب مكان `ضع-مفتاح-المساهمات-هنا` مفتاح طويل عشوائي جديد.
- اكتب مكان `ضع-المفتاح-السري-هنا` مفتاح دخل المحل **الحالي**، وإلا دخل المحل هيقف.

متكتبش المفاتيح الحقيقية في GitHub.

## ٢) الموبايل (MacroDroid)
استخدم خط محفظة مخصص للمساهمات، ومتشغلش عليه ماكرو دخل المحل.

1. Trigger: SMS Received — المرسل هو اسم فودافون كاش الرسمي، والنص فيه «تم استلام» (راجع رسالة حقيقية عندك).
2. صفّر المتغيرات `amount` و `p1` و `p2`.
3. Set variable `cid` = `{system_time_ms}`
4. `sms_clean`: استبدل `["\\\r\n\t]` بمسافة في نص الرسالة.
5. `amount`: استخرج Group 1 من `مبلغ[^0-9]{0,8}([0-9][0-9.,]*)` وبعدين امسح الفواصل `,`
6. `p1` و `p2`: Group 1 و Group 2 من `(01[0-9])[0-9]{6}([0-9]{2})`
7. HTTP Request — POST — `application/json`

```
https://firestore.googleapis.com/v1/projects/qaryti/databases/(default)/documents:commit?key=AIzaSyAcS7El4sjPM8rfognUXzJs4Qxa45OPF5w
```

```
{"writes":[{"update":{"name":"projects/qaryti/databases/(default)/documents/contribPrivate/{v=cid}","fields":{"key":{"stringValue":"ضع-مفتاح-المساهمات-هنا"},"raw":{"stringValue":"{v=sms_clean}"},"amount":{"doubleValue":"{v=amount}"},"ts":{"integerValue":"{v=cid}"}}}},{"update":{"name":"projects/qaryti/databases/(default)/documents/ledger/{v=cid}","fields":{"amount":{"doubleValue":"{v=amount}"},"sender":{"stringValue":"{v=p1}******{v=p2}"},"ts":{"integerValue":"{v=cid}"},"src":{"stringValue":"sms"}}}}]}
```

حط نفس مفتاح المساهمات في مكانه في الـ Body. 200 = تمام.

## ٣) جرّب
حوّل ١ جنيه وشوف الدايرة. لمعاينة الشكل ببيانات تجريبية: `index.html?demo=1`

الكاش باليد: لوحة الإدارة ← «المساهمات». المصروف بيظهر للناس لما حالته تبقى «مدفوع»، **بصورة الإيصال**، فغطّي أي رقم أو اسم خاص قبل ما ترفعها.
