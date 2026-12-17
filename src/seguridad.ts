import type { Context, MiddlewareHandler } from 'hono';

/** La pantalla solo carga archivos propios. Los estilos en línea se permiten en atributos, porque hay barras y tonos que se calculan. */
const CSP = ["default-src 'none'", "script-src 'self'", "style-src 'self'", "style-src-attr 'unsafe-inline'", "img-src 'self' data:", "font-src 'self'",
  "connect-src 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"].join('; ');
const CABECERAS = { 'Content-Security-Policy': CSP, 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()', 'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin', 'Strict-Transport-Security': 'max-age=31536000', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-cache' };
export const cabeceras: MiddlewareHandler = async (c, sigue) => { await sigue(); for (const [k, v] of Object.entries(CABECERAS)) c.header(k, v); };

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i, sitio = (u: string) => { try { return new URL(u).host; } catch { return ''; } };
const error = (c: Context, t: string, n: 403 | 415 | 429) => c.json({ error: t }, n);
/** Otro sitio web, abierto en el mismo navegador, no puede registrar nada a nombre de quien usa la aplicación.
 * En un computador propio, además, solo se responde a direcciones locales. */
export const mismoSitio = (soloLocal: boolean): MiddlewareHandler => async (c, sigue) => {
  const host = c.req.header('host') ?? '', origen = c.req.header('origin');
  if (soloLocal && !LOCAL.test(host)) return error(c, 'Dirección no permitida', 403);
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    if (c.req.header('sec-fetch-site') === 'cross-site' || origen !== undefined && sitio(origen) !== host) return error(c, 'Pedido desde otro sitio', 403);
    if (!/^application\/json\b/i.test(c.req.header('content-type') ?? '')) return error(c, 'Se espera JSON', 415);
  }
  await sigue();
};

/** Solo en la demo pública: cuánto puede pedir cada dirección por minuto, y cuántas pantallas pueden quedar abiertas a la vez. */
export interface Topes { cambios: number; lecturas: number; cambiosTotal: number; canales: number; canalesTotal: number }
export const TOPES: Topes = { cambios: 90, lecturas: 900, cambiosTotal: 600, canales: 30, canalesTotal: 300 };
export function limites(t: Topes = TOPES, reloj: () => number = Date.now): MiddlewareHandler {
  let minuto = -1, total = 0; const usos = new Map<string, number>(), canales = new Map<string, number>(); let abiertos = 0;
  return async (c, sigue) => {
    // La dirección la escribe el servicio donde se publica; si faltara, todos comparten un mismo tope.
    const ip = c.req.header('x-real-ip') ?? 'sin dirección', m = Math.floor(reloj() / 60_000), lee = c.req.method === 'GET' || c.req.method === 'HEAD';
    if (m !== minuto) { minuto = m; total = 0; usos.clear(); }
    const k = (lee ? 'l' : 'c') + ip, n = (usos.get(k) ?? 0) + 1; usos.set(k, n);
    if (n > (lee ? t.lecturas : t.cambios) || !lee && ++total > t.cambiosTotal) { c.header('Retry-After', '60'); return error(c, 'Demasiados pedidos. Espera un minuto.', 429); }
    if (c.req.path !== '/api/cambios') return sigue();
    const mios = canales.get(ip) ?? 0;
    if (mios >= t.canales || abiertos >= t.canalesTotal) return error(c, 'Hay demasiadas pantallas abiertas', 429);
    canales.set(ip, mios + 1); abiertos++; let cerrado = false;
    c.req.raw.signal.addEventListener('abort', () => { if (cerrado) return; cerrado = true; abiertos--;
      const q = canales.get(ip)! - 1; if (q) canales.set(ip, q); else canales.delete(ip); });
    await sigue();
  };
}
