import { describe, expect, it } from 'vitest';
import { aHora } from '../src/servicio';
import { celular, cuandoAvisar, dia } from '../src/reglas';
import { escenario, HOY } from './ayuda';

// Extras fuera del enunciado: teléfono, correcciones con registro y recordatorio simulado.
const con = { motivo: 'Error al ingresar', quien: 'S1' };

describe('Teléfono', () => {
  it.each([
    ['9 0000 0052', '+56900000052'],
    ['+56 9 0000 0052', '+56900000052'],
    ['56900000052', '+56900000052'],
    ['', ''],
    ['12345', null],
    ['hola', null],
  ])('%j queda como %j', (t, f) => expect(celular(t)).toBe(f));
  it('se edita, y el registro no guarda el número', async () => {
    const e = escenario();
    e.cita('PAC-052', '15:00');
    expect((await e.pedir('PUT', '/pacientes/PAC-999/telefono', { telefono: '9 0000 0052', quien: 'S1' })).status).toBe(
      404,
    ); // nadie con ese código
    const r = await e.pedir('PUT', '/pacientes/PAC-052/telefono', { telefono: '9 0000 0052', quien: 'S1' });
    expect(r).toMatchObject({ status: 200, json: { telefono: '+56900000052' } });
    expect(JSON.stringify(e.servicio.correcciones())).not.toContain('0000');
    expect(e.servicio.correcciones()).toMatchObject([{ tipo: 'telefono', quien: 'S1' }]);
    expect((await e.pedir('PUT', '/pacientes/PAC-052/telefono', { telefono: '123', quien: 'S1' })).status).toBe(409);
  });
});

describe('Correcciones', () => {
  it('cambiar el código de una cita deja el anterior registrado y no libera cupo', async () => {
    const e = escenario();
    const id = e.cita('PAC-025', '12:00');
    expect((await e.pedir('POST', `/citas/${id}/codigo`, { pac: 'PAC-052', ...con })).json.pac).toBe('PAC-052');
    expect(e.servicio.correcciones()).toMatchObject([
      { antes: 'PAC-025', despues: 'PAC-052', motivo: 'Error al ingresar' },
    ]);
    expect(e.servicio.cupos()).toHaveLength(0);
  });
  it('no cambia el código si choca con otra cita, si está cerrada o si viene de una oferta', () => {
    const e = escenario();
    e.listaDelEnunciado();
    e.cita('PAC-052', '12:00', 'agendada', { prof: 'P2', box: 2 });
    expect(() => e.servicio.corregirCodigo(e.cita('PAC-025', '12:00'), 'PAC-052', 'x', 'S1')).toThrow('otra cita');
    expect(() => e.servicio.corregirCodigo(e.cita('PAC-026', '09:00', 'atendida'), 'PAC-052', 'x', 'S1')).toThrow(
      'pendiente',
    );
    const { cita } = e.servicio.ofrecer(e.cupo(), 'PAC-022', 'Aceptó', 'S1');
    expect(() => e.servicio.corregirCodigo(cita!, 'PAC-099', 'x', 'S1')).toThrow('oferta');
  });
  it('R7 y R1: anular una inasistencia quita el riesgo sin cambiar el estado de la cita', async () => {
    const e = escenario();
    e.falta('PAC-052', '2026-11-20');
    const id = e.cita('PAC-052', '09:00', 'no_asistio');
    e.cita('PAC-052', '15:00');
    const riesgo = async () => (await e.pedir('GET', `/agenda?fecha=${HOY}`)).json.at(-1).riesgo;
    expect(await riesgo()).toBe(true);
    expect((await e.pedir('POST', '/inasistencias/anulacion', { pac: 'PAC-052', fecha: HOY, ...con })).status).toBe(
      201,
    );
    expect(await riesgo()).toBe(false);
    expect(e.servicio.cita(id).estado).toBe('no_asistio');
    expect(e.servicio.resumen().horas.noAsistio.ids).toEqual([]);
    expect((await e.pedir('POST', '/inasistencias/anulacion', { pac: 'PAC-052', fecha: HOY, ...con })).status).toBe(
      404,
    );
  });
  it('R3: corregir la prioridad reordena la lista y queda registrado', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo();
    const p = e.servicio.espera().find(x => x.pac === 'PAC-031')!;
    const cambio = {
      prioridad: 'Alta',
      especialidad: 'Cardiología',
      desde: p.desde,
      ...con,
      motivo: 'Indicación clínica',
    };
    expect((await e.pedir('POST', `/espera/${p.id}/correccion`, cambio)).status).toBe(201);
    expect(e.servicio.candidatos(k).aptos[0]?.pac).toBe('PAC-031');
    expect(e.servicio.correcciones()).toMatchObject([{ campo: 'Prioridad', antes: 'Media', despues: 'Alta' }]);
    expect((await e.pedir('POST', `/espera/${p.id}/correccion`, cambio)).status).toBe(409);
    expect((await e.pedir('POST', `/espera/${p.id}/correccion`, { ...cambio, motivo: '' })).status).toBe(400);
  });
  it('no se pueden editar ni borrar', () => {
    const e = escenario();
    e.espera('PAC-001', 'Baja', '2026-12-01', 'C1', 'Dermatología');
    e.servicio.ponerTelefono('PAC-001', '900000001', 'S1');
    expect(() => e.db.exec('DELETE FROM correcciones')).toThrow('no se borran');
    expect(() => e.db.exec("UPDATE correcciones SET quien = 'X'")).toThrow('no se modifican');
  });
});

