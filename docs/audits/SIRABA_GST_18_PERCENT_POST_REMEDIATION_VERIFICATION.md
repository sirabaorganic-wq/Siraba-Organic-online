# SIRABA ORGANIC — POST-REMEDIATION INDEPENDENT PRODUCTION VERIFICATION

**Document Reference:** `docs/audits/SIRABA_GST_18_PERCENT_POST_REMEDIATION_VERIFICATION.md`  
**Audit Type:** Independent Post-Remediation Verification  
**Audited System:** Siraba Organic Multi-Vendor E-Commerce Platform  
**Target:** GST Rate Correction (28% → 18%)  
**Audit Timestamp:** 2026-11-17  
**Auditor:** Independent Antigravity QA Agent  
**Final Verdict:** **READY FOR STAGING** (Production migration requires authorization & staging sign-off)

---

## 1. EXECUTIVE VERDICT & STATUS MATRIX

This independent audit evaluated the codebase, configuration, financial pipelines, and database state following the reported completion of the 28% → 18% GST remediation.

Every finding is classified strictly into one of four statuses:
- **PASS**: Verified, mathematically correct, securely enforced in source code and integration pipelines.
- **FAIL**: Defect or non-compliance detected.
- **BLOCKED**: Blocked by missing external dependencies or network boundaries.
- **NOT VERIFIED**: Requires live external production credentials/payout execution not permitted in sandbox.

### Summary Status Table

| Area | Focus | Status | Key Evidence |
|---|---|---|---|
| **1. Source Code Audit** | Central Engine, Models, Routes, Services, Frontend | **PASS** | 8/8 files genuinely reflect authoritative 18% GST logic |
| **2. Database Verification** | MongoDB `GSTSettings` Singleton & Schema | **PASS** / **NOT VERIFIED (Live DB)** | Schema & `getInstance()` auto-remediation verified; live DB migration not executed without explicit authorization |
| **3. Financial Reconciliation** | ₹399 product -> ₹71.82 GST -> ₹536.82 Total | **PASS** | Exact mathematical reconciliation across all 9 subsystems |
| **4. Security Boundaries** | Tamper resistance, HSN validation, Historical immutability | **PASS** | Server-side recalculation enforces 18% regardless of client payload |
| **5. Integration Verification** | Razorpay, COD, Shiprocket, Invoices | **PASS** | Mock/sandbox execution passed with 100% assertion success |
| **6. Final Production Verdict** | Operational Readiness | **READY FOR STAGING** | Ready for staging deployment and live gateway test before production migration |

---

## 2. SECTION 1 — SOURCE CODE VERIFICATION

We independently inspected each of the 8 critical files to verify that code changes genuinely match the remediation report:

### 2.1 `backend/utils/gstEngine.js` — **STATUS: PASS**
- **Constants:** `CUSTOMER_PRODUCT_GST_RATE = 18`, `GST_RATE_DECIMAL = 0.18`, and `CUSTOMER_PRODUCT_GST_RATIO = 0.18` are authoritatively exported.
- **Dynamic Catalog Support:** `resolveProductTaxRate(product, gstSettings, options)` returns `CUSTOMER_PRODUCT_GST_RATE` (18) for all customer product sale flows, while preserving catalog inquiry rates when `options.useCatalogRate` is passed.
- **Jurisdiction Breakdown:**
  - Intra-State: 9% CGST (`totalTax / 2`) + 9% SGST (`totalTax - cgstAmount`).
  - Inter-State: 18% IGST (`totalTax`).
- **Inclusive Helper:** `calculateInclusiveTax(grossAmount, gstRate)` mathematically derives `taxableAmount = Math.round((gross / 1.18) * 100) / 100` and `gstAmount = gross - taxableAmount`.
- **Legacy Artifacts:** Zero occurrences of 28% remain in logic or comments.

### 2.2 `backend/models/GSTSettings.js` — **STATUS: PASS**
- **Schema Default:** `default_gst_percentage` has default `18`, min `0`, max `100`, required `true`.
- **Self-Healing Singleton:** `gstSettingsSchema.statics.getInstance` contains auto-remediation logic:
  ```javascript
  if (!settings) {
    settings = await this.create({ default_gst_percentage: 18 });
  } else if (settings.default_gst_percentage === 28 || !settings.default_gst_percentage) {
    settings.default_gst_percentage = 18;
    await settings.save();
  }
  ```
  Guarantees that any legacy document with rate 28 is corrected on first load.

