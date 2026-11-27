/**
 * ============================================================================
 * SIRABA ORGANIC — GST & TAX CALCULATION ENGINE (INCLUSIVE PRICING MODEL)
 * File: backend/utils/gstEngine.js
 * ============================================================================
 *
 * Implements authoritative Indian GST rules for GST-INCLUSIVE pricing:
 * 1. Product/Category rate resolution (0%, 5%, 12%, 18% - Default 18%)
 * 2. Inclusive tax extraction: Gross Amount already contains embedded GST.
 *    Taxable Value = Gross / (1 + Rate/100)
 *    Embedded GST = Gross - Taxable Value
 * 3. Supply Jurisdiction: Intra-State (CGST + SGST) vs Inter-State (IGST)
 * 4. Exact line-item calculation and decimal precision without floating-point drift
 * 5. Shipping inclusive pricing: shipping charge contains embedded shipping GST.
 * 6. Symmetric discount allocation and statutory tax reconciliation
 * 7. ZERO additional tax added on top of customer listed prices.
 */

'use strict';

/**
 * Standardize Indian state names for comparison.
 * Handles common abbreviations and spelling variations.
 */
function normalizeState(state) {
  if (!state || typeof state !== 'string') return '';
  const s = state
    .trim()
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  
  const stateMap = {
    'jk': 'jammu and kashmir',
    'j and k': 'jammu and kashmir',
    'jandk': 'jammu and kashmir',
    'jammu and kashmir': 'jammu and kashmir',
    'kashmir': 'jammu and kashmir',
    'dl': 'delhi',
    'nct of delhi': 'delhi',
    'delhi': 'delhi',
    'ka': 'karnataka',
    'karnataka': 'karnataka',
    'mh': 'maharashtra',
    'maharashtra': 'maharashtra',
    'tn': 'tamil nadu',
    'tamil nadu': 'tamil nadu',
    'up': 'uttar pradesh',
    'uttar pradesh': 'uttar pradesh',
    'wb': 'west bengal',
    'west bengal': 'west bengal',
    'pb': 'punjab',
    'punjab': 'punjab',
    'hr': 'haryana',
    'haryana': 'haryana',
    'hp': 'himachal pradesh',
    'himachal pradesh': 'himachal pradesh',
    'uk': 'uttarakhand',
    'uttarakhand': 'uttarakhand',
    'rj': 'rajasthan',
    'rajasthan': 'rajasthan',
    'gj': 'gujarat',
    'gujarat': 'gujarat',
    'mp': 'madhya pradesh',
    'madhya pradesh': 'madhya pradesh',
    'ap': 'andhra pradesh',
    'andhra pradesh': 'andhra pradesh',
    'ts': 'telangana',
    'tg': 'telangana',
    'telangana': 'telangana',
    'kl': 'kerala',
    'kerala': 'kerala',
    'or': 'odisha',
    'odisha': 'odisha',
    'orissa': 'odisha',
    'br': 'bihar',
    'bihar': 'bihar',
    'as': 'assam',
    'assam': 'assam',
    'ga': 'goa',
    'goa': 'goa',
  };

  return stateMap[s] || s;
}

/**
 * Get 2-digit Indian GST State Code from state name or code.
 *
 * @param {string} state State name or abbreviation
 * @returns {string} 2-digit state code (e.g. '01', '07', '29') or empty string
 */
function getStateCode(state) {
  if (!state || typeof state !== 'string') return '';
  const trimmed = state.trim();
  if (/^\d{2}$/.test(trimmed)) return trimmed;

  const norm = normalizeState(trimmed);
  const codeMap = {
    'jammu and kashmir': '01',
    'himachal pradesh': '02',
    'punjab': '03',
    'chandigarh': '04',
    'uttarakhand': '05',
    'haryana': '06',
    'delhi': '07',
    'rajasthan': '08',
    'uttar pradesh': '09',
    'bihar': '10',
    'sikkim': '11',
    'arunachal pradesh': '12',
    'nagaland': '13',
    'manipur': '14',
    'mizoram': '15',
    'tripura': '16',
    'meghalaya': '17',
    'assam': '18',
    'west bengal': '19',
    'jharkhand': '20',
    'odisha': '21',
    'chhattisgarh': '22',
    'madhya pradesh': '23',
    'gujarat': '24',
    'daman and diu': '26',
    'dadra and nagar haveli': '26',
    'maharashtra': '27',
    'andhra pradesh': '37',
    'karnataka': '29',
    'goa': '30',
    'lakshadweep': '31',
    'kerala': '32',
    'tamil nadu': '33',
    'puducherry': '34',
    'andaman and nicobar islands': '35',
    'telangana': '36',
    'ladakh': '38',
  };

  return codeMap[norm] || '';
}

