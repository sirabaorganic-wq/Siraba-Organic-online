const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');

async function testBackendEndpoint() {
  await mongoose.connect(process.env.MONGO_URI);
  const { getAvailableCouriersForCart } = require('../routes/shippingRoutes');
  const Product = require('../models/Product');

  // Find a product from Rapid Organic or Organic Wellness
  const rapidProduct = await Product.findOne({ isVendorProduct: true }).lean();
  console.log(`Using Product: "${rapidProduct.name}" (ID: ${rapidProduct._id}, Vendor: ${rapidProduct.vendor})`);

  const cartItems = [{ product: rapidProduct._id, quantity: 1, price: rapidProduct.price }];

  console.log('\n--- Test 1: Delivery Pincode 122102 (Gurugram) ---');
  const res1 = await getAvailableCouriersForCart({
    cartItems,
    deliveryPincode: '122102',
    paymentMethod: 'Online'
  });
  console.log('Vendor Fulfillments:', res1.vendorFulfillments.length);
  res1.vendorFulfillments.forEach(vf => {
    console.log(`Vendor: ${vf.vendorName} (Origin PIN: ${vf.pickupPincode})`);
    console.log(`Courier options count: ${vf.courierOptions.length}`);
    vf.courierOptions.forEach(c => {
      console.log(`  -> ${c.courierName} | Charge: ₹${c.customerShippingCharge} (Freight: ₹${c.freightCharge} + Fee: ₹${c.handlingFee}) | ETD: ${c.estimatedDeliveryDate} | Recommended: ${c.isRecommended}`);
    });
  });

  console.log('\n--- Test 2: Delivery Pincode 122001 (Gurugram) ---');
  const res2 = await getAvailableCouriersForCart({
    cartItems,
    deliveryPincode: '122001',
    paymentMethod: 'Online'
  });
  console.log('Vendor Fulfillments:', res2.vendorFulfillments.length);
  res2.vendorFulfillments.forEach(vf => {
    console.log(`Vendor: ${vf.vendorName} (Origin PIN: ${vf.pickupPincode})`);
    console.log(`Courier options count: ${vf.courierOptions.length}`);
    vf.courierOptions.forEach(c => {
      console.log(`  -> ${c.courierName} | Charge: ₹${c.customerShippingCharge} (Freight: ₹${c.freightCharge} + Fee: ₹${c.handlingFee}) | ETD: ${c.estimatedDeliveryDate} | Recommended: ${c.isRecommended}`);
    });
  });

  await mongoose.disconnect();
}

testBackendEndpoint().catch(console.error);