describe('Recordatorio automático (simulado)', () => {
  const listo = () => {
    const e = escenario();
    e.espera('PAC-001', 'Baja', '2026-12-01', 'C1', 'Dermatología'); // para que exista: no hay tabla de pacientes
    e.servicio.ponerTelefono('PAC-001', '900000001', 'S1');
    return e;
  };
  it('apagado no registra nada; encendido avisa una sola vez', async () => {
    const e = listo();
    e.cita('PAC-001', '12:00');
    expect(e.servicio.avisarCitas()).toBe(0);
    expect((await e.pedir('PUT', '/avisos', { activo: true, horas: 2 })).json.enviados).toHaveLength(1);
    expect(e.servicio.avisarCitas()).toBe(0);
  });
  it.each([
    [2, '12:15', 1],
    [2, '12:30', 0],
    [4, '14:15', 1],
    [4, '14:30', 0],
    [2, '11:15', 1],
    [2, '11:14', 0],
  ])('con %i h, la cita de las %s genera %i avisos a las 10:15', (h, hora, n) => {
    const e = listo();
    e.cita('PAC-001', hora);
    e.servicio.configurarAvisos(true, h);
    expect(e.servicio.avisarCitas()).toBe(n);
  });
  it('con 24 h avisa la cita de mañana', () => {
    const e = listo();
    e.cita('PAC-001', '09:00', 'confirmada', { fecha: '2026-12-17' });
    e.servicio.configurarAvisos(true, 24);
    expect(e.servicio.avisarCitas()).toBe(1);
  });
  it('ya cancelada no avisa; si se mueve, avisa el horario nuevo', () => {
    const e = listo();
    e.cita('PAC-001', '11:30', 'cancelada');
    const id = e.cita('PAC-001', '11:30', 'agendada', { prof: 'P3', box: 4 });
    e.servicio.configurarAvisos(true, 2);
    expect(e.servicio.avisarCitas()).toBe(1);
    e.servicio.mover(id, '12:00', 'P3', 'S1');
    expect(e.servicio.avisarCitas()).toBe(1);
  });
  it('solo acepta 2, 4 o 24 horas', async () =>
    expect((await listo().pedir('PUT', '/avisos', { activo: true, horas: 3 })).status).toBe(400));
});

describe('Cada recordatorio a su hora', () => {
  it.each([
    ['12:00', 2, HOY, '10:00'],
    ['12:00', 24, '2026-12-15', '12:00'],
    ['10:00', 2, HOY, '08:00'],
    ['08:30', 2, HOY, '06:30'],
    ['09:00', 2, HOY, '07:00'],
    ['08:30', 4, '2026-12-15', '08:30'],
    ['11:30', 4, HOY, '07:30'],
  ])('la cita de las %s, con %i h de aviso, sale el %s a las %s', (hora, h, f, cuando) => {
    const m = cuandoAvisar({ fecha: HOY, hora }, h);
    expect([Math.floor(m / 1440), aHora(m)]).toEqual([dia(f), cuando]);
  });
  it('guarda lo que recibió cada persona, con los datos de su cita', () => {
    const e = escenario();
    e.cita('PAC-001', '12:00');
    e.servicio.ponerTelefono('PAC-001', '900000001', 'S1');
    e.servicio.configurarAvisos(true, 2);
    e.servicio.avisarCitas();
    expect(e.servicio.avisos().enviados[0]?.texto).toBe(
      'Hola. Te recordamos tu cita del miércoles 16 de diciembre a las 12:00 en Norte, box 1. Responde 1 para confirmar o 2 para cancelar.',
    );
  });
  it('dos pacientes con horas distintas reciben el suyo a horas distintas', () => {
    const e = escenario();
    for (const [p, h] of [
      ['PAC-001', '13:00'],
      ['PAC-002', '14:30'],
    ] as const) {
      e.cita(p, h);
      e.servicio.ponerTelefono(p, '900000001', 'S1');
    }
    e.servicio.configurarAvisos(true, 2);
    const salidas: string[] = [];
    for (let m = 0; m < 300; m++) {
      e.servicio.reloj(false, e.servicio.ahora() + 1);
      e.servicio.avisarCitas();
    }
    for (const a of e.servicio.avisos().enviados) salidas.push(`${a.pac} ${aHora(a.momento)}`);
    expect(salidas).toEqual(['PAC-001 11:00', 'PAC-002 12:30']);
  });
  it('envío a mano: solo a los elegidos, aunque lo automático esté apagado, y nadie lo recibe dos veces', async () => {
    const e = escenario();
    const [a, b, c, d] = ['PAC-001', 'PAC-002', 'PAC-003', 'PAC-004'].map((p, i) => {
      return e.cita(p, `1${i + 2}:00`);
    }) as [number, number, number, number];
    e.servicio.cambiarEstado(c, 'cancelada', 'S1');
    const r = await e.pedir('POST', '/avisos/envio', { citas: [a, a, c], quien: 'S1' });
    expect(r).toMatchObject({
      status: 201,
      json: { enviados: ['PAC-001'], saltados: [{ pac: 'PAC-003', motivo: 'la cita ya no está pendiente' }] },
    });
    expect((await e.pedir('POST', '/avisos/envio', { citas: [a, b], quien: 'S1' })).json).toEqual({
      enviados: ['PAC-002'],
      saltados: [{ pac: 'PAC-001', motivo: 'ya lo recibió' }],
    });
    e.servicio.configurarAvisos(true, 24);
    e.servicio.avisarCitas();
    expect(e.servicio.avisos().enviados.map(x => x.cita)).toEqual([a, b, d]);
    expect((await e.pedir('POST', '/avisos/envio', { citas: [], quien: 'S1' })).status).toBe(400);
  });
});
