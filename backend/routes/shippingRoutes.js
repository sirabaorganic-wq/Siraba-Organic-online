const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const authMiddleware = require('../middleware/authMiddleware');
const protect = authMiddleware.protect;
const optionalAuth = authMiddleware.optionalAuth || protect || ((req, res, next) => next());
const Product = require('../models/Product');
const Vendor = require('../models/Vendor');
const SiteSettings = require('../models/SiteSettings');
const shiprocketService = require('../services/shiprocketService');

/**
 * Cryptographic quote signature utilities to prevent courier price & ID manipulation
 */
const QUOTE_SECRET = process.env.JWT_SECRET || 'siraba_courier_quote_secret_2026';

function generateCourierQuote({ vendorId, courierCompanyId, customerShippingCharge, deliveryPincode, expiresAt }) {
  const data = `${String(vendorId)}:${String(courierCompanyId)}:${Number(customerShippingCharge)}:${String(deliveryPincode).trim()}:${String(expiresAt)}`;
  return crypto.createHmac('sha256', QUOTE_SECRET).update(data).digest('hex');
}

function verifyCourierQuote({ vendorId, courierCompanyId, customerShippingCharge, deliveryPincode, quoteRef, quoteExpiresAt }) {
  if (!quoteRef || !quoteExpiresAt) {
    return { valid: false, reason: 'MISSING_QUOTE_REFERENCE' };
  }
  const expiry = new Date(quoteExpiresAt).getTime();
  if (isNaN(expiry) || Date.now() > expiry) {
    return { valid: false, reason: 'QUOTE_EXPIRED' };
  }
  const expected = generateCourierQuote({
    vendorId,
    courierCompanyId,
    customerShippingCharge,
    deliveryPincode,
    expiresAt: quoteExpiresAt,
  });
  if (expected !== quoteRef) {
    return { valid: false, reason: 'QUOTE_TAMPERED' };
  }
  return { valid: true };
}

/**
 * Default shipping config used when SiteSettings has no shippingConfig doc yet.
 * Mirrors the schema defaults in SiteSettings.js.
 */
const DEFAULT_SHIPPING_CONFIG = {
  freeShippingThreshold: 999,
  thresholdScope: 'PER_VENDOR_ORDER',
  belowThresholdMode: 'CUSTOMER_PAYS',
  platformHandlingFeeFlat: 25,
  platformHandlingFeePercent: 5,
  codSurcharge: 40,
  flatRateFallback: 66,
  weightPerItem: 0.5,
  isEnabled: true,
};

/**
 * Load shipping config from DB or fall back to defaults.
 */
async function getShippingConfig() {
  try {
    const settings = await SiteSettings.findOne({ type: 'home' }).lean();
    if (settings?.shippingConfig) {
      return { ...DEFAULT_SHIPPING_CONFIG, ...settings.shippingConfig };
    }
  } catch (err) {
    console.error('Failed to load SiteSettings for shipping:', err.message);
  }
  return { ...DEFAULT_SHIPPING_CONFIG };
}

/**
 * Core vendor-wise shipping estimation logic.
 * Applied per vendor fulfillment group, NOT blindly against the parent cart total.
 * Supports optional customer-selected couriers with quote integrity verification.
 *
 * @param {Array}  cartItems        - [{ product: ObjectId, quantity: Number, price: Number }]
 * @param {String} deliveryPincode  - Customer's postal code
 * @param {String} paymentMethod    - "COD" or "Online"
 * @param {Object} selectedCouriers - Optional map of { [vendorId]: { courierCompanyId, customerShippingCharge, quoteRef, quoteExpiresAt, courierName, serviceMode } }
 * @returns {Object} Vendor-wise shipping breakdown and totals
 */
