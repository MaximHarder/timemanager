/**
 * Public Vite env (VITE_*). Vite injects via define; Jest sees process.env.
 */
export function getPublicEnv(
  name: 'VITE_VAPID_PUBLIC_KEY' | 'VITE_PUSH_API_URL' | 'VITE_PUSH_API_KEY'
): string {
  if (typeof process !== 'undefined' && process.env && process.env[name]) {
    return String(process.env[name]);
  }
  return '';
}
