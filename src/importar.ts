import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DB } from './db';
import { boxOcupado, dia, enMin, liberaCupo, momento, ordenEspera, seCruzan, type Cita, type Persona } from './reglas';

/** CSV con comillas opcionales y encabezado. Los datos usan coma; las listas de la Norma N°231, punto y coma. */
export function leerCsv(texto: string, sep = ','): Record<string, string>[] {
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = '';
  let dentro = false;
  const t = texto.replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (dentro) {
      if (c === '"' && t[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') dentro = false;
      else campo += c;
    } else if (c === '"') dentro = true;
    else if (c === sep) {
      fila.push(campo);
      campo = '';
    } else if (c === '\n') {
      fila.push(campo.replace(/\r$/, ''));
      filas.push(fila);
      fila = [];
      campo = '';
    } else campo += c;
  }
  if (campo || fila.length) {
    fila.push(campo);
    filas.push(fila);
  }
  const [cab = [], ...resto] = filas;
  return resto
    .filter(f => f.some(x => x.trim()))
    .map(f => Object.fromEntries(cab.map((k, i) => [k.trim(), (f[i] ?? '').trim()])));
}

/** Las listas oficiales, sin cambios. El nombre del archivo dice la lista: "region_v1.0.0.csv". */
const LISTAS = {
  'especialidad-subespecialidad_medica': 'especialidad',
  consulta_clinica: 'consulta',
  tipo_identificador: 'identificador',
  region: 'region',
  comuna: 'comuna',
};
function importarCodigos(db: DB, carpeta: string) {
  const d = join(carpeta, 'codigos_n231');
  if (!existsSync(d)) return;
  const i = db.prepare('INSERT OR REPLACE INTO codigos VALUES (?, ?, ?)');
  for (const [archivo, lista] of Object.entries(LISTAS)) {
    const f = readdirSync(d).find(n => n.startsWith(archivo + '_v'));
    if (!f) throw new Error(`Falta la lista ${archivo}`);
    for (const c of leerCsv(readFileSync(join(d, f), 'utf8'), ';')) {
      if (!TEXTO_LIMPIO.test(c['Código'] ?? '') || !TEXTO_LIMPIO.test(c.Valor ?? ''))
        throw new Error(`${f}: texto no permitido en la lista oficial`);
      i.run(lista, c['Código'], c.Valor);
    }
  }
}
/** Nombres que caben en pantalla: sin la aclaración entre paréntesis ni las palabras que todos comparten al inicio. */
export function nombresCortos(l: string[]) {
  const p = l.map(n =>
    n
      .replace(/\s*\(.*?\)/g, '')
      .trim()
      .split(/\s+/),
  );
  let i = 0;
  if (p.length > 1) while (p.every(x => x.length > i + 1 && x[i] === p[0]![i])) i++;
  return p.map(x => x.slice(i).join(' '));
}
/** Una fecha que existe en el calendario: "2026-02-31" no. */
const fechaReal = (f: string) =>
  /^\d{4}-\d\d-\d\d$/.test(f) && !Number.isNaN(dia(f)) && new Date(dia(f) * 864e5).toISOString().startsWith(f);
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Los textos de los datos se muestran en pantalla: no pueden traer marcas de HTML ni caracteres de control. */
const TEXTO_LIMPIO = /^[^<>"`\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]*$/;
/** Un código de paciente: letras, números y guiones, y nunca el nombre de una propiedad interna de JavaScript, como "__proto__". */
const codigoValido = (p: string) => /^[\w-]+$/.test(p) && !(p in Object.prototype);
const PRIORIDADES = ['Alta', 'Media', 'Baja'];
/** "No asistió" y "no_asistio" son el mismo estado. */
const sinAdornos = (e: string) => e.trim().toLowerCase().replaceAll('ó', 'o').replaceAll(' ', '_');
const asistencia = (h: Record<string, string>) => sinAdornos(h.estado_final ?? h.estado ?? '');
/** Revisa una fila completa. El error dice el archivo, la fila y el dato. */
function revisar(archivo: string, filas: Record<string, string>[], fechas: string[] = [], prioridad = false) {
  filas.forEach((f, i) => {
    const mal = (q: string) => new Error(`${archivo}, fila ${i + 2}: ${q}`);
    for (const [k, v] of Object.entries(f)) if (!TEXTO_LIMPIO.test(v)) throw mal(`texto no permitido en ${k}`);
    for (const k of fechas) if (!fechaReal(f[k] ?? '')) throw mal(`fecha inválida "${f[k]}"`);
    if ('paciente_id' in f && !codigoValido(f.paciente_id ?? ''))
      throw mal(`código de paciente inválido "${f.paciente_id}"`);
    if (prioridad && !PRIORIDADES.includes(f.prioridad ?? '')) throw mal(`prioridad inválida "${f.prioridad}"`);
  });
}
/** Carga una carpeta de datos. Todo o nada: si una fila es inválida, no queda una base a medias. */
export function importar(db: DB, carpeta: string, referencia: string) {
  const leer = (n: string) => {
    const r = join(carpeta, n);
    if (!existsSync(r)) throw new Error(`Falta el archivo ${n} en ${carpeta}`);
    return leerCsv(readFileSync(r, 'utf8'));
  };
  const centros = leer('centros.csv');
  const nombres = nombresCortos(centros.map(c => c.nombre || c.centro_id!));
  const agenda = leer('agenda.csv');
  const espera = leer('lista_espera.csv');
  const historial = leer('historial_asistencia.csv');
  revisar('centros.csv', centros);
  revisar('agenda.csv', agenda);
  revisar('lista_espera.csv', espera, ['fecha_ingreso'], true);
  revisar('historial_asistencia.csv', historial, ['fecha']);
  historial.forEach((h, i) => {
    if (!['asistio', 'no_asistio', 'cancelada'].includes(asistencia(h)))
      throw new Error(`historial_asistencia.csv, fila ${i + 2}: estado inválido "${h.estado_final ?? h.estado}"`);
  });
  const ahora = momento({ fecha: referencia.slice(0, 10), hora: referencia.slice(11, 16) });
  db.transaction(() => {
    const ci = db.prepare('INSERT INTO centros VALUES (?, ?)');
    centros.forEach((c, i) => ci.run(c.centro_id, nombres[i]));
    const pi = db.prepare('INSERT OR IGNORE INTO profesionales VALUES (?, ?, ?, ?)');
    const ai = db.prepare(
      'INSERT INTO citas (codigo, fecha, hora, inicio, dur, prof, esp, box, centro, pac, estado, tipo_consulta, tipo_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    const ki = db.prepare('INSERT INTO cupos (cita, liberado) VALUES (?, ?)');
    // La agenda del paquete no dice el centro en cada fila: según su LEEME es toda del primero, CEN-01.
    const citas: Cita[] = [];
    const unico = centros[0]?.centro_id;
    const rotulos = new Map<string, string>();
    agenda.forEach((a, i) => {
      const [fecha = '', hh = ''] = (a.fecha_hora ?? '').split(/[ T]/);
      const hora = hh.slice(0, 5);
      const mal = (q: string) => new Error(`agenda.csv, fila ${i + 2}: ${q}`);
      // Completa: "04:30 PM" se leería como las 4 de la mañana.
      if (!fechaReal(fecha) || !HORA.test(hora) || !/^\S{10}[ T]\d\d:\d\d(:\d\d)?$/.test(a.fecha_hora ?? ''))
        throw mal(`fecha u hora inválida "${a.fecha_hora}"`);
      if (!/^[1-9]\d{0,2}$/.test(a.duracion_min ?? '')) throw mal(`duración inválida "${a.duracion_min}"`);
      const centro = a.centro_id || unico;
      if (!centro) throw mal('no se sabe a qué centro pertenece la cita');
      // "B1" es el box 1. Si dos nombres distintos dieran el mismo número, se avisa en vez de mezclarlos.
      const box = Number(String(a.box).replace(/\D/g, ''));
      const rotulo = rotulos.get(`${centro}|${box}`) ?? String(a.box);
      rotulos.set(`${centro}|${box}`, rotulo);
      if (!box || rotulo !== String(a.box)) throw mal(`el box "${a.box}" no se distingue de "${rotulo}"`);
      const estado = (a.estado ?? '')
        .toLowerCase()
        .replace('llegó', 'llego')
        .replace(' ', '_')
        .replace('ó', 'o') as never;
      const guardar = () => {
        try {
          return ai.run(
            a.cita_id,
            fecha,
            hora,
            dia(fecha) * 1440 + enMin(hora),
            Number(a.duracion_min),
            a.profesional_id,
            a.especialidad,
            box,
            centro,
            a.paciente_id,
            estado,
            a.tipo_consulta_codigo ?? '',
            a.tipo_identificador ?? '',
          );
        } catch (x) {
          throw mal((x as Error).message);
        }
      };
      const { lastInsertRowid } = guardar();
      pi.run(a.profesional_id, a.especialidad, box, centro);
      citas.push({
        id: Number(lastInsertRowid),
        fecha,
        hora,
        dur: Number(a.duracion_min),
        centro,
        box,
        esp: a.especialidad ?? '',
        prof: a.profesional_id ?? '',
        pac: a.paciente_id ?? '',
        estado,
      });
    });
    // El archivo no dice cuándo se canceló: se asume conocida en la fecha de referencia. Si el box ya se volvió a ocupar, no hay nada que ofrecer.
    const libres: Cita[] = [];
    for (const c of citas)
      if (
        c.estado === 'cancelada' &&
        liberaCupo(c, 'cancelada', ahora) &&
        !boxOcupado(c, citas) &&
        !libres.some(l => l.centro === c.centro && l.box === c.box && seCruzan(l, c))
      ) {
        libres.push(c);
        ki.run(c.id, ahora);
      }
    const ei = db.prepare('INSERT INTO espera (pac, esp, prio, desde, centro, tipo_id) VALUES (?, ?, ?, ?, ?, ?)');
    // Una persona repetida en la misma lista queda una sola vez, en el lugar que más la favorece.
    const enLista = new Map<string, Persona>();
    const clave = (p: Persona) => [p.pac, p.esp, p.centro].join('|');
    const personas = espera.map(
      e =>
        ({
          pac: e.paciente_id,
          esp: e.especialidad,
          prio: e.prioridad,
          desde: e.fecha_ingreso,
          centro: e.centro_id,
        }) as Persona,
    );
    for (const p of personas) {
      const otra = enLista.get(clave(p));
      if (!otra || ordenEspera(p, otra) < 0) enLista.set(clave(p), p);
    }
    for (const p of enLista.values())
      ei.run(
        p.pac,
        p.esp,
        p.prio,
        p.desde,
        p.centro,
        espera.find(e => e.paciente_id === p.pac)?.tipo_identificador ?? '',
      );
    const hi = db.prepare('INSERT INTO historial VALUES (?, ?, ?)');
    for (const h of historial) hi.run(h.paciente_id, h.fecha?.slice(0, 10), asistencia(h));
    importarCodigos(db, carpeta);
    // Cada especialidad con su código. Si un mismo nombre viniera con dos códigos, o con uno que no existe, se avisa.
    const oficial = db.prepare("SELECT 1 FROM codigos WHERE lista = 'especialidad' AND codigo = ?");
    const de = new Map<string, string>();
    for (const x of [...agenda, ...espera]) {
      const c = x.especialidad_codigo;
      if (!c || !x.especialidad) continue;
      if ((de.get(x.especialidad) ?? c) !== c || !oficial.get(c))
        throw new Error(`${x.especialidad}: el código ${c} no calza con la lista oficial`);
      de.set(x.especialidad, c);
    }
    for (const [n, c] of de) db.prepare('INSERT INTO especialidades VALUES (?, ?)').run(n, c);
    for (const c of centros)
      if (c.codigo_deis)
        db.prepare('INSERT INTO establecimientos VALUES (?, ?, ?, ?, ?)').run(
          c.centro_id,
          c.nombre,
          c.codigo_deis,
          c.region_codigo,
          c.comuna_codigo,
        );
    const aj = db.prepare('INSERT INTO ajustes VALUES (?, ?)');
    aj.run('base', String(ahora));
    aj.run('corre', '0');
    aj.run('real', '0');
  })();
}
