import type { MiddlewareHandler } from 'hono';

/**
 * Demo pública: quien llega encuentra los datos originales, aunque otra persona haya hecho cambios antes.
 * Espera a que nadie use la aplicación durante `minutos`. Leer también cuenta como uso; el canal de avisos no,
 * porque queda abierto en una pestaña olvidada.
 * Como tope, también vuelve a las 6 horas del primer cambio o a los 3.000 cambios: nadie puede dejarla alterada para siempre.
 */
const TOPE_MS = 6 * 3_600_000;
const TOPE_CAMBIOS = 3000;
export function vueltaAlInicio(minutos: number, restaurar: () => void, reloj: () => number = Date.now) {
  let ultimoUso = reloj();
  let primero = 0;
  let cambios = 0;
  const anotar: MiddlewareHandler = async (c, sigue) => {
    // La consulta automática de una pantalla sin canal en vivo tampoco es uso: puede ser una pestaña olvidada.
    if (c.req.path !== '/api/cambios' && !(c.req.method === 'GET' && c.req.query('sondeo'))) ultimoUso = reloj();
    await sigue();
    // Cuenta solo lo que se guardó: un pedido rechazado no cambia nada.
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && c.res.status < 400 && !cambios++) primero = reloj();
  };
  const revisar = () => {
    const t = reloj();
    if (!cambios || (t - ultimoUso < minutos * 60_000 && t - primero < TOPE_MS && cambios < TOPE_CAMBIOS)) return false;
    restaurar();
    cambios = 0;
    return true;
  };
  return { anotar, revisar };
}