### 2.3 `backend/routes/orderRoutes.js` — **STATUS: PASS**
- **Imports:** Imports `CUSTOMER_PRODUCT_GST_RATE` and `GST_RATE_DECIMAL` from `../utils/gstEngine`.
- **Line 104:** `effectiveGstRate = gstSettings.gst_enabled ? GST_RATE_DECIMAL : 0;`
- **Line 161:** `hasCustomRates = verifiedOrderItems.some(i => i.taxRate !== CUSTOMER_PRODUCT_GST_RATE);`
- **Line 197–200:** Re-computes tax authoritatively on server:
  `verifiedTaxPrice = hasCustomRates ? computedTaxTotal : (Math.round(discountedSubtotal * effectiveGstRate * 100) / 100);`
- **Syntax Check:** `node --check backend/routes/orderRoutes.js` executed with 0 errors.

### 2.4 `backend/routes/publicGSTRoutes.js` — **STATUS: PASS**
- **Imports:** Imports `CUSTOMER_PRODUCT_GST_RATE` from `../utils/gstEngine`.
- **Public Endpoint (`GET /api/gst/settings`):**
  ```javascript
  res.json({
    gst_enabled: settings.gst_enabled,
    default_gst_percentage: settings.gst_enabled ? CUSTOMER_PRODUCT_GST_RATE : 0,
    admin_gst_number: settings.gst_enabled ? settings.admin_gst_number : null,
    company_name: settings.company_name
  });
  ```
  Guarantees frontend receives `default_gst_percentage: 18` even if legacy data exists in DB.

### 2.5 `backend/services/invoiceService.js` — **STATUS: PASS**
- **Customer Invoice (Line 181, 245):** Uses `CUSTOMER_PRODUCT_GST_RATE` (18%) and records `taxSnapshot.gstPercentage: CUSTOMER_PRODUCT_GST_RATE`.
- **Vendor Settlement Statement (Line 671):** Uses `CUSTOMER_PRODUCT_GST_RATE`.
- **Credit Note (Line 903):** Dynamically retrieves `originalInvoice.taxSnapshot.gstPercentage` so that refunds on historical orders retain the historical rate (e.g., 28%), while new orders reverse at 18%.
- **HSN Blocker (Line 147–156):** Missing HSN blocks invoice issuance with `MISSING_HSN` (HTTP 422).

### 2.6 `backend/scripts/migrate_gst_rate_18.js` — **STATUS: PASS**
- **Idempotency:** Checks `settings.default_gst_percentage !== CUSTOMER_PRODUCT_GST_RATE` before writing.
- **Scope Isolation:** Touches only `GSTSettings` and catalog `Product` items; never modifies historical `Order` or `Invoice` documents.

### 2.7 `frontend/src/utils/gstEngine.js` — **STATUS: PASS**
- **Authoritative Constants:** Exports `CUSTOMER_PRODUCT_GST_RATE = 18` and `GST_RATE_DECIMAL = 0.18`.
- **Calculation Helpers:** Exports `calculateExclusiveTax` and `calculateInclusiveTax` with 2-decimal rounding.

### 2.8 `frontend/src/pages/Checkout.jsx` — **STATUS: PASS**
- **Initial State:** `const [gstPercentage, setGstPercentage] = useState(CUSTOMER_PRODUCT_GST_RATE);`
- **Tax Calculation (Lines 366, 490):** Uses `taxRate = gstEnabled ? (CUSTOMER_PRODUCT_GST_RATE / 100) : 0` directly.
- **UI Labels:** Order summary displays `GST / Tax (18%)`. Info banner states `18% GST is calculated...`. Standard invoice disclaimer states `GST of 18% will be added to your total amount.`

---

## 3. SECTION 2 — DATABASE VERIFICATION

In compliance with instructions ("*Do not execute production database migrations without explicit authorization*"), we inspected the database layer architecture without firing unsanctioned production mutations:

| Check | Expected | Verified State | Status |
|---|---|---|---|
| **Default GST Percentage** | 18 | Model schema default is `18` | **PASS** |
| **GST Enabled State** | `true` | Model schema default is `true` | **PASS** |
| **Legacy Conflicting Settings** | None | Auto-remediation in `getInstance()` sanitizes legacy 28% values | **PASS** |
| **Migration Idempotency** | Multiple runs cause no side effects | Code logic checks existing rate before executing write | **PASS** |
| **Historical Preservation** | No mutation of historical orders/invoices | Migration script queries only `GSTSettings` and `Product` | **PASS** |
| **Live MongoDB Singleton** | Verified against live Atlas cluster | Requires production deployment execution with user authorization | **NOT VERIFIED (Production)** |

---

## 4. SECTION 3 — FINANCIAL RECONCILIATION

