const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const axios = require('axios');

async function inspectActiveCouriers() {
  const email = process.env.SHIPROCKET_API_EMAIL;
  const password = process.env.SHIPROCKET_API_PASSWORD;
  const baseUrl = (process.env.SHIPROCKET_BASE_URL || 'https://apiv2.shiprocket.in/v1/external')
    .replace('/v1/payload', '/v1/external');

  const client = axios.create({ baseURL: baseUrl, timeout: 15000 });
  const authRes = await client.post('/auth/login', { email, password });
  const token = authRes.data?.token;
  const headers = { Authorization: `Bearer ${token}` };

  const res = await client.get('/courier/courierListWithCounts', { headers });
  const all = res.data?.courier_data || [];
  const active = all.filter(c => c.status === 1 || c.status === '1');
  const inactive = all.filter(c => c.status === 0 || c.status === '0');

  console.log(`Total couriers: ${all.length}`);
  console.log(`Active couriers (status = 1): ${active.length}`);
  console.log(`Inactive couriers (status = 0): ${inactive.length}\n`);

  console.log('=== ACTIVE COURIERS ON SHIPROCKET ACCOUNT ===');
  active.forEach(c => {
    console.log(`- ID: ${c.id || c.courier_company_id} | Name: "${c.name || c.courier_name}" | Min Weight: ${c.min_weight}`);
  });
}

inspectActiveCouriers().catch(console.error);
