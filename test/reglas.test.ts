import { describe, expect, it } from 'vitest';
import {
  camino,
  CAMBIOS,
  dia,
  enMin,
  esRiesgo,
  ESTADOS,
  liberaCupo,
  ordenEspera,
  puedeCambiar,
  type Estado,
  type Persona,
} from '../src/reglas';
import { escenario, HOY } from './ayuda';

describe('R1: cambios de estado', () => {
  it('avanzar varios pasos usa solo cambios permitidos, y nunca retrocede', () => {
    for (const de of Object.keys(ESTADOS) as Estado[])
      for (const a of Object.keys(ESTADOS) as Estado[]) {
        let x = de;
        for (const p of camino(de, a)) {
          expect(puedeCambiar({ estado: x }, p)).toBe(true);
          x = p;
        }
        if (camino(de, a).length) expect(x).toBe(a);
      }
    expect(camino('agendada', 'atendida')).toEqual(['confirmada', 'llego', 'atendida']);
    expect(camino('llego', 'confirmada')).toEqual([]);
    expect(camino('llego', 'no_asistio')).toEqual([]);
    expect(camino('atendida', 'cancelada')).toEqual([]);
  });
  it('avanzar por la API guarda cada paso; la ruta simple sigue siendo estricta', async () => {
    const e = escenario();
    const id = e.cita('A', '10:30');
    const cuerpo = { estado: 'llego', quien: 'S1' };
    expect((await e.pedir('POST', `/citas/${id}/estado`, cuerpo)).status).toBe(409);
    expect((await e.pedir('POST', `/citas/${id}/avance`, cuerpo)).json.cita.estado).toBe('llego');
    expect((await e.pedir('POST', `/citas/${id}/avance`, { ...cuerpo, estado: 'confirmada' })).status).toBe(409);
  });
  const permitidos = new Set([
    'agendada>confirmada',
    'agendada>cancelada',
    'agendada>no_asistio',
    'confirmada>llego',
    'confirmada>cancelada',
    'confirmada>no_asistio',
    'llego>atendida',
  ]);
  const todos = Object.keys(ESTADOS) as Estado[];
  it.each(todos.flatMap(a => todos.map(b => [a, b] as const)))('%s a %s', (a, b) =>
    expect(puedeCambiar({ estado: a }, b)).toBe(permitidos.has(`${a}>${b}`)),
  );
  it('los estados finales no tienen salida', () =>
    expect([...CAMBIOS.atendida, ...CAMBIOS.cancelada, ...CAMBIOS.no_asistio]).toEqual([]));
});

describe('R2: cuándo se libera un cupo', () => {
  const ahora = dia(HOY) * 1440 + enMin('10:15');
  it.each([
    ['11:15', true],
    ['11:14', false],
    ['11:16', true],
    ['10:15', false],
    ['09:00', false],
  ])('cancelar la cita de las %s libera: %s', (hora, si) =>
    expect(liberaCupo({ fecha: HOY, hora }, 'cancelada', ahora)).toBe(si),
  );
  it('una inasistencia nunca libera', () => {
    const e = escenario();
    const id = e.cita('PAC-1', '10:00', 'confirmada');
    expect(e.servicio.cambiarEstado(id, 'no_asistio', 'S1').cupo).toBeNull();
  });
  it('cancelar cerca de medianoche cuenta bien el día siguiente', () =>
    expect(liberaCupo({ fecha: '2026-12-17', hora: '00:30' }, 'cancelada', dia(HOY) * 1440 + enMin('23:30'))).toBe(
      true,
    ));
});

describe('R3 y R4: lista de espera', () => {
  it('ordena por prioridad, luego antigüedad, y desempata siempre igual', () => {
    const p = (pac: string, prio: Persona['prio'], desde: string): Persona => ({
      pac,
      prio,
      desde,
      esp: 'x',
      centro: 'C1',
    });
    const l = [
      p('D', 'Baja', '2026-01-01'),
      p('C', 'Alta', '2026-12-01'),
      p('B', 'Alta', '2026-11-01'),
      p('A', 'Alta', '2026-11-01'),
      p('E', 'Media', '2026-02-01'),
    ];
    expect([...l].sort(ordenEspera).map(x => x.pac)).toEqual(['A', 'B', 'C', 'E', 'D']);
    expect(
      [...l]
        .reverse()
        .sort(ordenEspera)
        .map(x => x.pac),
    ).toEqual(['A', 'B', 'C', 'E', 'D']);
  });
  it('deja fuera a quien espera otra especialidad, otro centro o tiene una cita que se cruza', () => {
    const e = escenario();
    e.espera('OTRA-ESP', 'Alta', '2026-01-01', 'C1', 'Dermatología');
    e.espera('OTRO-CENTRO', 'Alta', '2026-01-02', 'C2');
    e.espera('OCUPADA', 'Alta', '2026-01-03');
    e.espera('LIBRE', 'Baja', '2026-12-01');
    e.cita('OCUPADA', '11:15', 'confirmada', { prof: 'P2', esp: 'Dermatología', box: 2 });
    const { aptos, fuera } = e.servicio.candidatos(e.cupo());
    expect(aptos.map(p => p.pac)).toEqual(['LIBRE']);
    expect(fuera.map(p => [p.pac, p.motivo])).toEqual([
      ['OTRO-CENTRO', 'Espera en otro centro'],
      ['OCUPADA', 'Tiene otra cita a las 11:15'],
    ]);
  });
  it('una cita que termina justo cuando empieza el cupo no estorba, y una cancelada tampoco', () => {
    const e = escenario();
    e.espera('A', 'Alta', '2026-01-01');
    e.espera('B', 'Alta', '2026-01-02');
    e.cita('A', '11:00', 'confirmada', { prof: 'P2', box: 2 });
    e.cita('B', '11:30', 'cancelada', { prof: 'P2', box: 2 });
    expect(e.servicio.candidatos(e.cupo()).aptos.map(p => p.pac)).toEqual(['A', 'B']);
  });
});