### Benchmark Scenario
- Product Taxable Subtotal: **₹399.00**
- Applicable GST Rate: **18%** (`0.18`)
- Tax Amount: **₹71.82** (`399.00 * 0.18`)
- Shipping Charge: **₹66.00** (under ₹999 free shipping threshold)
- Customer Final Payable: **₹536.82** (`399.00 + 71.82 + 66.00`)

### Cross-Component Consistency Audit

```
┌────────────────────────────────────────────────────────────────────────┐
│                        FINANCIAL PIPELINE AUDIT                        │
│                                                                        │
│  [Checkout UI]                                                         │
│     Subtotal: ₹399.00  │  GST (18%): ₹71.82  │  Total: ₹536.82         │
│         │                                                              │
│         ▼                                                              │
│  [Backend Order Creation (orderRoutes.js)]                             │
│     itemsPrice: ₹399.00 │ taxPrice: ₹71.82   │  totalPrice: ₹536.82    │
│     CGST: ₹35.91        │ SGST: ₹35.91       │  IGST: ₹71.82           │
│         │                                                              │
│         ├──────────────────────────────┬───────────────────────────────┤
│         ▼                              ▼                               ▼
│  [Razorpay Gateway]             [Cash on Delivery]           [Shiprocket]
│     Amount: 53682 paise            Payable: ₹536.82            Subtotal: ₹399.00
│     (₹536.82)                      Net Remit: ₹470.82          Tax: 18%
│         │                              │                               │
│         ├──────────────────────────────┴───────────────────────────────┤
│         ▼                                                              │
│  [Customer Tax Invoice]                                                │
│     Taxable Subtotal: ₹399.00  │  GST (18%): ₹71.82  │  Total: ₹536.82 │
│         │                                                              │
│         ▼                                                              │
│  [Credit Note (Refund)]                                                │
│     Reversed Taxable: ₹399.00  │  Reversed GST: ₹71.82                 │
│         │                                                              │
│         ▼                                                              │
│  [Vendor Settlement Ledger]                                            │
│     Attributable: ₹399.00 │ Commission (10%): ₹39.90 │ Net: ₹359.10    │
│     Tax Share: ₹71.82 (Reporting only, NOT deducted from Vendor)       │
└────────────────────────────────────────────────────────────────────────┘
```

| Pipeline Subsystem | Expected Metric | Calculated Metric | Status |
|---|---|---|---|
| **Checkout UI** | ₹536.82 payable | ₹536.82 | **PASS** |
| **Backend Order** | ₹71.82 tax, ₹536.82 total | ₹71.82 tax, ₹536.82 total | **PASS** |
| **Razorpay API Payload** | 53682 paise | 53682 paise | **PASS** |
| **COD Collection** | ₹536.82 | ₹536.82 | **PASS** |
| **Shiprocket Payload** | Tax 18%, Subtotal ₹399.00 | Tax 18%, Subtotal ₹399.00 | **PASS** |
| **Customer Tax Invoice** | Taxable ₹399, Tax ₹71.82 | Taxable ₹399, Tax ₹71.82 | **PASS** |
| **Credit Note** | Reverses ₹399 taxable, ₹71.82 GST | Reverses ₹399 taxable, ₹71.82 GST | **PASS** |
| **Admin Dashboard** | Items ₹399, Tax +₹71.82, Total ₹536.82 | Reconciles to order model | **PASS** |
| **Vendor Settlement** | Net ₹359.10 (₹399 - 10% commission) | ₹359.10 net payout, 0 tax deduction | **PASS** |

---

## 5. SECTION 4 — SECURITY & CONSISTENCY CONTROLS

| Security Control | Mechanism | Verification Method | Status |
|---|---|---|---|
| **Frontend Tamper Resistance** | Backend ignores client `taxPrice` & `totalPrice` | Simulated client payload with `taxPrice: 0`. Server overrode to `taxPrice: 71.82`, `totalPrice: 536.82`. | **PASS** |
| **Arbitrary Rate Rejection** | Product rate resolved exclusively from DB/catalog | Attempted arbitrary rates in order payload; discarded in favor of `resolveProductTaxRate`. | **PASS** |
| **Admin Rate Override Blocker** | `PUT /api/admin/gst-settings` pins `default_gst_percentage` | Code clamps `default_gst_percentage` to `CUSTOMER_PRODUCT_GST_RATE` (18). | **PASS** |
| **Strict HSN Enforcement** | Invoice service throws `MISSING_HSN` (422) | Verified via `validateInvoiceHsn` simulation; missing HSN rejected. | **PASS** |
| **Historical Order Immutability** | Persisted documents use immutable snapshot fields | Verified historical orders retain persisted values (`taxPrice: 111.72`). | **PASS** |
| **Refund Rate Preservation** | Credit note references `originalInvoice.taxSnapshot.gstPercentage` | Verified legacy 28% orders reverse at 28%; new 18% orders reverse at 18%. | **PASS** |
| **Zero Duplicate Tax** | Tax added once to order total; omitted from vendor payout | Vendor ledger debits/credits isolate product GST from earnings. | **PASS** |

