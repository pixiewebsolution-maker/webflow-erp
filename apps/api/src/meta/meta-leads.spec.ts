import { mapLead } from './meta-leads.service.js';

describe('mapLead', () => {
  const raw = {
    id: 'L1',
    created_time: '2026-11-11T10:00:00+0000',
    form_id: 'F1',
    ad_id: 'AD1',
    campaign_id: 'C1',
    field_data: [
      { name: 'full_name', values: ['Priya Kumari Sharma'] },
      { name: 'email', values: ['priya@example.com'] },
      { name: 'phone_number', values: ['+919812345678'] },
      { name: 'what_is_your_budget?', values: ['2L+'] },
      { name: 'which_city', values: ['Pune'] },
      { name: 'empty_one', values: [''] },
    ],
  };
  const questions = [
    { key: 'full_name', label: 'Full name', type: 'FULL_NAME' },
    { key: 'what_is_your_budget?', label: 'What is your budget?', type: 'CUSTOM' },
    { key: 'which_city', label: 'Which city?', type: 'CUSTOM' },
  ];

  it('maps standard fields, custom fields and keeps all answers', () => {
    const { data, answers } = mapLead(raw, questions, { 'what_is_your_budget?': 'custom:budget', which_city: 'ignore' });
    expect(data).toMatchObject({
      firstName: 'Priya',
      lastName: 'Kumari Sharma',
      email: 'priya@example.com',
      phone: '+919812345678',
      metaLeadId: 'L1',
      metaAdId: 'AD1',
      metaCampaignId: 'C1',
      customFields: { budget: '2L+' },
    });
    expect(answers).toEqual([
      { label: 'Full name', value: 'Priya Kumari Sharma' },
      { label: 'email', value: 'priya@example.com' },
      { label: 'phone number', value: '+919812345678' },
      { label: 'What is your budget?', value: '2L+' },
      { label: 'Which city?', value: 'Pune' },
    ]);
  });

  it('respects explicit first/last name over full name', () => {
    const { data } = mapLead(
      { ...raw, field_data: [{ name: 'first_name', values: ['A'] }, { name: 'last_name', values: ['B'] }, { name: 'full_name', values: ['X Y'] }] },
      [],
      {},
    );
    expect(data.firstName).toBe('A');
    expect(data.lastName).toBe('B');
  });
});
