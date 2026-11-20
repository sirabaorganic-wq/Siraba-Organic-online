/**
 * Fetch complete vendor data from MongoDB for the affected vendor (OW_Gurugram_Wh)
 * Run: node scripts/inspect_ow_vendor.js
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connected.\n');

  const vendor = await mongoose.connection.collection('vendors').findOne(
    { shiprocket_pickup_code: 'OW_Gurugram_Wh' },
    { projection: {
      _id: 1, businessName: 1, email: 1, status: 1,
      shiprocket_pickup_code: 1, pickupAddress: 1, shiprocketPickup: 1,
    }}
  );

  if (!vendor) {
    console.log('Vendor with code OW_Gurugram_Wh not found!');
  } else {
    console.log('=== OW_Gurugram_Wh VENDOR DOC ===');
    console.log(JSON.stringify(vendor, null, 2));
  }

  // Also find recent VendorOrders for this vendor
  const vendorOrders = await mongoose.connection.collection('vendororders').find(
    { vendor: vendor?._id },
    { projection: {
      _id: 1, status: 1, shipmentId: 1, awbCode: 1, shiprocketOrderId: 1,
      shipmentError: 1, pickupScheduledAt: 1, createdAt: 1,
    }}
  ).sort({ createdAt: -1 }).limit(5).toArray();

  console.log('\n=== RECENT VENDOR ORDERS ===');
  console.log(JSON.stringify(vendorOrders, null, 2));

  await mongoose.disconnect();
}

main().catch(err => {
  console.error('Failed:', err);
  process.exit(1);
});
