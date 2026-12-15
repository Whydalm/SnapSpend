export function createTurnstile(env = process.env, request = fetch) {
  const testMode = env.TURNSTILE_MODE === 'test';
  const siteKey = testMode ? '1x00000000000000000000AA' : env.TURNSTILE_SITE_KEY?.trim();
  const secretKey = testMode ? '1x0000000000000000000000000000000AA' : env.TURNSTILE_SECRET_KEY?.trim();
  if (env.NODE_ENV === 'production' || env.PUBLIC_ORIGIN) {
    if (testMode || !siteKey || !secretKey || [siteKey, secretKey].some(key => /^[123]x0{18,}/.test(key))) {
      throw new Error('Public deployment requires live Turnstile keys and test mode disabled.');
    }
  }
  if (!siteKey && !secretKey) return null;
  if (!siteKey || !/^[a-z\d_-]+$/i.test(siteKey) || !secretKey) {
    throw new Error('Set both TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY.');
  }

  async function verify(token, action, hostname) {
    if (typeof token !== 'string' || !token.trim() || token.length > 2048) return false;
    const response = await request('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret: secretKey, response: token }),
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
    });
    if (!response.ok) throw new Error('Turnstile validation is unavailable.');
    const result = await response.json();
    if (result?.success !== true) return false;
    return testMode || (result.action === action && result.hostname === hostname);
  }

  return { siteKey, testMode, verify };
}
