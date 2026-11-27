const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');

async function checkDatabase() {
  await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/siraba_organic');
  console.log('Connected to MongoDB');

  const Vendor = require('../models/Vendor');
  const Product = require('../models/Product');
  const Order = require('../models/Order');
  const User = require('../models/User');

  const vendors = await Vendor.find().lean();
  console.log(`\nFound ${vendors.length} vendors:`);
  for (const v of vendors) {
    console.log(`- Vendor ID: ${v._id}, Name: "${v.businessName}", Status: ${v.status}, Pickup Pin: ${v.pickupAddress?.pincode}, Address Pin: ${v.address?.postalCode}, Shiprocket Pickup Code: ${v.shiprocket_pickup_code}`);
  }

  const rapid = vendors.find(v => (v.businessName || '').toLowerCase().includes('rapid'));
  if (rapid) {
    console.log('\nRapid Organic Vendor Details:', JSON.stringify({
      _id: rapid._id,
      businessName: rapid.businessName,
      pickupAddress: rapid.pickupAddress,
      address: rapid.address,
      shiprocket_pickup_code: rapid.shiprocket_pickup_code
    }, null, 2));

    const products = await Product.find({ vendor: rapid._id }).lean();
    console.log(`\nRapid Organic Products count: ${products.length}`);
    products.forEach(p => console.log(`  - Product: "${p.name}" (ID: ${p._id}), Price: ₹${p.price}, isVendorProduct: ${p.isVendorProduct}`));
  }

  // Check recent orders to see what pincode customers / staging testers are using
  const recentOrders = await Order.find().sort({ createdAt: -1 }).limit(5).lean();
  console.log(`\nLast ${recentOrders.length} orders:`);
  for (const o of recentOrders) {
    console.log(`- Order #${o.orderNumber || o._id}: Delivery Pin: ${o.shippingAddress?.postalCode || o.shippingAddress?.pincode}, City: ${o.shippingAddress?.city}, State: ${o.shippingAddress?.state}, Total: ₹${o.totalAmount}, Shipping: ₹${o.shippingCost || o.shippingFee}`);
  }

  await mongoose.disconnect();
}

checkDatabase().catch(console.error);
