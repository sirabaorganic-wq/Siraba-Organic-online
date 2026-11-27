const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');

async function inspectOrdersByPeriod() {
  await mongoose.connect(process.env.MONGO_URI);
  const VendorOrder = require('../models/VendorOrder');
  const Vendor = require('../models/Vendor');

  const vendors = await Vendor.find().lean();
  for (const v of vendors) {
    console.log(`\n========================================`);
    console.log(`Vendor: ${v.businessName} (ID: ${v._id})`);
    console.log(`========================================`);
    const orders = await VendorOrder.find({ vendor: v._id }).sort({ createdAt: -1 }).lean();
    console.log(`Total orders for vendor: ${orders.length}`);
    for (const o of orders) {
      console.log(`- VO #${o._id.toString().slice(-8)} | Subtotal: ₹${o.subtotal} | Commission: ₹${o.commission} (${o.commissionRateAtOrder}%) | Net: ₹${o.netAmount} | Status: "${o.status}" | SettlementStatus: "${o.settlementStatus}" | PayoutStatus: "${o.payoutStatus}" | Created: ${o.createdAt?.toISOString()?.slice(0, 10)} | Settled: ${o.settledAt?.toISOString()?.slice(0, 10)} | Delivered: ${o.deliveredAt?.toISOString()?.slice(0, 10)}`);
    }
  }

  await mongoose.disconnect();
}

inspectOrdersByPeriod().catch(console.error);
