/**
 * SIRABA ORGANIC™ — GA4 Ecommerce Tracking Helper
 *
 * Pushes standard GA4 ecommerce events to window.dataLayer for GTM (GTM-NQLPMVL7).
 *
 * Guarantees:
 * - Always clears previous ecommerce object via { ecommerce: null } before pushing
 * - Defaults currency to 'INR'
 * - Enforces numeric values, prices, taxes, shipping, and quantities
 * - Whitelists strictly non-PII ecommerce fields (never leaks customer name/email/phone/address)
 * - Never mutates source product, cart, or order objects
 */

const PURCHASE_STORAGE_PREFIX = 'ga4_purchased_';
const trackedPurchasesMemory = new Set();

/**
 * Safely coerce a value to a finite non-negative number rounded to 2 decimal places.
 */
const toMoney = (value, fallback = 0) => {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.round(num * 100) / 100;
};

/**
 * Safely coerce a quantity to a positive integer (>= 1).
 */
const toQuantity = (value, fallback = 1) => {
  const num = Math.floor(Number(value));
  if (!Number.isFinite(num) || num < 1) return fallback;
  return num;
};

/**
 * Format a Siraba product, cart item, or order item into a GA4 ecommerce item.
 *
 * Supports:
 * - Product objects ({ _id, id, name, category, price, options })
 * - Cart items ({ _id, id, name, category, price, quantity, selectedOption })
 * - Order items ({ product, name, category, price, quantity, selectedOption })
 *
 * @param {Object} item - Source product, cart item, or order item (never mutated)
 * @param {number} [quantity] - Explicit quantity override
 * @param {Object|null} [selectedOption] - Selected variant/option ({ label, price })
 * @returns {Object|null} Formatted GA4 item or null if item is invalid
 */
export const formatEcomItem = (item, quantity, selectedOption = null) => {
  if (!item || typeof item !== 'object') return null;

  const rawProductRef = item.product;
  const rawId =
    (rawProductRef && typeof rawProductRef === 'object' ? rawProductRef._id || rawProductRef.id : rawProductRef) ||
    item._id ||
    item.id ||
    '';
  const itemId = String(rawId).trim();
  const itemName = String(item.name || '').trim();

  if (!itemId && !itemName) return null;

  const option = selectedOption || item.selectedOption || null;
  const effectivePrice = toMoney(option?.price ?? item.price, 0);
  const safeQuantity = toQuantity(quantity ?? item.quantity ?? 1, 1);

  const formatted = {
    item_id: itemId || itemName,
    item_name: itemName || itemId,
    price: effectivePrice,
    quantity: safeQuantity,
  };

  const category =
    item.category ||
    (rawProductRef && typeof rawProductRef === 'object' ? rawProductRef.category : '');
  if (typeof category === 'string' && category.trim()) {
    formatted.item_category = category.trim();
  }

  const variant = option?.label || item.variant || '';
  if (typeof variant === 'string' && variant.trim()) {
    formatted.item_variant = variant.trim();
  }

  return formatted;
};

/**
 * Push a GA4 ecommerce event to window.dataLayer.
 *
 * Automatically:
 * 1. Initializes window.dataLayer safely
 * 2. Pushes { ecommerce: null } to clear previous ecommerce state
 * 3. Pushes { event, ecommerce: { currency: 'INR', ...whitelistedData } }
 *
 * @param {string} event - GA4 ecommerce event name ('view_item' | 'add_to_cart' | 'begin_checkout' | 'purchase')
 * @param {Object} [data={}] - Ecommerce payload fields
 */
export const trackEcom = (event, data = {}) => {
  try {
    if (typeof window === 'undefined' || !event || typeof event !== 'string') return;

    window.dataLayer = window.dataLayer || [];

    // Strict whitelist prevents any accidental customer PII from entering dataLayer
    const ecommerce = {
      currency: typeof data.currency === 'string' && data.currency.trim() ? data.currency.trim() : 'INR',
    };

    if (data.transaction_id !== undefined && data.transaction_id !== null && String(data.transaction_id).trim()) {
      ecommerce.transaction_id = String(data.transaction_id).trim();
    }

    if (data.value !== undefined && data.value !== null) {
      ecommerce.value = toMoney(data.value, 0);
    }

    if (data.tax !== undefined && data.tax !== null) {
      ecommerce.tax = toMoney(data.tax, 0);
    }

    if (data.shipping !== undefined && data.shipping !== null) {
      ecommerce.shipping = toMoney(data.shipping, 0);
    }

    if (typeof data.coupon === 'string' && data.coupon.trim()) {
      ecommerce.coupon = data.coupon.trim();
    }

    if (Array.isArray(data.items)) {
      ecommerce.items = data.items
        .map((it) => {
          // If already formatted with item_id & item_name, clone strictly with whitelisted keys
          if (it && typeof it === 'object' && 'item_id' in it && 'item_name' in it) {
            const clean = {
              item_id: String(it.item_id),
              item_name: String(it.item_name),
              price: toMoney(it.price, 0),
              quantity: toQuantity(it.quantity, 1),
            };
            if (typeof it.item_category === 'string' && it.item_category.trim()) {
              clean.item_category = it.item_category.trim();
            }
            if (typeof it.item_variant === 'string' && it.item_variant.trim()) {
              clean.item_variant = it.item_variant.trim();
            }
            return clean;
          }
          return formatEcomItem(it);
        })
        .filter(Boolean);
    }

    // Required by GA4 / GTM: clear previous ecommerce object before every ecommerce event
    window.dataLayer.push({ ecommerce: null });
    window.dataLayer.push({
      event,
      ecommerce,
    });
  } catch (error) {
    if (import.meta?.env?.DEV) {
      console.warn('[Ecommerce Analytics] dataLayer push failed:', error);
    }
  }
};

/**
 * Check whether a purchase transaction has already been tracked in this browser session.
 */
export const hasTrackedPurchase = (transactionId) => {
  if (!transactionId) return false;
  const key = `${PURCHASE_STORAGE_PREFIX}${String(transactionId).trim()}`;
  if (trackedPurchasesMemory.has(key)) return true;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage.getItem(key) === '1';
    }
  } catch {
    // sessionStorage unavailable (e.g. private browsing restrictions)
  }
  return false;
};

/**
 * Mark a purchase transaction as tracked in sessionStorage (with in-memory fallback).
 */
export const markPurchaseTracked = (transactionId) => {
  if (!transactionId) return;
  const key = `${PURCHASE_STORAGE_PREFIX}${String(transactionId).trim()}`;
  trackedPurchasesMemory.add(key);
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(key, '1');
    }
  } catch {
    // Fall back to trackedPurchasesMemory
  }
};