/**
 * Determine if a transaction is Inter-State (IGST) or Intra-State (CGST + SGST).
 *
 * @param {string} supplierState State of the supplier / dispatch origin
 * @param {string} customerState State of customer delivery address
 * @returns {{ isInterState: boolean, supplierState: string, customerState: string }}
 */
function determineJurisdiction(supplierState, customerState) {
  const normSupplier = normalizeState(supplierState || 'Jammu and Kashmir');
  const normCustomer = normalizeState(customerState || 'Jammu and Kashmir');

  const isInterState = normSupplier !== normCustomer;

  return {
    isInterState,
    supplierState: supplierState || 'Jammu and Kashmir',
    customerState: customerState || 'Jammu and Kashmir',
  };
}

// ============================================================================
// AUTHORITATIVE GST CONSTANTS
// ============================================================================
const CUSTOMER_PRODUCT_GST_RATE = 18; // Default 18% GST per client business instruction
const GST_RATE_DECIMAL = 0.18;
const CUSTOMER_PRODUCT_GST_RATIO = 0.18;
const DEFAULT_SHIPPING_GST_RATE = 18; // Courier / transport service GST rate (SAC 9968)
const DEFAULT_COMMISSION_SAC_CODE = '998311'; // Other information technology services / facilitation
const DEFAULT_SERVICE_COMMISSION_GST_RATE = 18; // Applicable service GST on platform commission

/**
 * Resolve the applicable GST rate for a product.
 * Supports dynamic product-level / category-level / HSN-level rates if configured,
 * with fallback to authoritative default rate (18%).
 *
 * @param {object} product Product document or snapshot
 * @param {object} [gstSettings] GSTSettings singleton
 * @param {object} [options] Options: { useCatalogRate: boolean }
 * @returns {number} Effective GST percentage (e.g. 18, 12, 5, 0)
 */
function resolveProductTaxRate(product, gstSettings = null, options = {}) {
  if (gstSettings && gstSettings.gst_enabled === false) {
    return 0;
  }

  // 1. Explicit product-level GST rate
  if (product && typeof product.gstRate === 'number' && !isNaN(product.gstRate)) {
    return product.gstRate;
  }
  if (product && typeof product.taxRate === 'number' && !isNaN(product.taxRate)) {
    return product.taxRate;
  }

  // 2. Category-based rate from GSTSettings
  if (product && product.category && gstSettings && Array.isArray(gstSettings.category_gst_rates)) {
    const catMatch = gstSettings.category_gst_rates.find(
      (c) => c.category && c.category.toLowerCase() === product.category.toLowerCase()
    );
    if (catMatch && typeof catMatch.gst_percentage === 'number') {
      return catMatch.gst_percentage;
    }
  }

  // 3. Global default percentage from GSTSettings
  if (gstSettings && typeof gstSettings.default_gst_percentage === 'number') {
    return gstSettings.default_gst_percentage;
  }

  // 4. Fallback to authoritative default 18%
  return CUSTOMER_PRODUCT_GST_RATE;
}

/**
 * Calculate GST-inclusive price breakdown for a gross amount.
 * For gross amounts where GST is already included.
 *
 * Example:
 * ₹399 @ 18%:
 *   taxableAmount = Round(399 / 1.18, 2) = ₹338.14
 *   gstAmount = 399 - 338.14 = ₹60.86
 *
 * @param {number} grossAmount Total price including GST
 * @param {number} [gstRate=CUSTOMER_PRODUCT_GST_RATE] GST percentage
 * @returns {{ grossAmount: number, taxableAmount: number, gstAmount: number, gstRate: number }}
 */
