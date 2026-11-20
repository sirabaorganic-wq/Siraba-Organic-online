const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');

async function main() {
  await mongoose.connect(process.env.MONGO_URI);

  const voId = '6ac927092a4801db532a8635';
  const vo = await mongoose.connection.collection('vendororders').findOne({ _id: new mongoose.Types.ObjectId(voId) });
  console.log('VO found:', vo ? {
    _id: vo._id,
    order: vo.order,
    vendor: vo.vendor,
    status: vo.status,
    shipmentId: vo.shipmentId,
    shiprocketOrderId: vo.shiprocketOrderId,
    awbCode: vo.awbCode,
    pickupLocation: vo.pickupLocation,
    subtotal: vo.subtotal,
    items: vo.items,
    createdAt: vo.createdAt
  } : 'NOT FOUND');

  if (vo && vo.order) {
    const parentOrder = await mongoose.connection.collection('orders').findOne({ _id: vo.order });
    console.log('Parent Order:', parentOrder ? {
      _id: parentOrder._id,
      orderNumber: parentOrder.orderNumber,
      user: parentOrder.user,
      totalAmount: parentOrder.totalAmount,
      shippingAddress: parentOrder.shippingAddress,
      createdAt: parentOrder.createdAt
    } : 'NOT FOUND');
  }

  // Look for any invoices for vo._id or parentOrder._id
  const invoices = await mongoose.connection.collection('invoices').find({
    $or: [
      { vendorOrder: new mongoose.Types.ObjectId(voId) },
      { order: vo ? vo.order : null }
    ]
  }).toArray();
  console.log('Invoices linked to this VO or Order:', invoices.length);
  for (const inv of invoices) {
    console.log({
      _id: inv._id,
      invoiceNumber: inv.invoiceNumber,
      sellerSnapshot: inv.sellerSnapshot,
      createdAt: inv.createdAt
    });
  }

  // Let's also search for ANY invoice with GSTIN 06AACCO1882D1ZO or vendor Organic Wellness
  const owInvoices = await mongoose.connection.collection('invoices').find({
    $or: [
      { 'sellerSnapshot.gstin': '06AACCO1882D1ZO' },
      { 'sellerSnapshot.legalName': { $regex: /Organic Wellness/i } }
    ]
  }).toArray();
  console.log('Invoices for Organic Wellness or GSTIN 06AACCO1882D1ZO:', owInvoices.length);
  for (const inv of owInvoices) {
    console.log({
      _id: inv._id,
      invoiceNumber: inv.invoiceNumber,
      order: inv.order,
      vendorOrder: inv.vendorOrder,
      sellerSnapshot: inv.sellerSnapshot,
      createdAt: inv.createdAt
    });
  }

  // Check vendor doc for Organic Wellness
  const owVendor = await mongoose.connection.collection('vendors').findOne({ businessName: /Organic Wellness/i });
  console.log('Organic Wellness Vendor details:');
  console.log({
    _id: owVendor?._id,
    businessName: owVendor?.businessName,
    legalName: owVendor?.legalName,
    tradeName: owVendor?.tradeName,
    gstin: owVendor?.gstin,
    gstNumber: owVendor?.gstNumber,
    taxDetails: owVendor?.taxDetails,
    compliance: owVendor?.compliance,
    shiprocket_pickup_code: owVendor?.shiprocket_pickup_code,
    pickupAddress: owVendor?.pickupAddress,
    shiprocketPickup: owVendor?.shiprocketPickup
  });

  await mongoose.disconnect();
}

main().catch(console.error);
