import { describe, expect, it } from 'vitest';
import { escenario, HOY } from './ayuda';

describe('Indicadores de la jefa', () => {
  it('sin datos no inventa cifras', () => {
    expect(escenario().servicio.resumen()).toMatchObject({
      horas: { agendadas: 0, perdidas: 0 },
      cupos: { liberados: 0 },
      asistencia: { esperadas: 0, faltaron: 0 },
      espera: { personas: 0, promedio: 0 },
      porEspecialidad: [],
    });
  });
  it('separa las horas perdidas por causa y las compara con lo agendado hasta ahora', () => {
    const e = escenario();
    const no = e.cita('A', '08:30', 'no_asistio', { dur: 60 });
    e.cita('B', '09:30', 'atendida');
    e.cita('C', '15:00', 'confirmada');
    const tarde = e.cita('D', '10:45');
    e.servicio.cambiarEstado(tarde, 'cancelada', 'S1');
    const k = e.cupo('11:30');
    e.servicio.reloj(false, e.servicio.ahora() + 80);
    expect(e.servicio.resumen().horas).toEqual({
      agendadas: 150,
      perdidas: 120,
      noAsistio: { min: 60, ids: [no] },
      sinAviso: { min: 30, ids: [tarde] },
      sinTomar: { min: 30, ids: [k] },
    });
  });
  it('un cupo recuperado cuenta una sola vez y no es hora perdida', () => {
    const e = escenario();
    e.listaDelEnunciado();
    e.servicio.ofrecer(e.cupo('11:30'), 'PAC-022', 'Aceptó', 'S1');
    e.servicio.reloj(false, e.servicio.ahora() + 80);
    expect(e.servicio.resumen()).toMatchObject({
      horas: { agendadas: 30, perdidas: 0 },
      cupos: { liberados: 1, perdidos: [], minutosRecuperados: 30 },
    });
  });
  it('una inasistencia anulada por error no cuenta en ningún indicador', () => {
    const e = escenario();
    e.cita('A', '09:00', 'no_asistio');
    e.servicio.anularInasistencia('A', HOY, 'Se marcó por error', 'S1');
    expect(e.servicio.resumen()).toMatchObject({
      horas: { perdidas: 0, agendadas: 0 },
      asistencia: { faltaron: 0, porMes: [] },
    });
  });
  it('la espera se mide desde el ingreso; 42 días son 6 semanas y no las superan', () => {
    const e = escenario();
    e.espera('A', 'Alta', '2026-11-04');
    e.espera('B', 'Baja', '2026-11-03');
    expect(e.servicio.resumen()).toMatchObject({
      espera: { personas: 2, promedio: 43, largas: 1 },
      porPrioridad: [
        { prio: 'Alta', personas: 1, promedio: 42 },
        { prio: 'Media', personas: 0 },
        { prio: 'Baja', personas: 1 },
      ],
    });
  });
  it('por centro solo cuenta lo suyo, y los centros suman el total', async () => {
    const e = escenario();
    e.cita('A', '09:00', 'no_asistio');
    e.cita('B', '09:00', 'no_asistio', { prof: 'P9', centro: 'C2' });
    e.cita('C', '09:30', 'atendida', { prof: 'P9', centro: 'C2' });
    const [t, a, b] = await Promise.all(
      ['', '?centro=C1', '?centro=C2'].map(async q => (await e.pedir('GET', '/resumen' + q)).json),
    );
    expect([t, a, b].map(r => r.horas.agendadas)).toEqual([90, 30, 60]);
    expect([t, a, b].map(r => r.asistencia.faltaron)).toEqual([2, 1, 1]);
  });
});
