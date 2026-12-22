// Manual-only. Provisions the synthetic Fuur.ai staging tenant and the synthetic demo tenant. Idempotent.
// DISCOVERY_PILOT_STAGING=ycfgrzuiyebmnwksnekl bun scripts/discovery-pilot/provision.js
// Creates no production records, copies nothing from production, and never prints a credential.
import { createClient } from '@supabase/supabase-js';
import { stagingTarget, must, opts, IDENTITIES, FUUR_ORG, DEMO_ORG, saveCredentials, signIn } from './common.js';

const target = stagingTarget();
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!serviceKey) throw new Error('staging_credentials_missing');
const admin = createClient(target.url, serviceKey, opts);

const existing = must(await admin.auth.admin.listUsers({ page: 1, perPage: 200 })).users;
const credentials = {};
for (const [tag, identity] of Object.entries(IDENTITIES)) {
  const password = `${crypto.randomUUID()}Aa1!`;
  const found = existing.find((u) => u.email === identity.email);
  // Synthetic .invalid identities only; an existing synthetic identity just gets a fresh local password.
  const user = found
    ? must(await admin.auth.admin.updateUserById(found.id, { password })).user
    : must(await admin.auth.admin.createUser({ email: identity.email, password, email_confirm: true, user_metadata: { full_name: identity.name } })).user;
  credentials[tag] = { id: user.id, password };
  console.log(`${found ? 'kept' : 'created'} synthetic identity ${tag} ${user.id}`);
}
saveCredentials(credentials);

async function tenant(tag, orgName, business) {
  const { client, userId } = await signIn(target, tag);
  const orgs = must(await client.from('organizations').select('id,name').eq('name', orgName));
  const orgId = orgs[0]?.id ?? must(await client.rpc('p2_create_organization', { p_name: orgName, p_timezone: 'UTC' }));
  const businesses = must(await client.from('org_businesses').select('id,name').eq('organization_id', orgId).eq('name', business.name));
  const businessId = businesses[0]?.id ?? must(await client.from('org_businesses').insert({ ...business, organization_id: orgId, user_id: userId }).select('id').single()).id;
  must(await client.from('organization_preferences').upsert({ user_id: userId, organization_id: orgId, business_id: businessId, updated_at: new Date().toISOString() }));
  console.log(`${tag}: organisation ${orgId} business ${businessId} member ${userId} (owner)`);
}
await tenant('fuur', FUUR_ORG, { name: 'Fuur.ai' });
await tenant('demo', DEMO_ORG, { name: 'Fixture Company (synthetic)', sector: 'Existing industry value (synthetic)' });
console.log('provisioned');