async function calculateShipping(cartItems, deliveryPincode, paymentMethod = 'Online', selectedCouriers = null) {
  const config = await getShippingConfig();

  if (!config.isEnabled) {
    return {
      totalShipping: 0,
      isFreeShipping: true,
      freeShippingThreshold: config.freeShippingThreshold,
      amountToFreeShipping: 0,
      codSurcharge: 0,
      vendorBreakdown: [],
      _note: 'Shipping charges disabled by admin',
    };
  }

  // 1. Fetch products with vendor details
  const productIds = (cartItems || []).map(item => item.product).filter(Boolean);
  const products = productIds.length > 0
    ? await Product.find({ _id: { $in: productIds } }).populate('vendor')
    : [];

  // 2. Group items into Vendor Fulfillment Groups
  const vendorGroupMap = new Map();

  for (const cartItem of cartItems) {
    const product = products.find(p => p._id.toString() === (cartItem.product?._id || cartItem.product).toString());
    if (!product) continue;

    const unitPrice = cartItem.price || product.price;
    const itemTotal = unitPrice * cartItem.quantity;

    const vendorId = (product.isVendorProduct && product.vendor)
      ? product.vendor._id.toString()
      : '__platform__';

    if (!vendorGroupMap.has(vendorId)) {
      const vendorName = vendorId === '__platform__'
        ? 'Siraba Organic'
        : (product.vendor?.businessName || 'Vendor');

      const rawPickupPincode = vendorId === '__platform__'
        ? null
        : (product.vendor?.pickupAddress?.pincode || product.vendor?.address?.postalCode || null);
      const pickupPincode = rawPickupPincode ? String(rawPickupPincode).trim() : null;

      vendorGroupMap.set(vendorId, {
        vendorId,
        vendorName,
        pickupPincode,
        items: [],
        vendorSubtotal: 0,
        totalWeight: 0,
      });
    }

    const group = vendorGroupMap.get(vendorId);
    group.items.push({
      productId: product._id,
      name: product.name,
      quantity: cartItem.quantity,
      price: unitPrice,
      weight: config.weightPerItem * cartItem.quantity,
    });
    group.vendorSubtotal += itemTotal;
    group.totalWeight += config.weightPerItem * cartItem.quantity;
  }

  // Calculate total cart subtotal across all vendors
  const totalCartSubtotal = Array.from(vendorGroupMap.values()).reduce(
    (sum, g) => sum + g.vendorSubtotal,
    0
  );

  const isCartLevelFree = (config.thresholdScope === 'PER_PARENT_ORDER')
    ? (totalCartSubtotal >= config.freeShippingThreshold)
    : false;

  // 3. Process each Vendor Fulfillment Group independently
  const vendorBreakdown = [];
  let totalCustomerShipping = 0;
  const isCOD = paymentMethod === 'COD';

  for (const [, group] of vendorGroupMap) {
    const isFreeShippingEligible = isCartLevelFree || (group.vendorSubtotal >= config.freeShippingThreshold);

    let courierRate = config.flatRateFallback;
    let courierName = 'Standard Delivery';
    let estimatedDays = '3-5 days';
    let selectedCourierCompanyId = null;
    let selectedCourierServiceMode = 'Surface';
    let courierQuoteReference = null;
    let courierQuoteExpiresAt = null;

    // Check if customer selected a specific courier for this vendor
    const userSelected = selectedCouriers ? (selectedCouriers[group.vendorId] || selectedCouriers[String(group.vendorId)]) : null;
    let quoteValidated = false;

    if (userSelected && userSelected.courierCompanyId) {
      const check = verifyCourierQuote({
        vendorId: group.vendorId,
        courierCompanyId: userSelected.courierCompanyId,
        customerShippingCharge: userSelected.customerShippingCharge,
        deliveryPincode,
        quoteRef: userSelected.quoteRef,
        quoteExpiresAt: userSelected.quoteExpiresAt,
      });

      if (check.valid) {
        quoteValidated = true;
        selectedCourierCompanyId = Number(userSelected.courierCompanyId);
        courierName = userSelected.courierName || courierName;
        selectedCourierServiceMode = userSelected.serviceMode || 'Surface';
        courierQuoteReference = userSelected.quoteRef;
        courierQuoteExpiresAt = userSelected.quoteExpiresAt;
        if (typeof userSelected.freightCharge === 'number') {
          courierRate = userSelected.freightCharge;
        }
      } else {
        console.warn(`[shippingRoutes] Courier quote verification rejected for vendor ${group.vendorId}: ${check.reason}`);
      }
    }

    if (!quoteValidated) {
      // Standard discovery fallback / live single rate
      if (!isFreeShippingEligible && group.pickupPincode && deliveryPincode) {
        try {
          const courier = await shiprocketService.checkServiceability({
            pickup_postcode: String(group.pickupPincode).trim(),
            delivery_postcode: String(deliveryPincode).trim(),
            weight: group.totalWeight > 0 ? group.totalWeight : 0.5,
            cod: isCOD,
          });

          if (courier) {
            courierRate = courier.rate || config.flatRateFallback;
            courierName = courier.courier_name || 'Standard Delivery';
            estimatedDays = courier.etd || '3-5 days';
            selectedCourierCompanyId = courier.courierCompanyId || courier.courier_company_id || null;
            selectedCourierServiceMode = courier.serviceMode || 'Surface';
          }
        } catch (err) {
          console.error(`Shipping estimate failed for vendor ${group.vendorName}:`, err.message);
          courierRate = config.flatRateFallback;
          courierName = 'Standard Delivery (est.)';
          estimatedDays = '5-7 days';
        }
      } else if (isFreeShippingEligible) {
        courierRate = 0;
        courierName = 'Free Delivery';
        estimatedDays = '3-5 days';
      } else {
        courierRate = config.flatRateFallback;
      }
    }

    // Calculate platform handling fee & total estimated logistics cost
    let handlingFee = 0;
    let customerShippingCharge = 0;
    let shippingSubsidy = 0;

    if (quoteValidated && typeof userSelected.customerShippingCharge === 'number') {
      customerShippingCharge = Math.max(0, Number(userSelected.customerShippingCharge));
      handlingFee = typeof userSelected.handlingFee === 'number' ? userSelected.handlingFee : 0;
      shippingSubsidy = isFreeShippingEligible ? Math.round(courierRate - customerShippingCharge) : 0;
    } else {
      handlingFee = isFreeShippingEligible
        ? 0
        : Math.round(
            config.platformHandlingFeeFlat + (courierRate * config.platformHandlingFeePercent / 100)
          );
      const estimatedShippingCost = isFreeShippingEligible ? 0 : Math.round(courierRate + handlingFee);
      customerShippingCharge = isFreeShippingEligible ? 0 : estimatedShippingCost;
      shippingSubsidy = isFreeShippingEligible ? Math.round(config.flatRateFallback) : 0;
    }

    const estimatedShippingCost = Math.round(courierRate + handlingFee);
    const amountToFreeShipping = isFreeShippingEligible
      ? 0
      : Math.max(0, config.freeShippingThreshold - group.vendorSubtotal);

    totalCustomerShipping += customerShippingCharge;

    vendorBreakdown.push({
      vendorId: group.vendorId,
      vendorName: group.vendorName,
      vendorSubtotal: Math.round(group.vendorSubtotal * 100) / 100,
      threshold: config.freeShippingThreshold,
      isFreeShippingEligible,
      courierRate: Math.round(courierRate),
      handlingFee,
      estimatedShippingCost,
      customerShippingCharge,
      shippingSubsidy,
      amountToFreeShipping: Math.round(amountToFreeShipping * 100) / 100,
      subtotal: Math.round(customerShippingCharge),
      courierName,
      estimatedDays,
      selectedCourierCompanyId,
      selectedCourierName: courierName,
      selectedCourierServiceMode,
      quotedShippingCharge: customerShippingCharge,
      courierQuoteReference,
      courierQuoteExpiresAt,
    });
  }

  // 4. Add COD surcharge if applicable
  const codSurcharge = isCOD ? config.codSurcharge : 0;
  totalCustomerShipping += codSurcharge;

  const isOverallFree = totalCustomerShipping === 0;
  const rootAmountToFreeShipping = isOverallFree
    ? 0
    : Math.max(0, config.freeShippingThreshold - totalCartSubtotal);

  return {
    totalShipping: Math.round(totalCustomerShipping),
    isFreeShipping: isOverallFree,
    freeShippingThreshold: config.freeShippingThreshold,
    amountToFreeShipping: Math.round(rootAmountToFreeShipping * 100) / 100,
    codSurcharge,
    vendorBreakdown,
  };
}

