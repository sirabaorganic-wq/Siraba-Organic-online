# SIRABA ORGANIC — GST-INCLUSIVE PRICING ARCHITECTURE IMPLEMENTATION REPORT

**Author:** Antigravity Autonomous Systems Engineering Team  
**Date:** 21 November 2026  
**Status:** COMPLETED & VERIFIED  
**Repository Branch:** `production-update`  
**Target Environment:** Staging & Production Ready  

---

## 1. Executive Summary

In response to the client-approved business requirement, Siraba Organic's pricing architecture has been completely restructured from a tax-exclusive model (where 18% GST was added on top of catalog prices) to a **100% GST-inclusive pricing model**.

### Authoritative Business Rule:
- **All customer-facing listed product prices and shipping charges are GST-inclusive.**
- If a product is listed at ₹399, the customer pays exactly **₹399.00** for that product.
- If standard shipping of ₹66 is applicable, the customer pays exactly **₹465.00** (₹399 + ₹66).
- Embedded GST is mathematically extracted from the inclusive listed prices for statutory disclosure, invoicing, accounting, and ITC eligibility.
- **GST is NEVER added on top of listed catalog prices.**

---

## 2. Mathematical Foundation & Extraction Formulas

Under the GST-inclusive pricing architecture:

### 2.1 Product Pricing
For any gross inclusive product price $P$ and GST rate $r$:
$$\text{Taxable Value } (T_p) = \text{Round}\left(\frac{P}{1 + r / 100}, 2\right)$$
$$\text{Embedded GST } (G_p) = \text{Round}(P - T_p, 2)$$

- **Intra-State Supply:**
  $$\text{CGST} = \text{Round}\left(\frac{G_p}{2}, 2\right), \quad \text{SGST} = \text{Round}(G_p - \text{CGST}, 2)$$
- **Inter-State Supply:**
  $$\text{IGST} = G_p$$

### 2.2 Shipping Charges
For any gross customer shipping charge $S$ and shipping GST rate $r_s$ (18% under SAC 996812):
$$\text{Shipping Taxable Value } (T_s) = \text{Round}\left(\frac{S}{1 + r_s / 100}, 2\right)$$
$$\text{Shipping Embedded GST } (G_s) = \text{Round}(S - T_s, 2)$$

### 2.3 Customer Payable
For an order with discounted subtotal $P_{\text{net}}$ and shipping $S$:
$$\text{Customer Payable} = \text{Round}(P_{\text{net}} + S, 2)$$
$$\text{Additional Tax Charged to Customer} = ₹0.00$$

---

## 3. Standard Financial Reconciliation Example (₹399 Product + ₹66 Shipping)

| Financial Component | Exclusive Architecture (REJECTED) | Inclusive Architecture (CURRENT / AUTHORITATIVE) |
|---|---|---|
| **Listed Product Price** | ₹399.00 | ₹399.00 |
| **Product Taxable Value** | ₹399.00 | **₹338.14** |
| **Product GST (18%)** | +₹71.82 (added on top) | **₹60.86 (embedded)** |
| **Customer Shipping Charge** | ₹66.00 | ₹66.00 |
| **Shipping Taxable Value** | ₹66.00 | **₹55.93** |
| **Shipping GST (18%)** | +₹11.88 (added on top) | **₹10.07 (embedded)** |
| **Total Order Taxable Value** | ₹465.00 | **₹394.07** |
| **Total Disclosed GST** | +₹83.70 | **₹70.93 (embedded)** |
| **Customer Grand Total Payable** | **₹548.70 / ₹576.72 (FAILED)** | **₹465.00 (EXACT / PASSED)** |

---

## 4. Modified Files & System Components

### 4.1 Centralized GST Engines
1. **`backend/utils/gstEngine.js`**
   - Implemented `calculateInclusiveTax(grossAmount, gstRate)`: Reverse-extracts taxable and embedded tax.
   - Updated `calculateLineItemTax`: Default parameter `isInclusive = true` with exact cent rounding. Preserved backward compatibility for historical records via `isInclusive: false`.
   - Implemented `calculateShippingTaxBreakdown`: Extracts embedded shipping GST under SAC 996812.
   - Implemented `calculateOrderTaxBreakdown`: Aggregates order-level inclusive financial reconciliations and statutory tax splits.
   - Enhanced `normalizeState`: Corrected alphanumeric normalization for variations such as `'J&K'`.

2. **`frontend/src/utils/gstEngine.js`**
   - Synchronized client-side functions (`calculateInclusiveTax`, `calculateShippingTaxBreakdown`, `calculateOrderTaxBreakdown`).
   - Ensures identical penny-matching between browser calculations and backend pricing engines.

