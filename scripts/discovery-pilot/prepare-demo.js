// Manual-only: create a fresh synthetic business for a repeatable browser demonstration; the Fuur tenant is never modified.
import { stagingTarget, must, signIn, DEMO_ORG } from './common.js';
const target = stagingTarget();
const { client, userId } = await signIn(target, 'demo');
const org = must(await client.from('organizations').select('id').eq('name', DEMO_ORG).single());
const business = must(await client.from('org_businesses').insert({ name: `Fixture Company (synthetic ${Date.now()})`, sector: 'Existing industry value (synthetic)', organization_id: org.id, user_id: userId }).select('id').single());
must(await client.from('organization_preferences').upsert({ user_id: userId, organization_id: org.id, business_id: business.id, updated_at: new Date().toISOString() }));
console.log(`Fresh synthetic demo business ${business.id}; Fuur tenant untouched.`);
