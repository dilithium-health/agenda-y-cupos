import { describe, expect, it } from 'vitest';
import { importar } from '../src/importar';
import { abrir } from '../src/db';
import { crearHistorial } from './historial-ejemplo';
import { critico, fechas, perdido } from '../src/periodos';
import { Servicio } from '../src/servicio';
import { escenario } from './ayuda';

const ejemplo = () => {
  const db = abrir(':memory:');
  importar(db, 'test/datos/ejemplo', '2026-12-16 10:15');
  crearHistorial(db);
  return { db, s: new Servicio(db) };
};

describe('Comparación por períodos', () => {
  it('cada período se compara con uno del mismo largo', () => {
    const f = (p: Parameters<typeof fechas>[0], h = '2026-12-16') => {
      const x = fechas(p, h);
      return [x.a, x.p];
    };
    expect(f('hoy')).toEqual([
      ['2026-12-16', '2026-12-16'],
      ['2026-12-15', '2026-12-15'],
    ]);
    expect(f('hoy', '2026-12-14')[1]).toEqual(['2026-12-11', '2026-12-11']);
    expect(f('tres')).toEqual([
      ['2026-12-14', '2026-12-16'],
      ['2026-12-09', '2026-12-11'],
    ]);
    expect(f('semana')).toEqual([
      ['2026-12-14', '2026-12-16'],
      ['2026-12-07', '2026-12-09'],
    ]);
    expect(f('mes')).toEqual([
      ['2026-12-01', '2026-12-16'],
      ['2026-11-02', '2026-11-16'],
    ]); // El 8 de diciembre es feriado: 11 días hábiles en cada uno.
    expect(f('ano')).toEqual([
      ['2026-01-01', '2026-12-16'],
      ['2025-01-01', '2025-12-16'],
    ]);
  });
  it('el día de hoy da lo mismo que los indicadores', () => {
    const { s } = ejemplo();
    const r = s.resumen();
    const { total } = s.comparar('hoy');
    expect([total.agendado, perdido(total), total.faltaron, total.llegaron, total.liberados]).toEqual([
      r.horas.agendadas,
      r.horas.perdidas,
      r.asistencia.faltaron,
      r.asistencia.esperadas - r.asistencia.faltaron,
      r.cupos.liberados,
    ]);
  });
  it('las partes suman el total en todos los períodos', () => {
    const { s } = ejemplo();
    for (const p of ['hoy', 'tres', 'semana', 'mes', 'ano'] as const) {
      const c = s.comparar(p);
      const t = perdido(c.total);
      const suma = (l: number[]) => l.reduce((a, n) => a + n, 0);
      expect(suma(c.porEsp.map(perdido))).toBe(t);
      expect(suma(c.porCentro.map(perdido))).toBe(t);
      expect(suma(c.serie.map(x => (x.a ? perdido(x.a) : 0)))).toBe(t);
      expect(c.hayAntes).toBe(true);
    }
  });
  it('el mapa usa los mismos 3 meses en todos los períodos', () => {
    const { s } = ejemplo();
    expect(s.comparar('hoy').calor).toEqual(s.comparar('ano').calor);
  });
  it('solo nombra un momento crítico si destaca de verdad', () => {
    const mapa = (f: (d: number, h: number) => number) =>
      Object.fromEntries([0, 1, 2, 3, 4].flatMap(d => [8, 9, 10, 11].map(h => [`${d}-${h}`, { citas: f(d, h) }])));
    expect(critico(mapa(() => 1))).toEqual({ tipo: 'faltan' });
    expect(critico(mapa((d, h) => (d === 1 && h === 9 ? 24 : 20)))).toEqual({ tipo: 'nada' });
    expect(critico(mapa((d, h) => (d === 1 && h === 9 ? 60 : 20)))).toEqual({ tipo: 'hora', d: 1, h: 9 });
    expect(critico(mapa(d => (d === 0 ? 31 : 20)))).toEqual({ tipo: 'dia', d: 0 });
    expect(critico(mapa((_, h) => (h === 11 ? 32 : 20)))).toEqual({ tipo: 'franja', h: 11 });
  });
  it('el día anterior se corta a la misma hora', () => {
    const { db, s } = ejemplo();
    const n = (
      db.prepare("SELECT SUM(agendado) AS n FROM historico WHERE fecha = '2026-12-15' AND hora <= '10:15'").get() as {
        n: number;
      }
    ).n;
    expect(s.comparar('hoy').previo.agendado).toBe(n);
  });
  it('sin historial no hay con qué comparar, y lo dice', async () => {
    const e = escenario();
    e.cita('A', '09:00', 'no_asistio');
    expect((await e.pedir('GET', '/comparacion?periodo=mes')).json).toMatchObject({
      hayAntes: false,
      ejemplo: false,
      total: { faltaron: 1 },
      esperaAntes: null,
    });
    expect((await e.pedir('GET', '/comparacion?periodo=siglo')).status).toBe(400);
  });
  it('el historial de ejemplo es repetible y no toca citas ni pacientes', () => {
    const a = ejemplo();
    const b = ejemplo();
    const q = 'SELECT COUNT(*) AS n, SUM(minFalto) AS m FROM historico';
    expect(a.db.prepare(q).get()).toEqual(b.db.prepare(q).get());
    expect(a.s.citas()).toHaveLength(223);
    expect((a.db.prepare('SELECT MAX(fecha) AS f FROM historico').get() as { f: string }).f < '2026-12-16').toBe(true);
    const t = performance.now();
    const c = a.s.comparar('ano');
    console.log(
      `un año: ${(performance.now() - t).toFixed(0)} ms, perdido ${((perdido(c.total) / c.total.agendado) * 100).toFixed(1)} %, antes ${((perdido(c.previo) / c.previo.agendado) * 100).toFixed(1)} %`,
    );
  });
});