function calculateInclusiveTax(grossAmount, gstRate = CUSTOMER_PRODUCT_GST_RATE) {
  const safeGross = Math.max(0, Math.round(Number(grossAmount || 0) * 100) / 100);
  const safeRate = Math.max(0, Number(gstRate !== undefined && gstRate !== null ? gstRate : CUSTOMER_PRODUCT_GST_RATE));
  
  if (safeRate === 0) {
    return {
      grossAmount: safeGross,
      taxableAmount: safeGross,
      gstAmount: 0,
      gstRate: 0,
    };
  }

  const rateDecimal = safeRate / 100;
  const taxableAmount = Math.round((safeGross / (1 + rateDecimal)) * 100) / 100;
  const gstAmount = Math.round((safeGross - taxableAmount) * 100) / 100;

  return {
    grossAmount: safeGross,
    taxableAmount,
    gstAmount,
    gstRate: safeRate,
  };
}

/**
 * Calculate line item tax breakdown.
 * In the new GST-inclusive pricing model (isInclusive: true, default):
 * - unitPrice and lineTotal are GST-inclusive.
 * - Taxable value is reverse-extracted: (lineTotal - discount) / (1 + rate/100).
 * - Total tax is embedded: (lineTotal - discount) - taxableValue.
 * - CGST + SGST === totalTax for intra-state supplies.
 *
 * Backwards compatibility: If isInclusive === false, computes exclusive tax.
 *
 * @param {object} params
 * @param {number} [params.grossAmount] Total line gross amount including tax
 * @param {number} [params.unitPrice] Unit price
 * @param {number} [params.quantity=1] Quantity
 * @param {number} [params.discount=0] Discount allocated to line
 * @param {number} [params.taxableAmount] Pre-computed taxable amount (if supplied)
 * @param {number} [params.gstRate] GST rate percentage
 * @param {number} [params.taxRate] Alias for gstRate
 * @param {boolean} [params.isInterState=false] Whether supply is inter-state
 * @param {boolean} [params.isInclusive=true] Whether price is GST-inclusive (default: true)
 * @returns {object} Tax calculation breakdown
 */
function calculateLineItemTax({
  grossAmount,
  taxableAmount,
  unitPrice,
  quantity = 1,
  discount = 0,
  gstRate,
  taxRate,
  isInterState = false,
  isInclusive = true,
}) {
  const effectiveGstRate = gstRate !== undefined && gstRate !== null
    ? Number(gstRate)
    : (taxRate !== undefined && taxRate !== null ? Number(taxRate) : CUSTOMER_PRODUCT_GST_RATE);
  const safeRate = Math.max(0, effectiveGstRate);
  const safeDiscount = Math.max(0, Math.round(Number(discount || 0) * 100) / 100);

  let lineGross = 0;
  let netGross = 0;
  let safeTaxable = 0;
  let totalTax = 0;

  if (isInclusive) {
    // GST-INCLUSIVE PRICING MODEL
    if (grossAmount !== undefined) {
      lineGross = Math.max(0, Math.round(Number(grossAmount || 0) * 100) / 100);
    } else if (unitPrice !== undefined) {
      lineGross = Math.round(Number(unitPrice || 0) * Number(quantity || 1) * 100) / 100;
    } else if (taxableAmount !== undefined) {
      // If taxableAmount was supplied, gross = taxable * (1 + rate/100)
      safeTaxable = Math.max(0, Math.round(Number(taxableAmount || 0) * 100) / 100);
      lineGross = Math.round(safeTaxable * (1 + safeRate / 100) * 100) / 100;
    }

    netGross = Math.max(0, Math.round((lineGross - safeDiscount) * 100) / 100);

    if (safeRate === 0) {
      safeTaxable = netGross;
      totalTax = 0;
    } else {
      safeTaxable = Math.round((netGross / (1 + safeRate / 100)) * 100) / 100;
      totalTax = Math.round((netGross - safeTaxable) * 100) / 100;
    }
  } else {
    // LEGACY TAX-EXCLUSIVE PRICING MODEL (PRESERVED FOR HISTORICAL ORDERS)
    if (taxableAmount !== undefined) {
      safeTaxable = Math.max(0, Math.round(Number(taxableAmount || 0) * 100) / 100);
      lineGross = Math.round((safeTaxable + safeDiscount) * 100) / 100;
    } else {
      const baseSubtotal = Math.round(Number(unitPrice || 0) * Number(quantity || 1) * 100) / 100;
      safeTaxable = Math.max(0, Math.round((baseSubtotal - safeDiscount) * 100) / 100);
      lineGross = baseSubtotal;
    }
    netGross = safeTaxable;
    totalTax = Math.round(safeTaxable * (safeRate / 100) * 100) / 100;
  }

  if (isInterState) {
    return {
      subtotal: lineGross,
      grossAmount: lineGross,
      discount: safeDiscount,
      netGross,
      taxableAmount: safeTaxable,
      gstRate: safeRate,
      taxRate: safeRate,
      totalTax,
      taxAmount: totalTax,
      isInterState: true,
      cgstRate: 0,
      cgstAmount: 0,
      sgstRate: 0,
      sgstAmount: 0,
      igstRate: safeRate,
      igstAmount: totalTax,
      isInclusive,
    };
  } else {
    // Intra-State: Split into equal CGST and SGST
    const halfRate = safeRate / 2;
    const cgstAmount = Math.round((totalTax / 2) * 100) / 100;
    const sgstAmount = Math.round((totalTax - cgstAmount) * 100) / 100;

    return {
      subtotal: lineGross,
      grossAmount: lineGross,
      discount: safeDiscount,
      netGross,
      taxableAmount: safeTaxable,
      gstRate: safeRate,
      taxRate: safeRate,
      totalTax,
      taxAmount: totalTax,
      isInterState: false,
      cgstRate: halfRate,
      cgstAmount,
      sgstRate: halfRate,
      sgstAmount,
      igstRate: 0,
      igstAmount: 0,
      isInclusive,
    };
  }
}

