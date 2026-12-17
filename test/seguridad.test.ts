import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { vueltaAlInicio } from '../src/demo';
import { cabeceras, limites, mismoSitio } from '../src/seguridad';
import { escenario } from './ayuda';

const JSON_ = { 'Content-Type': 'application/json' };
function app(local = true, ...antes: Parameters<Hono['use']>[1][]) {
  const a = new Hono(); a.use(cabeceras); a.use(mismoSitio(local)); for (const m of antes) a.use('/api/*', m);
  a.get('/api/x', c => c.json(1)); a.get('/api/cambios', c => c.json(1)); a.post('/api/x', c => c.json(1)); return a;
}
const pedir = (a: Hono, metodo: string, h: Record<string, string> = {}, ruta = '/api/x', signal?: AbortSignal) =>
  a.request('http://localhost:4340' + ruta, { method: metodo, headers: { host: 'localhost:4340', ...h }, body: metodo === 'POST' ? '{}' : undefined, signal });

describe('pedidos de otros sitios', () => {
  it('rechaza cambios que vienen de otra página y acepta los propios', async () => {
    const a = app();
    expect((await pedir(a, 'POST', { ...JSON_, origin: 'https://otro.example' })).status).toBe(403);
    expect((await pedir(a, 'POST', { ...JSON_, origin: 'null' })).status).toBe(403);
    expect((await pedir(a, 'POST', { ...JSON_, 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    expect((await pedir(a, 'POST', { 'Content-Type': 'text/plain' })).status).toBe(415);
    expect((await pedir(a, 'POST', { ...JSON_, origin: 'http://localhost:4340' })).status).toBe(200);
  });
  it('en un computador propio solo responde a direcciones locales', async () => {
    expect((await pedir(app(), 'GET', { host: 'otro.example' })).status).toBe(403);
    expect((await pedir(app(false), 'GET', { host: 'demo.example' })).status).toBe(200);
  });
  it('toda respuesta lleva las protecciones del navegador, también los rechazos', async () => {
    for (const r of [await pedir(app(), 'GET'), await pedir(app(), 'GET', { host: 'otro.example' })]) {
      expect(r.headers.get('content-security-policy')).toContain("script-src 'self';"); expect(r.headers.get('x-frame-options')).toBe('DENY'); }
  });
});
describe('topes de la demo pública', () => {
  const t = { cambios: 2, lecturas: 5, cambiosTotal: 3, canales: 1, canalesTotal: 2 };
  it('limita por dirección y en total, y se renueva al minuto', async () => {
    let ahora = 0; const a = app(false, limites(t, () => ahora)), post = async (ip: string) => (await pedir(a, 'POST', { ...JSON_, 'x-real-ip': ip })).status;
    expect([await post('1'), await post('1'), await post('1')]).toEqual([200, 200, 429]);
    expect([await post('2'), await post('3')]).toEqual([200, 429]);
    ahora = 60_000; expect(await post('1')).toBe(200);
  });
  it('limita las pantallas abiertas y libera el lugar al cerrarlas', async () => {
    const a = app(false, limites({ ...t, lecturas: 99 })), k = new AbortController(), abrir = async (ip: string, s?: AbortSignal) =>
      (await pedir(a, 'GET', { 'x-real-ip': ip }, '/api/cambios', s)).status;
    expect([await abrir('1', k.signal), await abrir('1'), await abrir('2'), await abrir('3')]).toEqual([200, 429, 200, 429]);
    k.abort(); expect(await abrir('3')).toBe(200);
  });
  it('vuelve a los datos originales a las 6 horas aunque alguien no pare de usarla', async () => {
    let ahora = 0, veces = 0; const d = vueltaAlInicio(30, () => { veces++; }, () => ahora), a = app(false, d.anotar);
    for (let h = 0; h < 6 * 6; h++) { await pedir(a, 'POST', JSON_); expect(d.revisar()).toBe(false); ahora += 10 * 60_000; }
    expect(d.revisar()).toBe(true); expect(veces).toBe(1);
  });
});
describe('datos que podrían hacer daño', () => {
  it('no acepta código ni fórmulas en el nombre de quien registra', async () => {
    const e = escenario(), id = e.cita('PAC-001', '11:30');
    for (const quien of ['<img src=x>', '=1+1', '@x', '-x', 'a;b', 'a\nb']) expect((await e.pedir('POST', `/citas/${id}/estado`, { estado: 'confirmada', quien })).status).toBe(400);
    expect((await e.pedir('POST', `/citas/${id}/estado`, { estado: 'confirmada', quien: 'María-José O\'Higgins' })).status).toBe(200);
  });
  it('no agenda a más de un año', async () => {
    const e = escenario(), c = { pac: 'PAC-001', hora: '11:30', duracion: 30, profesional: 'P1', quien: 'S1' };
    expect((await e.pedir('POST', '/citas', { ...c, fecha: '9999-12-31' })).status).toBe(409);
    expect((await e.pedir('POST', '/citas', { ...c, fecha: '2027-12-16' })).status).toBe(201);
  });
});
