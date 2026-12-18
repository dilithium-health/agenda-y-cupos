// Reglas de negocio R1 a R7. Sin base de datos ni pantalla: reciben todo lo que usan.
// El servidor decide con este archivo y la pantalla usa el mismo para explicar.

export type Estado = 'agendada' | 'confirmada' | 'llego' | 'atendida' | 'cancelada' | 'no_asistio';
export type Prioridad = 'Alta' | 'Media' | 'Baja';
export type Respuesta = 'Aceptó' | 'Rechazó' | 'No contestó';
/** Bloque de tiempo de un box. */
export interface Bloque {
  id: number;
  fecha: string;
  hora: string;
  dur: number;
  centro: string;
  box: number;
  esp: string;
}
export interface Cita extends Bloque {
  prof: string;
  pac: string;
  estado: Estado;
  tipoConsulta?: string;
  tipoId?: string;
}
export interface Persona {
  pac: string;
  esp: string;
  prio: Prioridad;
  desde: string;
  centro: string;
}
export interface OfertaHecha {
  cupo: number;
  pac: string;
  anulada: unknown;
}

export const ESTADOS: Record<Estado, string> = {
  agendada: 'Agendada',
  confirmada: 'Confirmada',
  llego: 'Llegó',
  atendida: 'Atendida',
  cancelada: 'Cancelada',
  no_asistio: 'No asistió',
};
/** R1: únicos cambios de estado permitidos. */
export const CAMBIOS: Record<Estado, Estado[]> = {
  agendada: ['confirmada', 'cancelada', 'no_asistio'],
  confirmada: ['llego', 'cancelada', 'no_asistio'],
  llego: ['atendida'],
  atendida: [],
  cancelada: [],
  no_asistio: [],
};
const AVANCE: Estado[] = ['agendada', 'confirmada', 'llego', 'atendida'];
/** Pasos para ir de un estado a otro sin saltarse ninguno de R1. Vacío si no se puede: nunca se retrocede. */
export function camino(de: Estado, a: Estado): Estado[] {
  if (CAMBIOS[de].includes(a)) return [a];
  const i = AVANCE.indexOf(de);
  const j = AVANCE.indexOf(a);
  return i >= 0 && j > i ? AVANCE.slice(i + 1, j + 1) : [];
}
export const ANTICIPACION = 60;
export const VENTANA_RIESGO = 90;
export const FALTAS_RIESGO = 2;
const PRIORIDAD: Record<Prioridad, number> = { Alta: 0, Media: 1, Baja: 2 };

/** Minutos desde medianoche de "HH:MM". */
export const enMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
/** Número de día de "AAAA-MM-DD", sin depender de la zona horaria del equipo. */
export const dia = (f: string) => Date.parse(f + 'T00:00:00Z') / 864e5;
/** Minuto absoluto en que empieza un bloque, en hora local del centro. */
export const momento = (c: { fecha: string; hora: string }) => dia(c.fecha) * 1440 + enMin(c.hora);
export const ocupa = (c: { estado: Estado }) => c.estado !== 'cancelada' && c.estado !== 'no_asistio';
type Tramo = { fecha: string; hora: string; dur: number };
export const seCruzan = (a: Tramo, b: Tramo) => momento(a) < momento(b) + b.dur && momento(b) < momento(a) + a.dur;

export const puedeCambiar = (c: { estado: Estado }, nuevo: Estado) => CAMBIOS[c.estado].includes(nuevo);
/** R2: solo una cancelación con 60 minutos o más libera el cupo. */
export const liberaCupo = (c: { fecha: string; hora: string }, nuevo: Estado, ahora: number) =>
  nuevo === 'cancelada' && momento(c) - ahora >= ANTICIPACION;
/** Llegó y atendida se registran el día de la cita. Antes la cerrarían para siempre (R1) y su hora ya no se recuperaría (R2). */
export const antesDeSuDia = (c: { fecha: string }, nuevo: Estado, ahora: number) =>
  (nuevo === 'llego' || nuevo === 'atendida') && dia(c.fecha) > Math.floor(ahora / 1440);
/** Minutos antes de su hora desde los que una cita se puede marcar atendida: quien llega temprano puede pasar antes. */
export const MARGEN_ATENDIDA = 30;
/** Desde qué minuto se puede registrar el estado: "no asistió", desde la hora de la cita; "atendida", desde media hora antes. */
export const desdeCuando = (c: { fecha: string; hora: string }, nuevo: Estado) =>
  nuevo === 'no_asistio' ? momento(c) : nuevo === 'atendida' ? momento(c) - MARGEN_ATENDIDA : -Infinity;
/** ¿Todavía es muy pronto para registrar ese estado? El minuto exacto ya vale. */
export const antesDeSuHora = (c: { fecha: string; hora: string }, nuevo: Estado, ahora: number) =>
  desdeCuando(c, nuevo) > ahora;
