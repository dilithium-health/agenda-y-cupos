import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { abrir } from '../src/db';
import { importar } from '../src/importar';
import { Servicio } from '../src/servicio';
import { escenario, HOY } from './ayuda';

// Casos de borde encontrados al reauditar R1 a R7. Cada uno falló antes de corregirse.
describe('Auditoría de reglas', () => {
  it('R1: la base rechaza un cambio de estado no permitido, aunque no pase por el servicio', () => {
    const e = escenario();
    const id = e.cita('A', '09:00', 'atendida');
    expect(() => e.db.prepare("UPDATE citas SET estado = 'agendada' WHERE id = ?").run(id)).toThrow('no permitido');
  });
  it('R5: tampoco se puede reemplazar una oferta con el mismo número', () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo();
    const { oferta } = e.servicio.ofrecer(k, 'PAC-022', 'Rechazó', 'S1');
    expect(() =>
      e.db
        .prepare(
          "INSERT OR REPLACE INTO ofertas SELECT id, cupo, 'OTRO', espera, resp, momento, quien FROM ofertas WHERE id = ?",
        )
        .run(oferta),
    ).toThrow('no se borran');
    expect(e.servicio.ofertas()[0]?.pac).toBe('PAC-022');
  });
  it('R5 y R6: no se anula una aceptación si la cita ya se movió a otro día', () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo();
    const { oferta, cita } = e.servicio.ofrecer(k, 'PAC-022', 'Aceptó', 'S1');
    e.servicio.mover(cita!, '11:30', 'P1', 'S1', '2026-12-17');
    e.servicio.agendar({ pac: 'PAC-500', fecha: HOY, hora: '11:30', dur: 30, prof: 'P1' }, 'S1');
    expect(() => e.servicio.anular(oferta, 'S1')).toThrow('ya avanzó');
  });
  it('R6: ni escribiendo directo en la base se revive una cita retirada sobre otra', () => {
    const e = escenario();
    const a = e.cita('A', '12:00');
    const anular = (n: number) => e.db.prepare('UPDATE citas SET anulada = ? WHERE id = ?').run(n, a);
    anular(1);
    anular(0);
    anular(1);
    e.cita('B', '12:00');
    expect(() => anular(0)).toThrow('ocupado');
  });
  it('un profesional no queda en dos boxes a la misma hora, ni al agendar ni al mover', () => {
    const e = escenario();
    e.cita('A', '12:00', 'agendada', { prof: 'P1', box: 7 });
    expect(() => e.servicio.agendar({ pac: 'B', fecha: HOY, hora: '12:00', dur: 30, prof: 'P1' }, 'S1')).toThrow(
      'profesional',
    );
    const c = e.cita('C', '15:00', 'agendada', { prof: 'P3', box: 4 });
    expect(() => e.servicio.mover(c, '12:00', 'P1', 'S1')).toThrow('profesional');
  });
  it('tampoco se ocupa a mano la hora de un profesional cuyo cupo se está ofreciendo', () => {
    const e = escenario();
    e.listaDelEnunciado();
    e.servicio.cambiarEstado(e.cita('A', '12:00', 'agendada', { prof: 'P1', box: 7 }), 'cancelada', 'S1');
    expect(() => e.servicio.agendar({ pac: 'B', fecha: HOY, hora: '12:00', dur: 30, prof: 'P1' }, 'S1')).toThrow(
      'cupo liberado',
    );
  });
  it('R3: quien aceptó un cupo sale de la lista y no se le ofrece otro', () => {
    const e = escenario();
    e.listaDelEnunciado();
    e.servicio.ofrecer(e.cupo(), 'PAC-022', 'Aceptó', 'S1');
    expect(e.servicio.candidatos(e.cupo('15:00')).aptos.map(p => p.pac)).toEqual(['PAC-014', 'PAC-031']);
  });
  it('R3: corregir la ficha no deja a una persona dos veces en la misma lista', () => {
    const e = escenario();
    e.espera('A', 'Alta', '2026-11-01');
    e.espera('A', 'Media', '2026-11-02', 'C1', 'Dermatología');
    const id = e.servicio.espera().find(p => p.esp === 'Dermatología')!.id;
    expect(() =>
      e.servicio.corregirEspera(
        id,
        { prio: 'Media', esp: 'Cardiología', desde: '2026-11-02' },
        'Error al ingresar',
        'S1',
      ),
    ).toThrow('ya espera');
  });
  it('R7: dos inasistencias el mismo día cuentan como dos, y corregir una descuenta solo una', async () => {
    const e = escenario();
    e.falta('A', '2026-12-01');
    e.falta('A', '2026-12-01');
    e.cita('A', '12:00');
    const riesgo = async () => (await e.pedir('GET', `/agenda?fecha=${HOY}`)).json[0].riesgo;
    expect(await riesgo()).toBe(true);
    e.falta('A', '2026-11-01');
    e.servicio.anularInasistencia('A', '2026-12-01', 'Error al ingresar', 'S1');
    expect(await riesgo()).toBe(true);
    e.servicio.anularInasistencia('A', '2026-12-01', 'Error al ingresar', 'S1');
    expect(await riesgo()).toBe(false);
  });
  it('R7: la misma inasistencia en la agenda y en el historial cuenta una vez', async () => {
    const e = escenario();
    e.falta('A', HOY);
    e.cita('A', '09:00', 'no_asistio');
    expect((await e.pedir('GET', `/agenda?fecha=${HOY}`)).json[0].riesgo).toBe(false);
  });
  const cargar = (agenda: string[], espera: string[]) => {
    const d = mkdtempSync(join(tmpdir(), 'cupos-'));
    const f = (n: string, l: string[]) => writeFileSync(join(d, n), l.join('\n'));
    f('centros.csv', ['centro_id,nombre', 'C1,Norte']);
    f('historial_asistencia.csv', ['paciente_id,fecha,estado']);
    f('agenda.csv', [
      'cita_id,fecha_hora,duracion_min,profesional_id,box,especialidad,paciente_id,estado,centro_id',
      ...agenda,
    ]);
    f('lista_espera.csv', ['paciente_id,especialidad,prioridad,fecha_ingreso,centro_id', ...espera]);
    const db = abrir(':memory:');
    importar(db, d, `${HOY} 10:15`);
    return new Servicio(db);
  };
  it('R2 y R6: al importar, una cancelada cuyo box ya se volvió a ocupar no deja un cupo por ofrecer', () => {
    const s = cargar(
      [`X1,${HOY} 12:00,30,P1,1,Cardiología,A,cancelada,C1`, `X2,${HOY} 12:00,30,P1,1,Cardiología,B,agendada,C1`],
      [],
    );
    expect(s.cupos()).toHaveLength(0);
  });
  it('R2: dos canceladas del mismo box y hora son un solo cupo', () => {
    const s = cargar(
      [`X1,${HOY} 12:00,30,P1,1,Cardiología,A,cancelada,C1`, `X2,${HOY} 12:00,30,P1,1,Cardiología,B,cancelada,C1`],
      [],
    );
    expect(s.cupos()).toHaveLength(1);
  });
  it('R3: una persona repetida en la misma lista queda una vez, en su mejor lugar', () => {
    const s = cargar([], ['A,Cardiología,Baja,2026-01-01,C1', 'A,Cardiología,Alta,2026-12-01,C1']);
    expect(s.espera()).toMatchObject([{ pac: 'A', prio: 'Alta' }]);
  });
});