/**
 * Calculate Product Tax Breakdown for a single product gross amount.
 *
 * @param {object} params
 * @param {number} params.grossAmount Gross product price (inclusive)
 * @param {string} [params.hsnCode] HSN code
 * @param {string} [params.supplierState] Origin state
 * @param {string} [params.customerState] Destination state
 * @param {number} [params.gstRate=CUSTOMER_PRODUCT_GST_RATE] GST rate
 * @returns {object} Line item tax breakdown
 */
function calculateProductTaxBreakdown({
  grossAmount = 0,
  hsnCode = '',
  supplierState = 'Jammu and Kashmir',
  customerState = 'Jammu and Kashmir',
  gstRate = CUSTOMER_PRODUCT_GST_RATE,
}) {
  const { isInterState } = determineJurisdiction(supplierState, customerState);
  const lineTax = calculateLineItemTax({
    grossAmount,
    quantity: 1,
    discount: 0,
    gstRate,
    isInterState,
    isInclusive: true,
  });

  return {
    hsnCode: (hsnCode || '').trim(),
    ...lineTax,
    supplierState,
    customerState,
  };
}

/**
 * Calculate Shipping Tax Breakdown for customer shipping charge.
 * Customer shipping charge is GST-INCLUSIVE.
 *
 * Example:
 * Gross shipping = ₹66.00 @ 18% (SAC 9968):
 *   Taxable = ₹55.93
 *   Embedded GST = ₹10.07
 *   Customer pays exactly ₹66.00.
 *
 * @param {object} params
 * @param {number} params.grossShippingAmount Total customer shipping charge
 * @param {number} [params.shippingTaxRate=18] Shipping GST rate (SAC 9968 default 18%)
 * @param {string} [params.supplierState] Origin state
 * @param {string} [params.customerState] Destination state
 * @returns {object} Shipping tax breakdown
 */