/** R6: dos citas no comparten box al mismo tiempo, contando toda su duración. */
export const boxOcupado = (b: Bloque, citas: Cita[]) =>
  citas.some(c => c.id !== b.id && c.centro === b.centro && c.box === b.box && ocupa(c) && seCruzan(c, b));
/** No lo pide el enunciado: al agendar o mover a mano, un profesional tampoco atiende en dos boxes a la vez. */
export const profOcupado = (b: Tramo & { id: number; prof: string }, citas: Cita[]) =>
  citas.some(c => c.id !== b.id && c.prof === b.prof && ocupa(c) && seCruzan(c, b));
/** R7: inasistencias de los 90 días previos a la fecha de referencia, ambos extremos incluidos. */
export const faltasRecientes = (fechas: string[], ref: string) =>
  fechas.filter(f => dia(ref) - dia(f) >= 0 && dia(ref) - dia(f) <= VENTANA_RIESGO).length;
export const esRiesgo = (fechas: string[], ref: string) => faltasRecientes(fechas, ref) >= FALTAS_RIESGO;

/** R3: prioridad clínica y, si es igual, quien ingresó antes. El código desempata para que el orden sea siempre el mismo. */
export const ordenEspera = (a: Persona, b: Persona) =>
  PRIORIDAD[a.prio] - PRIORIDAD[b.prio] || a.desde.localeCompare(b.desde) || a.pac.localeCompare(b.pac);

/** R4 y R5: quién puede tomar el cupo, en orden, y quién queda fuera con su motivo. */
export const YA_SE_OFRECIO = 'Ya se le ofreció esta hora';
/** ¿Es la misma hora en el mismo box? Un cupo que se libera de nuevo sigue siendo el mismo cupo para R5. */
export const mismaHora = (a: Bloque, b: Bloque) =>
  a.centro === b.centro && a.box === b.box && a.fecha === b.fecha && a.hora === b.hora;
export function filaPara(cupo: Bloque, espera: Persona[], citas: Cita[], ofertas: OfertaHecha[], cupos: Bloque[] = []) {
  const respondio = (ids: Set<number>) => new Set(ofertas.filter(o => ids.has(o.cupo) && !o.anulada).map(o => o.pac));
  const ya = respondio(new Set([cupo.id]));
  // R5: si esta hora ya se había liberado antes, quien respondió entonces no vuelve a recibirla.
  const antes = respondio(new Set(cupos.filter(k => k.id !== cupo.id && mismaHora(k, cupo)).map(k => k.id)));
  const aptos: Persona[] = [];
  const fuera: (Persona & { motivo: string })[] = [];
  for (const p of espera) {
    if (p.esp !== cupo.esp || ya.has(p.pac)) continue;
    const otra = citas.find(c => c.pac === p.pac && ocupa(c) && seCruzan(c, cupo));
    if (p.centro !== cupo.centro) fuera.push({ ...p, motivo: 'Espera en otro centro' });
    else if (antes.has(p.pac)) fuera.push({ ...p, motivo: YA_SE_OFRECIO });
    else if (otra) fuera.push({ ...p, motivo: `Tiene otra cita a las ${otra.hora}` });
    else aptos.push(p);
  }
  return { aptos: aptos.sort(ordenEspera), fuera: fuera.sort(ordenEspera) };
}

/** Horario de atención supuesto: el enunciado no lo indica. El servidor lo exige al agendar y mover a mano; la pantalla solo propone esas horas. */
export const JORNADA = { desde: 510, hasta: 1020, pausa: [780, 840] as const, paso: 30 };
/** Días sin atención supuestos: fines de semana y feriados de fecha fija. Los feriados que cambian cada año no están. */
export const cerrado = (f: string) =>
  [0, 6].includes(new Date(dia(f) * 864e5).getUTCDay()) ||
  ['01-01', '05-01', '05-21', '07-16', '08-15', '09-18', '09-19', '11-01', '12-08', '12-25'].includes(f.slice(5));
/** Se agenda y se mueve a mano hasta un año adelante. */
export const muyLejos = (f: string, ahora: number) => dia(f) > Math.floor(ahora / 1440) + 366;
/** Por qué una hora elegida a mano queda fuera del horario de atención. Vacío si cabe. */
export function fueraDeHorario(c: Tramo) {
  const m = enMin(c.hora);
  if (cerrado(c.fecha)) return 'Ese día el centro no atiende';
  if (m < JORNADA.desde || m + c.dur > JORNADA.hasta) return 'Fuera del horario de atención, de 08:30 a 17:00';
  if (m < JORNADA.pausa[1] && m + c.dur > JORNADA.pausa[0]) return 'Ese horario cae en la pausa de 13:00 a 14:00';
  return '';
}
/** Un cupo liberado que sigue vigente pertenece a la lista de espera: nadie ocupa a mano ese box ni la hora de ese profesional. */
export const cupoEnOferta = (
  b: Tramo & { centro: string; box: number; prof: string },
  cupos: (Tramo & { centro: string; box: number; prof: string; tomado: string | null })[],
  ahora: number,
) =>
  cupos.some(
    k =>
      !k.tomado &&
      momento(k) > ahora &&
      (k.prof === b.prof || (k.centro === b.centro && k.box === b.box)) &&
      seCruzan(k, b),
  );
