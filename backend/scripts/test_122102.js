const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const axios = require('axios');

async function test122102() {
  const email = process.env.SHIPROCKET_API_EMAIL;
  const password = process.env.SHIPROCKET_API_PASSWORD;
  const baseUrl = (process.env.SHIPROCKET_BASE_URL || 'https://apiv2.shiprocket.in/v1/external')
    .replace('/v1/payload', '/v1/external');

  const client = axios.create({ baseURL: baseUrl, timeout: 15000 });
  const authRes = await client.post('/auth/login', { email, password });
  const token = authRes.data?.token;
  const headers = { Authorization: `Bearer ${token}` };

  console.log('Querying 343041 -> 122102 (weight: 0.5, cod: 0):');
  const res = await client.get('/courier/serviceability/', {
    headers,
    params: {
      pickup_postcode: '343041',
      delivery_postcode: '122102',
      weight: 0.5,
      cod: 0,
    },
  });

  const body = res.data;
  console.log('Status:', res.status);
  console.log('recommended_courier_company_id:', body?.data?.recommended_courier_company_id);
  const couriers = body?.data?.available_courier_companies || [];
  console.log('available_courier_companies count:', couriers.length);
  couriers.forEach((c, i) => {
    console.log(`[${i + 1}] ID: ${c.courier_company_id} | Name: "${c.courier_name}" | Rate: ₹${c.rate} | ETD: ${c.etd} (${c.estimated_delivery_days} days) | Rating: ${c.rating} | Mode: ${c.mode}`);
  });
}

test122102().catch(console.error);
