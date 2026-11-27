# SIRABA ORGANIC — GST-INCLUSIVE PRICING ARCHITECTURE & TAX INVOICE REDESIGN AUDIT

**Document Reference:** `docs/audits/SIRABA_GST_INCLUSIVE_ARCHITECTURE_AUDIT.md`  
**Date:** November 21, 2026  
**Status:** APPROVED FOR ARCHITECTURAL REMEDIATION  
**Project:** Siraba Organic E-Commerce Platform  
**Target Milestone:** Transition from Tax-Exclusive (GST Added On Top) to Statutory Tax-Inclusive (Embedded GST Extraction) & Tax Invoice Redesign  

---

## 1. EXECUTIVE SUMMARY & CLIENT DIRECTIVE

### 1.1 Business Context & Client Directive
Under the previous implementation, the platform operated on a **tax-exclusive** pricing model: when a product was cataloged at ₹399, the checkout and backend order engine added 18% GST (₹71.82) on top of the listed price, causing the customer to pay ₹470.82 (or ₹536.82 with ₹66 shipping).

The client has **explicitly rejected** this tax-exclusive approach:
> **"NEW BUSINESS RULE: ALL DISPLAYED PRODUCT PRICES ARE GST-INCLUSIVE.**  
> If a product is listed for ₹399, the customer pays ₹399 for that product. GST must be extracted from the existing listed price and displayed as a breakup on the platform-generated tax invoice.  
> GST must NEVER be added on top of an already GST-inclusive listed product price.  
> The same inclusive-pricing principle applies to shipping charges displayed to customers: applicable shipping GST must be extracted from the shipping amount rather than added again."

### 1.2 Core Architectural Principles
1. **Listed Price = Customer Payable for Goods:** A product listed at ₹399 charges exactly ₹399 to the customer. No additional GST line may increase the customer payable.
2. **Displayed Shipping = Customer Payable for Shipping:** A displayed shipping fee of ₹66 charges exactly ₹66 to the customer. Embedded tax is extracted, never appended.
3. **Combined Customer Payable:** ₹399 (product) + ₹66 (shipping) = **₹465.00**. (Zero additional tax added).
4. **Authoritative Reverse Tax Extraction:**
   $$\text{Taxable Value} = \text{Round}\left(\frac{\text{Gross Amount}}{1 + \frac{\text{GST Rate}}{100}}, 2\right)$$
   $$\text{Embedded GST} = \text{Gross Amount} - \text{Taxable Value}$$
5. **Two-Tier Invoice Architecture:**
   - **Header Tier:** Official Siraba Organic platform identity, logo, registered corporate address, corporate GSTIN, corporate email, and invoice metadata.
   - **Supplier / Seller Tier:** Authentic Vendor partner identity, trade name, registered warehouse address, vendor state code, and vendor statutory GSTIN.
   - **Customer Tier:** Separate Bill-To and Ship-To address blocks with customer GSTIN when claiming ITC.
   - **Itemized Table (11 Columns):** S.No., Product Description, HSN Code, Quantity, Listed Price (Inclusive), Taxable Value, GST Rate, CGST, SGST, IGST, and Total.
   - **Shipping Breakdown & Financial Summary:** Separate disclosure of shipping gross, taxable value, and embedded tax, culminating in an unambiguous grand total matching customer payment with statutory declaration.

---

## 2. COMPREHENSIVE ARCHITECTURE & COMPONENT AUDIT

### 2.1 Centralized GST Engines
| Component | Existing Implementation | Identified Defect / Exclusive Logic | Required Inclusive Remediation |
|---|---|---|---|
| `backend/utils/gstEngine.js` | `calculateLineItemTax` takes `taxableAmount` and calculates `totalTax = taxableAmount * (rate/100)`. `calculateOrderTaxBreakdown` computes `taxableAmount = itemGross - itemDiscount`. | Treats catalog price as net taxable subtotal; adds tax on top of product prices. | Redesign line-item and order calculators to treat catalog prices as gross inclusive amounts; extract taxable subtotal via `gross / (1 + rate/100)`; compute embedded tax via `gross - taxable`. Introduce `calculateShippingTaxBreakdown` and `calculateProductTaxBreakdown`. |
| `frontend/src/utils/gstEngine.js` | Contains `CUSTOMER_PRODUCT_GST_RATE = 18` and `calculateExclusiveTax`. | `calculateExclusiveTax` adds `safeTaxable * 0.18` on top. | Make `calculateInclusiveTax` the primary authoritative helper; deprecate exclusive tax additions in client calculations. |

