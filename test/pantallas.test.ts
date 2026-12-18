import { describe, expect, it } from 'vitest';
import { escenario, HOY } from './ayuda';
import { abrirPantalla } from './pantalla';

const VISTAS = [
  'panel',
  'citas',
  'hoy',
  'cupos',
  'espera',
  'registro',
  'pacientes',
  'recordar',
  'jefa',
  'jhoras',
  'jcupos',
  'jasis',
  'jespera',
  'jesp',
  'ofertas',
  'informe',
];
/** Un día con un poco de todo. */
function dia() {
  const e = escenario();
  e.listaDelEnunciado();
  e.falta('PAC-052', '2026-10-05');
  e.falta('PAC-052', '2026-11-20');
  const ids = {
    atendida: e.cita('PAC-001', '08:30', 'atendida'),
    tarde: e.cita('PAC-038', '10:00', 'confirmada'),
    muyTarde: e.cita('PAC-040', '09:00', 'confirmada', { prof: 'P3', box: 4 }),
    riesgo: e.cita('PAC-052', '12:30'),
    lejos: e.cita('PAC-060', '15:00'),
    cupo: 0,
  };
  ids.cupo = e.cupo('11:30');
  return { e, ids };
}

describe('Pantallas: lo que se ve y lo que pasa al pulsar', () => {
  it('las 16 pantallas se dibujan completas, con datos y sin ellos', async () => {
    for (const e of [dia().e, escenario()]) {
      const p = await abrirPantalla(e);
      for (const v of VISTAS) {
        await p.ir(v);
        expect(p.texto(), v).not.toMatch(/undefined|NaN|\[object|null/);
        expect(p.html().length, v).toBeGreaterThan(1500);
      }
    }
  });
  it('CA1 y CA2: ofrecer muestra a PAC-022; si rechaza sigue PAC-014 y quedan las dos ofertas', async () => {
    const { e, ids } = dia();
    const p = await abrirPantalla(e, 'cupos');
    expect(p.texto()).toContain('Llamar a PAC-022');
    await p.pulsar(b => b.dataset.resp === 'Rechazó');
    expect(p.texto()).toContain('Llamar a PAC-014');
    await p.pulsar(b => b.dataset.resp === 'Aceptó');
    expect(p.texto()).toContain('Cupo recuperado PAC-014');
    expect(e.servicio.ofertas().map(o => o.resp)).toEqual(['Rechazó', 'Aceptó']);
    expect(e.servicio.cupo(ids.cupo).tomado).toBe('PAC-014');
  });
  it('anular una oferta desde el registro la devuelve a la fila sin borrarla', async () => {
    const { e } = dia();
    const p = await abrirPantalla(e, 'cupos');
    await p.pulsar(b => b.dataset.resp === 'No contestó');
    await p.ir('registro');
    await p.pulsar(b => 'anular' in b.dataset);
    expect(e.servicio.ofertas()).toMatchObject([{ resp: 'No contestó', anulada: { quien: 'Secretaria 1' } }]);
    await p.ir('cupos');
    expect(p.texto()).toContain('Llamar a PAC-022');
  });
  it('el selector muestra los seis estados y deja elegir solo los que R1 permite', async () => {
    const { e, ids } = dia();
    const p = await abrirPantalla(e, 'citas');
    await p.pulsar(b => b.dataset.menuE === String(ids.lejos));
    const l = p.botones().filter(b => b.dataset.id === String(ids.lejos) && b.dataset.estado && b.id === '');
    expect(l.map(b => b.dataset.estado)).toEqual([
      'agendada',
      'confirmada',
      'llego',
      'atendida',
      'no_asistio',
      'cancelada',
    ]);
    expect(l.filter(b => !b.apagado).map(b => b.dataset.estado)).toEqual(['confirmada', 'llego', 'cancelada']);
    expect(p.texto()).toContain('No asistió Desde las 15:00');
  });
  it('llega alguien sin confirmar: un clic registra los dos pasos', async () => {
    const { e, ids } = dia();
    const p = await abrirPantalla(e, 'citas');
    await p.pulsar(b => b.dataset.menuE === String(ids.lejos));
    await p.pulsar(b => b.dataset.estado === 'llego' && b.id === '' && b.dataset.id === String(ids.lejos));
    expect(e.servicio.cita(ids.lejos).estado).toBe('llego');
    expect((e.servicio.estado().eventos as { texto: string }[]).slice(-2).map(x => x.texto)).toEqual([
      'PAC-060: confirmada',
      'PAC-060: llegó',
    ]);
  });
  it('cancelar y no asistió piden confirmación: el primer clic no cambia nada', async () => {
    const { e, ids } = dia();
    const p = await abrirPantalla(e, 'citas');
    for (const [id, estado, texto] of [
      [ids.lejos, 'cancelada', '¿Canceló la cita?'],
      [ids.tarde, 'no_asistio', '¿No asistió?'],
    ] as const) {
      const antes = e.servicio.cita(id).estado;
      await p.pulsar(b => b.dataset.menuE === String(id));
      await p.pulsar(b => b.dataset.estado === estado && b.dataset.id === String(id));
      expect(p.html()).toContain(texto);
      expect(e.servicio.cita(id).estado).toBe(antes);
      await p.pulsar(b => 'volver' in b.dataset);
      expect(p.html()).not.toContain(texto);
      expect(e.servicio.cita(id).estado).toBe(antes);
    }
    // Al responder que sí, recién ahí se registra.
    await p.pulsar(b => b.dataset.menuE === String(ids.tarde));
    await p.pulsar(b => b.dataset.estado === 'no_asistio' && b.dataset.id === String(ids.tarde));
    await p.pulsar(b => 'ok' in b.dataset);
    expect(e.servicio.cita(ids.tarde).estado).toBe('no_asistio');
  });
  it('en la lista hay un solo control de estado por cita, y solo los cupos libres llevan otro botón', async () => {
    const { e, ids } = dia();
    const p = await abrirPantalla(e, 'citas');
    const tabla = p.html().split('<tbody>')[1]!.split('</tbody>')[0]!;
    expect(tabla).not.toContain('data-estado=');
    expect(tabla.split(`data-menu-e="${ids.tarde}"`)).toHaveLength(2);
    expect(tabla.match(/data-cupo-ver/g)).toHaveLength(1);
  });
  it('el buscador permite registrar la llegada sin cambiar de pantalla', async () => {
    const { e, ids } = dia();
    const p = await abrirPantalla(e);
    await p.evaluar(`cambiar(${ids.tarde}, 'llego')`);
    expect(e.servicio.cita(ids.tarde).estado).toBe('llego');
    expect(p.evaluar('V.vista')).toBe('panel');
  });
  it('CA4: una cita atendida no ofrece ningún cambio de estado', async () => {
    const { e, ids } = dia();
    const p = await abrirPantalla(e, 'citas');
    p.evaluar('V.todas = true; pintar()');
    expect(p.texto()).toContain('PAC-001');
    expect(
      p
        .botones()
        .some(
          b =>
            ('estado' in b.dataset && b.dataset.id === String(ids.atendida)) ||
            b.dataset.menuE === String(ids.atendida),
        ),
    ).toBe(false);
  });
  it('CA5: PAC-052 aparece con la marca de riesgo', async () => {
    const p = await abrirPantalla(dia().e, 'citas');
    expect(p.texto()).toMatch(/PAC-052 Riesgo de inasistencia/);
  });
  it('el asistente muestra lo mismo que decide el servidor, y su botón lo hace', async () => {
    const { e, ids } = dia();
    const p = await abrirPantalla(e);
    const l = e.servicio.sugerencias('C1');
    expect(l.map(s => s.id)).toEqual([...p.evaluar('sugerencias().map(s => s.id)')]);
    expect(p.texto()).toContain('Ofrece el cupo de las 11:30 a PAC-022.');
    p.evaluar(`V.asis = sugerencias().findIndex(s => s.b === 'Reubicar'); pintar()`);
    await p.pulsar(b => 'mover' in b.dataset);
    expect(e.servicio.cita(ids.tarde).hora).toBe('10:30');
  });
  it('con 30 minutos o más de atraso propone la inasistencia, y pide confirmarla', async () => {
    const { e, ids } = dia();
    const p = await abrirPantalla(e);
    p.evaluar(`V.asis = sugerencias().findIndex(s => s.b === 'No asistió'); pintar()`);
    expect(p.texto()).toContain('PAC-040 no llegó. Registra su inasistencia.');
    await p.pulsar(b => b.id === 'paso');
    expect(p.html()).toContain('¿No asistió?');
    expect(e.servicio.cita(ids.muyTarde).estado).toBe('confirmada');
  });
  it('agendar a mano: elige hora, agenda, y no deja usar el horario de un cupo libre', async () => {
    const { e } = dia();
    const p = await abrirPantalla(e, 'citas');
    await p.pulsar(b => 'nueva' in b.dataset);
    p.evaluar(`Object.assign(V.nueva, { pac: '777', esp: 'Dermatología', todas: true }); pintar()`);
    await p.pulsar(b => b.dataset.nh?.startsWith('11:00') ?? false);
    p.evaluar('pintar()');
    await p.pulsar(b => 'agendar' in b.dataset);
    expect(e.servicio.citas().find(c => c.pac === 'PAC-777')).toMatchObject({
      hora: '11:00',
      esp: 'Dermatología',
      box: 2,
      estado: 'agendada',
      fecha: HOY,
    });
    await p.pulsar(b => 'nueva' in b.dataset);
    p.evaluar(`Object.assign(V.nueva, { pac: '778', esp: 'Cardiología', todas: true }); pintar()`);
    const horas = p.botones().map(b => b.dataset.nh);
    expect(horas).toContain('12:00|P1');
    expect(horas).not.toContain('11:30|P1');
  });
  it('si una regla impide la acción, se muestra el motivo y la pantalla queda al día', async () => {
    const { e, ids } = dia();
    const p = await abrirPantalla(e, 'cupos');
    e.servicio.ofrecer(ids.cupo, 'PAC-022', 'Rechazó', 'S2');
    await p.pulsar(b => b.dataset.resp === 'Aceptó');
    expect(p.mensaje()).toContain('ahora corresponde llamar a PAC-014');
    expect(p.texto()).toContain('Llamar a PAC-014');
  });
  it('cada box dice su área, y el filtro por área deja solo los suyos', async () => {
    const p = await abrirPantalla(dia().e);
    expect(p.html()).toMatch(/aria-label="Box 1, Cardiología/);
    expect(p.html()).toMatch(/aria-label="Box 2, Dermatología/);
    p.evaluar(`V.area = 'Dermatología'`);
    await p.ir('hoy');
    expect(
      p
        .botones()
        .filter(b => b.dataset.box)
        .map(b => b.dataset.box),
    ).toEqual(['2']);
  });
  it('dos profesionales en un mismo box: es una sola tarjeta, y cada cita dice de quién es', async () => {
    const e = escenario();
    e.db.exec("INSERT INTO profesionales VALUES ('P5','Pediatría',1,'C1')");
    e.cita('PAC-001', '10:00', 'llego');
    e.cita('PAC-002', '15:00', 'confirmada', { prof: 'P5', esp: 'Pediatría' });
    const p = await abrirPantalla(e);
    expect(p.html().match(/id="b-1"/g)).toHaveLength(1);
    expect(p.html()).toMatch(/aria-label="Box 1, Cardiología, PAC-001, en consulta"/);
    await p.ir('hoy');
    expect(p.botones().filter(b => b.dataset.box === '1')).toHaveLength(1);
    expect(p.texto()).toMatch(/Box 1 Cardiología, P1 En consulta PAC-001 .* Desde las 15:00: P5, Pediatría/);
    expect(p.html().match(/class="otros"/g)).toHaveLength(1);
    await p.pulsar(b => b.dataset.box === '1');
    expect(p.texto()).toMatch(
      /Box 1 Cardiología y Pediatría, 2 profesionales, hoy .*P1 Cardiología 10:00 PAC-001 En consulta .*P5 Pediatría 15:00 PAC-002 Confirmada/,
    );
    await p.ir('citas');
    p.evaluar(`V.prof = 'P5'; pintar()`);
    expect(p.texto()).toContain('PAC-002');
    expect(p.texto()).not.toContain('PAC-001');
  });
  it('la tarjeta del box y su línea de tiempo cuentan lo mismo: un cupo libre no es una cita', async () => {
    const { e } = dia();
    const p = await abrirPantalla(e, 'hoy');
    const n = /(\d+ de \d+) atendidas?/;
    p.evaluar(`abrir('1')`);
    const hoja = p.html().split('class="hoja')[1]!;
    expect(n.exec(hoja)![1]).toBe('1 de 4');
  });
  it('un profesional que cambia de box aparece en los dos', async () => {
    const e = escenario();
    e.cita('PAC-001', '10:30', 'confirmada');
    e.cita('PAC-002', '15:00', 'confirmada', { box: 7 });
    const p = await abrirPantalla(e, 'hoy');
    expect(p.texto()).toMatch(/Box 7 Cardiología, P1/);
    await p.ir('citas');
    expect(p.botones().map(b => b.id)).toContain('fbox-7');
    p.evaluar(`V.prof = 'P1'; pintar()`);
    expect(p.texto()).toMatch(/Atendidas 0 de 2/);
  });
  it('un profesional pregunta a quién atiende: se ve quién está, quién sigue y solo sus citas', async () => {
    const { e } = dia();
    e.cita('PAC-200', '10:15', 'llego', { prof: 'P2', box: 2, esp: 'Dermatología' });
    e.cita('PAC-201', '11:00', 'confirmada', { prof: 'P2', box: 2, esp: 'Dermatología' });
    const p = await abrirPantalla(e);
    p.evaluar(`verDoc('P2')`);
    await p.ir('citas');
    expect(p.texto()).toMatch(/Ahora PAC-200 Sigue PAC-201 11:00 Atendidas 0 de 2/);
    expect(p.texto()).not.toContain('PAC-038');
  });
  it('Citas filtra por box y por profesional; si no coinciden, manda el último elegido', async () => {
    const { e } = dia();
    e.cita('PAC-201', '11:00', 'confirmada', { prof: 'P2', box: 2, esp: 'Dermatología' });
    const p = await abrirPantalla(e, 'citas');
    p.evaluar(`V.fbox = '2'; pintar()`);
    expect(p.texto()).toContain('PAC-201');
    expect(p.texto()).not.toContain('PAC-038');
    expect(p.botones().some(b => b.id === 'fprof-P1')).toBe(true);
    p.evaluar(`V.fbox = ''; V.prof = 'P1'; pintar()`);
    expect(p.texto()).toContain('PAC-038');
    expect(p.texto()).not.toContain('PAC-201');
    p.evaluar(`V.fbox = '2'; cuadrarFiltros('fbox')`);
    expect(p.evaluar('[V.prof, V.fbox]')).toEqual(['', '2']);
  });
  it('cambiar de centro no mezcla citas', async () => {
    const { e } = dia();
    e.cita('PAC-900', '15:00', 'agendada', { prof: 'P9', centro: 'C2' });
    const p = await abrirPantalla(e, 'citas');
    expect(p.texto()).not.toContain('PAC-900');
    await p.pulsar(b => b.dataset.centro === 'C2');
    expect(p.texto()).toContain('PAC-900');
    expect(p.texto()).not.toContain('PAC-038');
  });
  it('Jefatura: la cifra del período coincide con la API, y el informe no lleva pacientes', async () => {
    const { e } = dia();
    const p = await abrirPantalla(e, 'jasis');
    expect(p.evaluar('I().total.faltaron')).toBe(
      (await e.pedir('GET', '/comparacion?periodo=hoy')).json.total.faltaron,
    );
    await p.ir('informe');
    expect(p.texto()).toContain('Informe del día');
    expect(p.html().split('<article')[1]).not.toMatch(/PAC-/);
  });
  it('Ofrecer dice por qué esa persona: su prioridad, desde cuándo espera y frente a quién', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    e.cupo();
    const p = await abrirPantalla(e, 'cupos');
    expect(p.texto()).toMatch(
      /Prioridad alta, espera desde el 28 de noviembre\. Tiene la misma prioridad que PAC-014 , pero espera desde antes\./,
    );
  });
  it('el Resumen de Jefatura muestra cupos liberados, recuperados y las últimas ofertas', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo();
    e.servicio.ofrecer(k, 'PAC-022', 'Rechazó', 'S1');
    e.servicio.ofrecer(k, 'PAC-014', 'Aceptó', 'S1');
    const p = await abrirPantalla(e, 'jefa');
    expect(p.texto()).toMatch(
      /Cupos liberados 1 .*Cupos recuperados 1 .*Últimas ofertas.*PAC-014.*Aceptó.*PAC-022.*Rechazó/,
    );
    expect(p.botones().find(b => b.id === 'ver-ofertas')?.dataset.ir).toBe('ofertas');
  });
  it('Asistencia dice de cuántas citas son las faltas, y Cupos no grafica respuestas con pocas llamadas', async () => {
    const e = escenario();
    e.cita('A', '09:00', 'no_asistio');
    e.cita('B', '09:30', 'atendida');
    e.listaDelEnunciado();
    e.servicio.ofrecer(e.cupo(), 'PAC-022', 'Aceptó', 'S1');
    const p = await abrirPantalla(e, 'jasis');
    expect(p.texto()).toMatch(/Faltas por especialidad .*Cardiología 1 de 2/);
    await p.ir('jcupos');
    expect(p.texto()).not.toContain('Qué responden');
  });
  it('Jefatura: "Esperando" se abre y muestra a las personas en el orden de R3', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    const p = await abrirPantalla(e, 'jespera');
    await p.pulsar(b => b.dataset.det === 'esperando');
    expect(
      [
        ...p
          .html()
          .split('class="hoja')[1]!
          .matchAll(/PAC-\d+/g),
      ].map(x => x[0]),
    ).toEqual(['PAC-022', 'PAC-014', 'PAC-031']);
  });
  it('Agendar ofrece solo horas disponibles, dice cuáles son de la lista de espera y no repite un box compartido', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    e.db.exec("INSERT INTO profesionales VALUES ('P5','Cardiología',1,'C1')");
    e.cita('PAC-300', '09:00', 'atendida');
    e.cita('PAC-301', '15:00', 'confirmada', { prof: 'P5' });
    e.cupo();
    const p = await abrirPantalla(e, 'citas');
    p.evaluar('abrirNueva(); V.nueva.todas = true; repintarNueva(); pintar()');
    const h = p.botones().filter(b => b.dataset.nh);
    const l = h.map(b => b.texto);
    expect(new Set(l).size).toBe(l.length);
    expect(h.map(b => b.dataset.nh)).toEqual(expect.arrayContaining(['11:00|P1', '14:30|P5']));
    expect(l).not.toContain('11:30 Box 1');
    p.evaluar("V.nueva.pac = '777'");
    expect(p.evaluar('cuerpoNueva()')).toContain('Hay 1 cupo por ofrecer, a las 11:30. Es para la lista de espera.');
    p.evaluar('pintar()');
    await p.pulsar(b => b.dataset.nh === '11:00|P1');
    p.evaluar('pintar()');
    await p.pulsar(b => b.id === 'agendar');
    expect(e.servicio.citas().find(c => c.pac === 'PAC-777')).toMatchObject({
      hora: '11:00',
      box: 1,
      estado: 'agendada',
    });
    await p.ir('cupos');
    expect(p.texto()).toMatch(/Llamar a PAC-022/);
    expect(p.evaluar('V.nueva')).toBeFalsy();
  });
  it('con la lista agotada, Ofrecer permite agendar el cupo a otra persona', async () => {
    const e = escenario();
    e.espera('PAC-022', 'Alta', '2026-11-28');
    const k = e.cupo();
    const p = await abrirPantalla(e, 'cupos');
    expect(p.botones().some(b => b.id === 'dar-cupo')).toBe(false);
    e.servicio.ofrecer(k, 'PAC-022', 'Rechazó', 'S1');
    const q = await abrirPantalla(e, 'cupos');
    await q.pulsar(b => b.id === 'dar-cupo');
    q.evaluar("V.nueva.pac = '777'; pintar()");
    expect(q.evaluar('cuerpoNueva()')).not.toContain('por ofrecer');
    await q.pulsar(b => b.dataset.nh === '11:30|P1');
    q.evaluar('pintar()');
    await q.pulsar(b => b.id === 'agendar');
    expect(e.servicio.cupo(k).tomado).toBe('PAC-777');
    expect(q.html().split('class="hoja')[1]).toMatch(/Box 1<[\s\S]*PAC-777/);
  });
  it('desde Agendar se puede anotar a la persona en la lista de espera sin volver a escribir su código', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    const p = await abrirPantalla(e, 'citas');
    p.evaluar("abrirNueva('Cardiología'); V.nueva.pac = '777'; pintar()");
    await p.pulsar(b => 'aLista' in b.dataset);
    expect(p.texto()).toContain('Agregar a la lista de espera');
    expect(p.botones().find(b => b.id === 'anotar')!.apagado).toBe(true);
    p.evaluar("V.nueva.prio = 'Alta'; pintar()");
    expect(p.texto()).toContain('en el lugar 3 de 4');
    await p.pulsar(b => b.id === 'anotar');
    await p.ir('espera');
    expect(p.texto()).toMatch(/3 PAC-777 Alta/);
  });
  it('los ceros de más no crean otra persona, y quien solo espera también se encuentra', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    const p = await abrirPantalla(e, 'espera');
    expect(p.evaluar("[codigo('0777'), codigo('22'), codigo('pac-0022'), codigo('0'), codigo('juan')]")).toEqual([
      'PAC-777',
      'PAC-022',
      'PAC-022',
      'PAC-000',
      '',
    ]);
    e.espera('PAC-0022', 'Alta', '2026-12-01', 'C2');
    const q = await abrirPantalla(e, 'espera');
    expect(q.evaluar("codigo('0022')")).toBe('PAC-0022');
  });
  it('dos cupos de la misma especialidad y hora se distinguen por su box', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    e.cupo();
    e.servicio.cambiarEstado(e.cita('X', '11:30', 'agendada', { prof: 'P3', box: 4 }), 'cancelada', 'S1');
    e.cupo('15:00');
    const p = await abrirPantalla(e, 'cupos');
    expect(
      p
        .botones()
        .filter(b => b.id.startsWith('cu'))
        .map(b => b.texto),
    ).toEqual(['Hoy 11:30 Cardiología, box 1', 'Hoy 11:30 Cardiología, box 4', 'Hoy 15:00 Cardiología']);
  });
  it('R5: el registro dice el día y la hora de cada oferta, también cuando ya pasó la medianoche', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    e.servicio.ofrecer(e.cupo(), 'PAC-022', 'Rechazó', 'S1');
    expect((await abrirPantalla(e, 'registro')).texto()).toContain('Rechazó Hoy 10:15');
    e.servicio.reloj(false, e.servicio.ahora() + 1440);
    for (const v of ['registro', 'ofertas', 'jefa'])
      expect((await abrirPantalla(e, v)).texto()).toContain('Rechazó Mié 16, 10:15');
  });
  it('la lista de espera dice de qué especialidad es la otra cita de quien espera', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    e.cita('PAC-022', '11:30', 'confirmada', { prof: 'P2', box: 2, esp: 'Dermatología' });
    const p = await abrirPantalla(e, 'espera');
    expect(p.texto()).toMatch(/1 PAC-022 Alta .*Cita de Dermatología hoy a las 11:30 2 PAC-014/);
  });
  it('R7: la marca de riesgo también sale en la lista de espera y al ofrecer, sin cambiar el orden', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    for (const pac of ['PAC-022', 'PAC-031']) {
      e.falta(pac, '2026-10-05');
      e.falta(pac, '2026-11-20');
    }
    e.cupo();
    const p = await abrirPantalla(e, 'espera');
    expect(p.texto()).toMatch(
      /1 PAC-022 Riesgo de inasistencia Alta .*2 PAC-014 Alta .*3 PAC-031 Riesgo de inasistencia Media/,
    );
    await p.ir('cupos');
    expect(p.texto()).toMatch(/Llamar a PAC-022 .*Riesgo de inasistencia: faltó 2 veces en 90 días/);
    expect(p.texto()).toMatch(/2 PAC-014 Alta .*3 PAC-031 Riesgo de inasistencia Media/);
  });
  it('el registro muestra quién debe responder, en recepción y en Jefatura, y desaparece cuando el cupo se toma', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo();
    e.servicio.ofrecer(k, 'PAC-022', 'Rechazó', 'S1');
    for (const v of ['registro', 'cupos', 'ofertas'])
      expect((await abrirPantalla(e, v)).texto()).toMatch(/PAC-014 Por responder Hoy 10:15 .*PAC-022 Rechazó/);
    expect(e.servicio.ofrecer(k, 'PAC-014', 'Aceptó', 'S1').siguiente).toBeNull();
    expect((await abrirPantalla(e, 'registro')).texto()).not.toContain('Por responder');
  });
  it('Jefatura no compara si no hay días anteriores, y vuelve a hacerlo cuando los hay', async () => {
    const e = escenario();
    e.cita('PAC-001', '09:00', 'no_asistio');
    e.cita('PAC-002', '09:30', 'atendida');
    for (const v of ['jefa', 'jhoras', 'jcupos', 'jasis', 'jespera', 'jesp', 'informe']) {
      const p = await abrirPantalla(e, v);
      expect(p.texto()).not.toMatch(/ejemplo|semana pasada|Parecido|período anterior|Sin comparación/i);
      expect(
        p
          .botones()
          .filter(b => b.dataset.per && !b.apagado)
          .map(b => b.dataset.per),
      ).toEqual(['hoy']);
    }
    e.cita('PAC-003', '09:00', 'atendida', { fecha: '2026-12-15' });
    expect((await abrirPantalla(e, 'jefa')).botones().filter(b => b.dataset.per && !b.apagado)).toHaveLength(5);
  });
  it('con muchos profesionales el filtro es una lista, y elegir uno deja solo sus citas', async () => {
    const e = escenario();
    for (let i = 1; i <= 8; i++)
      e.db.prepare("INSERT INTO profesionales VALUES (?, 'Cardiología', ?, 'C1')").run(`Q${i}`, 10 + i);
    e.cita('PAC-501', '11:00', 'confirmada', { prof: 'Q1', box: 11 });
    e.cita('PAC-502', '11:00', 'confirmada', { prof: 'Q2', box: 12 });
    const p = await abrirPantalla(e, 'citas');
    expect(p.botones().some(b => b.id === 'fprof-Q1')).toBe(false);
    expect(p.evaluar("opcionesFiltro('fprof')")).toMatch(/Todos los profesionales[\s\S]*Q1[\s\S]*Cardiología/);
    p.evaluar("AL_ELEGIR.fprof('Q2'); pintar()");
    expect(p.texto()).toContain('PAC-502');
    expect(p.texto()).not.toContain('PAC-501');
    expect(p.botones().find(b => b.dataset.filtro === 'fprof')!.texto).toBe('Q2, Cardiología');
  });
  it('la ficha separa lo que viene del historial, y la falta de hoy se puede corregir', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    e.falta('PAC-022', '2026-11-20');
    e.cita('PAC-022', '09:00', 'no_asistio');
    e.cita('PAC-022', '15:00', 'agendada', { prof: 'P2', box: 2, esp: 'Dermatología' });
    const p = await abrirPantalla(e, 'pacientes');
    p.evaluar("V.pac = 'PAC-022'; pintar()");
    expect(p.texto()).toMatch(
      /Próxima cita Hoy, 15:00 .*Lista de espera 1 de 3 .*Asistencia 0 de 2 .*Lo que viene .*Dermatología .*En espera de Cardiología .*Historial .*09:00 .*20 nov/,
    );
    expect(p.texto()).toContain('Faltó 2 veces en los últimos 90 días');
    p.evaluar('V.edita = true; pintar()');
    expect(
      p
        .botones()
        .filter(b => b.dataset.corr?.startsWith('inasistencia'))
        .map(b => b.dataset.corr),
    ).toEqual(['inasistencia|2026-12-16', 'inasistencia|2026-11-20']);
  });
  it('Monitor: lo de hoy por hora, después los cupos de otros días por fecha, y cada cupo dice a quién le toca', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    e.falta('PAC-052', '2026-10-05');
    e.falta('PAC-052', '2026-11-20');
    e.servicio.cambiarEstado(e.cita('X', '09:00', 'agendada', { fecha: '2026-12-18' }), 'cancelada', 'S1');
    e.servicio.cambiarEstado(e.cita('Y', '11:00', 'agendada', { fecha: '2026-12-17' }), 'cancelada', 'S1');
    e.cita('PAC-301', '14:00', 'confirmada');
    e.cita('PAC-052', '11:00', 'agendada');
    const t = (await abrirPantalla(e))
      .evaluar('filasFijas() + filasMonitor()')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ');
    expect(t).toMatch(
      /Hoy 2 11:00 PAC-052 .*podría faltar.*14:00 PAC-301 .*próximos días 2 Jue 17 11:00, Cardiología Le toca a PAC-022 .*Vie 18 09:00, Cardiología/,
    );
  });
  it('con muchos cupos se ven los 5 más próximos y el resto en una lista; el elegido siempre está a la vista', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    for (let d = 0; d < 3; d++)
      for (let h = 9; h < 13; h++)
        e.servicio.cambiarEstado(
          e.cita('X' + d + h, `${String(h).padStart(2, '0')}:00`, 'agendada', { fecha: `2026-12-${21 + d}` }),
          'cancelada',
          'S1',
        );
    const p = await abrirPantalla(e, 'cupos');
    const f = () =>
      p
        .botones()
        .filter(b => b.id.startsWith('cu'))
        .map(b => b.texto);
    expect(f()).toEqual([
      'Lun 21 09:00 Cardiología',
      'Lun 21 10:00 Cardiología',
      'Lun 21 11:00 Cardiología',
      'Lun 21 12:00 Cardiología',
      'Mar 22 09:00 Cardiología',
    ]);
    expect(p.texto()).toContain('7 más Ver los 12');
    expect(p.evaluar("opcionesFiltro('cupos')").match(/data-opcion/g)).toHaveLength(12);
    p.evaluar("elegirOpcion('cupos', '12')");
    expect(f()).toHaveLength(5);
    expect(f()[4]).toBe('Mié 23 12:00 Cardiología');
  });
  it('un texto con etiquetas se muestra como texto, no se ejecuta', async () => {
    const { e, ids } = dia();
    e.servicio.ofrecer(ids.cupo, 'PAC-022', 'Rechazó', '<img src=x onerror=alert(1)>');
    const p = await abrirPantalla(e, 'registro');
    expect(p.html()).not.toContain('<img src=x');
    expect(p.html()).toContain('&#60;img');
  });
});
