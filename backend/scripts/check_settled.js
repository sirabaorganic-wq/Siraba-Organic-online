const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');

async function checkSettledOrders() {
  await mongoose.connect(process.env.MONGO_URI);
  const VendorOrder = require('../models/VendorOrder');

  const settled = await VendorOrder.find({ settlementStatus: 'settled' }).lean();
  console.log(`VendorOrders with settlementStatus: 'settled': ${settled.length}`);
  
  const allVO = await VendorOrder.find().lean();
  const settlementStatuses = {};
  const orderStatuses = {};
  allVO.forEach(vo => {
    settlementStatuses[vo.settlementStatus] = (settlementStatuses[vo.settlementStatus] || 0) + 1;
    orderStatuses[vo.status] = (orderStatuses[vo.status] || 0) + 1;
  });
  console.log('Settlement statuses across all VO:', settlementStatuses);
  console.log('Order statuses across all VO:', orderStatuses);

  await mongoose.disconnect();
}

checkSettledOrders().catch(console.error);