/**
 * Discover all eligible couriers for each vendor fulfillment group in the cart.
 * Produces normalized courier lists and cryptographically signed quotes.
 */
async function getAvailableCouriersForCart({ cartItems, deliveryPincode, paymentMethod = 'Online' }) {
  const config = await getShippingConfig();
  const cleanDeliveryPincode = String(deliveryPincode || '').replace(/\s+/g, '').trim();

  if (!cleanDeliveryPincode) {
    throw new Error('Delivery pincode is required');
  }

  if (!cartItems || !Array.isArray(cartItems) || cartItems.length === 0) {
    throw new Error('Cart items are required to discover couriers');
  }

  // 1. Fetch products with vendor details
  const productIds = (cartItems || []).map(item => item.product).filter(Boolean);
  const products = productIds.length > 0
    ? await Product.find({ _id: { $in: productIds } }).populate('vendor')
    : [];

  // 2. Group items into Vendor Fulfillment Groups
  const vendorGroupMap = new Map();

  for (const cartItem of cartItems) {
    const product = products.find(p => p._id.toString() === (cartItem.product?._id || cartItem.product).toString());
    if (!product) continue;

    const unitPrice = cartItem.price || product.price;
    const itemTotal = unitPrice * cartItem.quantity;

    const vendorId = (product.isVendorProduct && product.vendor)
      ? product.vendor._id.toString()
      : '__platform__';

    if (!vendorGroupMap.has(vendorId)) {
      const vendorName = vendorId === '__platform__'
        ? 'Siraba Organic'
        : (product.vendor?.businessName || 'Vendor');

      const rawPickupPincode = vendorId === '__platform__'
        ? null
        : (product.vendor?.pickupAddress?.pincode || product.vendor?.address?.postalCode || null);
      const pickupPincode = rawPickupPincode ? String(rawPickupPincode).trim() : null;

      vendorGroupMap.set(vendorId, {
        vendorId,
        vendorName,
        pickupPincode,
        items: [],
        vendorSubtotal: 0,
        totalWeight: 0,
      });
    }

    const group = vendorGroupMap.get(vendorId);
    group.items.push({
      productId: product._id,
      name: product.name,
      quantity: cartItem.quantity,
      price: unitPrice,
      weight: config.weightPerItem * cartItem.quantity,
    });
    group.vendorSubtotal += itemTotal;
    group.totalWeight += config.weightPerItem * cartItem.quantity;
  }

  const isCOD = paymentMethod === 'COD';
  const vendorFulfillments = [];
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString(); // 30 minute quote window

  for (const [, group] of vendorGroupMap) {
    const isFreeShippingEligible = group.vendorSubtotal >= config.freeShippingThreshold;
    let rawCouriers = [];

    try {
      if (group.pickupPincode) {
        rawCouriers = await shiprocketService.getAvailableCouriers({
          pickup_postcode: group.pickupPincode,
          delivery_postcode: cleanDeliveryPincode,
          weight: group.totalWeight > 0 ? group.totalWeight : 0.5,
          cod: isCOD,
        });
      }
    } catch (err) {
      console.warn(`Courier serviceability discovery notice for ${group.vendorName}:`, err.message);
      rawCouriers = [];
    }

    // Fallback if no couriers serviceable or temporary API issue
    if (!rawCouriers || rawCouriers.length === 0) {
      rawCouriers = [
        {
          courierCompanyId: 0,
          courierName: 'Standard Surface Delivery',
          freightCharge: config.flatRateFallback,
          rate: config.flatRateFallback,
          estimatedDeliveryDate: '4-7 days',
          estimatedDays: '4-7 days',
          rating: 4.2,
          serviceMode: 'Surface',
          codAvailable: true,
          isRecommended: true,
        }
      ];
    }

    // Process courier options with handling fees, free shipping, and signed quotes
    const courierOptions = rawCouriers.map((courier) => {
      let handlingFee = 0;
      let customerShippingCharge = 0;
      let shippingSubsidy = 0;

      if (isFreeShippingEligible) {
        // Under ₹999 free shipping rule:
        // Standard / cheapest courier is ₹0. If user selects a faster premium partner, only delta applies
        const baselineRate = Math.min(...rawCouriers.map(c => c.freightCharge));
        const delta = Math.max(0, courier.freightCharge - baselineRate);
        customerShippingCharge = Math.round(delta);
        shippingSubsidy = Math.round(courier.freightCharge - customerShippingCharge);
        handlingFee = 0;
      } else {
        handlingFee = Math.round(config.platformHandlingFeeFlat + (courier.freightCharge * config.platformHandlingFeePercent / 100));
        customerShippingCharge = Math.round(courier.freightCharge + handlingFee);
        shippingSubsidy = 0;
      }

      const quoteRef = generateCourierQuote({
        vendorId: group.vendorId,
        courierCompanyId: courier.courierCompanyId,
        customerShippingCharge,
        deliveryPincode: cleanDeliveryPincode,
        expiresAt,
      });

      return {
        courierCompanyId: courier.courierCompanyId,
        courierName: courier.courierName,
        freightCharge: courier.freightCharge,
        handlingFee,
        customerShippingCharge,
        shippingSubsidy,
        estimatedDeliveryDate: courier.estimatedDeliveryDate,
        estimatedDays: courier.estimatedDays,
        rating: courier.rating,
        serviceMode: courier.serviceMode,
        isSurface: courier.isSurface,
        codAvailable: courier.codAvailable,
        isRecommended: Boolean(courier.isRecommended),
        quoteRef,
        quoteExpiresAt: expiresAt,
      };
    });

    vendorFulfillments.push({
      vendorId: group.vendorId,
      vendorName: group.vendorName,
      pickupPincode: group.pickupPincode,
      vendorSubtotal: Math.round(group.vendorSubtotal * 100) / 100,
      totalWeight: Math.round(group.totalWeight * 100) / 100,
      threshold: config.freeShippingThreshold,
      isFreeShippingEligible,
      courierOptions,
    });
  }

  return {
    deliveryPincode: cleanDeliveryPincode,
    paymentMethod,
    freeShippingThreshold: config.freeShippingThreshold,
    codSurcharge: isCOD ? config.codSurcharge : 0,
    vendorFulfillments,
  };
}

