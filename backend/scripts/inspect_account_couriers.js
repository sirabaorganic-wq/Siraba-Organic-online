const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const axios = require('axios');

async function getCouriers() {
  const email = process.env.SHIPROCKET_API_EMAIL;
  const password = process.env.SHIPROCKET_API_PASSWORD;
  const baseUrl = (process.env.SHIPROCKET_BASE_URL || 'https://apiv2.shiprocket.in/v1/external')
    .replace('/v1/payload', '/v1/external');

  const client = axios.create({ baseURL: baseUrl, timeout: 15000 });
  const authRes = await client.post('/auth/login', { email, password });
  const token = authRes.data?.token;
  const headers = { Authorization: `Bearer ${token}` };

  const res = await client.get('/courier/courierListWithCounts', { headers });
  console.log('Total courier count:', res.data?.total_courier_count);
  const data = res.data?.courier_data || [];
  console.log('courier_data length:', data.length);
  data.forEach((c) => {
    console.log(`Courier ID: ${c.id || c.courier_company_id} | Name: "${c.name || c.courier_name}" | Status: ${c.status} | Mode: ${c.is_surface ? 'Surface' : 'Air'} | Weight: ${c.weight_cases} | Status text: ${c.status_text || ''}`);
  });
}

getCouriers().catch(console.error);
