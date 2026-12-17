# بوابة إدارة السكن الطلابي — جامعة نجران (SPFx + SharePoint Lists)

نظام إدارة السكن الطلابي بجامعة نجران مبني بالكامل على **SharePoint Framework (SPFx 1.21.1)** و **SharePoint Lists** بدون أي خوادم خارجية (لا Node.js، لا Railway، لا Vercel، لا تيليجرام).

---

## 1. المتطلبات المسبقة في Microsoft 365 SharePoint

### أ) إنشاء مجموعات الصلاحيات (SharePoint Groups)
من إعدادات موقع السكن في SharePoint (`Site Permissions` ← `Advanced permissions settings`)، أنشئ المجموعات التالية بدقة:

| اسم المجموعة | الصلاحية داخل البوابة |
|---|---|
| `Dorm_Admins` | لوحة التحكم الكاملة + إدارة الطلاب والصيانة والورديات + **خريطة المشرفين النشطين (GPS)** |
| `Dorm_Supervisors` | **زر تبديل الدور (Role Switcher)** بين **وضع المشرف** (تحضير GPS ضمن وقت الوردية ومتابعة المباني) و **وضع الطالب** |
| `Dorm_Guards` | شاشة مسح QR للحارس فقط لتسجيل الخروج/العودة في `ExitLogs` وتحديث حالة الطالب في `Students` |
| *(أي مستخدم جامعي آخر)* | **بوابة الطالب فقط** (البطاقة الرقمية + QR + رفع بلاغات الصيانة مع الصور ومتابعتها) |

> **ملاحظة:** لا توجد شاشة تسجيل دخول — يقرأ النظام البريد الجامعي والمجموعات تلقائياً من جلسة Microsoft 365 عبر `context.pageContext.user.email` و `sp.web.currentUser.groups()`.

---

### ب) إنشاء قوائم SharePoint الخمس (SharePoint Lists)

تأكد من تطابق أسماء القوائم وأسماء الأعمدة الداخلية (**Internal Names**) مع الجدول التالي:

1. **`Students`**
   - `Title` (Single line of text) — اسم الطالب
   - `StudentID` (Single line of text) — الرقم الجامعي
   - `StudentEmail` (Single line of text) — البريد الجامعي
   - `Building` (Single line of text) — المبنى (مثال: مبنى الطلاب 1 / مبنى الطالبات 1)
   - `RoomNumber` (Single line of text) — رقم الغرفة
   - `Status` (Choice: `داخل السكن`, `خارج السكن`)

2. **`ExitLogs`**
   - `Title` (Single line of text)
   - `StudentID` (Single line of text)
   - `StudentName` (Single line of text)
   - `ActionType` (Choice: `خروج`, `عودة`)
   - `ActionTime` (Date and Time)
   - `GuardEmail` (Single line of text)

3. **`Shifts`**
   - `Title` (Single line of text) — اسم الوردية
   - `SupervisorEmail` (Single line of text)
   - `ShiftDay` (Single line of text — مثال: `يومي` أو `الأحد`)
   - `StartTime` (Single line of text — مثال: `16:00`)
   - `EndTime` (Single line of text — مثال: `23:00`)

4. **`SupervisorAttendance`**
   - `Title` (Single line of text)
   - `SupervisorEmail` (Single line of text)
   - `CheckInTime` (Date and Time)
   - `Latitude` (Number)
   - `Longitude` (Number)
   - `IsVerified` (Yes/No)

5. **`MaintenanceRequests`** (تفعيل المرفقات Attachments = Enabled)
   - `Title` (Single line of text)
   - `StudentEmail` (Single line of text)
   - `StudentName` (Single line of text)
   - `BuildingAndRoom` (Single line of text)
   - `Description` (Multiple lines of text)
   - `Status` (Choice: `جديد`, `قيد المعالجة`, `مكتمل`)
   - `CreatedDate` (Date and Time)

---

## 2. التشغيل المحلي وبناء حزمة `.sppkg`

> **إصدار Node.js المطلوب لـ SPFx 1.21.1:** `Node 22.14.x LTS` (يُفضّل استخدام `nvm` للتبديل محلياً).

### 1) تثبيت الحزم
```bash
npm install --legacy-peer-deps
```

### 2) التشغيل المحلي (Workbench)
عدّل `initialPage` في `config/serve.json` إلى رابط موقع SharePoint الخاص بجامعة نجران، ثم نفّذ:
```bash
npx gulp serve
```

### 3) بناء حزمة الإنتاج `.sppkg` يدوياً
```bash
npx gulp bundle --ship
npx gulp package-solution --ship
```
سيتم توليد الحزمة في المسار:
`sharepoint/solution/nu-housing-portal.sppkg`

### 4) البناء التلقائي عبر GitHub Actions
عند كل `git push` إلى الفرع `main`، يقوم ملف `.github/workflows/build-sppkg.yml` ببناء الحزمة تلقائياً وإتاحتها للتنزيل المباشر من تبويب **Actions** ← **nu-housing-portal-sppkg**.

---

## 3. الرفع والتثبيت في App Catalog بجامعة نجران

1. افتح **SharePoint Admin Center** ← **More features** ← **Apps** ← **App Catalog**.
2. ارفع الملف `nu-housing-portal.sppkg` واختر **Enable this app and add it to all sites** (أو فعّله على موقع السكن الطلابي).
3. داخل موقع السكن الطلابي، أنشئ صفحة جديدة (أو App Page بملء الشاشة لأن `supportsFullBleed: true` مفعّل) وأضف الـ WebPart باسم **`DormitoryPortal`**.
4. من لوحة إعدادات الـ WebPart (أيقونة القلم ✏️)، يمكنك تعديل إحداثيات **سكن الطلاب** و **سكن الطالبات** ونطاق السماح بالمتر (`allowedRadiusMeters`) لنظام التحقق الجغرافي وخريطة المشرفين النشطين دون الحاجة لتعديل الكود.
