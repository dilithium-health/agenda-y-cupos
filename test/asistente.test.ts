import { describe, expect, it } from 'vitest';
import { ATRASO, MAX_SUGERENCIAS, urgencia, type Sugerencia } from '../src/asistente';
import { ANTICIPACION, dia, enMin, momento, type Estado, type Prioridad } from '../src/reglas';
import type { Servicio } from '../src/servicio';
import { escenario, HOY } from './ayuda';

const de = (e: ReturnType<typeof escenario>, tipo: Sugerencia['tipo']) =>
  e.servicio.sugerencias('C1').filter(s => s.tipo === tipo);
/** Hace lo que el asistente propone, como si la secretaria aceptara. */
function ejecutar(s: Servicio, x: Sugerencia) {
  if (x.tipo === 'ofrecer') return s.ofrecer(x.cupo, x.pac, 'Aceptó', 'S1');
  if (x.tipo === 'mover') return s.mover(x.cita, x.hora, x.prof, 'S1');
  if (x.tipo === 'inasistencia') return s.cambiarEstado(x.cita, 'no_asistio', 'S1');
  if (x.tipo === 'confirmar') return s.cambiarEstado(x.cita, 'confirmada', 'S1');
  return null;
}

describe('Asistente: qué propone', () => {
  it('ofrece el cupo a quien corresponde por R3, y pasa a la siguiente si rechaza', () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo();
    expect(e.servicio.sugerencias('C1')[0]).toMatchObject({ tipo: 'ofrecer', cupo: k, pac: 'PAC-022' });
    e.servicio.ofrecer(k, 'PAC-022', 'Rechazó', 'S1');
    expect(e.servicio.sugerencias('C1')[0]).toMatchObject({ tipo: 'ofrecer', pac: 'PAC-014' });
  });
  it('no ofrece dos cupos a la misma persona a la vez', () => {
    const e = escenario();
    e.espera('A', 'Alta', '2026-11-01');
    e.cupo('11:30');
    e.cupo('12:30');
    expect(de(e, 'ofrecer')).toHaveLength(1);
  });
  it('si nadie puede tomar el cupo, lo dice y no inventa a quién llamar', () => {
    const e = escenario();
    e.espera('A', 'Alta', '2026-11-01', 'C2');
    e.cupo();
    expect(e.servicio.sugerencias('C1')).toMatchObject([{ tipo: 'sin_candidatos', pac: '' }]);
  });
  it('atraso: avisa antes de 10 minutos, reubica hasta 29 y registra inasistencia desde 30', () => {
    for (const [hora, tipo] of [
      ['10:06', 'buscar'],
      ['10:05', 'mover'],
      ['09:46', 'mover'],
      ['09:45', 'inasistencia'],
      ['08:30', 'inasistencia'],
    ] as const) {
      const e = escenario();
      e.cita('A', hora, 'confirmada');
      expect(e.servicio.sugerencias('C1')).toMatchObject([{ tipo, atraso: enMin('10:15') - enMin(hora) }]);
    }
  });
  it('nunca propone el mismo box y hora a dos personas', () => {
    const e = escenario();
    e.cita('A', '10:00', 'confirmada');
    e.cita('B', '10:00', 'confirmada', { prof: 'P3', box: 4 });
    const m = de(e, 'mover') as Extract<Sugerencia, { tipo: 'mover' }>[];
    expect(m).toHaveLength(2);
    expect(new Set(m.map(x => x.hora + x.box)).size).toBe(2);
  });
  it('pide confirmar hasta el último minuto útil de R2, y ni uno después', () => {
    const a = escenario();
    a.cita('A', '11:15');
    expect(de(a, 'confirmar')).toMatchObject([{ limite: dia(HOY) * 1440 + enMin('10:15') }]);
    const b = escenario('10:16');
    b.cita('A', '11:15');
    expect(de(b, 'confirmar')).toEqual([]);
  });
  it('entre dos por confirmar va primero la que está por pasar el límite; a igual plazo, quien tiene riesgo', () => {
    const e = escenario();
    e.espera('Z', 'Alta', '2026-11-01');
    e.cita('LEJOS', '16:00');
    e.cita('CERCA', '11:30', 'agendada', { prof: 'P3', box: 4 });
    expect(de(e, 'confirmar').map(s => s.pac)).toEqual(['CERCA', 'LEJOS']);
    const r = escenario();
    r.falta('RIESGO', '2026-10-05');
    r.falta('RIESGO', '2026-11-20');
    r.cita('NORMAL', '12:00');
    r.cita('RIESGO', '12:00', 'agendada', { prof: 'P3', box: 4 });
    expect(de(r, 'confirmar').map(s => s.pac)).toEqual(['RIESGO', 'NORMAL']);
  });
  it('un cupo libre vale más que una confirmación: sin gestión se pierde seguro', () => {
    const e = escenario();
    e.listaDelEnunciado();
    e.falta('R', '2026-10-05');
    e.falta('R', '2026-11-20');
    e.cita('R', '11:30', 'agendada', { prof: 'P3', box: 4 });
    e.cupo('12:30');
    expect(e.servicio.sugerencias('C1')[0]!.tipo).toBe('ofrecer');
  });
  it('un cupo libre también va antes que un atraso, a cualquier minuto', () => {
    for (const hora of ['10:14', '10:05', '09:55', '09:46', '09:30']) {
      const e = escenario();
      e.listaDelEnunciado();
      e.cita('TARDE', hora, 'confirmada', { prof: 'P3', box: 4 });
      e.cupo('11:30');
      expect(e.servicio.sugerencias('C1').map(s => s.tipo)[0], hora).toBe('ofrecer');
    }
  });
  it('la urgencia sube al acercarse el plazo y es cero cuando pasa', () => {
    expect([urgencia(0), urgencia(45), urgencia(-1)]).toEqual([1, 0.5, 0]);
    expect(urgencia(10)).toBeGreaterThan(urgencia(20));
  });
  it('no mezcla centros, y la API exige indicarlo', async () => {
    const e = escenario();
    e.cita('A', '09:00', 'confirmada', { prof: 'P9', centro: 'C2' });
    expect(e.servicio.sugerencias('C1')).toEqual([]);
    expect((await e.pedir('GET', '/sugerencias?centro=C2')).json).toHaveLength(1);
    expect((await e.pedir('GET', '/sugerencias')).status).toBe(400);
  });
});