function calculateShippingTaxBreakdown({
  grossShippingAmount,
  shippingPrice,
  shippingTaxRate,
  gstRate,
  isInterState: callerIsInterState,
  supplierState = 'Jammu and Kashmir',
  customerState = 'Jammu and Kashmir',
}) {
  const amount = grossShippingAmount !== undefined ? grossShippingAmount : (shippingPrice !== undefined ? shippingPrice : 0);
  const safeGross = Math.max(0, Math.round(Number(amount || 0) * 100) / 100);
  const rawRate = shippingTaxRate !== undefined ? shippingTaxRate : (gstRate !== undefined ? gstRate : DEFAULT_SHIPPING_GST_RATE);
  const safeRate = Math.max(0, Number(rawRate !== undefined && rawRate !== null ? rawRate : DEFAULT_SHIPPING_GST_RATE));
  const isInterState = callerIsInterState !== undefined
    ? callerIsInterState
    : determineJurisdiction(supplierState, customerState).isInterState;

  if (safeGross === 0 || safeRate === 0) {
    return {
      grossShippingAmount: safeGross,
      taxableAmount: safeGross,
      gstAmount: 0,
      totalTax: 0,
      shippingTaxRate: safeRate,
      isInterState,
      cgstRate: isInterState ? 0 : safeRate / 2,
      cgstAmount: 0,
      sgstRate: isInterState ? 0 : safeRate / 2,
      sgstAmount: 0,
      igstRate: isInterState ? safeRate : 0,
      igstAmount: 0,
      sacCode: '996812',
    };
  }

  const taxableAmount = Math.round((safeGross / (1 + safeRate / 100)) * 100) / 100;
  const gstAmount = Math.round((safeGross - taxableAmount) * 100) / 100;

  if (isInterState) {
    return {
      grossShippingAmount: safeGross,
      taxableAmount,
      gstAmount,
      totalTax: gstAmount,
      shippingTaxRate: safeRate,
      isInterState: true,
      cgstRate: 0,
      cgstAmount: 0,
      sgstRate: 0,
      sgstAmount: 0,
      igstRate: safeRate,
      igstAmount: gstAmount,
      sacCode: '996812',
    };
  } else {
    const halfRate = safeRate / 2;
    const cgstAmount = Math.round((gstAmount / 2) * 100) / 100;
    const sgstAmount = Math.round((gstAmount - cgstAmount) * 100) / 100;

    return {
      grossShippingAmount: safeGross,
      taxableAmount,
      gstAmount,
      totalTax: gstAmount,
      shippingTaxRate: safeRate,
      isInterState: false,
      cgstRate: halfRate,
      cgstAmount,
      sgstRate: halfRate,
      sgstAmount,
      igstRate: 0,
      igstAmount: 0,
      sacCode: '996812',
    };
  }
}

/**
 * Calculate multi-item order tax breakdown under GST-INCLUSIVE PRICING.
 *
 * Rules:
 * - Product prices are GST-inclusive.
 * - Customer shipping is GST-inclusive.
 * - Embedded taxes are extracted, NOT added on top.
 * - Customer total = (itemsGross - discount) + shippingPrice.
 * - Zero additional GST added on top of customer total.
 *
 * @param {object} params
 * @param {Array<object>} params.items Order items with price and quantity
 * @param {number} [params.shippingPrice=0] Customer shipping charge (inclusive)
 * @param {number} [params.discountAmount=0] Order discount to apportion
 * @param {string} [params.supplierState] Origin state
 * @param {string} [params.customerState] Destination state
 * @param {object} [params.gstSettings] Global GST settings
 * @param {number} [params.shippingTaxRate=18] Shipping GST percentage
 * @returns {object} Comprehensive order tax snapshot
 */
