// Asistente: elige qué conviene hacer primero. Propone; la secretaria decide y el servidor vuelve a validar cada acción.
// Meta: minutos de consulta salvados por cada gestión. El valor ordena las tareas, nunca a las personas: a quién le toca un cupo lo fija R3.
import {
  ANTICIPACION,
  boxOcupado,
  esRiesgo,
  filaPara,
  horariosLibres,
  momento,
  type Bloque,
  type Cita,
  type OfertaHecha,
  type Persona,
} from './reglas';

/** Supuestos de partida, no medidos: se ajustan cuando haya datos reales. El 20 % es el «1 de cada 5» del enunciado. */
export const SUPUESTOS = {
  aceptaCupo: 0.6,
  faltaSinConfirmar: 0.2,
  faltaConRiesgo: 0.5,
  avisaSiLlaman: 0.5,
  llegaTarde: 0.5,
  cierre: 2,
};
/** Minutos de atraso: desde cuándo se busca otro horario y desde cuándo ya se considera inasistencia. */
export const ATRASO = { reubicar: 10, inasistencia: 30 };
/** Aire mínimo, en minutos, para que alguien alcance a llegar a su nuevo horario. */
export const MARGEN = 10;
export const MAX_SUGERENCIAS = 5;

type Profesional = { id: string; esp: string; box: number; centro: string };
type CupoA = Bloque & { prof: string; tomado: string | null };
export interface Contexto {
  ahora: number;
  centro: string;
  citas: Cita[];
  cupos: CupoA[];
  espera: Persona[];
  ofertas: OfertaHecha[];
  profesionales: Profesional[];
  faltas: Record<string, string[]>;
}
interface Base {
  id: string;
  valor: number;
  pac: string;
  cuando: number;
}
export type Sugerencia = Base &
  (
    | { tipo: 'ofrecer'; cupo: number }
    | { tipo: 'sin_candidatos'; cupo: number }
    | { tipo: 'mover'; cita: number; hora: string; prof: string; box: number; atraso: number }
    | { tipo: 'buscar'; cita: number; atraso: number; espacio: string | null }
    | { tipo: 'inasistencia'; cita: number; atraso: number }
    | { tipo: 'confirmar'; cita: number; limite: number; riesgo: boolean; reemplazo: string | null }
  );

const pendiente = (c: Cita) => c.estado === 'agendada' || c.estado === 'confirmada';
/** 1 cuando el plazo está encima; baja a la mitad con 45 minutos de holgura; 0 cuando ya pasó. */
export const urgencia = (faltan: number) => (faltan < 0 ? 0 : 1 / (1 + faltan / 45));

export function sugerir(x: Contexto): Sugerencia[] {
  const hoy = Math.floor(x.ahora / 1440);
  const fecha = new Date(hoy * 864e5).toISOString().slice(0, 10);
  const l: Sugerencia[] = [];
  const mias = x.citas.filter(c => c.centro === x.centro && pendiente(c));

  // 1. Cupos libres: sin gestión se pierden seguro. Siempre a quien corresponde por R3 y R4.
  // Quien acepta necesita llegar: la urgencia es máxima desde una hora antes, el mismo margen que usa R2.
  const libres = x.cupos
    .filter(k => k.centro === x.centro && !k.tomado && momento(k) > x.ahora && !boxOcupado({ ...k, id: -1 }, x.citas))
    .sort((a, b) => momento(a) - momento(b) || a.id - b.id);
  for (const k of libres) {
    const primero = filaPara(k, x.espera, x.citas, x.ofertas, x.cupos).aptos[0];
    const faltan = Math.max(0, momento(k) - ANTICIPACION - x.ahora);
    if (primero)
      l.push({
        tipo: 'ofrecer',
        id: 'k' + k.id,
        cupo: k.id,
        pac: primero.pac,
        cuando: momento(k),
        valor: k.dur * SUPUESTOS.aceptaCupo * urgencia(faltan),
      });
    else l.push({ tipo: 'sin_candidatos', id: 'k' + k.id, cupo: k.id, pac: '', cuando: momento(k), valor: 0.1 });
  }

  // 2. Atrasos de hoy. Quien tiene más opciones de llegar elige horario primero, y un horario propuesto no se repite.
  const reservadas = [...x.citas];
  for (const c of mias
    .filter(c => c.fecha === fecha && momento(c) < x.ahora)
    .sort((a, b) => momento(b) - momento(a) || a.id - b.id)) {
    const atraso = x.ahora - momento(c);
    const base = { id: 't' + c.id, cita: c.id, pac: c.pac, cuando: momento(c), atraso };
    if (atraso >= ATRASO.inasistencia) {
      l.push({ ...base, tipo: 'inasistencia', valor: SUPUESTOS.cierre });
      continue;
    }
    const op = horariosLibres(c, x.profesionales, reservadas, x.cupos, x.ahora + MARGEN);
    const mejor = op.find(h => h.hora === op[0]!.hora && h.prof === c.prof) ?? op[0];
    const valor =
      c.dur * SUPUESTOS.llegaTarde * (1 - atraso / ATRASO.inasistencia) * urgencia(ATRASO.inasistencia - atraso);
    if (mejor && atraso >= ATRASO.reubicar) {
      reservadas.push({ ...c, id: -c.id, hora: mejor.hora, prof: mejor.prof, box: mejor.box });
      l.push({ ...base, tipo: 'mover', ...mejor, valor });
    } else l.push({ ...base, tipo: 'buscar', espacio: mejor?.hora ?? null, valor });
  }

  // 3. Citas sin confirmar, mientras sirva llamar: por R2, con menos de 60 minutos la hora ya no se recupera.
  for (const c of mias) {
    const limite = momento(c) - ANTICIPACION;
    if (c.estado !== 'agendada' || limite < x.ahora) continue;
    const riesgo = esRiesgo(x.faltas[c.pac] ?? [], fecha);
    // Quién tomaría la hora si se liberara: como cupo nuevo (sin número aún), y sin quienes ya respondieron por ella (R5).
    const reemplazo =
      filaPara({ ...c, id: -1 }, x.espera, x.citas, x.ofertas, x.cupos).aptos.find(p => p.pac !== c.pac)?.pac ?? null;
    l.push({
      tipo: 'confirmar',
      id: 'r' + c.id,
      cita: c.id,
      pac: c.pac,
      cuando: momento(c),
      limite,
      riesgo,
      reemplazo,
      valor:
        c.dur *
        (riesgo ? SUPUESTOS.faltaConRiesgo : SUPUESTOS.faltaSinConfirmar) *
        SUPUESTOS.avisaSiLlaman *
        (reemplazo ? SUPUESTOS.aceptaCupo : 0.1) *
        urgencia(limite - x.ahora),
    });
  }

  // Una sola gestión por persona: si es la primera para dos cupos, el segundo espera su respuesta; a igual valor, la más próxima. El orden es siempre el mismo ante los mismos datos.
  const vistas = new Set<string>();
  return l
    .sort((a, b) => b.valor - a.valor || a.cuando - b.cuando || a.id.localeCompare(b.id))
    .filter(s => !s.pac || (!vistas.has(s.pac) && vistas.add(s.pac)))
    .slice(0, MAX_SUGERENCIAS);
}
