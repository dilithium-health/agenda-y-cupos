import { describe, expect, it } from 'vitest';
import { horariosLibres, dia, enMin } from '../src/reglas';
import { escenario, HOY } from './ayuda';

// Extras fuera del enunciado: agendar y mover a mano, sin romper las reglas obligatorias.
const nueva = (o = {}) => ({
  pac: 'PAC-200',
  fecha: HOY,
  hora: '12:00',
  duracion: 30,
  profesional: 'P1',
  quien: 'S1',
  ...o,
});

describe('Agendar a mano', () => {
  it('crea la cita agendada, con el box y la especialidad del profesional', async () => {
    const e = escenario(),
      r = await e.pedir('POST', '/citas', nueva());
    expect(r).toMatchObject({
      status: 201,
      json: { pac: 'PAC-200', hora: '12:00', box: 1, esp: 'Cardiología', centro: 'C1', estado: 'agendada' },
    });
  });
  it('dos citas manuales seguidas no chocan entre sí', async () => {
    const e = escenario();
    await e.pedir('POST', '/citas', nueva());
    expect((await e.pedir('POST', '/citas', nueva({ pac: 'PAC-201', hora: '12:30' }))).status).toBe(201);
  });
  it('R6: rechaza un box ocupado, aunque el cruce sea parcial', async () => {
    const e = escenario();
    e.cita('PAC-001', '12:30');
    expect(await e.pedir('POST', '/citas', nueva({ duracion: 60 }))).toMatchObject({
      status: 409,
      json: { error: 'El box ya está ocupado a esa hora' },
    });
  });
  it('rechaza a quien ya tiene otra cita a esa hora y un horario que ya pasó', async () => {
    const e = escenario();
    e.cita('PAC-200', '12:00', 'confirmada', { prof: 'P2', box: 2 });
    expect((await e.pedir('POST', '/citas', nueva())).json.error).toBe('PAC-200 tiene otra cita a esa hora');
    expect((await e.pedir('POST', '/citas', nueva({ hora: '10:00' }))).json.error).toBe('Ese horario ya pasó');
  });
  it('un cupo liberado no se ocupa a mano: es de la lista de espera', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo();
    expect((await e.pedir('POST', '/citas', nueva({ hora: '11:30' }))).json.error).toContain('lista de espera');
    const id = e.cita('PAC-001', '12:30');
    expect(() => e.servicio.mover(id, '11:30', 'P1', 'S1')).toThrow('lista de espera');
    expect(e.servicio.ofrecer(k, 'PAC-022', 'Aceptó', 'S1').cita).toBeTypeOf('number');
  });
  it('cuando la lista se agotó, el cupo se agenda a otra persona y cuenta como recuperado', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo(),
      dar = () => e.pedir('POST', '/citas', nueva({ hora: '11:30' }));
    let ultima = 0;
    for (const pac of ['PAC-022', 'PAC-014', 'PAC-031']) {
      expect((await dar()).status).toBe(409);
      ultima = e.servicio.ofrecer(k, pac, pac === 'PAC-014' ? 'No contestó' : 'Rechazó', 'S1').oferta;
    }
    expect((await dar()).status).toBe(201);
    expect(e.servicio.cupo(k).tomado).toBe('PAC-200');
    expect(e.servicio.resumen().cupos).toMatchObject({ liberados: 1, recuperados: [k], abiertos: [] });
    expect(e.servicio.ofertas()).toHaveLength(3);
    expect(() => e.servicio.anular(ultima, 'S1')).toThrow('ya lo tomó');
  });
  it('si alguien vuelve a poder tomar el cupo, la lista recupera su turno', async () => {
    const e = escenario();
    e.espera('PAC-022', 'Alta', '2026-11-28');
    const k = e.cupo(),
      { oferta } = e.servicio.ofrecer(k, 'PAC-022', 'No contestó', 'S1');
    e.servicio.anular(oferta, 'S1');
    expect((await e.pedir('POST', '/citas', nueva({ hora: '11:30' }))).json.error).toContain('lista de espera');
  });
  it('quien espera esa especialidad en ese centro sale de la lista al agendarla; sus otras esperas siguen', async () => {
    const e = escenario(),
      lista = () =>
        e.servicio
          .espera()
          .map(p => `${p.pac} ${p.esp} ${p.centro}`)
          .sort();
    e.espera('PAC-200', 'Alta', '2026-11-28');
    e.espera('PAC-200', 'Media', '2026-11-28', 'C1', 'Dermatología');
    e.espera('PAC-200', 'Baja', '2026-11-28', 'C2');
    await e.pedir('POST', '/citas', nueva({ hora: '15:00' }));
    expect(lista()).toEqual(['PAC-200 Cardiología C2', 'PAC-200 Dermatología C1']);
  });
  it('si la cita era de otra persona, al corregir el código la primera recupera su lugar y la segunda sale', async () => {
    const e = escenario(),
      lista = () =>
        e.servicio
          .espera()
          .map(p => p.pac)
          .sort();
    e.espera('PAC-200', 'Alta', '2026-11-28');
    e.espera('PAC-201', 'Alta', '2026-12-01');
    const { json } = await e.pedir('POST', '/citas', nueva({ hora: '15:00' }));
    expect(lista()).toEqual(['PAC-201']);
    e.servicio.corregirCodigo(json.id, 'PAC-201', 'Error al ingresar', 'S1');
    expect(lista()).toEqual(['PAC-200']);
  });
  it('quien pide hora hoy entra a la lista con la fecha de hoy y respeta el orden de R3', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo(),
      entra = (pac: string, prioridad: string, mas = {}) =>
        e.pedir('POST', '/espera', { pac, especialidad: 'Cardiología', prioridad, centro: 'C1', quien: 'S1', ...mas });
    expect(await entra('PAC-300', 'Alta')).toMatchObject({ status: 201, json: { desde: HOY } });
    await entra('PAC-301', 'Media');
    expect(e.servicio.candidatos(k).aptos.map(p => p.pac)).toEqual([
      'PAC-022',
      'PAC-014',
      'PAC-300',
      'PAC-031',
      'PAC-301',
    ]);
    expect((await entra('PAC-300', 'Baja')).json.error).toContain('ya espera');
    expect((await entra('PAC-302', 'Alta', { especialidad: 'Nada' })).status).toBe(409);
    e.cita('PAC-303', '15:00');
    expect((await entra('PAC-303', 'Alta')).json.error).toContain('ya tiene cita');
    expect((await entra('PAC-304', 'Urgente')).status).toBe(400);
  });
  it('rechaza códigos, fechas y profesionales que no existen', async () => {
    const e = escenario();
    for (const mal of [{ pac: 'Juan' }, { fecha: '2026-13-40' }, { hora: '25:00' }, { duracion: 0 }, { quien: '' }])
      expect((await e.pedir('POST', '/citas', nueva(mal))).status).toBe(400);
    expect((await e.pedir('POST', '/citas', nueva({ profesional: 'NADIE' }))).status).toBe(404);
  });
});

