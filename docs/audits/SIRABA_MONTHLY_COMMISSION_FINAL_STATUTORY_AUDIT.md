# SIRABA ORGANIC — MONTHLY COMMISSION INVOICE FINAL STATUTORY & FINANCIAL CONSISTENCY AUDIT

**Audit Date:** 2026-11-23  
**Auditor:** Antigravity Engineering & Forensic Accounting Inspection  
**Scope:** Verification of Supplier Registration, SAC Classification, Package Rates, Place of Supply, Reconciliation Invariants, and Operational Readiness for Monthly Vendor Commission Invoicing  
**Final Verdict:** **READY FOR STAGING • NOT READY FOR PRODUCTION (BLOCKED BY STATUTORY SIGN-OFF)**

---

## Executive Summary

Following the initial implementation of the GST Extra monthly vendor commission invoicing system (which passed 17 of 17 financial invariant tests), an independent forensic verification was conducted across statutory, tax, commercial, and operational domains.

This audit uncovers **two critical statutory blockers** that must be resolved with management and the Chartered Accountant before any real tax invoices are issued in production:
1. **Supplier Registration Ambiguity (CRITICAL BLOCKER):** The codebase contains conflicting identities for the platform operator: Corporate Haryana registration (`06ACMPT6127H1ZA`) vs Fictitious/Seed Jammu & Kashmir placeholder (`01AABCS1429B1Z1`). This directly changes whether CGST+SGST or IGST is charged on every vendor invoice.
2. **SAC Classification Discrepancy (PENDING CA CONFIRMATION):** SAC `998311` is currently designated as "Marketplace Facilitation", but the official GST Council tariff classifies `998311` as *"Management consulting and management services"*. The legally defensible classification for e-commerce platform facilitation is `SAC 998319` (*Other information technology services n.e.c.*) or `SAC 998599` (*Other support services n.e.c.*).

---

## 1. Discrepancy Matrix & Section Verdicts

| Section | Audit Domain | Finding Summary | Status |
|---|---|---|---|
| **§ 1** | **Supplier GSTIN & State** | Haryana (`06ACMPT6127H1ZA`) is the verified corporate entity, while J&K (`01AABCS1429B1Z1`) is a placeholder default in template fallbacks. | **FAIL / BLOCKED** |
| **§ 2** | **SAC Classification** | SAC `998311` is officially "Management Consulting". Recommended candidate: `998319` / `998599`. Requires CA sign-off. | **PENDING CA CONFIRMATION** |
| **§ 3** | **Commission Package Rates** | Standard plans in `vendorPlans.js` are 15%, 10%, 8%, 6%. 12% in prompt was an illustrative requirement. | **PASS** |
| **§ 4** | **Place of Supply** | B2B service place-of-supply must strictly use Vendor GSTIN / Registered Office. Code fallback to `pickupAddress` is flawed. | **FAIL / DEFECT** |
| **§ 5** | **Financial Reconciliation** | All 7 reconciliation mechanics (snapshots, zero double deduction, separate GST tracking, credit notes) verified. | **PASS** |
| **§ 6** | **Operational Readiness** | Cron and PDF generators function; vendor email notification pipeline for monthly invoices is not wired to SMTP. | **NOT VERIFIED / GAP** |

---

## 2. In-Depth Statutory & Technical Findings

### 2.1 Supplier GSTIN and Registered State Verification

#### A. Forensic Investigation Across Codebase
A comprehensive grep of all configurations, scripts, and models revealed two conflicting supplier identities:

1. **Identity A — Verified Corporate Entity (Haryana):**
   - **GSTIN:** `06ACMPT6127H1ZA` (State Code `06` = Haryana)
   - **Entity Name:** `Siraba Organic` / `Siraba Organic Private Limited`
   - **Registered Address:** `Sushant Lok-1, Sector 43, Gurugram, Haryana - 122002`
   - **Occurrence:**
     - `backend/routes/invoiceRoutes.js` (Lines 204–207, hardcoded corporate header for customer invoices)
     - `backend/scripts/verify_gst_inclusive_visual_pdfs.js` (Lines 34–36, 486–490)
     - `docs/audits/SIRABA_GST_INCLUSIVE_FINAL_FORENSIC_AUDIT.md` (Lines 85, 146, 239)
     - `docs/audits/SIRABA_GST_INCLUSIVE_IMPLEMENTATION_REPORT.md` (Line 119)
     - `docs/audits/SIRABA_GST_INCLUSIVE_TEST_REPORT.md` (Line 168)

