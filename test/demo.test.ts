import { Hono } from 'hono';
import { expect, test } from 'vitest';
import { crearApi } from '../src/api';
import { abrir, rehacer } from '../src/db';
import { vueltaAlInicio } from '../src/demo';
import { importar } from '../src/importar';

const REFERENCIA = '2026-12-16 12:00';
const cargar = (db: ReturnType<typeof abrir>) => importar(db, 'datos/paquete', REFERENCIA);
function montar() {
  const db = abrir(':memory:');
  cargar(db);
  let ahora = 0;
  const { api, servicio } = crearApi(db);
  const demo = vueltaAlInicio(
    30,
    () => rehacer(db, () => cargar(db)),
    () => ahora,
  );
  const app = new Hono();
  app.use('/api/*', demo.anotar);
  app.route('/', api);
  const pedir = (ruta: string, metodo = 'GET', cuerpo?: unknown) =>
    app.request('/api' + ruta, { method: metodo, body: cuerpo && (JSON.stringify(cuerpo) as any) });
  return {
    db,
    servicio,
    demo,
    pedir,
    pasan: (min: number) => {
      ahora += min * 60_000;
    },
  };
}
const cancelar = async (m: ReturnType<typeof montar>) => {
  const c = m.servicio.citas().find(c => c.estado === 'agendada' && c.fecha === '2026-12-17')!;
  expect((await m.pedir(`/citas/${c.id}/estado`, 'POST', { estado: 'cancelada', quien: 'Secretaria 1' })).status).toBe(
    200,
  );
};

test('la demo vuelve exactamente a los datos del paquete, y las protecciones siguen puestas', async () => {
  const m = montar();
  const antes = JSON.stringify(m.servicio.estado());
  await cancelar(m);
  const k = m.servicio.cupos()[0]!;
  const quien = 'Secretaria 1';
  const { pac } = m.servicio.espera()[0]!;
  await m.pedir(`/cupos/${k.id}/ofertas`, 'POST', { pac, respuesta: 'No contestó', quien });
  await m.pedir('/reloj', 'POST', { corre: true });
  expect(JSON.stringify(m.servicio.estado())).not.toBe(antes);
  m.pasan(30);
  expect(m.demo.revisar()).toBe(true);
  expect(JSON.stringify(m.servicio.estado())).toBe(antes);
  expect(m.db.pragma('foreign_keys', { simple: true })).toBe(1);
  expect(() => m.db.prepare("UPDATE citas SET estado = 'agendada' WHERE estado = 'atendida'").run()).toThrow(
    'Cambio de estado no permitido',
  );
  await cancelar(m);
  expect(JSON.stringify(m.servicio.estado())).not.toBe(antes);
});
test('no vuelve mientras alguien la usa, aunque solo esté leyendo', async () => {
  const m = montar();
  await cancelar(m);
  m.pasan(29);
  await m.pedir('/estado');
  m.pasan(29);
  expect(m.demo.revisar()).toBe(false);
  m.pasan(1);
  expect(m.demo.revisar()).toBe(true);
});
test('una pestaña olvidada no la detiene, y sin cambios no hay nada que rehacer', async () => {
  const m = montar();
  m.pasan(60);
  expect(m.demo.revisar()).toBe(false);
  await cancelar(m);
  m.pasan(30);
  const r = await m.pedir('/cambios');
  await r.body?.cancel();
  expect(m.demo.revisar()).toBe(true);
  m.pasan(60);
  expect(m.demo.revisar()).toBe(false);
});
test('si la carga falla, queda lo que había', async () => {
  const m = montar();
  await cancelar(m);
  const antes = JSON.stringify(m.servicio.estado());
  expect(() =>
    rehacer(m.db, () => {
      throw new Error('carga');
    }),
  ).toThrow('carga');
  expect(JSON.stringify(m.servicio.estado())).toBe(antes);
  expect(m.db.pragma('foreign_keys', { simple: true })).toBe(1);
});
test('los pedidos rechazados no cuentan como cambios: no fuerzan la vuelta a los datos originales', async () => {
  const m = montar();
  for (let i = 0; i < 3; i++) expect((await m.pedir('/reloj', 'POST', { corre: 'no' })).status).toBe(400);
  m.pasan(31);
  expect(m.demo.revisar()).toBe(false);
});
test('la consulta automática de una pestaña sin canal en vivo no impide la vuelta', async () => {
  const m = montar();
  await cancelar(m);
  for (let i = 0; i < 6; i++) {
    m.pasan(5);
    await m.pedir('/estado?sondeo=1');
  }
  expect(m.demo.revisar()).toBe(true);
});