/** Los cupos que todavía tienen a quién ofrecerse. Solo cuando la lista se agotó, la hora queda para agendar a mano. */
export const cuposConLista = <K extends Bloque & { tomado: string | null }>(
  cupos: K[],
  espera: Persona[],
  citas: Cita[],
  ofertas: OfertaHecha[],
) => cupos.filter(k => !k.tomado && filaPara(k, espera, citas, ofertas, cupos).aptos.length > 0);
/** Horarios de un día donde cabe la cita: box libre, sin cupos por ofrecer y sin cruces para la persona. */
export function horariosLibres(
  c: { id: number; pac: string; fecha: string; dur: number; esp: string; centro: string },
  profesionales: { id: string; esp: string; box: number; centro: string }[],
  citas: Cita[],
  cupos: Parameters<typeof cupoEnOferta>[1],
  ahora: number,
) {
  const boxes = profesionales.filter(p => p.esp === c.esp && p.centro === c.centro);
  const delDia = citas.filter(o => o.fecha === c.fecha);
  const r: { hora: string; prof: string; box: number }[] = [];
  if (cerrado(c.fecha) || muyLejos(c.fecha, ahora)) return r;
  for (let m = JORNADA.desde; m + c.dur <= JORNADA.hasta; m += JORNADA.paso) {
    if (dia(c.fecha) * 1440 + m <= ahora || (m < JORNADA.pausa[1] && m + c.dur > JORNADA.pausa[0])) continue;
    const hora = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    if (delDia.some(o => o.id !== c.id && o.pac === c.pac && ocupa(o) && seCruzan(o, { ...c, hora }))) continue;
    const libres: typeof r = [];
    for (const p of boxes) {
      const b = { ...c, hora, box: p.box, prof: p.id };
      if (!boxOcupado(b, delDia) && !profOcupado(b, delDia) && !cupoEnOferta(b, cupos, ahora))
        libres.push({ hora, prof: p.id, box: p.box });
    }
    // Un box compartido es un solo horario: queda a nombre de quien suele atender ahí más cerca de esa hora.
    const lejos = (h: { prof: string; box: number }) =>
      Math.min(
        ...citas
          .filter(o => o.prof === h.prof && o.box === h.box && o.centro === c.centro)
          .map(o => Math.abs(enMin(o.hora) - m)),
      );
    for (const box of new Set(libres.map(h => h.box)))
      r.push(libres.filter(h => h.box === box).reduce((a, b) => (lejos(b) < lejos(a) ? b : a)));
  }
  return r;
}

/** Deja un celular chileno como +569XXXXXXXX. Vacío significa sin teléfono; null, que no es válido. */
export function celular(t: string) {
  const n = t.replace(/[\s().-]/g, '');
  if (!n) return '';
  const m = /^(?:\+?56)?(9\d{8})$/.exec(n);
  return m ? '+56' + m[1] : null;
}
export const HORAS_AVISO = [2, 4, 24] as const;
/** Antes de las 6:30 no se escribe a nadie. */
export const PRIMER_AVISO = 6 * 60 + 30;
/** Cada recordatorio sale a su propia hora: la de la cita menos lo elegido. Si cayera de madrugada, sale el día anterior a la misma hora de la cita. */
export function cuandoAvisar(c: { fecha: string; hora: string }, horas: number) {
  const m = momento(c) - horas * 60;
  return ((m % 1440) + 1440) % 1440 < PRIMER_AVISO ? momento(c) - 1440 : m;
}
/** Con menos de 60 minutos ya no sirve: por R2, si cancela, el cupo no se recupera. */
export const tocaAvisar = (c: { estado: Estado; fecha: string; hora: string }, horas: number, ahora: number) =>
  (c.estado === 'agendada' || c.estado === 'confirmada') &&
  ahora >= cuandoAvisar(c, horas) &&
  momento(c) - ahora >= ANTICIPACION;

const FECHA_LARGA = new Intl.DateTimeFormat('es-CL', {
  timeZone: 'UTC',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
/** «miércoles 16 de diciembre». */
const diaLargo = (fecha: string) => FECHA_LARGA.format(new Date(fecha + 'T00:00:00Z')).replace(',', '');
/** El mensaje que recibe cada persona, con los datos de su cita. No nombra la especialidad: revelaría un dato de salud a quien mire el teléfono. */
export const textoAviso = (c: { fecha: string; hora: string; box: number }, centro: string) =>
  `Hola. Te recordamos tu cita del ${diaLargo(c.fecha)} a las ${c.hora} en ${centro}, box ${c.box}. ` +
  'Responde 1 para confirmar o 2 para cancelar.';