function calculateOrderTaxBreakdown({
  items = [],
  shippingPrice = 0,
  discountAmount = 0,
  isInterState: callerIsInterState,
  supplierState = 'Jammu and Kashmir',
  customerState = 'Jammu and Kashmir',
  gstSettings = null,
  shippingTaxRate = DEFAULT_SHIPPING_GST_RATE,
}) {
  const isInterState = callerIsInterState !== undefined
    ? callerIsInterState
    : determineJurisdiction(supplierState, customerState).isInterState;
  const grossSubtotal = items.reduce((sum, item) => sum + ((item.price || 0) * (item.quantity || 1)), 0);
  const safeDiscount = Math.min(grossSubtotal, Math.max(0, discountAmount || 0));

  let totalProductTaxable = 0;
  let totalProductTax = 0;
  let productCgstTotal = 0;
  let productSgstTotal = 0;
  let productIgstTotal = 0;

  let remainingDiscount = safeDiscount;

  const itemsTax = items.map((item, index) => {
    const itemGross = (item.price || 0) * (item.quantity || 1);
    
    // Proportional discount apportionment
    let itemDiscount = 0;
    if (grossSubtotal > 0 && safeDiscount > 0) {
      if (index === items.length - 1) {
        itemDiscount = Math.round(remainingDiscount * 100) / 100;
      } else {
        itemDiscount = Math.round((itemGross / grossSubtotal) * safeDiscount * 100) / 100;
        remainingDiscount = Math.max(0, Math.round((remainingDiscount - itemDiscount) * 100) / 100);
      }
    }

    const gstRate = item.gstRate !== undefined
      ? item.gstRate
      : (item.taxRate !== undefined ? item.taxRate : resolveProductTaxRate(item.product || item, gstSettings));
    
    const lineTax = calculateLineItemTax({
      grossAmount: itemGross,
      quantity: item.quantity,
      unitPrice: item.price,
      discount: itemDiscount,
      gstRate,
      isInterState,
      isInclusive: true,
    });

    totalProductTaxable += lineTax.taxableAmount;
    totalProductTax += lineTax.totalTax;
    productCgstTotal += lineTax.cgstAmount;
    productSgstTotal += lineTax.sgstAmount;
    productIgstTotal += lineTax.igstAmount;

    const itemHsn = (item.hsnCode || item.hsn || (item.product && (item.product.hsnCode || item.product.hsn)) || '').trim();

    return {
      ...item,
      hsn: itemHsn,
      hsnCode: itemHsn,
      unitPrice: item.price,
      quantity: item.quantity,
      lineTotal: itemGross,
      discountAmount: itemDiscount,
      netGross: lineTax.netGross,
      taxableAmount: lineTax.taxableAmount,
      gstRate: lineTax.gstRate,
      taxAmount: lineTax.totalTax,
      cgstRate: lineTax.cgstRate,
      cgstAmount: lineTax.cgstAmount,
      sgstRate: lineTax.sgstRate,
      sgstAmount: lineTax.sgstAmount,
      igstRate: lineTax.igstRate,
      igstAmount: lineTax.igstAmount,
      isInterState,
      isInclusive: true,
    };
  });

  // Calculate Shipping Inclusive Tax Breakdown
  const shippingTax = calculateShippingTaxBreakdown({
    grossShippingAmount: shippingPrice,
    shippingTaxRate,
    supplierState,
    customerState,
  });

  // Overall Totals
  const finalDiscountedSubtotal = Math.max(0, Math.round((grossSubtotal - safeDiscount) * 100) / 100);
  const totalTaxable = Math.round((totalProductTaxable + shippingTax.taxableAmount) * 100) / 100;
  const totalTax = Math.round((totalProductTax + shippingTax.totalTax) * 100) / 100;
  const totalCgst = Math.round((productCgstTotal + shippingTax.cgstAmount) * 100) / 100;
  const totalSgst = Math.round((productSgstTotal + shippingTax.sgstAmount) * 100) / 100;
  const totalIgst = Math.round((productIgstTotal + shippingTax.igstAmount) * 100) / 100;

  // CUSTOMER PAYABLE: Exact sum of inclusive discounted subtotal and inclusive shipping.
  // NO TAX ADDED ON TOP.
  const finalCustomerPayable = Math.round((finalDiscountedSubtotal + (shippingTax.grossShippingAmount || 0)) * 100) / 100;

  return {
    isInterState,
    supplierState,
    customerState,
    // Product Totals
    grossSubtotal: Math.round(grossSubtotal * 100) / 100,
    totalDiscount: Math.round(safeDiscount * 100) / 100,
    discountedSubtotal: finalDiscountedSubtotal,
    totalProductTaxable: Math.round(totalProductTaxable * 100) / 100,
    totalProductTax: Math.round(totalProductTax * 100) / 100,
    // Shipping Totals
    shippingPrice: shippingTax.grossShippingAmount,
    shippingTaxable: shippingTax.taxableAmount,
    shippingTaxAmount: shippingTax.totalTax,
    shippingTaxBreakdown: shippingTax,
    // Combined Statutory Totals
    totalTaxable,
    totalTax,
    cgst: totalCgst,
    sgst: totalSgst,
    igst: totalIgst,
    cgstTotal: totalCgst,
    sgstTotal: totalSgst,
    igstTotal: totalIgst,
    // Final Customer Payable
    totalPrice: finalCustomerPayable,
    finalCustomerPayable,
    customerPayable: finalCustomerPayable,
    grossItemsSubtotal: Math.round(grossSubtotal * 100) / 100,
    netItemsSubtotal: finalDiscountedSubtotal,
    taxableItemsSubtotal: Math.round(totalProductTaxable * 100) / 100,
    taxableShipping: shippingTax.taxableAmount,
    totalTaxableValue: totalTaxable,
    itemsTax: Math.round(totalProductTax * 100) / 100,
    shippingTax: shippingTax.totalTax,
    grossShipping: shippingTax.grossShippingAmount,
    totalCgst,
    totalSgst,
    totalIgst,
    itemsTaxList: itemsTax,
  };
}

