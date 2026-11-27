const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

async function checkDetails() {
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/siraba-organic';
  await mongoose.connect(uri);

  const Order = mongoose.model('Order', new mongoose.Schema({}, { strict: false }));
  const Invoice = mongoose.model('Invoice', new mongoose.Schema({}, { strict: false }));
  const VendorOrder = mongoose.model('VendorOrder', new mongoose.Schema({}, { strict: false }));

  const order = await Order.findById('6b069b7a141715761c560d63').lean();
  console.log('--- ORDER DETAILS ---');
  console.log(JSON.stringify(order, null, 2));

  const vo = await VendorOrder.findById('6b069b7a141715761c560d87').lean();
  console.log('--- VENDOR ORDER DETAILS ---');
  console.log(JSON.stringify(vo, null, 2));

  const inv = await Invoice.findById('6b069cc5e2beca5fd52fec27').lean();
  console.log('--- INVOICE DETAILS ---');
  console.log(JSON.stringify(inv, null, 2));

  await mongoose.disconnect();
}

checkDetails().catch(err => {
  console.error(err);
  process.exit(1);
});