### 4.2 Checkout & Frontend Flow
3. **`frontend/src/pages/Checkout.jsx`**
   - Updated `handlePlaceOrder` and render scope:
     ```javascript
     const totalPrice = Math.round((discountedSubtotal + shippingPrice) * 100) / 100;
     ```
   - Replaced additive tax display (`+₹111.72`) with embedded disclosure:
     `GST / Tax (18% Included): ₹...` (Zero extra added to total).
   - Updated GST Invoicing info banner to clearly state that all prices and shipping charges are GST-inclusive.
   - Updated Standard Invoice disclaimer to confirm vendor GST number and embedded tax breakdown are provided with zero extra charge.

### 4.3 Order Creation & Payment Gateways
4. **`backend/routes/orderRoutes.js`**
   - Verified Order calculation enforces:
     ```javascript
     const verifiedTotalPrice = Math.round((discountedSubtotal + verifiedShippingPrice) * 100) / 100;
     ```
   - `verifiedTaxPrice` stores the embedded tax extracted from the inclusive order items for reporting and statutory compliance, never added to `verifiedTotalPrice`.
   - VendorOrder line items, subtotals, and settlements use authentic inclusive line totals.

5. **`backend/controllers/paymentController.js` & Razorpay Integration**
   - Validated order amount strictly equals `order.totalPrice` (e.g., ₹465.00 = 46500 paise).
   - Idempotent order validation prevents client-side price tampering.

### 4.4 Tax Invoices & Customer PDF Generation
6. **`backend/services/invoiceService.js`**
   - In `getOrCreateCustomerInvoiceForVendorOrder` and `getOrCreateCustomerInvoice`:
     - Line items processed with `isInclusive: true`.
     - `grandTotal = Math.round((subtotal - discountAmount + shippingPrice) * 100) / 100`.
     - `shippingSnapshot` stores complete shipping tax schedule (`taxableAmount`, `gstRate`, `gstAmount`, `cgstAmount`, `sgstAmount`, `igstAmount`).
     - `totalsSnapshot` stores complete cumulative embedded tax and taxable values.
   - In `createCreditNote`:
     - Reversed taxable amount and reversed GST accurately derived from original inclusive refund amounts.

7. **`backend/routes/invoiceRoutes.js`**
   - Constructed rich Handlebars context supporting 11-column item table, dedicated shipping tax breakdown schedule, and statutory totals.

8. **`backend/templates/invoices/invoice-template.html`**
   - Redesigned into an enterprise-grade Indian GST Tax Invoice:
     - **Top Header:** Siraba Organic Corporate Identity, Registered Office (Sushant Lok-1, Sector 43, Gurugram, Haryana - 122002), Corporate GSTIN (`06ACMPT6127H1ZA`), email, invoice number, date, order references.
     - **Supplier / Seller Card:** Dedicated vendor details (Vendor Legal Name, trade name, address, state code, Vendor GSTIN).
     - **Bill-To & Ship-To Cards:** Customer destination details and Buyer GSTIN (if provided).
     - **11-Column Items Table:** `S.No.`, `Product Description`, `HSN Code`, `Qty`, `Price (Inclusive)`, `Taxable Value`, `Rate`, `CGST`, `SGST`, `IGST`, `Total (₹)`.
     - **Dedicated Shipping Schedule:** SAC 996812 shipping charge, taxable value, and tax split.
     - **Financial Summary Box:** Gross Subtotal, Discounts, Total Taxable Value, Embedded CGST/SGST/IGST breakdown, and Grand Total.
     - **Statutory CA Declaration:** Explicit disclosure confirming prices are GST-inclusive and taxes are disclosed separately for statutory reporting.

### 4.5 Shipping Integration
9. **`backend/services/shiprocketService.js`**
   - Shipment payload sends authentic inclusive selling prices, authentic HSN codes, and 18% tax rate.
   - Preserves complete alignment with customer invoices and order records.

---

## 5. Security & Financial Safeguards

1. **Tamper Prevention:**
   - Frontend cannot manipulate tax rates or totals. Backend recalculates all prices authoritatively from the database catalog.
2. **Double-Tax Prevention:**
   - Mathematical assertions verify:
     $$\text{Customer Payable} - (\text{Discounted Subtotal} + \text{Shipping}) = ₹0.00$$
3. **Historical Order Preservation:**
   - Historical orders and invoices in MongoDB remain untouched.
   - The GST engine maintains backwards-compatible branches (`isInclusive: false`) for legacy audit trails.
4. **Mandatory HSN Enforcement:**
   - Tax invoice issuance strictly checks for authentic HSN codes on every product. Missing HSN aborts invoice generation with HTTP 400.

---

## 6. Verification Status

- **Automated Test Suite:** `backend/tests/run_tests.js` (18 of 18 test scenarios passed).
- **Invoice Template Test:** Verified with Handlebars compilation and DOM text assertions.
- **Client Build:** Production bundle compiled successfully with zero syntax errors.
