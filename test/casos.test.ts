import { describe, expect, it } from 'vitest';
import { importar, leerCsv } from '../src/importar';
import { abrir } from '../src/db';
import { Servicio } from '../src/servicio';
import { escenario } from './ayuda';

describe('Dos secretarias a la vez', () => {
  it('si ambas responden por la misma persona, solo queda una oferta', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo();
    const oferta = (q: string) =>
      e.pedir('POST', `/cupos/${k}/ofertas`, { pac: 'PAC-022', respuesta: 'Aceptó', quien: q });
    const r = await Promise.all([oferta('S1'), oferta('S2')]);
    expect(r.map(x => x.status).sort()).toEqual([201, 409]);
    expect(e.servicio.ofertas()).toHaveLength(1);
  });
  it('avisa a quién corresponde si la lista cambió', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo();
    e.servicio.ofrecer(k, 'PAC-022', 'No contestó', 'S1');
    const r = await e.pedir('POST', `/cupos/${k}/ofertas`, { pac: 'PAC-022', respuesta: 'Aceptó', quien: 'S2' });
    expect(r).toMatchObject({ status: 409, json: { error: 'La lista cambió: ahora corresponde llamar a PAC-014' } });
  });
  it('quien toma un cupo deja de estar disponible para otro a la misma hora', () => {
    const e = escenario();
    e.listaDelEnunciado();
    // Ni escribiendo directo en la base queda dos veces en la misma lista.
    expect(() =>
      e.db.exec(
        "INSERT INTO espera (pac,esp,prio,desde,centro) VALUES ('PAC-022','Cardiología','Alta','2026-11-01','C1')",
      ),
    ).toThrow('UNIQUE');
    const a = e.cupo();
    const b = e.servicio.cambiarEstado(
      e.cita('X', '11:30', 'agendada', { prof: 'P3', box: 4 }),
      'cancelada',
      'S1',
    ).cupo!;
    e.servicio.ofrecer(a, 'PAC-022', 'Aceptó', 'S1');
    expect(e.servicio.candidatos(b).aptos[0]?.pac).toBe('PAC-014');
  });
});

describe('Límites', () => {
  it('un cupo vencido ya no se ofrece', () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo();
    e.servicio.reloj(false, e.servicio.ahora() + 75);
    expect(() => e.servicio.ofrecer(k, 'PAC-022', 'Aceptó', 'S1')).toThrow('venció');
  });
  it('sin candidatos, la oferta se rechaza', () => {
    const e = escenario();
    expect(() => e.servicio.ofrecer(e.cupo(), 'PAC-022', 'Aceptó', 'S1')).toThrow('Nadie');
  });
  it('no se marca inasistencia antes de la hora', () => {
    const e = escenario();
    const id = e.cita('A', '10:30');
    expect(() => e.servicio.cambiarEstado(id, 'no_asistio', 'S1')).toThrow('Aún no');
  });
  it('un cupo recuperado que se cancela a tiempo vuelve a liberarse', () => {
    const e = escenario();
    e.listaDelEnunciado();
    const { cita } = e.servicio.ofrecer(e.cupo(), 'PAC-022', 'Aceptó', 'S1');
    expect(e.servicio.cambiarEstado(cita!, 'cancelada', 'S1').cupo).toBeTypeOf('number');
  });
  it('la API rechaza datos inválidos y rutas o citas que no existen', async () => {
    const e = escenario();
    const id = e.cita('A', '12:00');
    expect((await e.pedir('POST', `/citas/${id}/estado`, { estado: 'volando', quien: 'S1' })).status).toBe(400);
    expect((await e.pedir('POST', `/citas/${id}/estado`, { estado: 'cancelada' })).status).toBe(400);
    expect((await e.pedir('POST', '/citas/999/estado', { estado: 'cancelada', quien: 'S1' })).status).toBe(404);
    expect((await e.pedir('GET', '/nada')).status).toBe(404);
  });
  it('el resumen de la jefa cuadra y no cuenta ofertas anuladas', () => {
    const e = escenario();
    e.listaDelEnunciado();
    const a = e.cupo();
    const b = e.cupo('12:30');
    const { oferta } = e.servicio.ofrecer(a, 'PAC-022', 'Rechazó', 'S1');
    e.servicio.anular(oferta, 'S1');
    e.servicio.ofrecer(a, 'PAC-022', 'Aceptó', 'S1');
    expect(e.servicio.resumen()).toMatchObject({
      cupos: { liberados: 2, recuperados: [a], abiertos: [b], perdidos: [], minutosRecuperados: 30 },
      respuestas: { acepto: 1, rechazo: 0 },
    });
  });
});

describe('Datos', () => {
  it('lee CSV con comillas, comas internas y saltos de Windows', () =>
    expect(leerCsv('﻿a,b\r\n"x, y","di ""hola"""\r\n')).toEqual([{ a: 'x, y', b: 'di "hola"' }]));
  it('carga la carpeta de ejemplo y el caso del enunciado sale igual', () => {
    const db = abrir(':memory:');
    importar(db, 'test/datos/ejemplo', '2026-12-16 10:15');
    const s = new Servicio(db);
    expect(s.citas()).toHaveLength(223);
    expect(s.cupos()).toHaveLength(1);
    expect(s.candidatos(s.cupos()[0]!.id).aptos[0]?.pac).toBe('PAC-022');
  });
  it('con 5.000 personas en espera sigue ordenando bien y rápido', () => {
    const e = escenario();
    const k = e.cupo();
    const ins = e.db.prepare('INSERT INTO espera (pac,esp,prio,desde,centro) VALUES (?,?,?,?,?)');
    e.db.transaction(() => {
      for (let i = 0; i < 5000; i++)
        ins.run(
          `P${i}`,
          'Cardiología',
          ['Baja', 'Media', 'Alta'][i % 3],
          `2026-${String(1 + (i % 11)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`,
          'C1',
        );
    })();
    const t = performance.now();
    const { aptos } = e.servicio.candidatos(k);
    const ms = performance.now() - t;
    expect(aptos).toHaveLength(5000);
    expect(aptos[0]).toMatchObject({ prio: 'Alta', desde: '2026-01-01' });
    expect(ms).toBeLessThan(500);
    console.log(`5.000 personas: ${ms.toFixed(0)} ms`);
  });
});
