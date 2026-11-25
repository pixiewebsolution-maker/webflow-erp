// Adds a lead to the fake Graph API and delivers a signed webhook for it.
import { createHmac } from 'node:crypto';
const [, , id, name, email, phone, budget] = process.argv;
await fetch('http://localhost:4900/__admin/lead', {
  method: 'POST',
  body: JSON.stringify({
    id, form_id: 'F1', pageId: 'P1', ad_id: 'AD42', adset_id: 'AS42', campaign_id: 'C42', platform: 'ig', is_organic: false,
    field_data: [
      { name: 'full_name', values: [name] },
      { name: 'email', values: [email] },
      { name: 'phone_number', values: [phone] },
      { name: 'monthly_budget', values: [budget] },
    ],
  }),
});
const body = JSON.stringify({ object: 'page', entry: [{ id: 'P1', time: 0, changes: [{ field: 'leadgen', value: { leadgen_id: id, page_id: 'P1', form_id: 'F1' } }] }] });
const sig = 'sha256=' + createHmac('sha256', 'test-secret').update(body).digest('hex');
const res = await fetch('http://localhost:4000/v1/webhooks/meta', { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': sig }, body });
console.log('webhook', res.status);