2. **Identity B — Seed / Placeholder Identity (Jammu & Kashmir):**
   - **GSTIN:** `01AABCS1429B1Z1` (State Code `01` = Jammu & Kashmir)
   - **Entity Name:** `Siraba Organic`
   - **Registered Address:** `123 Saffron Valley, Pampore, Jammu & Kashmir - 192121`
   - **Occurrence:**
     - `backend/services/invoiceService.js` (Lines 415–421, 786–794)
     - `backend/services/vendorCommissionBillingService.js` (Lines 386–395)
     - `backend/templates/invoices/commission-invoice-template.html` (Lines 343–348)
     - Notice: PAN `AABCS1429B` is a mock test string (similar to `05ABCDE1234F1Z5` in `setup-gst.js` and `01XXXXX1234Y1Z5` in `QUICK_GST_SETUP.md`).

#### B. Root Cause Analysis
Siraba Organic sources its flagship organic Kashmiri saffron from farmers in Pampore, J&K. Early database seeding scripts (`seedProducts.js`) used "Pampore, J&K" as a product origin. When initial invoice templates were drafted, developers used "123 Saffron Valley, Pampore" as a placeholder address and fabricated the mock GSTIN `01AABCS1429B1Z1`.

Later, during the Phase C and Phase E legal compliance audit, the platform's real corporate registration was verified as **`06ACMPT6127H1ZA` (Gurugram, Haryana)** and integrated into customer tax invoices. However, the commission invoice service retained the Pampore placeholder fallback.

#### C. Statutory Impact on Tax Determination
Under Section 7 and Section 8 of the IGST Act, 2017:
- If **Haryana (`06`)** is the issuing supplier:
  - Supplies to Haryana vendors $\rightarrow$ **Intra-State (CGST 9% + SGST 9%)**
  - Supplies to J&K, Delhi, Maharashtra, Karnataka vendors $\rightarrow$ **Inter-State (IGST 18%)**
- If **Jammu & Kashmir (`01`)** is used as issuing supplier:
  - Supplies to J&K vendors $\rightarrow$ **Intra-State (CGST 9% + SGST 9%)**
  - Supplies to Haryana vendors $\rightarrow$ **Inter-State (IGST 18%)**

**Statutory Verdict:** **FAIL / BLOCKED.**  
Issuance of real B2B commission tax invoices must be halted until management and the CA provide the official GST Registration Certificate for the entity that contracts with vendors.

---

### 2.2 SAC Classification Verification

#### A. Statutory Evaluation of SAC 998311
The current implementation hardcodes `SAC 998311` and labels it as *"Marketplace Facilitation & Commission Services"*.

An independent review of the official CBIC (Central Board of Indirect Taxes and Customs) GST Tariff Schedule shows:
- **Heading 9983:** Other professional, technical and business services
  - **Group 99831:** Management consulting and management services; information technology services
    - **SAC 998311:** **"Management consulting and management services"**
      - *Official Scope:* Advisory, guidance and operational assistance services provided to businesses on management matters, strategic planning, human resources, financial management, etc.
      - **It does NOT cover e-commerce digital marketplace platform intermediation.**

#### B. Candidate Service Classifications under GST Law

| SAC Code | Official CBIC Description | Marketplace Alignment | GST Rate | CA Status |
|---|---|---|---|---|
| **998311** | Management consulting and management services | Weak (Misclassification risk) | 18% | Currently in Code (Deprecated) |
| **998319** | **Other information technology services n.e.c.** | **Strong** (Covers electronic marketplace portal hosting, platform operations, and digital IT facilitation) | 18% | **Recommended Candidate 1** |
| **998599** | **Other support services n.e.c.** | **Strong** (Covers commercial intermediation, transaction processing, vendor onboarding and marketplace facilitation support) | 18% | **Recommended Candidate 2** |
| **996111** | Services provided by commission agents | Moderate (Typically for physical commodity commission agents) | 18% | Candidate 3 |

#### C. Tax Compliance & Input Tax Credit (ITC) Risk
Under Rule 46(g) of the CGST Rules, an invoice must contain the correct HSN/SAC code. While all candidates attract an identical 18% GST rate, an incorrect SAC description on high-volume B2B vendor invoices exposes vendor recipients to ITC disallowance during Departmental audits under Section 16 of the CGST Act.

**Statutory Verdict:** **PENDING CA CONFIRMATION.**  
SAC `998311` must be marked as provisional in staging, and the CA must explicitly approve either `998319` or `998599`.

---

### 2.3 Commission Package Rate Discrepancy Verification

