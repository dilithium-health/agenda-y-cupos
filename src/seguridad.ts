import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context, MiddlewareHandler } from 'hono';

/** La pantalla solo carga archivos propios. Los estilos en línea se permiten en atributos, porque hay barras y tonos que se calculan. */
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "style-src-attr 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');
const CABECERAS = {
  'Content-Security-Policy': CSP,
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Robots-Tag': 'noindex, nofollow',
};
/** Lo que responde la API no se guarda en el disco del navegador, porque puede traer teléfonos. Los archivos de la pantalla se revalidan. */
export const cabeceras: MiddlewareHandler = async (c, sigue) => {
  await sigue();
  for (const [k, v] of Object.entries(CABECERAS)) c.header(k, v);
  c.header('Cache-Control', c.req.path.startsWith('/api/') ? 'no-store' : 'no-cache');
};

/** ¿Escucha solo en este computador? Entonces solo se responde a direcciones locales. */
export function esLocal(anfitrion: string) {
  const h = anfitrion
    .toLowerCase()
    .replace(/\.$/, '')
    .replace(/^\[|\]$/g, '');
  if (h === 'localhost' || /^127(\.\d{1,3}){1,3}$/.test(h)) return true;
  // Cualquier forma de escribir ::1, también ::ffff:127.x.x.x: la URL la deja en su forma corta.
  try {
    const v6 = new URL(`http://[${h}]`).hostname;
    return v6 === '[::1]' || v6.startsWith('[::ffff:7f');
  } catch {
    return false;
  }
}
const LOCAL = /^(localhost|127(\.\d{1,3}){3}|\[::1\])(:\d+)?$/i;
const sitio = (u: string) => {
  try {
    return new URL(u).host;
  } catch {
    return '';
  }
};
const error = (c: Context, t: string, n: 403 | 415 | 429) => c.json({ error: t }, n);
/** Otro sitio web, abierto en el mismo navegador, no puede registrar nada a nombre de quien usa la aplicación.
 * En un computador propio, además, solo se responde a direcciones locales. */
export const mismoSitio =
  (soloLocal: boolean): MiddlewareHandler =>
  async (c, sigue) => {
    const host = c.req.header('host') ?? '';
    const origen = c.req.header('origin');
    if (soloLocal && !LOCAL.test(host)) return error(c, 'Dirección no permitida', 403);
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      if (c.req.header('sec-fetch-site') === 'cross-site' || (origen !== undefined && sitio(origen) !== host))
        return error(c, 'Pedido desde otro sitio', 403);
      if (!/^application\/json\s*(;|$)/i.test(c.req.header('content-type') ?? ''))
        return error(c, 'Se espera JSON', 415);
    }
    await sigue();
  };

/** Solo en la demo pública: cuánto puede pedir cada dirección por minuto, y cuántas pantallas pueden quedar abiertas a la vez. */
export interface Topes {
  cambios: number;
  lecturas: number;
  cambiosTotal: number;
  canales: number;
  canalesTotal: number;
  direcciones?: number;
}
export const TOPES: Topes = { cambios: 90, lecturas: 900, cambiosTotal: 600, canales: 20, canalesTotal: 1000 };
/** De dónde sale la dirección de quien pide. */
export type Direccion = (c: Context) => string;
/** La de la conexión. Es la que vale, salvo detrás de un proxy, donde todas serían la del proxy. */
export const conexion: Direccion = c => {
  try {
    return getConnInfo(c).remote.address || 'sin dirección';
  } catch {
    return 'sin dirección';
  }
};
/** Detrás de un proxy, la cabecera que ese proxy escribe siempre (en Railway, X-Real-IP). Si llegara con varios valores, vale el último, el del proxy. */
export const cabeceraIp =
  (nombre: string): Direccion =>
  c =>
    (c.req.header(nombre) ?? '').split(',').pop()!.trim() || 'sin dirección';
/** Pasado este número de direcciones en un minuto, las nuevas comparten un tope: la memoria no crece sin límite. */
const MAX_DIRECCIONES = 20_000;
export function limites(
  t: Topes = TOPES,
  reloj: () => number = Date.now,
  direccion: Direccion = conexion,
): MiddlewareHandler {
  let minuto = -1;
  let total = 0;
  const usos = new Map<string, number>();
  const canales = new Map<string, number>();
  const conCanal = new WeakSet<object>();
  let abiertos = 0;
  return async (c, sigue) => {
    const ip = direccion(c);
    const m = Math.floor(reloj() / 60_000);
    const lee = c.req.method === 'GET' || c.req.method === 'HEAD';
    if (m !== minuto) {
      minuto = m;
      total = 0;
      usos.clear();
    }
    const tipo = lee ? 'l' : 'c';
    const k = usos.has(tipo + ip) || usos.size < (t.direcciones ?? MAX_DIRECCIONES) ? tipo + ip : tipo + 'otras';
    const n = (usos.get(k) ?? 0) + 1;
    usos.set(k, n);
    const basta = () => {
      c.header('Retry-After', '60');
      return error(c, 'Demasiados pedidos. Espera un minuto.', 429);
    };
    if (n > (lee ? t.lecturas : t.cambios)) return basta();
    // Primero llega todo el cuerpo y después se mira el tope general: así no se lo salta quien deja muchos pedidos a medias.
    if (!lee) {
      await c.req.arrayBuffer();
      if (total >= t.cambiosTotal) return basta();
    }
    // Solo un GET abre el canal en vivo; otro pedido a esa ruta termina enseguida y no ocupa lugar.
    if (c.req.path !== '/api/cambios' || c.req.method !== 'GET') {
      // El tope general cuenta lo que se guardó: con pedidos rechazados nadie deja sin registrar a los demás.
      await sigue();
      if (!lee && c.res.status < 400) total++;
      return;
    }
    // Un canal por conexión. Varios encadenados en la misma no avisan su cierre y ocuparían lugar para siempre.
    const mios = canales.get(ip) ?? 0;
    const conexionTcp = (c.env as { incoming?: { socket?: object } } | undefined)?.incoming?.socket;
    if ((conexionTcp && conCanal.has(conexionTcp)) || mios >= t.canales || abiertos >= t.canalesTotal)
      return error(c, 'Hay demasiadas pantallas abiertas', 429);
    canales.set(ip, mios + 1);
    abiertos++;
    if (conexionTcp) conCanal.add(conexionTcp);
    let cerrado = false;
    const soltar = () => {
      if (cerrado) return;
      cerrado = true;
      abiertos--;
      if (conexionTcp) conCanal.delete(conexionTcp);
      const q = canales.get(ip)! - 1;
      if (q) canales.set(ip, q);
      else canales.delete(ip);
    };
    c.req.raw.signal.addEventListener('abort', soltar);
    if (c.req.raw.signal.aborted) soltar();
    // Si no quedó un canal abierto (un error, por ejemplo), el lugar se devuelve de inmediato.
    try {
      await sigue();
    } finally {
      if (!c.res.headers.get('content-type')?.startsWith('text/event-stream')) soltar();
    }
  };
}
