const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

async function inspect() {
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/siraba-organic';
  await mongoose.connect(uri);
  console.log('Connected to DB');

  const Order = mongoose.model('Order', new mongoose.Schema({}, { strict: false }));
  const Invoice = mongoose.model('Invoice', new mongoose.Schema({}, { strict: false }));
  const VendorOrder = mongoose.model('VendorOrder', new mongoose.Schema({}, { strict: false }));

  // Search orders
  const allOrders = await Order.find({}).lean();
  console.log(`Total orders in DB: ${allOrders.length}`);
  const matchedOrders = allOrders.filter(o => 
    (o._id && o._id.toString().toUpperCase().includes('1C560D63')) ||
    (o.orderNumber && o.orderNumber.toUpperCase().includes('1C560D63'))
  );
  console.log('Matched orders for 1C560D63:', matchedOrders.map(o => ({
    _id: o._id,
    orderNumber: o.orderNumber,
    createdAt: o.createdAt,
    totalPrice: o.totalPrice,
    items: o.items?.map(it => ({ title: it.title || it.name, price: it.price }))
  })));

  // Search vendor orders
  const allVO = await VendorOrder.find({}).lean();
  console.log(`Total vendor orders in DB: ${allVO.length}`);
  const matchedVO = allVO.filter(vo => 
    (vo._id && vo._id.toString().toUpperCase().includes('1C560D63')) ||
    (vo.order && vo.order.toString().toUpperCase().includes('1C560D63')) ||
    (vo.vendorOrderNumber && vo.vendorOrderNumber.toUpperCase().includes('1C560D63'))
  );
  console.log('Matched vendor orders for 1C560D63:', matchedVO.map(vo => ({
    _id: vo._id,
    order: vo.order,
    vendor: vo.vendor,
    createdAt: vo.createdAt,
    status: vo.status
  })));

  // Search invoices
  const allInvoices = await Invoice.find({}).lean();
  console.log(`Total invoices in DB: ${allInvoices.length}`);
  const matchedInvoices = allInvoices.filter(i => 
    (i.invoiceNumber && (i.invoiceNumber.includes('000008') || i.invoiceNumber.includes('VND') || i.invoiceNumber.includes('1C560D63'))) ||
    (i.order && i.order.toString().toUpperCase().includes('1C560D63')) ||
    (i.vendorOrder && i.vendorOrder.toString().toUpperCase().includes('1C560D63'))
  );
  console.log('Matched invoices in DB:', matchedInvoices.map(i => ({
    _id: i._id,
    invoiceNumber: i.invoiceNumber,
    invoiceType: i.invoiceType,
    order: i.order,
    vendorOrder: i.vendorOrder,
    issuedAt: i.issuedAt,
    sellerSnapshot: i.sellerSnapshot?.legalName,
    operatorSnapshot: i.operatorSnapshot,
    pdfPath: i.pdfPath
  })));

  await mongoose.disconnect();
}

inspect().catch(err => {
  console.error('Inspection error:', err);
  process.exit(1);
});