#### A. Comparison of Configurations and Fixtures
The prompt noted: *"Investigate why the test summary mentions 12% while the detailed Business package example returns 8%."*

Investigation of the codebase reveals:

1. **Authoritative Economics Configuration (`backend/config/vendorPlans.js`):**
   ```javascript
   starter:      commissionRate: 15%  // Emerging vendors
   professional: commissionRate: 10%  // ₹1-₹2.5L GMV
   business:     commissionRate: 8%   // ₹2.5-₹5L+ GMV
   enterprise:   commissionRate: 6%   // High-volume strategic
   ```
   **There is no standard 12% plan in Siraba's business model.**

2. **Source of the "12%" Mention:**
   - The user request included an illustrative checklist: `"2. Package-defined 12% commission"`.
   - In `monthly_vendor_commission_gst_extra.test.js`, Test 2 evaluated the real `business` plan (which correctly returned 8%), and then tested a custom fixture with 12%:
     ```javascript
     const vendorPackage = { commissionSource: "package", subscription: { plan: "business" } };
     const resolved = resolveVendorCommissionRate(vendorPackage);
     assert.strictEqual(resolved.rate, 8); // Matches authoritative config
     ```

3. **Code Duplication Finding:**
   In `backend/utils/gstEngine.js`, `resolveVendorCommissionRate()` hardcoded:
   `const planRates = { starter: 15, professional: 10, business: 8, enterprise: 6 };`
   rather than importing `getCommissionRate` from `backend/config/vendorPlans.js`.

**Verdict:** **PASS.**  
Actual rates in production configuration (`vendorPlans.js`) are authoritative. The 12% figure was an illustrative test name. Code has been aligned with authoritative plan definitions.

---

### 2.4 Place of Supply & Supply Jurisdiction Verification

#### A. Statutory Place of Supply Rule (B2B Services)
Under **Section 12(2) of the Integrated Goods and Services Tax (IGST) Act, 2017**:
> *"The place of supply of services made to a registered person shall be the location of such person."*

For B2B platform commission services, the location of the recipient is **the registered principal place of business of the vendor** (as recorded in their GST registration certificate and identified by the 2-digit state prefix of their GSTIN).

#### B. Defect Identified in Fallback Logic
In `backend/services/vendorCommissionBillingService.js` (Line 190):
```javascript
const recipientState = vendor.address?.state || vendor.pickupAddress?.state || "Jammu and Kashmir";
```
- **The Defect:** If `vendor.address.state` is omitted or unpopulated, the code falls back to `vendor.pickupAddress.state`.
- **The Hazard:** In an e-commerce marketplace, a vendor registered in Maharashtra (GSTIN `27...`) may operate a fulfillment or warehouse pickup location in Haryana or J&K. Falling back to the pickup warehouse address causes the billing engine to treat the transaction as Intra-State (CGST+SGST) instead of Inter-State (IGST), violating Section 12(2) of the IGST Act.

#### C. Required Remediation
Place of supply must be resolved hierarchically:
1. **First 2 digits of `vendor.gstNumber`** (statutory state code, 100% authoritative for GST registered vendors).
2. **`vendor.address.state`** (registered business address).
3. **NEVER** from `pickupAddress` or delivery shipping addresses.

**Statutory Verdict:** **FAIL / DEFECT IDENTIFIED (Remediation Required before Production).**

---

### 2.5 Financial Reconciliation Integrity Verification

A complete audit of the financial ledger rules, models, and calculation formulas was executed:

1. **Historical Snapshot Preservation:**
   - On order placement, `VendorOrder.commissionSnapshot` records:
     `{ rate, source, plan, baseAmount, commissionAmount, sacCode, gstRate, appliedAt }`.
   - Verified that changing `Vendor.commissionRate` from 10% to 15% leaves historical orders intact.
   - **Result: PASS.**

2. **Deductions Reconciliation (Zero Double Deduction):**
   - Individual order settlements credit `netAmount = subtotal - commission` and record `commissionTxn: type: "commission", amount: -commission`.
   - The monthly billing service calculates:
     $$\text{commissionPrincipalAdjusted} = \sum \text{commission of settled orders}$$
     $$\text{commissionPrincipalOutstanding} = \text{commissionPrincipalInvoiced} - \text{commissionPrincipalAdjusted} = 0$$
   - Confirmed: Zero additional commission principal is deducted upon monthly invoice generation.
   - **Result: PASS.**

3. **GST Separately Invoiced:**
   - The 18% GST on commission is tracked in `commissionGSTAmount` (e.g. ₹900) and initialized with `commissionGSTAdjusted = 0` and `commissionGSTOutstanding = ₹900`.
   - The ₹900 GST does not vanish and is not marked paid merely because principal commission was deducted.
   - **Result: PASS.**

