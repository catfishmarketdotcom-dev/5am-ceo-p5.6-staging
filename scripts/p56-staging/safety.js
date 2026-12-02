export const STAGING_REF = 'ycfgrzuiyebmnwksnekl';
export const STAGING_HOSTS = [`${STAGING_REF}.supabase.co`, 'c--d84e1ce2-76d1-43f0-9072-e1ff9567bcd0-prod.lovable.cloud'];
// Staging-only marker account; created in staging, absent from production.
export const STAGING_MARKER_USER = '99b20fd4-abc1-4391-8547-02144c89588d';
export function assertTarget(url, optIn) {
  if (optIn !== STAGING_REF || !STAGING_HOSTS.includes(new URL(url).hostname) || new URL(url).protocol !== 'https:') {
    throw new Error('staging_target_refused');
  }
}
export function networkGuard(url, originalFetch, allowedOrigins = new Set()) {
  const origin = new URL(url).origin;
  return (input, init) => {
    const target = new URL(input instanceof Request ? input.url : String(input));
    if (target.origin !== origin && !allowedOrigins.has(target.origin)) throw new Error('external_network_refused');
    return originalFetch(input, { ...init, redirect: 'error' });
  };
}