/**
 * ============================================================================
 * PLATFORM COMMISSION TAX ENGINE — GST EXTRA OVER COMMISSION MODEL
 * ============================================================================
 *
 * Client Rule:
 * GST is charged EXTRA over the configured platform commission rate.
 * Example:
 * - Eligible commission base: ₹50,000
 * - Platform commission @ 10%: ₹5,000 (taxable service value)
 * - Applicable GST on commission @ 18%: ₹900
 * - Total commission tax invoice: ₹5,900
 *
 * Tax breakup:
 * - Intra-state: CGST (50%) + SGST (50%)
 * - Inter-state: IGST (100%)
 * Place of supply: Vendor registered/billing state
 * Supplier state: Siraba Organic (default: Jammu and Kashmir)
 *
 * @param {object} params
 * @param {number} params.taxableAmount Platform commission principal (taxable service consideration)
 * @param {string} [params.sacCode='998311'] Approved SAC classification
 * @param {string} [params.supplierState='Jammu and Kashmir'] Platform state
 * @param {string} [params.recipientState='Jammu and Kashmir'] Vendor state
 * @param {number} [params.gstRate] Applicable service GST percentage (resolved from approved config)
 * @param {object} [params.gstSettings] GSTSettings singleton
 * @returns {object} Tax calculation breakdown
 */
function calculateApplicableServiceGST({
  taxableAmount,
  sacCode = DEFAULT_COMMISSION_SAC_CODE,
  supplierState = 'Jammu and Kashmir',
  recipientState = 'Jammu and Kashmir',
  gstRate,
  gstSettings = null,
}) {
  const safeTaxable = Math.max(0, Math.round(Number(taxableAmount || 0) * 100) / 100);

  // Resolve applicable service GST rate dynamically from settings or explicit param
  let resolvedRate = DEFAULT_SERVICE_COMMISSION_GST_RATE;
  if (gstRate !== undefined && gstRate !== null && !isNaN(Number(gstRate))) {
    resolvedRate = Number(gstRate);
  } else if (gstSettings) {
    if (gstSettings.gst_enabled === false) {
      resolvedRate = 0;
    } else if (Array.isArray(gstSettings.service_gst_rates) && gstSettings.service_gst_rates.length > 0) {
      const match = gstSettings.service_gst_rates.find(
        (s) => s.sacCode && String(s.sacCode).trim() === String(sacCode).trim()
      );
      if (match && typeof match.gst_percentage === 'number') {
        resolvedRate = match.gst_percentage;
      } else if (typeof gstSettings.platform_commission_gst_percentage === 'number') {
        resolvedRate = gstSettings.platform_commission_gst_percentage;
      }
    } else if (typeof gstSettings.platform_commission_gst_percentage === 'number') {
      resolvedRate = gstSettings.platform_commission_gst_percentage;
    } else if (typeof gstSettings.default_gst_percentage === 'number') {
      resolvedRate = gstSettings.default_gst_percentage;
    }
  }

  const effectiveRate = Math.max(0, resolvedRate);
  const { isInterState } = determineJurisdiction(supplierState, recipientState);

  if (safeTaxable === 0 || effectiveRate === 0) {
    return {
      taxableAmount: safeTaxable,
      sacCode: String(sacCode || DEFAULT_COMMISSION_SAC_CODE).trim(),
      gstRate: effectiveRate,
      isInterState,
      supplierState: supplierState || 'Jammu and Kashmir',
      recipientState: recipientState || 'Jammu and Kashmir',
      cgstRate: isInterState ? 0 : effectiveRate / 2,
      cgstAmount: 0,
      sgstRate: isInterState ? 0 : effectiveRate / 2,
      sgstAmount: 0,
      igstRate: isInterState ? effectiveRate : 0,
      igstAmount: 0,
      totalTax: 0,
      commissionGST: 0,
      invoiceTotal: safeTaxable,
      model: 'GST_EXTRA_OVER_COMMISSION',
    };
  }

  let cgstRate = 0;
  let cgstAmount = 0;
  let sgstRate = 0;
  let sgstAmount = 0;
  let igstRate = 0;
  let igstAmount = 0;
  let totalTax = 0;

  if (isInterState) {
    igstRate = effectiveRate;
    igstAmount = Math.round(safeTaxable * (effectiveRate / 100) * 100) / 100;
    totalTax = igstAmount;
  } else {
    const halfRate = effectiveRate / 2;
    cgstRate = halfRate;
    sgstRate = halfRate;
    cgstAmount = Math.round(safeTaxable * (halfRate / 100) * 100) / 100;
    sgstAmount = Math.round(safeTaxable * (halfRate / 100) * 100) / 100;
    totalTax = Math.round((cgstAmount + sgstAmount) * 100) / 100;
  }

  const invoiceTotal = Math.round((safeTaxable + totalTax) * 100) / 100;

  return {
    taxableAmount: safeTaxable,
    sacCode: String(sacCode || DEFAULT_COMMISSION_SAC_CODE).trim(),
    gstRate: effectiveRate,
    isInterState,
    supplierState: supplierState || 'Jammu and Kashmir',
    recipientState: recipientState || 'Jammu and Kashmir',
    cgstRate,
    cgstAmount,
    sgstRate,
    sgstAmount,
    igstRate,
    igstAmount,
    totalTax,
    commissionGST: totalTax,
    invoiceTotal,
    model: 'GST_EXTRA_OVER_COMMISSION',
  };
}