// ─── ROUTE: GET /api/shipping/config ──────────────────────────
// @desc    Get public shipping config (threshold, enabled, etc.)
// @access  Public
router.get('/config', async (req, res) => {
  try {
    const config = await getShippingConfig();
    res.json({
      freeShippingThreshold: config.freeShippingThreshold,
      thresholdScope: config.thresholdScope,
      belowThresholdMode: config.belowThresholdMode,
      codSurcharge: config.codSurcharge,
      isEnabled: config.isEnabled,
    });
  } catch (error) {
    console.error('Failed to get shipping config:', error);
    res.status(500).json({ message: 'Failed to get shipping config', error: error.message });
  }
});

// ─── ROUTE: GET & POST /api/shipping/couriers ───────────────────
// @desc    Discover all eligible couriers for cart with signed quotes
// @access  Public / Optional Auth
const couriersHandler = async (req, res) => {
  try {
    let cartItems = req.body?.cartItems;
    let deliveryPincode = req.body?.deliveryPincode || req.query?.deliveryPincode || req.query?.pincode;
    let paymentMethod = req.body?.paymentMethod || req.query?.paymentMethod || 'Online';

    if (!cartItems && req.query?.cartItems) {
      try {
        cartItems = JSON.parse(req.query.cartItems);
      } catch (e) {
        return res.status(400).json({ message: 'Invalid cartItems JSON format' });
      }
    }

    if (!cartItems || !Array.isArray(cartItems) || cartItems.length === 0) {
      return res.status(400).json({ message: 'Cart items are required' });
    }

    const cleanDeliveryPincode = deliveryPincode ? String(deliveryPincode).replace(/\s+/g, '').trim() : '';
    if (!cleanDeliveryPincode) {
      return res.status(400).json({ message: 'Delivery pincode is required' });
    }

    const result = await getAvailableCouriersForCart({
      cartItems,
      deliveryPincode: cleanDeliveryPincode,
      paymentMethod,
    });

    res.json(result);
  } catch (error) {
    console.error('Courier Discovery API Error:', error);
    res.status(500).json({ message: 'Failed to discover couriers', error: error.message });
  }
};

