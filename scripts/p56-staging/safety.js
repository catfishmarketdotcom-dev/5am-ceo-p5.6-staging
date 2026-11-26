export const STAGING_REF = 'ycfgrzuiyebmnwksnekl';
export function assertTarget(url, optIn) {
  if (optIn !== STAGING_REF || new URL(url).hostname !== `${STAGING_REF}.supabase.co` || new URL(url).protocol !== 'https:') {
    throw new Error('staging_target_refused');
  }
}
export function networkGuard(url, originalFetch) {
  const origin = new URL(url).origin;
  return (input, init) => {
    const target = new URL(input instanceof Request ? input.url : String(input));
    if (target.origin !== origin) throw new Error('external_network_refused');
    return originalFetch(input, { ...init, redirect: 'error' });
  };
}