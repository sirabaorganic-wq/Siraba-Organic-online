const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const axios = require('axios');

async function testMultiplePincodes() {
  const email = process.env.SHIPROCKET_API_EMAIL;
  const password = process.env.SHIPROCKET_API_PASSWORD;
  const baseUrl = (process.env.SHIPROCKET_BASE_URL || 'https://apiv2.shiprocket.in/v1/external')
    .replace('/v1/payload', '/v1/external');

  const client = axios.create({ baseURL: baseUrl, timeout: 15000 });
  const authRes = await client.post('/auth/login', { email, password });
  const token = authRes.data?.token;
  const headers = { Authorization: `Bearer ${token}` };

  const pincodes = ['122001', '122002', '122102', '110001', '110020', '302001', '342001', '400001', '560001', '700001'];

  console.log('Testing Pickup 343041 (Rapid Organic, Sanchore) to multiple delivery pincodes:\n');

  for (const pin of pincodes) {
    try {
      const res = await client.get('/courier/serviceability/', {
        headers,
        params: {
          pickup_postcode: '343041',
          delivery_postcode: pin,
          weight: 0.5,
          cod: 0,
        },
      });

      const list = res.data?.data?.available_courier_companies || [];
      console.log(`Pincode ${pin}: ${list.length} couriers returned`);
      list.forEach((c) => {
        console.log(`   -> [ID: ${c.courier_company_id}] ${c.courier_name} | Rate: ₹${c.rate} | ETD: ${c.etd} (${c.estimated_delivery_days}d) | Rating: ${c.rating}`);
      });
    } catch (e) {
      console.error(`Pincode ${pin} failed:`, e.response?.data?.message || e.message);
    }
  }
}

testMultiplePincodes().catch(console.error);
