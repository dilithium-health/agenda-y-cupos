import { abrir } from '../src/db';
import { crearApi } from '../src/api';
import { dia, enMin, type Estado, type Prioridad } from '../src/reglas';

export const HOY = '2026-12-16';
/** Base en memoria con dos centros y un reloj detenido. Cada prueba agrega solo lo que necesita. */
export function escenario(hora = '10:15') {
  const db = abrir(':memory:');
  db.exec(`INSERT INTO centros VALUES ('C1','Norte'),('C2','Sur');
    INSERT INTO profesionales VALUES ('P1','Cardiología',1,'C1'),('P2','Dermatología',2,'C1'),('P3','Cardiología',4,'C1'),('P9','Cardiología',1,'C2');
    INSERT INTO ajustes VALUES ('base','${dia(HOY) * 1440 + enMin(hora)}'),('corre','0'),('real','0');`);
  const { api, servicio } = crearApi(db);
  let n = 0;
  const cita = (
    pac: string,
    h: string,
    estado: Estado = 'agendada',
    o: { fecha?: string; dur?: number; prof?: string; esp?: string; box?: number; centro?: string } = {},
  ) => {
    const c = { fecha: HOY, dur: 30, prof: 'P1', esp: 'Cardiología', box: 1, centro: 'C1', ...o };
    return Number(
      db
        .prepare(
          'INSERT INTO citas (codigo,fecha,hora,inicio,dur,prof,esp,box,centro,pac,estado) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        )
        .run(`T${++n}`, c.fecha, h, dia(c.fecha) * 1440 + enMin(h), c.dur, c.prof, c.esp, c.box, c.centro, pac, estado)
        .lastInsertRowid,
    );
  };
  const espera = (pac: string, prio: Prioridad, desde: string, centro = 'C1', esp = 'Cardiología') =>
    void db
      .prepare('INSERT INTO espera (pac,esp,prio,desde,centro) VALUES (?,?,?,?,?)')
      .run(pac, esp, prio, desde, centro);
  const falta = (pac: string, fecha: string) =>
    void db.prepare("INSERT INTO historial VALUES (?,?,'no_asistio')").run(pac, fecha);
  /** Cancela una cita de las 11:30 y devuelve el cupo liberado. */
  const cupo = (h = '11:30') => servicio.cambiarEstado(cita('PAC-009', h), 'cancelada', 'S1').cupo!;
  const listaDelEnunciado = () => {
    espera('PAC-014', 'Alta', '2026-12-01');
    espera('PAC-022', 'Alta', '2026-11-28');
    espera('PAC-031', 'Media', '2026-11-20');
  };
  const pedir = async (metodo: string, ruta: string, cuerpo?: unknown) => {
    const r = await api.request('/api' + ruta, {
      method: metodo,
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      headers: { 'Content-Type': 'application/json' },
    });
    return { status: r.status, json: (await r.json()) as any };
  };
  return { db, servicio, cita, espera, falta, cupo, listaDelEnunciado, pedir };
}