describe('Mover a mano', () => {
  it('cambia de hora, box y día, y conserva el estado', async () => {
    const e = escenario(),
      id = e.cita('PAC-001', '12:00', 'confirmada');
    expect(
      (
        await e.pedir('POST', `/citas/${id}/horario`, {
          fecha: '2026-12-17',
          hora: '09:00',
          profesional: 'P3',
          quien: 'S1',
        })
      ).json,
    ).toMatchObject({ fecha: '2026-12-17', hora: '09:00', box: 4, estado: 'confirmada' });
  });
  it('no mueve a otra especialidad ni una cita cerrada', () => {
    const e = escenario();
    expect(() => e.servicio.mover(e.cita('PAC-001', '12:00'), '12:30', 'P2', 'S1')).toThrow('misma especialidad');
    expect(() => e.servicio.mover(e.cita('PAC-002', '09:00', 'atendida'), '12:30', 'P1', 'S1')).toThrow('pendientes');
  });
  it('R2: mover una cita no libera un cupo', () => {
    const e = escenario();
    e.servicio.mover(e.cita('PAC-001', '12:00'), '15:00', 'P1', 'S1');
    expect(e.servicio.cupos()).toHaveLength(0);
  });
});

it('cada horario que se propone lo acepta el servidor', () => {
  const e = escenario();
  e.cupo('11:30');
  e.cita('PAC-001', '12:00', 'agendada', { dur: 60 });
  e.cita('PAC-200', '15:00', 'agendada', { prof: 'P2', box: 2 });
  const P = e.servicio.estado().profesionales as never,
    l = horariosLibres(
      { id: -1, pac: 'PAC-200', fecha: HOY, dur: 30, esp: 'Cardiología', centro: 'C1' },
      P,
      e.servicio.citas(),
      e.servicio.cupos(),
      dia(HOY) * 1440 + enMin('10:15'),
    );
  expect(l.filter(h => h.hora === '11:30').map(h => h.box)).toEqual([4]);
  expect(l.some(h => h.hora === '15:00' || h.hora === '13:00' || h.hora < '10:15')).toBe(false);
  for (const [i, h] of l.entries())
    if (i % 2)
      expect(() => {
        const c = e.servicio.agendar({ pac: 'PAC-200', fecha: HOY, hora: h.hora, dur: 30, prof: h.prof }, 'S1');
        e.servicio.cambiarEstado(c.id, 'cancelada', 'S1');
      }).not.toThrow();
});

it('se agenda y se mueve a una fecha lejana; los días sin atención no proponen horarios', async () => {
  const e = escenario(),
    P = e.servicio.estado().profesionales as never,
    libres = (fecha: string) =>
      horariosLibres(
        { id: -1, pac: 'PAC-200', fecha, dur: 30, esp: 'Cardiología', centro: 'C1' },
        P,
        e.servicio.citas(),
        e.servicio.cupos(),
        dia(HOY) * 1440 + enMin('10:15'),
      ).length;
  const r = await e.pedir('POST', '/citas', nueva({ fecha: '2027-03-15', hora: '09:00' }));
  expect(r).toMatchObject({ status: 201, json: { fecha: '2027-03-15' } });
  expect(e.servicio.mover(r.json.id, '10:00', 'P3', 'S1', '2027-06-01')).toMatchObject({ fecha: '2027-06-01', box: 4 });
  expect(libres('2027-03-15')).toBeGreaterThan(0);
  expect(['2026-12-19', '2026-12-20', '2026-12-25', '2027-01-01'].map(libres)).toEqual([0, 0, 0, 0]);
});
