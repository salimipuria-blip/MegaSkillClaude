# IMS RERUN AUDIT — نصب تازه + اجرای مجدد کامل نسخهٔ اصلاح‌شده

- Date (UTC): 2026-12-15 · Branch: `arena/2859f4a6-megaskillclaude` @ `3abbce80`
- هدف: ممیزی نتیجه، **پاک‌سازی کامل وابستگی‌ها و نصب از صفر**، سپس اجرای مجدد تمام گیت‌ها و Driverها
- **نتیجه: همهٔ ۲۳ مرحله EXIT 0 — بدون شکست**

---

## 0. ممیزی وضعیت قبل از اجرا

| بررسی | نتیجه |
|---|---|
| `git status` | تمیز ( فقط `release/` خروجی build، عمداً commit نشد ) |
| HEAD | `3abbce8088a6ebb5c28445c56f73f9c8c2bf313d` |
| Commits جلوتر از main | ۶ (`5398316d`, `d5a163f7`, `f0914f8f` پایه + `b73e6e6a`, `4aaef8f4`, `3abbce80` کار این جلسه) |
| چک هویت کامیت | `clean: 9 message(s), no model-identity attribution` |
| درخت vs main (без artifacts/scripts) | فقط ۴ فایل اختصاصی شاخه (`integrations/open-design/*`, `brands/puria-salimi-portfolio/index.html`) → همگام‌سازی main کامل |
| تعداد artifactها | ۴۹ فایل؛ **هر ۹ فایل JSON با `json.load` معتبر** |
| دیسک | 19G آزاد |

## 1. نصب تازه از صفر (Wipe → Reinstall)

| # | اقدام | خروجی |
|---|---|---|
| 0 | `rm -rf infinity-mega-skill/node_modules hermes/node_modules /home/user/ims-venv` | wipe کامل (بازبینی: `No such file or directory`) |
| 1 | `npm ci --prefix infinity-mega-skill` | **added 39 packages, exit 0** |
| 2 | `npm ci --prefix hermes --ignore-scripts` (بدون اجرای postinstall امنیتی) | **added 43 packages, exit 0** |
| 3 | `python3 -m venv /home/user/ims-venv` + `pip install pytest pyyaml` | **pytest 9.2.0 + pyyaml OK, exit 0** |

## 2. اجرای مجدد کامل (لاگ‌های `rerun-*`)

| # | مرحله | Exit | نتیجه |
|---|---|---|---|
| 1 | root `unittest discover -s tests` | 0 | **206/206 OK** |
| 2 | IMS `npm run check` | 0 | static contract clean (65 فایل) |
| 3 | IMS `npm test` | 0 | **109/109** |
| 4 | psk `check` + `test` + `routing:golden` | 0/0/0 | **66/66** + **golden 108 case** match |
| 5 | orchestrator `pytest -q -ra` (venv تازه) | 0 | **21 passed, 3 skipped** (skip طراحی‌شده) |
| 6 | infinity-loop `node --test` | 0 | **12/12** |
| 7 | hermes `npm run check` | 0 | ۴۱ فایل syntax OK |
| 8 | hermes `npm test` | 0 | **271/271** |
| 9 | Gateway مَocked `node --test` | 0 | **7/7** |
| 10 | viking python unittest | 0 | **15/15 OK** |
| 11 | IMS `security.test.mjs` | 0 | **4/4** |
| 12 | IMS `hardening.test.mjs` | 0 | **11/11** |
| 13 | IMS `proxy.test.mjs` (redaction) | 0 | **3/3** |
| 14 | **گیت رسمی `node scripts/verify.mjs`** | **0** | **✓ 17 passed · 0 failed · 1 skipped (PR-title env) · 141s** — این بار پوشهٔ تغییرکردهٔ IMS هم اجرا شد: `tools/check.mjs` ✓، `npm install jsdom` ✓، `npm test` ✓، `make_zip` ✓ |
| 15 | IMS build `npm run verify` (پاک‌سازی release و ساخت تازه) | 0 | 109/109 + `infinity-mega-skill-netlify.zip` **783,992 B / 66 ورودی verify شد** |
| 16 | `ims-mission-driver.mjs` | 0 | **12/12 PASS** |
| 17 | `ims-selfcorrection-driver.mjs` | 0 | **8/8 PASS** (سناریو A سبزِ ترمیم‌شده + سناریو B قرمزِ صادقانه) |
| 18 | `ims-e2e-driver.mjs` (session 1) | 0 | state تازه ثبت شد |
| 19 | `ims-e2e-verifier.mjs` (session 2، پروسهٔ جدا = Restart) | 0 | **8/8 PASS · DONE_VERIFIED** |
| 20 | `tools/evolve.mjs` (3 نسل، patience 2) | 0 | 2 نسل · champion **0.908** · توقف فلات · ledger 2 |
| 21 | سلامت runtime: `serve.mjs --port 8081` + curl | 0 | **HTTP 200, 28,005 bytes** (ایندکس RTL) |
| 22 | `npm audit` | 0 | IMS **0 vulnerabilities** · hermes **3 high** (شناخته‌شده = BLK-5، رفعش PR #181) |
| 23 | `ims-env-doctor.sh` | 0 | تشخیص محیط سالم |

## 3. مقایسه با اجرای اول

| شاخص | اجرای اول | اجرای مجدد (نصب تازه) | تغییر |
|---|---|---|---|
| verify gate | 13 passed / 0 failed | **17 passed / 0 failed** | +4 مرحلهٔ IMS (پوشهٔ تغییرکرده) هم سبز شد |
| root / IMS / psk / hermes / loop | 206 · 109 · 66 · 271 · 12 | 206 · 109 · 66 · 271 · 12 | بدون تغییر |
| Driverها (mission/selfcorrection/e2e) | 12/12 · 8/8 · 8/8 | 12/12 · 8/8 · 8/8 | بدون تغییر |
| evolution | champion 0.908، فلات | champion 0.908، فلات | تکرارپذیر (seed ثابت) |
| build zip | 783,992 B / 66 entries | 783,992 B / 66 entries | بایت‌به‌بایت یکسان |
| npm audit hermes | 3 high | 3 high | BLK-5 باز است (نیازمند PR #181) |
| skip مرئی gate | 1 (PR-title env) | 1 (PR-title env) | صادقانه، نه pass |

## 4. نتیجهٔ نهایی ممیزی

- **تکرارپذیری اثبات شد:** از صفر (بدون هیچ node_modules/venv) → همهٔ ۲۳ مرحله exit 0.
- **نسخهٔ اصلاح‌شده پایدار است:** رفع B-1/B-2 بعد از wipe و نصب تازه هم پابرجاست (گیت 17/0).
- **بدون Regressions:** هیچ تستی نسبت به baseline قرمزتر نشد؛ هیچ شکست جدیدی ظاهر نشد.
- **بلوکرهای شناخته‌شده دست‌نخورده و صادقانه باقی ماندند:** hermes 3 high (PR #181) · استقرار زنده/Gateway زنده/ims-cloud/ims-room (BLK-1..8) · 1 skip مرئی.
- **Verdict تغییری نمی‌کند:** `PARTIALLY OPERATIONAL` — مسیر محلی دوباره با شواهد تازه تأیید شد؛ مسیر ابری همچنان BLOCKED.

شواهد: تمام لاگ‌های `artifacts/quality/rerun-*.log`، `artifacts/verification/rerun-*.log`، `artifacts/audit/rerun-environment-doctor.txt`.