describe('Auditoría: lo que propone siempre se puede hacer', () => {
  it('600 agendas al azar: el servidor acepta todas las sugerencias, incluso una tras otra', () => {
    let s = 20261216;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const uno = <T>(l: readonly T[]) => l[Math.floor(r() * l.length)]!;
    const visto: Record<string, number> = {};
    for (let n = 0; n < 600; n++) {
      const hora = 510 + Math.floor(r() * 500);
      const e = escenario(`${String((hora / 60) | 0).padStart(2, '0')}:${String(hora % 60).padStart(2, '0')}`);
      const boxes = [
        ['P1', 'Cardiología', 1, 'C1'],
        ['P2', 'Dermatología', 2, 'C1'],
        ['P3', 'Cardiología', 4, 'C1'],
        ['P9', 'Cardiología', 1, 'C2'],
      ] as const;
      for (const [prof, esp, box, centro] of boxes)
        for (const fecha of [HOY, '2026-12-17'])
          for (let m = 510; m < 1020;) {
            const dur = uno([15, 20, 30, 45, 60]);
            const h = `${String((m / 60) | 0).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
            const paso = fecha === HOY && m <= hora;
            if (r() < 0.75)
              try {
                e.cita(
                  `PAC-${100 + Math.floor(r() * 60)}`,
                  h,
                  uno<Estado>(
                    paso
                      ? ['atendida', 'llego', 'confirmada', 'agendada', 'no_asistio']
                      : ['agendada', 'confirmada', 'llego', 'cancelada'],
                  ),
                  { fecha, dur, prof, esp, box, centro },
                );
              } catch {
                /* sin espacio */
              }
            m += dur + (r() < 0.2 ? 15 : 0);
          }
      for (let i = 0; i < 14; i++) {
        const p = [
          `PAC-${100 + Math.floor(r() * 60)}`,
          uno<Prioridad>(['Alta', 'Media', 'Baja']),
          `2026-${uno(['10', '11'])}-${10 + Math.floor(r() * 18)}`,
          uno(['C1', 'C2']),
          uno(['Cardiología', 'Dermatología']),
        ] as const;
        try {
          e.espera(...p);
        } catch {
          /* ya está en esa lista: la base no deja dos veces a la misma persona */
        }
      }
      for (let i = 0; i < 20; i++)
        e.falta(`PAC-${100 + Math.floor(r() * 60)}`, `2026-${uno(['08', '10', '11'])}-${10 + (i % 18)}`);
      // Cancelaciones reales, para que los cupos nazcan por R2, y algunas respuestas ya registradas.
      for (const c of e.servicio
        .citas()
        .filter(
          c => (c.estado === 'agendada' || c.estado === 'confirmada') && momento(c) > e.servicio.ahora() && r() < 0.12,
        )) {
        const k = e.servicio.cambiarEstado(c.id, 'cancelada', 'S1').cupo;
        const p = k && e.servicio.candidatos(k).aptos[0];
        if (p && r() < 0.4) e.servicio.ofrecer(k, p.pac, uno(['Rechazó', 'No contestó']), 'S1');
      }
      for (const centro of ['C1', 'C2']) {
        const l = e.servicio.sugerencias(centro);
        const ahora = e.servicio.ahora();
        const citas = new Map(e.servicio.citas().map(c => [c.id, c]));
        expect(e.servicio.sugerencias(centro)).toEqual(l);
        expect(l.length).toBeLessThanOrEqual(MAX_SUGERENCIAS);
        expect(l.map(x => x.valor)).toEqual(l.map(x => x.valor).sort((a, b) => b - a));
        const pac = l.filter(x => x.pac).map(x => x.pac);
        expect(new Set(pac).size).toBe(pac.length);
        for (const x of l) {
          visto[x.tipo] = (visto[x.tipo] ?? 0) + 1;
          expect(Number.isFinite(x.valor) && x.valor > 0).toBe(true);
          if (x.tipo === 'ofrecer') expect(e.servicio.candidatos(x.cupo).aptos[0]!.pac).toBe(x.pac);
          if (x.tipo === 'mover') {
            expect(x.atraso).toBeLessThan(ATRASO.inasistencia);
            expect(dia(HOY) * 1440 + enMin(x.hora)).toBeGreaterThan(ahora);
            expect(citas.get(x.cita)!.centro).toBe(centro);
          }
          if (x.tipo === 'confirmar') expect(momento(citas.get(x.cita)!) - ahora).toBeGreaterThanOrEqual(ANTICIPACION);
        }
        for (const x of l) expect(() => ejecutar(e.servicio, x), `${n} ${JSON.stringify(x)}`).not.toThrow();
      }
      e.db.close();
    }
    console.log(visto);
    for (const t of ['ofrecer', 'mover', 'inasistencia', 'confirmar', 'buscar', 'sin_candidatos'])
      expect(visto[t], t).toBeGreaterThan(0);
  }, 60000);
});
