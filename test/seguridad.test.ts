import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { vueltaAlInicio } from '../src/demo';
import { cabeceraIp, cabeceras, esLocal, limites, mismoSitio } from '../src/seguridad';
import { escenario } from './ayuda';

const JSON_ = { 'Content-Type': 'application/json' };
function app(local = true, ...antes: Parameters<Hono['use']>[1][]) {
  const a = new Hono();
  a.use(cabeceras);
  a.use(mismoSitio(local));
  for (const m of antes) a.use('/api/*', m);
  a.get('/api/x', c => c.json(1));
  a.get('/api/cambios', c => c.body(new ReadableStream(), 200, { 'Content-Type': 'text/event-stream' }));
  a.post('/api/x', c => c.json(1));
  return a;
}
const pedir = (a: Hono, metodo: string, h: Record<string, string> = {}, ruta = '/api/x', signal?: AbortSignal) =>
  a.request('http://localhost:4340' + ruta, {
    method: metodo,
    headers: { host: 'localhost:4340', ...h },
    body: metodo === 'POST' ? '{}' : undefined,
    signal,
  });

describe('pedidos de otros sitios', () => {
  it('rechaza cambios que vienen de otra página y acepta los propios', async () => {
    const a = app();
    expect((await pedir(a, 'POST', { ...JSON_, origin: 'https://otro.example' })).status).toBe(403);
    expect((await pedir(a, 'POST', { ...JSON_, origin: 'null' })).status).toBe(403);
    expect((await pedir(a, 'POST', { ...JSON_, 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    expect((await pedir(a, 'POST', { 'Content-Type': 'text/plain' })).status).toBe(415);
    expect((await pedir(a, 'POST', { 'Content-Type': 'application/json-x' })).status).toBe(415);
    expect((await pedir(a, 'POST', { 'Content-Type': 'application/json; charset=utf-8' })).status).toBe(200);
    expect((await pedir(a, 'POST', { ...JSON_, origin: 'http://localhost:4340' })).status).toBe(200);
  });
  it('en un computador propio solo responde a direcciones locales', async () => {
    expect((await pedir(app(), 'GET', { host: 'otro.example' })).status).toBe(403);
    expect((await pedir(app(false), 'GET', { host: 'demo.example' })).status).toBe(200);
  });
  it('toda respuesta lleva las protecciones del navegador, también los rechazos', async () => {
    for (const r of [await pedir(app(), 'GET'), await pedir(app(), 'GET', { host: 'otro.example' })]) {
      expect(r.headers.get('content-security-policy')).toContain("script-src 'self';");
      expect(r.headers.get('x-frame-options')).toBe('DENY');
    }
  });
});
describe('topes de la demo pública', () => {
  it('los pedidos rechazados no gastan el tope de todos', async () => {
    const a = app(false, limites({ ...t, cambios: 9, cambiosTotal: 2 }, Date.now, cabeceraIp('x-real-ip')));
    for (let i = 0; i < 5; i++)
      expect((await pedir(a, 'POST', { ...JSON_, 'x-real-ip': '1' }, '/api/nada')).status).toBe(404);
    const post = async () => (await pedir(a, 'POST', { ...JSON_, 'x-real-ip': '2' })).status;
    expect([await post(), await post(), await post()]).toEqual([200, 200, 429]);
  });
  it('si el canal falla al abrirse, devuelve su lugar', async () => {
    const a = new Hono();
    a.use('/api/*', limites({ ...t, lecturas: 99 }, Date.now, cabeceraIp('x-real-ip')));
    let falla = true;
    a.get('/api/cambios', c => (falla ? c.json({}, 500) : c.json(1)));
    expect((await pedir(a, 'GET', { 'x-real-ip': '1' }, '/api/cambios')).status).toBe(500);
    falla = false;
    expect((await pedir(a, 'GET', { 'x-real-ip': '1' }, '/api/cambios')).status).toBe(200);
  });
  it('un HEAD o un POST al canal en vivo no ocupa lugar', async () => {
    const a = app(
      false,
      limites({ ...t, lecturas: 99, cambiosTotal: 99, canales: 1 }, Date.now, cabeceraIp('x-real-ip')),
    );
    for (const m of ['HEAD', 'HEAD', 'POST']) await pedir(a, m, { ...JSON_, 'x-real-ip': '1' }, '/api/cambios');
    expect((await pedir(a, 'GET', { 'x-real-ip': '1' }, '/api/cambios')).status).toBe(200);
  });
  it('reconoce cualquier forma de escribir una dirección de este computador', () => {
    for (const h of [
      'localhost',
      'LOCALHOST.',
      '127.0.0.1',
      '127.1',
      '127.0.0.2',
      '::1',
      '[::1]',
      '0:0:0:0:0:0:0:1',
      '::ffff:127.0.0.1',
    ])
      expect(esLocal(h), h).toBe(true);
    for (const h of ['0.0.0.0', '::', '192.168.1.5', 'demo.example', '127']) expect(esLocal(h), h).toBe(false);
  });
  it('sin una cabecera declarada, la dirección es la de la conexión: inventar X-Real-IP no cambia nada', async () => {
    const a = app(false, limites({ ...t, cambiosTotal: 99 }));
    const post = async (ip: string) => (await pedir(a, 'POST', { ...JSON_, 'x-real-ip': ip })).status;
    expect([await post('1'), await post('2'), await post('3')]).toEqual([200, 200, 429]);
  });
  it('detrás de un proxy vale el último valor de la cabecera, el que escribe el proxy', async () => {
    const a = app(false, limites({ ...t, cambios: 1, cambiosTotal: 99 }, Date.now, cabeceraIp('x-real-ip')));
    const post = async (ip: string) => (await pedir(a, 'POST', { ...JSON_, 'x-real-ip': ip })).status;
    expect([await post('9.9.9.9, 2.2.2.2'), await post('2.2.2.2'), await post('3.3.3.3')]).toEqual([200, 429, 200]);
  });
  it('con demasiadas direcciones en un minuto, las nuevas comparten un tope y la memoria no crece', async () => {
    const a = app(false, limites({ ...t, cambiosTotal: 99, direcciones: 2 }, Date.now, cabeceraIp('x-real-ip')));
    const post = async (ip: string) => (await pedir(a, 'POST', { ...JSON_, 'x-real-ip': ip })).status;
    expect([
      await post('1'),
      await post('2'),
      await post('3'),
      await post('4'),
      await post('5'),
      await post('1'),
    ]).toEqual([200, 200, 200, 200, 429, 200]);
  });
  const t = { cambios: 2, lecturas: 5, cambiosTotal: 3, canales: 1, canalesTotal: 2 };
  it('limita por dirección y en total, y se renueva al minuto', async () => {
    let ahora = 0;
    const a = app(
      false,
      limites(t, () => ahora, cabeceraIp('x-real-ip')),
    );
    const post = async (ip: string) => (await pedir(a, 'POST', { ...JSON_, 'x-real-ip': ip })).status;
    expect([await post('1'), await post('1'), await post('1')]).toEqual([200, 200, 429]);
    expect([await post('2'), await post('3')]).toEqual([200, 429]);
    ahora = 60_000;
    expect(await post('1')).toBe(200);
  });
  it('limita las pantallas abiertas y libera el lugar al cerrarlas', async () => {
    const a = app(false, limites({ ...t, lecturas: 99 }, Date.now, cabeceraIp('x-real-ip')));
    const k = new AbortController();
    const abrir = async (ip: string, s?: AbortSignal) =>
      (await pedir(a, 'GET', { 'x-real-ip': ip }, '/api/cambios', s)).status;
    expect([await abrir('1', k.signal), await abrir('1'), await abrir('2'), await abrir('3')]).toEqual([
      200, 429, 200, 429,
    ]);
    k.abort();
    expect(await abrir('3')).toBe(200);
  });
  it('vuelve a los datos originales a las 6 horas aunque alguien no pare de usarla', async () => {
    let ahora = 0;
    let veces = 0;
    const d = vueltaAlInicio(
      30,
      () => {
        veces++;
      },
      () => ahora,
    );
    const a = app(false, d.anotar);
    for (let h = 0; h < 6 * 6; h++) {
      await pedir(a, 'POST', JSON_);
      expect(d.revisar()).toBe(false);
      ahora += 10 * 60_000;
    }
    expect(d.revisar()).toBe(true);
    expect(veces).toBe(1);
  });
});
describe('datos que podrían hacer daño', () => {
  it('no acepta código ni fórmulas en el nombre de quien registra', async () => {
    const e = escenario();
    const id = e.cita('PAC-001', '11:30');
    for (const quien of ['<img src=x>', '=1+1', '@x', '-x', 'a;b', 'a\nb'])
      expect((await e.pedir('POST', `/citas/${id}/estado`, { estado: 'confirmada', quien })).status).toBe(400);
    expect(
      (await e.pedir('POST', `/citas/${id}/estado`, { estado: 'confirmada', quien: "María-José O'Higgins" })).status,
    ).toBe(200);
  });
  it('no agenda a más de un año', async () => {
    const e = escenario();
    const c = { pac: 'PAC-001', hora: '11:30', duracion: 30, profesional: 'P1', quien: 'S1' };
    expect((await e.pedir('POST', '/citas', { ...c, fecha: '9999-12-31' })).status).toBe(409);
    expect((await e.pedir('POST', '/citas', { ...c, fecha: '2027-12-16' })).status).toBe(201);
  });
});