/**
 * Determine effective commission configuration for a vendor.
 * Supports:
 * A. Admin-defined commission (manually configured rate on individual vendor)
 * B. Package-based commission (inherited from subscribed package)
 *
 * @param {object} vendor
 * @returns {{ rate: number, source: 'admin'|'package', plan: string }}
 */
function resolveVendorCommissionRate(vendor) {
  if (!vendor) {
    return {
      rate: 10,
      source: 'admin',
      plan: 'starter',
    };
  }

  const plan = vendor.subscription?.plan || 'starter';
  const planRates = {
    starter: 15,
    professional: 10,
    business: 8,
    enterprise: 6,
  };
  const packageRate = planRates[plan] !== undefined ? planRates[plan] : 15;

  // 1. Explicit commissionSource set on vendor
  if (vendor.commissionSource === 'package') {
    return {
      rate: packageRate,
      source: 'package',
      plan,
    };
  }

  if (vendor.commissionSource === 'admin') {
    const rate =
      vendor.commissionRate !== undefined && vendor.commissionRate !== null
        ? Number(vendor.commissionRate)
        : 10;
    return {
      rate,
      source: 'admin',
      plan,
    };
  }

  // 2. Default inference:
  // If vendor.commissionRate is explicitly defined and vendor has no active subscription package
  if (vendor.commissionRate !== undefined && vendor.commissionRate !== null) {
    return {
      rate: Number(vendor.commissionRate),
      source: 'admin',
      plan,
    };
  }

  // Fallback to package
  return {
    rate: packageRate,
    source: 'package',
    plan,
  };
}

module.exports = {
  CUSTOMER_PRODUCT_GST_RATE,
  GST_RATE_DECIMAL,
  CUSTOMER_PRODUCT_GST_RATIO,
  DEFAULT_SHIPPING_GST_RATE,
  DEFAULT_COMMISSION_SAC_CODE,
  DEFAULT_SERVICE_COMMISSION_GST_RATE,
  normalizeState,
  getStateCode,
  determineJurisdiction,
  resolveProductTaxRate,
  calculateLineItemTax,
  calculateInclusiveTax,
  calculateProductTaxBreakdown,
  calculateShippingTaxBreakdown,
  calculateOrderTaxBreakdown,
  calculateApplicableServiceGST,
  resolveVendorCommissionRate,
};
