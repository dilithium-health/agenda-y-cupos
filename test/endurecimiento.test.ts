import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { crearApi } from '../src/api';
import Database from 'better-sqlite3';
import { abrir } from '../src/db';
import { importar } from '../src/importar';
import { dia, enMin } from '../src/reglas';
import { Servicio } from '../src/servicio';
import { escenario, HOY } from './ayuda';
import { abrirPantalla } from './pantalla';

// Lo que encontraron los agentes al atacar la aplicación: cada caso se reprodujo antes de corregirlo.
type Escenario = ReturnType<typeof escenario>;
const enLista = (e: Escenario, pac: string) => e.servicio.espera().filter(p => p.pac === pac);
const alas = (e: Escenario, h: string) => e.servicio.reloj(false, dia(HOY) * 1440 + enMin(h));

describe('Una persona, una sola vez en cada lista', () => {
  it('no vuelve a una lista donde ya tiene hora corrigiendo la especialidad; corregir la prioridad sí se puede', () => {
    const e = escenario();
    e.listaDelEnunciado();
    e.servicio.ofrecer(e.cupo(), 'PAC-022', 'Aceptó', 'S1');
    const otra = e.servicio.esperar({ pac: 'PAC-022', esp: 'Dermatología', prio: 'Alta', centro: 'C1' }, 'S1');
    expect(() =>
      e.servicio.corregirEspera(
        otra.id,
        { prio: 'Alta', esp: 'Cardiología', desde: '2026-11-01' },
        'Error al ingresar',
        'S1',
      ),
    ).toThrow('ya tiene cita de Cardiología');
    e.servicio.corregirEspera(otra.id, { prio: 'Media', esp: 'Dermatología', desde: HOY }, 'Error al ingresar', 'S1');
    // También si los datos cargados ya la traían en la lista y con hora de esa misma especialidad.
    e.cita('PAC-014', '16:00');
    const ya = enLista(e, 'PAC-014')[0]!;
    e.servicio.corregirEspera(
      ya.id,
      { prio: 'Media', esp: 'Cardiología', desde: ya.desde },
      'Indicación clínica',
      'S1',
    );
  });
  it('al corregir el código, quien recupera su lugar queda una vez, en el que más la favorece', () => {
    const e = escenario();
    e.espera('PAC-001', 'Media', '2026-11-01');
    const m = e.servicio.agendar({ pac: 'PAC-001', fecha: HOY, hora: '10:30', dur: 30, prof: 'P1' }, 'S1').id;
    expect(enLista(e, 'PAC-001')).toEqual([]);
    alas(e, '11:00');
    e.servicio.esperar({ pac: 'PAC-001', esp: 'Cardiología', prio: 'Baja', centro: 'C1' }, 'S1');
    e.servicio.corregirCodigo(m, 'PAC-777', 'Error al ingresar', 'S1');
    expect(enLista(e, 'PAC-001')).toMatchObject([{ prio: 'Media', desde: '2026-11-01' }]);
  });
  it('si el lugar nuevo la favorece más, se queda con ese', () => {
    const e = escenario();
    e.espera('PAC-001', 'Baja', '2026-11-01');
    const m = e.servicio.agendar({ pac: 'PAC-001', fecha: HOY, hora: '10:30', dur: 30, prof: 'P1' }, 'S1').id;
    alas(e, '11:00');
    e.servicio.esperar({ pac: 'PAC-001', esp: 'Cardiología', prio: 'Alta', centro: 'C1' }, 'S1');
    e.servicio.corregirCodigo(m, 'PAC-777', 'Error al ingresar', 'S1');
    expect(enLista(e, 'PAC-001')).toMatchObject([{ prio: 'Alta', desde: HOY }]);
  });
  it('no recupera su lugar si entretanto tomó otro cupo de esa especialidad: no se queda con dos horas', () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo();
    const m = e.servicio.agendar({ pac: 'PAC-022', fecha: HOY, hora: '10:30', dur: 30, prof: 'P3' }, 'S1').id;
    alas(e, '10:45');
    e.servicio.esperar({ pac: 'PAC-022', esp: 'Cardiología', prio: 'Alta', centro: 'C1' }, 'S1');
    e.servicio.ofrecer(k, 'PAC-014', 'Rechazó', 'S1');
    e.servicio.ofrecer(k, 'PAC-022', 'Aceptó', 'S1');
    e.servicio.corregirCodigo(m, 'PAC-777', 'Error al ingresar', 'S1');
    expect(enLista(e, 'PAC-022')).toEqual([]);
  });
  it('quien vuelve a la lista con su hora atrasada y luego la mueve al futuro, la deja otra vez', () => {
    const e = escenario();
    e.espera('PAC-031', 'Media', '2026-11-20');
    const m = e.servicio.agendar({ pac: 'PAC-031', fecha: HOY, hora: '10:30', dur: 30, prof: 'P3' }, 'S1').id;
    alas(e, '10:45');
    e.servicio.esperar({ pac: 'PAC-031', esp: 'Cardiología', prio: 'Media', centro: 'C1' }, 'S1');
    e.servicio.mover(m, '15:00', 'P3', 'S1');
    expect(enLista(e, 'PAC-031')).toEqual([]);
  });
  it('al corregir el código de cualquier cita, quien la recibe deja de esperar y quien la tenía vuelve', () => {
    const e = escenario();
    e.espera('PAC-201', 'Alta', '2026-12-01');
    const id = e.cita('PAC-025', '15:00');
    e.servicio.corregirCodigo(id, 'PAC-201', 'Error al ingresar', 'S1');
    expect(enLista(e, 'PAC-201')).toEqual([]);
    e.servicio.corregirCodigo(id, 'PAC-025', 'Error al ingresar', 'S1');
    expect(enLista(e, 'PAC-201')).toHaveLength(1);
  });
  it('si le corrigen el código a sus dos horas de la misma especialidad, recupera su lugar', () => {
    const e = escenario();
    const agenda = (h: string) =>
      e.servicio.agendar({ pac: 'PAC-001', fecha: HOY, hora: h, dur: 30, prof: 'P1' }, 'S1').id;
    e.espera('PAC-001', 'Media', '2026-11-01');
    const [a, b] = [agenda('15:00'), agenda('16:00')];
    e.servicio.corregirCodigo(a, 'PAC-777', 'Error al ingresar', 'S1');
    expect(enLista(e, 'PAC-001')).toEqual([]);
    e.servicio.corregirCodigo(b, 'PAC-778', 'Error al ingresar', 'S1');
    expect(enLista(e, 'PAC-001')).toMatchObject([{ prio: 'Media', desde: '2026-11-01' }]);
  });
  it('si la cita a mano y la aceptación eran errores, vuelve con su fecha original', () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo();
    const m = e.servicio.agendar({ pac: 'PAC-022', fecha: HOY, hora: '10:30', dur: 30, prof: 'P3' }, 'S1').id;
    alas(e, '10:45');
    e.servicio.esperar({ pac: 'PAC-022', esp: 'Cardiología', prio: 'Alta', centro: 'C1' }, 'S1');
    e.servicio.ofrecer(k, 'PAC-014', 'Rechazó', 'S1');
    const { oferta } = e.servicio.ofrecer(k, 'PAC-022', 'Aceptó', 'S1');
    e.servicio.corregirCodigo(m, 'PAC-777', 'Error al ingresar', 'S1');
    e.servicio.anular(oferta, 'S1');
    expect(enLista(e, 'PAC-022')).toMatchObject([{ prio: 'Alta', desde: '2026-11-28' }]);
  });
  it('quien ya llegó a su cita no espera esa especialidad: ni entra a la lista, ni sigue en ella', () => {
    const e = escenario();
    const hoy = e.cita('PAC-001', '14:00');
    const esperar = (pac: string) => e.servicio.esperar({ pac, esp: 'Cardiología', prio: 'Alta', centro: 'C1' }, 'S1');
    e.servicio.avanzar(hoy, 'llego', 'S1');
    expect(() => esperar('PAC-001')).toThrow('ya tiene cita');
    const atrasada = e.cita('PAC-002', '10:30', 'confirmada', { prof: 'P3', box: 4 });
    alas(e, '10:45');
    esperar('PAC-002');
    e.servicio.cambiarEstado(atrasada, 'llego', 'S1');
    expect(enLista(e, 'PAC-002')).toEqual([]);
  });
  it('aceptar y anular por error deja a la persona como estaba, aunque los datos ya le trajeran otra hora', () => {
    const e = escenario();
    e.listaDelEnunciado();
    e.cita('PAC-022', '15:00', 'agendada', { fecha: '2026-12-21' });
    const { oferta } = e.servicio.ofrecer(e.cupo(), 'PAC-022', 'Aceptó', 'S1');
    e.servicio.anular(oferta, 'S1');
    expect(enLista(e, 'PAC-022')).toMatchObject([{ desde: '2026-11-28' }]);
  });
  it('recibir por corrección una cita cuya hora ya pasó no saca a nadie de la lista', () => {
    const e = escenario();
    e.espera('PAC-201', 'Alta', '2026-12-01');
    const id = e.cita('PAC-025', '10:30');
    alas(e, '10:45');
    e.servicio.corregirCodigo(id, 'PAC-201', 'Error al ingresar', 'S1');
    expect(enLista(e, 'PAC-201')).toHaveLength(1);
  });
  it('una base ocupada no se confunde con una base con duplicados', () => {
    const ruta = join(mkdtempSync(join(tmpdir(), 'ocupada-')), 'a.db');
    abrir(ruta).close();
    const otra = new Database(ruta, { timeout: 10 });
    otra.exec('DROP INDEX espera_una_vez; BEGIN IMMEDIATE');
    let aviso = '';
    try {
      abrir(ruta);
    } catch (x) {
      aviso = (x as Error).message;
    }
    expect(aviso).not.toBe('');
    expect(aviso).not.toContain('reiniciar');
    otra.exec('ROLLBACK');
    otra.close();
  }, 15_000);
  it('una base anterior con alguien dos veces en una lista no se abre, y dice cómo seguir', () => {
    const ruta = join(mkdtempSync(join(tmpdir(), 'vieja-')), 'a.db');
    const vieja = new Database(ruta);
    vieja.exec(
      'CREATE TABLE espera (id INTEGER PRIMARY KEY, pac TEXT, esp TEXT, prio TEXT, desde TEXT, centro TEXT, activa INTEGER DEFAULT 1); ' +
        "INSERT INTO espera (pac,esp,prio,desde,centro) VALUES ('PAC-001','X','Alta','2026-12-01','C1'),('PAC-001','X','Baja','2026-12-02','C1')",
    );
    vieja.close();
    expect(() => abrir(ruta)).toThrow('npm run reiniciar');
  });
  it('el estado también ve lo que otro proceso escribe en la misma base', async () => {
    const ruta = join(mkdtempSync(join(tmpdir(), 'dos-')), 'a.db');
    const db = abrir(ruta);
    importar(db, 'datos/paquete', '2026-12-16 12:00');
    const { api } = crearApi(db);
    const leer = async () => (await (await api.request('/api/estado')).json()).espera.length;
    const antes = await leer();
    const otro = abrir(ruta);
    otro.prepare('UPDATE espera SET activa = 0 WHERE id = (SELECT MIN(id) FROM espera WHERE activa = 1)').run();
    otro.close();
    expect(await leer()).toBe(antes - 1);
  });
  it('lo que rechaza la propia base responde 409 con su motivo, no 500', async () => {
    const e = escenario();
    e.espera('PAC-001', 'Alta', '2026-12-01');
    const hecha = e.cita('PAC-002', '09:00', 'atendida');
    const { api } = crearApi(e.db);
    api.get('/doble', () => {
      e.db
        .prepare("INSERT INTO espera (pac,esp,prio,desde,centro) VALUES ('PAC-001','Cardiología','Baja',?,'C1')")
        .run(HOY);
      throw new Error('no debió llegar aquí');
    });
    api.get('/atras', () => {
      e.db.prepare("UPDATE citas SET estado = 'agendada' WHERE id = ?").run(hecha);
      throw new Error('no debió llegar aquí');
    });
    for (const [ruta, error] of [
      ['/doble', 'Esa persona ya está en esa lista de espera'],
      ['/atras', 'Cambio de estado no permitido'],
    ]) {
      const r = await api.request('/api' + ruta);
      expect(r.status).toBe(409);
      expect(await r.json()).toEqual({ error });
    }
  });
});

