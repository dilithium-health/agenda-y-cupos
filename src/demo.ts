import type { MiddlewareHandler } from 'hono';

/**
 * Demo pública: quien llega encuentra los datos originales, aunque otra persona haya hecho cambios antes.
 * Espera a que nadie use la aplicación durante `minutos`. Leer también cuenta como uso; el canal de avisos no,
 * porque queda abierto en una pestaña olvidada.
 * Como tope, también vuelve a las 6 horas del primer cambio o a los 3.000 cambios: nadie puede dejarla alterada para siempre.
 */
const TOPE_MS = 6 * 3_600_000, TOPE_CAMBIOS = 3000;
export function vueltaAlInicio(minutos: number, restaurar: () => void, reloj: () => number = Date.now) {
  let ultimoUso = reloj(), primero = 0, cambios = 0;
  const anotar: MiddlewareHandler = async (c, sigue) => {
    if (c.req.path !== '/api/cambios') ultimoUso = reloj();
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') { if (!cambios++) primero = reloj(); }
    await sigue();
  };
  const revisar = () => {
    const t = reloj();
    if (!cambios || t - ultimoUso < minutos * 60_000 && t - primero < TOPE_MS && cambios < TOPE_CAMBIOS) return false;
    restaurar(); cambios = 0; return true;
  };
  return { anotar, revisar };
}