### 2.2 Frontend Cart & Checkout Flows
| Component | Existing Implementation | Identified Defect / Exclusive Logic | Required Inclusive Remediation |
|---|---|---|---|
| `frontend/src/pages/Checkout.jsx` (L364–L374) | `const taxPrice = Math.round(discountedSubtotal * taxRate * 100) / 100; const totalPrice = Math.round((discountedSubtotal + taxPrice + shippingPrice) * 100) / 100;` | Adds `taxPrice` directly to `totalPrice`. For ₹399 + ₹66, sets `totalPrice` = ₹536.82. | Redesign: `totalPrice = discountedSubtotal + shippingPrice` (₹465.00). Extract embedded product tax and embedded shipping tax for disclosure only. |
| `frontend/src/pages/Checkout.jsx` (L958, L1055, L1191–L1214) | Info banners state *"18% GST is calculated and charged on all orders"*, *"GST of 18% will be added to your total amount"*, and Order Summary renders `+₹taxPrice` increasing total. | Misinforms customers that tax is an additional surcharge; charges tax on top. | Remove all "+GST" surcharges from the total; update notices to state *"All displayed prices include applicable GST"*; display embedded tax breakdown transparently without inflating total. |
| `frontend/src/context/CartContext.jsx` | Calculates `getCartTotal()` as `item.price * item.quantity`. | Accurate as gross subtotal, but cart summaries must clarify that prices are GST-inclusive. | Clarify inclusive nature in cart display. |

### 2.3 Backend Order Creation & Validation
| Component | Existing Implementation | Identified Defect / Exclusive Logic | Required Inclusive Remediation |
|---|---|---|---|
| `backend/routes/orderRoutes.js` (L152–L209) | `verifiedTaxPrice = hasCustomRates ? computedTaxTotal : Math.round(discountedSubtotal * effectiveGstRate * 100) / 100;` | Computes tax on top of `discountedSubtotal`. | Reverse extract tax from `discountedSubtotal`: `taxableAmount = Math.round((discountedSubtotal / (1 + effectiveGstRate)) * 100) / 100`, `verifiedTaxPrice = discountedSubtotal - taxableAmount`. |
| `backend/routes/orderRoutes.js` (L300–L311) | `const verifiedTotalPrice = Math.round((discountedSubtotal + verifiedTaxPrice + verifiedShippingPrice) * 100) / 100;` | Double counts tax by adding `verifiedTaxPrice` to `discountedSubtotal`. | Set `verifiedTotalPrice = Math.round((discountedSubtotal + verifiedShippingPrice) * 100) / 100`. |
| `backend/routes/orderRoutes.js` (L380–L437) | `vItem.taxableAmount` and `vLineTax` calculated on top of `vItem.price`. | Overstates taxable values in vendor orders. | Extract line-item taxable amounts from inclusive unit prices. |

### 2.4 Payment Gateways (Razorpay & Cash on Delivery)
| Component | Existing Implementation | Identified Defect / Exclusive Logic | Required Inclusive Remediation |
|---|---|---|---|
| `backend/controllers/paymentController.js` | `validatedAmount = localOrder.totalPrice;` passes order total in paise to Razorpay. | Passed exclusive total (₹536.82). | Because `localOrder.totalPrice` becomes ₹465.00, Razorpay order amount automatically reconciles to ₹465.00 (46500 paise). |
| `backend/jobs/orderExpiryQueue.js` & Webhooks | Verifies payment against `order.totalPrice`. | Tied to `totalPrice`. | Automatically stays in sync with inclusive `totalPrice`. |
| COD Processing in `backend/routes/orderRoutes.js` | Sets `totalPrice` as COD collectable amount. | Expected exclusive total. | COD collection amount matches exact inclusive customer payable (₹465.00). |

