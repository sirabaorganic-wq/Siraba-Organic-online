const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');

async function inspectVendorFinancials() {
  await mongoose.connect(process.env.MONGO_URI);
  const Vendor = require('../models/Vendor');
  const Order = require('../models/Order');
  const VendorOrder = require('../models/VendorOrder');

  const rapid = await Vendor.findOne({ businessName: /Rapid Organic/i }).lean();
  console.log('=== RAPID ORGANIC DETAILS ===');
  console.log('ID:', rapid._id);
  console.log('Business Name:', rapid.businessName);
  console.log('Wallet:', rapid.wallet);
  console.log('Payout Details:', rapid.payoutDetails);
  console.log('Address:', rapid.address);
  console.log('Pickup Address:', rapid.pickupAddress);
  console.log('Commission Rate:', rapid.commissionRate);
  console.log('Commission Source:', rapid.commissionSource);

  // Check orders for Rapid Organic in November 2026 or other months
  const orders = await VendorOrder.find({ vendor: rapid._id }).lean();
  console.log('\n=== VENDOR ORDERS FOR RAPID ORGANIC ===');
  orders.forEach(o => {
    console.log(`- VO ID: ${o._id} | Date: ${o.createdAt?.toISOString()} | Status: ${o.status} | Subtotal: ₹${o.subtotal} | Comm: ₹${o.commission} (${o.commissionRateAtOrder}%) | Net: ₹${o.netAmount} | Settlement: ${o.settlementStatus}`);
  });

  await mongoose.disconnect();
}

inspectVendorFinancials().catch(console.error);