const escenarioCon = (hora: string) => {
  const e = escenario('10:15');
  e.cita('PAC-001', hora, 'llego');
  return e;
};
describe('Ofertas: la misma hora no se ofrece dos veces, y cada oferta queda escrita', () => {
  it('R5: si quien aceptó cancela, la hora vuelve a ofrecerse, pero no a quienes ya respondieron por ella', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo('15:00');
    const [a, b] = e.servicio.candidatos(k).aptos.map(p => p.pac);
    e.servicio.ofrecer(k, a!, 'No contestó', 'S1');
    const cita = e.servicio.ofrecer(k, b!, 'Aceptó', 'S1').cita!;
    const k2 = e.servicio.cambiarEstado(cita, 'cancelada', 'S1').cupo!; // la misma hora y box, liberada otra vez
    expect(k2).not.toBe(k);
    const fila = e.servicio.candidatos(k2);
    expect(fila.aptos.map(p => p.pac)).not.toContain(a);
    expect(fila.aptos.map(p => p.pac)).not.toContain(b);
    expect(fila.fuera.filter(p => [a, b].includes(p.pac)).map(p => p.motivo)).toContain('Ya se le ofreció esta hora');
    expect(fila.aptos.length).toBeGreaterThan(0);
    expect(() => e.servicio.ofrecer(k2, a!, 'Aceptó', 'S1')).toThrow(`A ${a} ya se le ofreció esta hora`);
    // La pantalla calcula lo mismo, y agendar a mano sigue cerrado mientras quede a quién ofrecer.
    const p = await abrirPantalla(e, 'cupos');
    expect(p.evaluar(`fila(E.cupos.find(k => k.id === ${k2})).aptos.map(p => p.pac)`)).toEqual(
      fila.aptos.map(x => x.pac),
    );
    expect(p.evaluar(`conLista().some(k => k.id === ${k2})`)).toBe(true);
    // El asistente no propone ofrecer la hora a quien ya respondió por ella.
    const tareas = (await e.pedir('GET', '/sugerencias?centro=C1')).json as { cupo?: number; pac?: string }[];
    expect(tareas.filter(t => t.cupo === k2).map(t => t.pac)).not.toContain(a);
  });
  it('R5: una respuesta mal registrada en el cupo anterior se puede anular cuando la hora volvió a liberarse', () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo('15:00');
    const [a, b] = e.servicio.candidatos(k).aptos.map(p => p.pac);
    const rechazo = e.servicio.ofrecer(k, a!, 'Rechazó', 'S1').oferta;
    const cita = e.servicio.ofrecer(k, b!, 'Aceptó', 'S1').cita!;
    expect(() => e.servicio.anular(rechazo, 'S1')).toThrow('ya lo tomó'); // mientras siga tomado, no hay nada que corregir
    const k2 = e.servicio.cambiarEstado(cita, 'cancelada', 'S1').cupo!;
    expect(e.servicio.candidatos(k2).aptos.map(p => p.pac)).not.toContain(a);
    e.servicio.anular(rechazo, 'S1');
    expect(e.servicio.candidatos(k2).aptos[0]!.pac).toBe(a);
  });
  it('si se liberaría una hora ya ofrecida, el asistente no promete como reemplazo a quien ya respondió por ella', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo('15:00');
    const [a, b] = e.servicio.candidatos(k).aptos.map(p => p.pac);
    e.servicio.ofrecer(k, a!, 'Rechazó', 'S1');
    const cita = e.servicio.ofrecer(k, b!, 'Aceptó', 'S1').cita!;
    const tareas = (await e.pedir('GET', '/sugerencias?centro=C1')).json as { cita?: number; reemplazo?: string }[];
    expect(tareas.find(t => t.cita === cita)?.reemplazo).not.toBe(a);
  });
  it('CA2: si se anula una respuesta y vuelve a tocarle, queda como un ofrecimiento nuevo', () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo('15:00');
    const a = e.servicio.candidatos(k).aptos[0]!.pac;
    const antes = e.servicio.ofertasAbiertas().filter(o => o.cupo === k && o.pac === a).length;
    e.servicio.anular(e.servicio.ofrecer(k, a, 'Aceptó', 'S1').oferta, 'S1');
    expect(e.servicio.candidatos(k).aptos[0]!.pac).toBe(a);
    expect(e.servicio.ofertasAbiertas().filter(o => o.cupo === k && o.pac === a)).toHaveLength(antes + 1);
  });
  it('CA2: un cupo cargado sin pasar por el servicio queda anotado antes del primer cambio', () => {
    const e = escenario();
    e.listaDelEnunciado();
    const cita = e.cita('PAC-009', '15:00', 'cancelada');
    e.db.prepare('INSERT INTO cupos (cita, liberado) VALUES (?, ?)').run(cita, e.servicio.ahora());
    const k = (e.db.prepare('SELECT id FROM cupos WHERE cita = ?').get(cita) as { id: number }).id;
    const a = e.servicio.candidatos(k).aptos[0]!.pac;
    expect(e.servicio.ofertasAbiertas()).toEqual([]);
    e.servicio.ofrecer(k, a, 'Rechazó', 'S1');
    expect(
      e.servicio
        .ofertasAbiertas()
        .filter(o => o.cupo === k)
        .map(o => o.pac)[0],
    ).toBe(a);
  });
  it('R5: otra hora del mismo box sí se le puede ofrecer', () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo('15:00');
    const a = e.servicio.candidatos(k).aptos[0]!.pac;
    e.servicio.ofrecer(k, a, 'Rechazó', 'S1');
    expect(e.servicio.candidatos(e.cupo('16:00')).aptos[0]!.pac).toBe(a);
  });
  it('CA2: la oferta queda escrita cuando se abre, y si la lista cambia queda el rastro de a quién se le ofrecía', () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo('15:00');
    const abiertas = () =>
      e.servicio
        .ofertasAbiertas()
        .filter(o => o.cupo === k)
        .map(o => o.pac);
    const [a, b] = e.servicio.candidatos(k).aptos.map(p => p.pac);
    expect(abiertas()).toEqual([a]);
    e.servicio.ofrecer(k, a!, 'Rechazó', 'S1');
    expect(abiertas()).toEqual([a, b]);
    // Entra a la lista alguien con más prioridad antes de que responda: la oferta pasa a esa persona y la anterior no se pierde.
    e.servicio.esperar({ pac: 'PAC-900', esp: 'Cardiología', prio: 'Alta', centro: 'C1' } as never, 'S1');
    const ahora = e.servicio.candidatos(k).aptos[0]!.pac;
    expect(abiertas().at(-1)).toBe(ahora);
    expect(abiertas().slice(0, 2)).toEqual([a, b]);
    expect(e.servicio.enCurso().find(o => o.cupo === k)!.pac).toBe(ahora);
  });
  it('las ofertas abiertas no se editan, no se borran ni se reemplazan', () => {
    const e = escenario();
    e.listaDelEnunciado();
    e.cupo('15:00');
    expect(() => e.db.exec("UPDATE aperturas SET pac = 'X'")).toThrow('no se modifican');
    expect(() => e.db.exec('DELETE FROM aperturas')).toThrow('no se borran');
    expect(() => e.db.exec("INSERT OR REPLACE INTO aperturas VALUES (1, 1, 'X', 0)")).toThrow(
      'no se borran ni se reemplazan',
    );
  });
  it('ofrecer a quien no está en la lista dice eso, y no que la lista cambió', () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo('15:00');
    expect(() => e.servicio.ofrecer(k, 'PAC-777', 'Aceptó', 'S1')).toThrow('PAC-777 no está en la lista de este cupo');
  });
  it('un número de cita es solo dígitos, y una fecha inválida no se acepta', async () => {
    const e = escenario();
    const id = e.cita('PAC-001', '15:00');
    for (const raro of ['1e0', '0x1', '1.0', ' 1', '01'])
      expect((await e.pedir('POST', `/citas/${raro}/estado`, { estado: 'cancelada', quien: 'S1' })).status).toBe(400);
    expect(e.servicio.cita(id).estado).toBe('agendada');
    expect((await e.pedir('GET', '/agenda?fecha=basura')).status).toBe(400);
    expect((await e.pedir('GET', '/agenda?fecha=2026-12-16')).status).toBe(200);
  });
});
describe('Estados, horas y fechas', () => {
  it('«atendida» se registra desde 30 minutos antes de la hora de la cita, no antes', async () => {
    for (const [hora, puede] of [
      ['10:46', false], // faltan 31 minutos
      ['10:45', true], // faltan 30: ya vale
      ['10:15', true],
      ['09:00', true],
    ] as const) {
      const e = escenario('10:15');
      const id = e.cita('PAC-001', hora, 'llego');
      const r = await e.pedir('POST', `/citas/${id}/estado`, { estado: 'atendida', quien: 'S1' });
      expect(r.status, hora).toBe(puede ? 200 : 409);
      if (!puede) expect(r.json.error).toBe('Atendida se registra desde 30 minutos antes de la hora de la cita');
      expect(e.servicio.cita(id).estado).toBe(puede ? 'atendida' : 'llego');
      // La pantalla ofrece lo mismo que acepta el servidor.
      const p = await abrirPantalla(escenarioCon(hora), 'citas');
      expect(p.evaluar('acciones(E.citas[0])')).toEqual(puede ? ['atendida'] : []);
      if (!puede) expect(p.evaluar("impide(E.citas[0], 'atendida')")).toBe('Desde las 10:16');
    }
  });
  it('llegó y atendida se registran el día de la cita, aunque se llegue antes de la hora', () => {
    const e = escenario();
    const manana = e.cita('PAC-001', '12:00', 'agendada', { fecha: '2026-12-17' });
    const hoy = e.cita('PAC-002', '12:00');
    expect(() => e.servicio.avanzar(manana, 'atendida', 'S1')).toThrow('día de la cita');
    expect(e.servicio.cita(manana).estado).toBe('agendada');
    expect(e.servicio.avanzar(hoy, 'llego', 'S1').cita.estado).toBe('llego');
  });
  it('agendar y mover piden una hora futura, dentro del horario de atención', async () => {
    const e = escenario();
    const c = { pac: 'PAC-001', dur: 30, prof: 'P1' };
    expect(() => e.servicio.agendar({ ...c, fecha: HOY, hora: '10:15' }, 'S1')).toThrow('ya pasó');
    expect(() => e.servicio.agendar({ ...c, fecha: '2026-12-19', hora: '10:00' }, 'S1')).toThrow('no atiende');
    expect(() => e.servicio.agendar({ ...c, fecha: '2026-12-25', hora: '10:00' }, 'S1')).toThrow('no atiende');
    for (const fecha of ['2027-01-01', '2027-05-21', '2027-07-16', '2027-11-01', '2027-12-08'])
      expect(() => e.servicio.agendar({ ...c, fecha, hora: '10:00' }, 'S1'), fecha).toThrow('no atiende');
    expect(() => e.servicio.agendar({ ...c, fecha: HOY, hora: '13:15' }, 'S1')).toThrow('pausa');
    expect(() => e.servicio.agendar({ ...c, fecha: HOY, hora: '16:45' }, 'S1')).toThrow('Fuera del horario');
    expect(() => e.servicio.agendar({ ...c, fecha: '2026-12-17', hora: '08:00' }, 'S1')).toThrow('Fuera del horario');
    expect(
      (
        await e.pedir('POST', '/citas', {
          pac: 'PAC-001',
          fecha: '2026-12-20',
          hora: '03:00',
          duracion: 240,
          profesional: 'P1',
          quien: 'S1',
        })
      ).status,
    ).toBe(409);
    const id = e.servicio.agendar({ ...c, fecha: HOY, hora: '16:30' }, 'S1').id;
    expect(() => e.servicio.mover(id, '13:00', 'P1', 'S1')).toThrow('pausa');
  });
  it('la fecha de ingreso corregida no puede ser de hace más de cinco años', () => {
    const e = escenario();
    e.espera('PAC-002', 'Media', '2026-11-20');
    const id = e.servicio.espera()[0]!.id;
    const d = { prio: 'Media' as const, esp: 'Cardiología' };
    for (const desde of ['0001-01-01', '1900-01-01', '2021-12-15'])
      expect(() => e.servicio.corregirEspera(id, { ...d, desde }, 'Error al ingresar', 'S1')).toThrow('cinco años');
    e.servicio.corregirEspera(id, { ...d, desde: '2021-12-16' }, 'Error al ingresar', 'S1');
    // Si la fecha ya venía así en los datos, no impide corregir la prioridad.
    e.espera('PAC-003', 'Baja', '2020-03-01');
    const vieja = enLista(e, 'PAC-003')[0]!;
    e.servicio.corregirEspera(
      vieja.id,
      { prio: 'Alta', esp: 'Cardiología', desde: '2020-03-01' },
      'Indicación clínica',
      'S1',
    );
  });
  it('el reloj nunca pasa de las 17:00 de su día, aunque el servidor haya estado apagado o el reloj del equipo retroceda', () => {
    const e = escenario('16:50');
    const poner = (k: string, v: number) =>
      e.db.prepare('UPDATE ajustes SET valor = ? WHERE clave = ?').run(String(v), k);
    poner('corre', 1);
    poner('real', Date.now() - 5 * 3600_000);
    expect(e.servicio.ahora()).toBe(dia(HOY) * 1440 + 17 * 60);
    poner('real', Date.now() + 3600_000);
    expect(e.servicio.ahora()).toBe(dia(HOY) * 1440 + enMin('16:50'));
  });
  it('el estado se calcula una vez por cada cambio, no en cada pedido', async () => {
    const e = escenario();
    const calcula = vi.spyOn(e.servicio, 'estado');
    const a = await e.pedir('GET', '/estado');
    const b = await e.pedir('GET', '/estado');
    expect(calcula).toHaveBeenCalledTimes(1);
    expect(b.json).toEqual(a.json);
    e.cita('PAC-001', '15:00');
    const c = await e.pedir('GET', '/estado');
    expect(calcula).toHaveBeenCalledTimes(2);
    expect(c.json.citas).toHaveLength(a.json.citas.length + 1);
    e.servicio.reloj(false, e.servicio.ahora() + 5);
    await e.pedir('GET', '/estado');
    expect(calcula).toHaveBeenCalledTimes(3);
  });
});