### 2.5 Tax Invoices & Credit Notes
| Component | Existing Implementation | Identified Defect / Exclusive Logic | Required Inclusive Remediation |
|---|---|---|---|
| `backend/services/invoiceService.js` (L175–L217) | `taxableSubtotal = subtotal - discountAmount; grandTotal = taxableSubtotal + taxPrice + shippingPrice;` | Inflates customer invoice by adding tax to gross subtotal. | Calculate `productTaxable = subtotal / (1 + rate)`, `productTax = subtotal - productTaxable`, `shippingTaxable = shipping / (1 + shipRate)`, `grandTotal = subtotal + shipping - discount`. |
| `backend/templates/invoices/invoice-template.html` | Header shows only Vendor brand name with Siraba in tiny footnote; table has only 8 columns; no separate shipping tax breakdown; no statutory inclusive declaration. | Violates Phase 6 design requirements: lacks Siraba Organic company header, lacks 11-column tax breakdown, lacks shipping tax schedule. | Complete template redesign: Siraba Organic company header at top with logo and corporate GSTIN; dedicated Supplier / Seller card below; Bill To / Ship To cards; 11-column itemized product table; separate shipping tax breakdown; statutory disclosure statement. |
| `backend/routes/invoiceRoutes.js` | Maps invoice document fields into Handlebars context. | Mapped exclusive totals (`+taxPrice`). | Map inclusive totals, embedded tax splits, and shipping tax breakdown. |
| Credit Notes (`backend/services/invoiceService.js` L865–L1015) | Reverses `originalInvoice.totalsSnapshot` and line items. | Must correctly reverse embedded tax without recalculating historical exclusive invoices. | Enforce that credit notes mirror the original invoice's exact tax model: new inclusive orders reverse embedded tax; old exclusive orders retain historical exclusive snapshots. |

### 2.6 Shipping & Shiprocket Integration
| Component | Existing Implementation | Identified Defect / Exclusive Logic | Required Inclusive Remediation |
|---|---|---|---|
| `backend/services/shiprocketService.js` | Passes `sub_total: vendorOrder.subtotal`, `selling_price: item.price`, `tax: effectiveTaxRate`. | Passes gross prices. | Shiprocket `selling_price` is the inclusive price, matching courier declared value and invoice gross. Ensure invoice payload taxable and tax rates reconcile. |
| Shipping GST Classification | Shipping charge was passed as flat ₹66 without embedded tax decomposition. | Customer shipping charge must be GST-inclusive. | Shipping charge of ₹66 has embedded GST extracted: Taxable ₹55.93, GST ₹10.07 at 18% SAC 9968/Courier Service rate. Free shipping threshold (₹999) remains unaffected. |

---

## 3. FINANCIAL CALCULATION COMPARISON: OLD VS. NEW

### Standard Test Case: 1 x ₹399.00 Product + ₹66.00 Shipping Charge (18% Illustrative GST)

```
========================================================================================
METRIC                             OLD (EXCLUSIVE)                NEW (INCLUSIVE - CLIENT RULE)
========================================================================================
Listed Product Price               ₹399.00                        ₹399.00
Product Taxable Value              ₹399.00                        ₹338.14  (= ₹399 / 1.18)
Product Embedded GST               —                              ₹60.86   (= ₹399 - ₹338.14)
  - CGST @ 9% (Intra-state)        ₹35.91 (added on top)          ₹30.43   (embedded)
  - SGST @ 9% (Intra-state)        ₹35.91 (added on top)          ₹30.43   (embedded)
  - IGST @ 18% (Inter-state)       ₹71.82 (added on top)          ₹60.86   (embedded)
Product Surcharge Added to User    +₹71.82                        +₹0.00   (ZERO ADDED TAX)
Product Amount Paid by Customer    ₹470.82                        ₹399.00  (EXACT LISTED PRICE)
----------------------------------------------------------------------------------------
Listed Shipping Charge             ₹66.00                         ₹66.00
Shipping Taxable Value             ₹66.00                         ₹55.93   (= ₹66 / 1.18)
Shipping Embedded GST              —                              ₹10.07   (= ₹66 - ₹55.93)
  - CGST @ 9% (Intra-state)        —                              ₹5.04    (embedded)
  - SGST @ 9% (Intra-state)        —                              ₹5.03    (embedded)
  - IGST @ 18% (Inter-state)       —                              ₹10.07   (embedded)
Shipping Surcharge Added to User   +₹0.00                         +₹0.00
Shipping Amount Paid by Customer   ₹66.00                         ₹66.00   (EXACT DISPLAYED CHARGE)
----------------------------------------------------------------------------------------
TOTAL TAX ADDED ON TOP             +₹71.82                        ₹0.00
FINAL CUSTOMER PAYABLE             ₹536.82                        ₹465.00  (₹399 + ₹66)
Razorpay Charge Amount             ₹536.82 (53682 paise)          ₹465.00  (46500 paise)
COD Collection Amount              ₹536.82                        ₹465.00
========================================================================================
```

---

## 4. PROPOSED MODIFICATIONS & IMPLEMENTATION PLAN