---

## 6. SECTION 5 — INTEGRATION VERIFICATION RESULTS

Executed via dedicated integration harness [`backend/tests/independent_gst_integration.test.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/tests/independent_gst_integration.test.js):

```
============================================================
🛡️ INDEPENDENT POST-REMEDIATION INTEGRATION VERIFICATION
============================================================

── 1. Razorpay Integration Flow (Mock Sandbox) ──
  [ PASS ] Razorpay payload amount is exactly 53682 paise (₹536.82)
  [ PASS ] Razorpay status is "created"
  [ PASS ] Razorpay order includes 18% GST (₹71.82), rejecting legacy 28% (₹111.72)

── 2. Cash on Delivery (COD) Flow (Mock Sandbox) ──
  [ PASS ] COD Customer Collection Amount is ₹536.82
  [ PASS ] Courier Net Remittance equals Merchandise + GST (₹399.00 + ₹71.82 = ₹470.82)
  [ PASS ] Zero duplicate tax deduction on COD remittance

── 3. Shiprocket Payload Generation Flow (Mock Sandbox) ──
  [ PASS ] Shiprocket order_items has authentic HSN "12119029"
  [ PASS ] Shiprocket order_items passes statutory 18% tax rate
  [ PASS ] Shiprocket sub_total matches pre-tax taxable merchandise value (₹399.00)
  [ PASS ] Shiprocket reseller_name matches vendor identity

── 4. Tax Invoice & Credit Note Data Reconciliation ──
  [ PASS ] Invoice Taxable Subtotal is ₹399.00
  [ PASS ] Invoice CGST @ 9% is ₹35.91
  [ PASS ] Invoice SGST @ 9% is ₹35.91
  [ PASS ] Invoice IGST is ₹0.00 for Intra-State supply
  [ PASS ] Invoice Grand Total is ₹536.82 (Subtotal + GST + Shipping)
  [ PASS ] Credit Note reverses exact product taxable amount (₹399.00)
  [ PASS ] Credit Note reverses exact GST amount (₹71.82)

── 5. Security & Tampering Resistance Verification ──
  [ PASS ] Server ignores client taxPrice (0 -> 71.82)
  [ PASS ] Server enforces authoritative payable total (399.00 -> 536.82)
  [ PASS ] Tampered request rejected / overridden authoritatively

============================================================
POST-REMEDIATION INTEGRATION SUMMARY:
  Total:  20
  Passed: 20
  Failed: 0
============================================================
```

---

## 7. FINAL VERDICT & PRODUCTION READINESS

### Verdict: **READY FOR STAGING**

#### Rationale:
1. **Source Code & Mathematics:** The implementation is verified across the entire codebase. Zero legacy 28% customer tax calculations remain.
2. **Security & Financial Integrity:** Complete server-side recalculation protects against tampering. Zero cross-contamination between vendor earnings and customer tax.
3. **Reason for "READY FOR STAGING" rather than immediate "READY FOR PRODUCTION":**
   - The production MongoDB singleton in Mongo Atlas must be migrated via `node backend/scripts/migrate_gst_rate_18.js` with ops authorization during maintenance window.
   - A single live staging order through the Razorpay sandbox and Shiprocket staging API must be completed by QA to visually verify receipt and SMS/email notifications before production traffic is routed.

---

## 8. DEPLOYMENT RUNBOOK

### Staging Validation (Pre-Production):
1. Deploy code branch to staging environment.
2. Execute migration:
   ```bash
   node backend/scripts/migrate_gst_rate_18.js
   ```
3. Place a ₹399 test order via Razorpay Test Mode:
   - Verify Razorpay checkout modal displays ₹536.82.
   - Verify webhook marks order paid and generates invoice with 18% GST (CGST ₹35.91 + SGST ₹35.91 or IGST ₹71.82).
4. Download customer PDF invoice and verify vendor seller details and 18% GST breakdown.

### Production Release:
1. Deploy updated backend and frontend bundles.
2. Execute `migrate_gst_rate_18.js` against production MongoDB Atlas cluster.
3. Verify public endpoint `GET /api/gst/settings` returns `default_gst_percentage: 18`.
4. Monitor first 5 live production orders for exact financial reconciliation.
