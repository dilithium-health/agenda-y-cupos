import type { MiddlewareHandler } from 'hono';

/**
 * Demo pública: quien llega encuentra los datos originales, aunque otra persona haya hecho cambios antes.
 * Espera a que nadie use la aplicación durante `minutos`. Leer también cuenta como uso; el canal de avisos no,
 * porque queda abierto en una pestaña olvidada.
 */
export function vueltaAlInicio(minutos: number, restaurar: () => void, reloj: () => number = Date.now) {
  let ultimoUso = reloj(), cambiada = false;
  const anotar: MiddlewareHandler = async (c, sigue) => {
    if (c.req.path !== '/api/cambios') ultimoUso = reloj();
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') cambiada = true;
    await sigue();
  };
  const revisar = () => {
    if (!cambiada || reloj() - ultimoUso < minutos * 60_000) return false;
    restaurar(); cambiada = false; return true;
  };
  return { anotar, revisar };
}