### Phase 2: Centralized GST Calculation Helpers (`gstEngine.js`)
1. Implement authoritative inclusive helpers:
   - `calculateInclusiveTax(grossAmount, gstRate)`
   - `calculateProductTaxBreakdown({ grossAmount, hsnCode, supplierState, customerState, gstRate })`
   - `calculateShippingTaxBreakdown({ grossShippingAmount, shippingTaxRate, supplierState, customerState })`
   - `calculateOrderTaxBreakdown({ items, shippingPrice, discountAmount, supplierState, customerState, gstSettings })`
2. Maintain half-and-half CGST/SGST rounding guarantee:
   $$\text{cgstAmount} = \text{Round}\left(\frac{\text{totalTax}}{2}, 2\right), \quad \text{sgstAmount} = \text{totalTax} - \text{cgstAmount}$$
3. Support dynamic HSN classification while upholding the client's 18% default rate.

### Phase 3: Shipping Inclusive Pricing Engine
1. Decompose gross customer shipping charges into taxable base and embedded tax.
2. Ensure free shipping threshold (₹999) checks inclusive product subtotal.

### Phase 4: Frontend Checkout Redesign (`Checkout.jsx` & `gstEngine.js`)
1. Remove `+taxPrice` from customer payable calculation.
2. In Order Summary:
   - Subtotal: `formatPrice(subtotal)` (Inclusive)
   - Shipping: `formatPrice(shippingPrice)` (Inclusive)
   - Total: `formatPrice(subtotal - discount.amount + shippingPrice)`
   - Informational tax disclosure: *"Includes ₹XX.XX applicable GST"* (No plus sign).
3. Update GST claim information banner and toggle description.

### Phase 5: Backend Order & Payment Re-engineering (`orderRoutes.js` & `paymentController.js`)
1. Re-calculate embedded tax from validated product prices and inclusive shipping.
2. Persist comprehensive tax snapshot on `Order` and `VendorOrder`:
   - `itemsPrice`: Gross product price (inclusive)
   - `taxPrice`: Total embedded tax (product embedded tax + shipping embedded tax)
   - `shippingPrice`: Gross shipping price (inclusive)
   - `totalPrice`: `itemsPrice - discountAmount + shippingPrice`
   - `taxBreakdown`: Line-item and shipping-level breakdowns.
3. Validate Razorpay and COD order amounts against inclusive `totalPrice`.

### Phase 6: Tax Invoice Template Redesign (`invoice-template.html`, `invoiceService.js`, `invoiceRoutes.js`)
1. **Header:** Siraba Organic logo, company details, Corporate GSTIN (`06ACMPT6127H1ZA` / GSTSettings), registered office address, invoice number, date, order ID.
2. **Supplier Details Box:** Vendor legal name, trade name, registered warehouse address, vendor GSTIN, state and state code.
3. **Buyer Details Box:** Customer name, phone, billing address, shipping address, place of supply, and customer GSTIN.
4. **Product Table (11 Columns):**
   `[S.No] | [Product Description] | [HSN Code] | [Qty] | [Listed Price (Incl.)] | [Taxable Value] | [GST Rate] | [CGST] | [SGST] | [IGST] | [Total]`
5. **Shipping Tax Table / Row:**
   Shipping Gross Amount, Shipping Taxable Value, Shipping GST Rate, CGST/SGST or IGST, Total.
6. **Financial Summary Box:**
   Product Gross, Product Taxable Subtotal, Embedded Product GST, Shipping Gross, Shipping Taxable, Embedded Shipping GST, Discount, Final Amount.
7. **Statutory Declaration:**
   *"Prices displayed in this invoice are inclusive of applicable GST. The tax components are disclosed separately for transparency and statutory reporting."*

### Phase 7: Historical Orders, Refunds & Credit Notes Protection
1. Do not mutate or recalculate historical orders.
2. Credit notes must inspect `originalInvoice.taxSnapshot`: if the original was tax-exclusive, reverse historical amounts; if inclusive, reverse inclusive amounts.

### Phase 8: Vendor Accounting & Settlement Reconciliation
1. Vendor gross attribution is based on inclusive merchandise subtotal minus commission.
2. Embedded tax is retained by the vendor (statutory supplier) for filing in GSTR-1 / GSTR-3B.
3. Platform commission is invoiced under SAC 998311 with 18% GST.

---

## 5. AUDIT CONCLUSION & READINESS
The architectural strategy outlined herein strictly addresses the client's rejection of exclusive pricing, eliminates customer price inflation, maintains statutory GST compliance, and establishes a clear document hierarchy distinguishing the platform operator from the statutory vendor supplier.

Proceeding to Phase 2 (Centralized Inclusive Pricing Engine) and subsequent implementation phases.