router.get('/couriers', optionalAuth, couriersHandler);
router.post('/couriers', optionalAuth, couriersHandler);

// ─── ROUTE: POST /api/shipping/estimate ───────────────────────
// @desc    Calculate vendor-wise shipping charges for a cart + delivery address
// @access  Public / Optional Auth
router.post('/estimate', optionalAuth, async (req, res) => {
  try {
    const { cartItems, deliveryPincode, paymentMethod, selectedCouriers } = req.body;

    if (!cartItems || cartItems.length === 0) {
      return res.status(400).json({ message: 'Cart is empty' });
    }

    const cleanDeliveryPincode = deliveryPincode ? String(deliveryPincode).replace(/\s+/g, '').trim() : '';

    if (!cleanDeliveryPincode) {
      return res.status(400).json({ message: 'Delivery pincode is required' });
    }

    const result = await calculateShipping(cartItems, cleanDeliveryPincode, paymentMethod, selectedCouriers);
    res.json(result);
  } catch (error) {
    console.error('Shipping Estimate Error:', error);
    res.status(500).json({ message: 'Failed to estimate shipping', error: error.message });
  }
});

module.exports = router;
module.exports.calculateShipping = calculateShipping;
module.exports.getShippingConfig = getShippingConfig;
module.exports.getAvailableCouriersForCart = getAvailableCouriersForCart;
module.exports.generateCourierQuote = generateCourierQuote;
module.exports.verifyCourierQuote = verifyCourierQuote;
