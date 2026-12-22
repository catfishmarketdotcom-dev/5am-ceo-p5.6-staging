// Manual-only helpers for the website discovery pilot. Never imported by the app. Staging only.
import { createClient } from '@supabase/supabase-js';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { assertTarget, networkGuard, STAGING_REF } from '../p56-staging/safety.js';

export const CREDENTIALS = '/tmp/discovery-pilot/credentials.json';
export const IDENTITIES = {
  fuur: { email: 'fuur-pilot-owner@discovery-pilot.invalid', name: 'Fuur Pilot Synthetic Owner' },
  demo: { email: 'discovery-demo-owner@discovery-pilot.invalid', name: 'Discovery Demo Synthetic Owner' },
  suite: { email: 'discovery-suite-owner@discovery-pilot.invalid', name: 'Discovery Suite Synthetic Owner' },
  viewer: { email: 'discovery-suite-viewer@discovery-pilot.invalid', name: 'Discovery Suite Synthetic Viewer' },
};
export const FUUR_ORG = 'Fuur.ai — staging pilot (synthetic)';
export const DEMO_ORG = 'Discovery Demo (synthetic)';
export const opts = { auth: { persistSession: false, autoRefreshToken: false } };

/** Refuses any target other than the staging backend and blocks every other network origin. */
export function stagingTarget() {
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  assertTarget(url, process.env.DISCOVERY_PILOT_STAGING);
  if (process.env.VITE_SUPABASE_PROJECT_ID !== STAGING_REF || !anonKey) throw new Error('staging_target_refused');
  globalThis.fetch = networkGuard(url, globalThis.fetch.bind(globalThis));
  return { url, anonKey };
}
export const must = (r) => { if (r.error) throw new Error(JSON.stringify(r.error)); return r.data; };
export function saveCredentials(value) { mkdirSync('/tmp/discovery-pilot', { recursive: true }); writeFileSync(CREDENTIALS, JSON.stringify(value), { mode: 0o600 }); }
export function loadCredentials() {
  if (!existsSync(CREDENTIALS)) throw new Error('Run scripts/discovery-pilot/provision.js first.');
  return JSON.parse(readFileSync(CREDENTIALS, 'utf8'));
}
export async function signIn(target, tag) {
  const credentials = loadCredentials()[tag];
  const client = createClient(target.url, target.anonKey, opts);
  const session = must(await client.auth.signInWithPassword({ email: IDENTITIES[tag].email, password: credentials.password }));
  return { client, userId: session.user.id };
}