describe('R5: las ofertas no se borran', () => {
  it('la base de datos impide editar o borrar', () => {
    const e = escenario();
    e.listaDelEnunciado();
    e.servicio.ofrecer(e.cupo(), 'PAC-022', 'Rechazó', 'S1');
    expect(() => e.db.exec('DELETE FROM ofertas')).toThrow('no se borran');
    expect(() => e.db.exec("UPDATE ofertas SET resp = 'Aceptó'")).toThrow('no se modifican');
  });
  it('anular un rechazo conserva la oferta y devuelve a la persona a su lugar', () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo();
    const { oferta } = e.servicio.ofrecer(k, 'PAC-022', 'Rechazó', 'S1');
    e.servicio.anular(oferta, 'S2');
    expect(e.servicio.ofertas()).toMatchObject([
      { pac: 'PAC-022', resp: 'Rechazó', quien: 'S1', anulada: { quien: 'S2' } },
    ]);
    expect(e.servicio.candidatos(k).aptos[0]?.pac).toBe('PAC-022');
    expect(() => e.servicio.anular(oferta, 'S2')).toThrow('ya estaba anulada');
  });
  it('anular una aceptación reabre el cupo, retira la cita y la persona vuelve a la lista', () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo();
    const { oferta, cita } = e.servicio.ofrecer(k, 'PAC-022', 'Aceptó', 'S1');
    e.servicio.anular(oferta, 'S1');
    expect(e.servicio.cupo(k).tomado).toBeNull();
    expect(() => e.servicio.cita(cita!)).toThrow('no existe');
    expect(e.servicio.candidatos(k).aptos[0]?.pac).toBe('PAC-022');
    expect(e.servicio.ofrecer(k, 'PAC-022', 'Aceptó', 'S1').cita).not.toBe(cita);
  });
  it('no se anula si la cita ya avanzó', () => {
    const e = escenario();
    e.listaDelEnunciado();
    const { oferta, cita } = e.servicio.ofrecer(e.cupo(), 'PAC-022', 'Aceptó', 'S1');
    e.servicio.cambiarEstado(cita!, 'confirmada', 'S1');
    expect(() => e.servicio.anular(oferta, 'S1')).toThrow('ya avanzó');
  });
});

describe('R6: un box, una cita a la vez', () => {
  it('rechaza cruces parciales y permite citas seguidas', () => {
    const e = escenario();
    e.cita('A', '12:00', 'agendada', { dur: 60 });
    expect(() => e.cita('B', '12:30')).toThrow('ocupado');
    expect(() => e.cita('C', '11:45')).toThrow('ocupado');
    e.cita('D', '13:00');
    e.cita('E', '11:30');
    e.cita('F', '12:30', 'agendada', { centro: 'C2', prof: 'P9' });
  });
  it('tampoco deja mover una cita encima de otra', () => {
    const e = escenario();
    const a = e.cita('A', '12:00');
    e.cita('B', '14:00');
    expect(() => e.servicio.mover(a, '14:00', 'P1', 'S1')).toThrow('ocupado');
    expect(e.servicio.mover(a, '14:00', 'P3', 'S1')).toMatchObject({ hora: '14:00', box: 4 });
  });
});

describe('R7: riesgo de inasistencia', () => {
  it.each([
    [['2026-09-17', '2026-12-01'], true],
    [['2026-09-16', '2026-12-01'], false],
    [['2026-12-01'], false],
    [['2026-12-20', '2026-12-01'], false],
    [[], false],
  ])('%j es riesgo: %s', (f, si) => expect(esRiesgo(f, HOY)).toBe(si));
});