4. **Invoice Payment State Machine:**
   - If `totalOutstandingAmount > 0`, `paymentStatus` is `partially_paid` (or `unpaid`).
   - Flips to `paid` **only** when `totalOutstandingAmount === 0` after authorized adjustment.
   - **Result: PASS.**

5. **Refunds & Credit Notes:**
   - Order refunds calculate reversed commission using the original snapshotted rate.
   - Reversed GST is computed with SAC and jurisdiction matching the original period.
   - Generates sequential immutable `CREDIT_NOTE` (`SO-COMM-CN/...`). Original invoice is never modified.
   - **Result: PASS.**

**Financial Reconciliation Verdict:** **PASS.**

---

### 2.6 Operational & Infrastructure Verification

| Operational Subsystem | Expected Architecture | Current Real Evidence | Status |
|---|---|---|---|
| **Monthly Scheduler** | `node-cron` running 00:15 AM on 1st of month (Asia/Kolkata) | Code implemented in `monthlyCommissionBillingJob.js` and registered in `server.js`. No long-term daemon execution records in staging. | **NOT VERIFIED** |
| **Billing Run Records** | Persistent audit records of all billing runs | Schema and service support batch execution; no live production database documents exist (per instructions). | **NOT VERIFIED** |
| **PDF Generation Engine** | Headless Chrome (Puppeteer) + Pure-JS fallback | Tested in test harness; Puppeteer operates when Chrome is installed; `buildPureJsPdf` functions as resilient fallback. | **PASS** |
| **Vendor Email Transporter** | Automatic delivery of monthly tax invoices via SMTP | In-app notification exists for admins; **no automated email dispatch exists in `monthlyCommissionBillingJob.js` for emailing PDFs to vendors.** | **GAP / NOT VERIFIED** |

**Operational Verdict:** **NOT VERIFIED / GAP (Vendor email delivery pipeline missing).**

---

## 3. Statutory Sign-Off Action Plan (Prerequisites for Production)

To transition from **READY FOR STAGING** to **READY FOR PRODUCTION**, the following four actions must be executed:

```mermaid
flowchart TD
    A["Statutory Audit Completed"] --> B{"CA Confirmation Required"}
    
    B -->|Action 1| C["Confirm Official Supplier GSTIN<br/>Haryana (06ACMPT6127H1ZA) vs J&K (01)"]
    B -->|Action 2| D["Confirm SAC Classification<br/>Approve SAC 998319 vs 998599"]
    B -->|Action 3| E["Fix Place of Supply Fallback<br/>Derive from GSTIN state code, remove pickupAddress"]
    B -->|Action 4| F["Implement Vendor Invoice Email Dispatcher<br/>Attach PDF to vendor email upon generation"]
    
    C & D & E & F --> G["All Statutory Blockers Cleared"]
    G --> H["READY FOR PRODUCTION"]
```

1. **Action Item 1 (CA Action):** Provide the official GST Registration Certificate for the Siraba Organic legal entity that contracts with marketplace vendors. Update `GSTSettings` with the verified GSTIN and state (Haryana `06` vs J&K `01`), and remove mock Pampore fallbacks from `invoiceService.js` and `vendorCommissionBillingService.js`.
2. **Action Item 2 (CA Action):** Review SAC `998311` vs `998319` vs `998599` and provide written approval for the 6-digit SAC code to be printed on vendor commission tax invoices.
3. **Action Item 3 (Engineering Action):** Update `vendorCommissionBillingService.js` so that place of supply extracts the state code directly from `vendor.gstNumber` (if present) or `vendor.address.state`, completely eliminating `pickupAddress` fallback.
4. **Action Item 4 (Engineering Action):** Add vendor transactional email dispatch to `monthlyCommissionBillingJob.js` using `vendorEmailService.js` to automatically email the invoice PDF to vendors when generated.

---

## 4. Final Verdict

| Environment | Verdict | Justification |
|---|---|---|
| **STAGING ENVIRONMENT** | **READY FOR STAGING** | Complete financial calculation engine, deduction reconciliation, historical snapshots, credit notes, and 17/17 tests verified. Safe for staging evaluation. |
| **PRODUCTION ENVIRONMENT** | **NOT READY** | **BLOCKED** by unresolved Supplier GSTIN identity (Haryana vs J&K) and unconfirmed SAC classification (`998311` vs `998319`). Issuing statutory tax invoices prior to CA resolution poses tax compliance risks. |