describe('Datos cargados', () => {
  const paqueteCon = (archivo: string, cambiar: (t: string) => string) => {
    const d = mkdtempSync(join(tmpdir(), 'paquete-'));
    cpSync('datos/paquete', d, { recursive: true });
    writeFileSync(join(d, archivo), cambiar(readFileSync(join(d, archivo), 'utf8')));
    return d;
  };
  const cargar = (d: string) => {
    const db = abrir(':memory:');
    importar(db, d, '2026-12-16 12:00');
    return db;
  };
  it.each<[string, (t: string) => string, string]>([
    [
      'agenda.csv',
      t => t.replace(',Cardiología,3,2,PAC-191', ',<meta http-equiv=refresh content=0>,3,2,PAC-191'),
      'texto no permitido',
    ],
    ['agenda.csv', t => t.replace('CIT-0001,2026-12-16 09:00', 'CIT-0001,2026-02-31 09:00'), 'fecha u hora inválida'],
    ['agenda.csv', t => t.replace('CIT-0001,2026-12-16 09:00', 'CIT-0001,2026-12-16 99:99'), 'fecha u hora inválida'],
    [
      'agenda.csv',
      t => t.replace('CIT-0001,2026-12-16 09:00', 'CIT-0001,2026-12-16 04:30 PM'),
      'fecha u hora inválida',
    ],
    ['agenda.csv', t => t.replace('09:00,30,PROF-01', '09:00,30.5,PROF-01'), 'duración inválida'],
    ['lista_espera.csv', t => t.replace('Baja,2026-11-16', 'Baja,no-es-fecha'), 'fecha inválida'],
    ['lista_espera.csv', t => t.replace('Baja,2026-11-16', 'Urgente,2026-11-16'), 'prioridad inválida'],
    [
      'centros.csv',
      t => t.replace('Centro Médico Aurora Providencia (ficticio)', 'Centro "<b>"'),
      'texto no permitido',
    ],
  ])('rechaza %s con datos que no corresponden', (archivo, cambiar, error) =>
    expect(() => cargar(paqueteCon(archivo, cambiar))).toThrow(error),
  );
  it.each([
    ['historial_asistencia.csv', 'PAC-068,2026-06-16,asistio', '__proto__,2026-12-01,no_asistio'],
    ['agenda.csv', 'PAC-191', 'toString'],
    ['lista_espera.csv', 'Baja,2026-11-16', 'Baja,2026-11-16zzz'],
    ['agenda.csv', ',Cardiología,3,2,PAC-191', ',Cardiología\u202e,3,2,PAC-191'],
  ])('%s: rechaza códigos, fechas o textos tramposos', (archivo, de, a) =>
    expect(() => cargar(paqueteCon(archivo, t => t.replace(de, a)))).toThrow(/inválid|no permitido/),
  );
  it('rechaza una lista oficial de la Norma N°231 con marcas de HTML', () =>
    expect(() =>
      cargar(
        paqueteCon('codigos_n231/especialidad-subespecialidad_medica_v1.0.0.csv', t =>
          t.replace(/\n(\d+);/, '\n$1;<b>'),
        ),
      ),
    ).toThrow('no permitido'));
  it('una inasistencia escrita de otra forma cuenta igual, y un estado desconocido se rechaza', () => {
    const faltas = (t?: (x: string) => string) =>
      Object.values(
        new Servicio(cargar(t ? paqueteCon('historial_asistencia.csv', t) : 'datos/paquete')).inasistencias(),
      ).flat().length;
    expect(faltas(t => t.replaceAll('no_asistio', 'No asistió'))).toBe(faltas());
    expect(() => faltas(t => t.replaceAll('no_asistio', 'ausente'))).toThrow('estado inválido');
  });
  it('aun así, un código como __proto__ no rompe el servidor', () => {
    const e = escenario();
    e.falta('__proto__', '2026-12-01');
    expect(() => e.servicio.estado()).not.toThrow();
    expect(e.servicio.inasistencias()['__proto__']).toEqual(['2026-12-01']);
  });
  it('el reloj no se puede echar a andar después de las 17:00', async () => {
    expect(await escenario('17:00').pedir('POST', '/reloj', { corre: true })).toMatchObject({ status: 409 });
  });
});

describe('Pantalla', () => {
  it('un enlace con un nombre interno de JavaScript lleva al acceso, no a una pantalla rota', async () => {
    const p = await abrirPantalla(escenario(), 'constructor');
    expect(p.evaluar('V.vista')).toBe('inicio');
    p.evaluar('anillo = () => {}'); // El anillo dibuja en un canvas, que esta pantalla de prueba no tiene.
    for (const v of ['__proto__', 'hasOwnProperty', 'toString']) {
      await p.ir(v);
      expect(p.evaluar('V.vista')).toBe('inicio');
      expect(p.html()).toContain('id="entrar"');
    }
    expect(p.evaluar("esJefa('constructor')")).toBe(false);
  });
  it('no propone horas ni días que el servidor rechazaría por estar a más de un año', async () => {
    const p = await abrirPantalla(escenario(), 'citas');
    p.evaluar("V.cal = { ctx: 'nueva' }");
    expect(p.evaluar("['2027-12-17', '2027-12-20'].map(f => !!bloqueado(f, 0))")).toEqual([false, true]);
  });
  it('la cita de otro día no ofrece llegó ni atendida, y dice desde cuándo', async () => {
    const e = escenario();
    const id = e.cita('PAC-001', '12:00', 'agendada', { fecha: '2026-12-17' });
    const p = await abrirPantalla(e, 'citas');
    expect(p.evaluar(`acciones(cita(${id}))`)).not.toContain('llego');
    for (const x of ['llego', 'atendida', 'no_asistio'])
      expect(p.evaluar(`impide(cita(${id}), '${x}')`)).toBe('Desde el Jue 17');
  });
  it('Jefatura muestra siempre los períodos; sin días anteriores, solo Hoy está activo', async () => {
    const h = (await abrirPantalla(escenario(), 'jefa')).html();
    expect(h).toMatch(/id="pe-hoy"[^>]*aria-pressed="true" >/);
    for (const k of ['tres', 'semana', 'mes', 'ano']) expect(h).toMatch(new RegExp(`id="pe-${k}"[^>]*disabled`));
    const e = escenario();
    e.cita('PAC-001', '10:00', 'atendida', { fecha: '2026-12-15' });
    expect((await abrirPantalla(e, 'jefa')).html()).not.toMatch(/id="pe-semana"[^>]*disabled/);
  });
  it('el archivo descargado dice qué ofertas se anularon, cuándo y quién, y no actúa como fórmula', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    const { oferta } = e.servicio.ofrecer(e.cupo(), 'PAC-022', 'Rechazó', 'S1');
    e.servicio.anular(oferta, 'S2');
    const p = await abrirPantalla(e, 'registro');
    const fila = String(p.evaluar('csvOfertas()'))
      .split('\n')
      .find(l => l.includes('Rechazó'))!;
    expect(fila.endsWith('"2026-12-16";"10:15";"S2"')).toBe(true);
    expect(p.evaluar("celda('=1+1')")).toBe('"\'=1+1"');
  });
  it('la hora se controla junto al reloj de arriba, dice qué es y a las 17:00 dice que terminó la jornada', async () => {
    const antes = await abrirPantalla(escenario('16:59'), 'citas');
    expect(antes.html()).toContain('id="mas30"');
    expect(antes.html()).toContain('fecha de referencia del paquete');
    const fin = await abrirPantalla(escenario('17:00'), 'citas');
    expect(fin.html()).toContain('Jornada terminada');
    expect(fin.html()).not.toContain('id="mas30"');
  });
  it('terminada la jornada se puede reiniciar; antes, no', async () => {
    const e = escenario('16:59');
    let veces = 0;
    const { api } = crearApi(e.db, {
      reiniciar: () => {
        veces++;
      },
    });
    const pedir = async () => (await api.request('/api/reinicio', { method: 'POST' })).status;
    expect(await pedir()).toBe(409);
    e.servicio.reloj(false, e.servicio.ahora() + 1);
    expect(await pedir()).toBe(201);
    expect(veces).toBe(1);
    expect((await e.pedir('POST', '/reinicio', {})).status).toBe(404); // sin esa opción, la ruta no hace nada
    expect((await abrirPantalla(escenario('17:00'), 'citas')).html()).toContain('id="reinicio"');
  });
  it('cada centro tiene sus dos secretarias, y en cada uno se ven solo las suyas', async () => {
    const p = await abrirPantalla(escenario());
    expect(p.evaluar('EQUIPO.map(x => x.centro)')).toEqual(['C1', 'C1', 'C2', 'C2']);
    expect(p.html()).toContain('data-quien="Secretaria 2"');
    expect(p.html()).not.toContain('data-quien="Secretaria 3"');
    await p.pulsar(b => b.dataset.centro === 'C2');
    expect(p.evaluar('V.quien')).toMatch(/Secretaria [34]/);
    expect(p.html()).not.toContain('data-quien="Secretaria 1"');
    expect(p.html()).not.toContain('data-quien="Secretaria 2"');
  });
  it('Citas se filtra por especialidad', async () => {
    const e = escenario();
    e.cita('PAC-001', '15:00');
    e.cita('PAC-002', '15:00', 'agendada', { prof: 'P2', esp: 'Dermatología', box: 2 });
    const p = await abrirPantalla(e, 'citas');
    p.evaluar("V.fesp = 'Dermatología'; pintar()");
    expect(p.html()).toContain('PAC-002');
    expect(p.html()).not.toContain('ct-1"');
  });
  it('el buscador entrega al paciente con sus citas y su profesional', async () => {
    const e = escenario();
    e.cita('PAC-052', '15:00');
    e.espera('PAC-052', 'Alta', '2026-12-01', 'C1', 'Dermatología');
    const p = await abrirPantalla(e);
    const h = String(
      p.evaluar(`(() => { const z = {}, antes = document.getElementById;
      document.getElementById = id => id === 'hallazgos' ? z : antes(id); hallazgos('052'); document.getElementById = antes; return z.innerHTML; })()`),
    );
    expect(h).toContain('data-ficha="PAC-052"');
    expect(h).toContain('Espera Dermatología');
    expect(h).toContain('Cardiología, P1');
    expect(h).not.toContain('data-estado');
  });
  it('+30 min salta media hora, sin pasar de las 17:00 ni cambiar si el reloj anda', async () => {
    const e = escenario('16:20');
    const mas = () => e.pedir('POST', '/reloj', { adelanta: 30 });
    const hora = () => e.servicio.ahora() % 1440;
    expect((await mas()).status).toBe(200);
    expect(hora()).toBe(16 * 60 + 50);
    expect(e.servicio.corre()).toBe(false);
    await mas();
    expect(hora()).toBe(17 * 60);
    expect(await mas()).toMatchObject({ status: 409 });
    for (const b of [{ adelanta: 60 }, { adelanta: -30 }, { adelanta: 30, corre: true }])
      expect((await e.pedir('POST', '/reloj', b)).status).toBe(400);
  });
  it('si el servidor rechaza el canal en vivo, la pantalla consulta y vuelve a pedirlo, sin decir que no hay conexión', async () => {
    const e = escenario();
    const p = await abrirPantalla(e);
    p.evaluar(`var pedidos = [], canales = [], luego = []; { const f0 = fetch; fetch = (r, o) => { pedidos.push(r); return f0(r.split('?')[0], o); }; }
      EventSource = class { constructor() { canales.push(this); } addEventListener() {} close() {} }; setTimeout = (f, ms) => { luego.push([ms, f]); return luego.length; }; escuchar();
      canales[0].readyState = 2; canales[0].onerror();`);
    expect(p.evaluar('luego.map(x => x[0])')).toEqual([5000]);
    p.evaluar('luego[0][1]()');
    await p.calma();
    expect(p.evaluar('pedidos')).toEqual(['/api/estado?sondeo=1']);
    expect(p.evaluar('canales.length')).toBe(2);
  });
});
