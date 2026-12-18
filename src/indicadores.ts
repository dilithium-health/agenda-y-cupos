// Indicadores de la jefa. Todo se calcula de lo registrado; no hay cifras guardadas aparte.
// Cada número guarda de qué citas o cupos sale, para poder abrirlo y revisarlo.
import { dia, esRiesgo, momento, ocupa, type Cita, type Persona, type Prioridad } from './reglas';
import type { Cupo, Oferta } from './servicio';

/** El enunciado parte de una espera de más de 6 semanas. */
export const ESPERA_LARGA = 42;
const PRIORIDADES: Prioridad[] = ['Alta', 'Media', 'Baja'];
const suma = (l: { dur: number }[]) => l.reduce((a, c) => a + c.dur, 0);
const ids = (l: { id: number }[]) => l.map(x => x.id);
const promedio = (l: number[]) => (l.length ? Math.round(l.reduce((a, n) => a + n, 0) / l.length) : 0);

export interface Datos {
  ahora: number;
  hoy: string;
  citas: Cita[];
  cupos: Cupo[];
  ofertas: Oferta[];
  espera: Persona[];
  faltas: Record<string, string[]>;
  sinEfecto: Set<number>;
}

function bloque(d: Datos) {
  const conCupo = new Set(d.cupos.map(k => k.cita));
  const validas = d.citas.filter(c => !(c.estado === 'no_asistio' && d.sinEfecto.has(c.id)));
  const noAsistio = validas.filter(c => c.estado === 'no_asistio');
  const sinAviso = validas.filter(c => c.estado === 'cancelada' && !conCupo.has(c.id));
  const recuperados = d.cupos.filter(k => k.tomado);
  const libres = d.cupos.filter(k => !k.tomado);
  const perdidos = libres.filter(k => momento(k) <= d.ahora);
  const abiertos = libres.filter(k => momento(k) > d.ahora);
  const perdidas = suma(noAsistio) + suma(sinAviso) + suma(perdidos);
  // Lo agendado hasta ahora: lo que se atendió o está en curso, más lo que se perdió. Un cupo recuperado cuenta una sola vez.
  const agendadas = suma(validas.filter(c => ocupa(c) && momento(c) <= d.ahora)) + perdidas;
  const llegaron = validas.filter(c => c.estado === 'llego' || c.estado === 'atendida').length;
  const dias = d.espera.map(p => dia(d.hoy) - dia(p.desde));
  return {
    horas: {
      agendadas,
      perdidas,
      noAsistio: { min: suma(noAsistio), ids: ids(noAsistio) },
      sinAviso: { min: suma(sinAviso), ids: ids(sinAviso) },
      sinTomar: { min: suma(perdidos), ids: ids(perdidos) },
    },
    cupos: {
      liberados: d.cupos.length,
      recuperados: ids(recuperados),
      abiertos: ids(abiertos),
      perdidos: ids(perdidos),
      minutosRecuperados: suma(recuperados),
    },
    asistencia: { esperadas: llegaron + noAsistio.length, faltaron: noAsistio.length },
    espera: { personas: dias.length, promedio: promedio(dias), largas: dias.filter(n => n > ESPERA_LARGA).length },
  };
}

export function indicadores(d: Datos, centro = '') {
  const de = <T extends { centro: string }>(l: T[]) => (centro ? l.filter(x => x.centro === centro) : l);
  const x: Datos = { ...d, citas: de(d.citas), cupos: de(d.cupos), espera: de(d.espera) };
  const b = bloque(x);
  const propios = new Set(ids(x.cupos));
  const of = d.ofertas.filter(o => !o.anulada && propios.has(o.cupo));
  const proximas = x.citas.filter(c => (c.estado === 'agendada' || c.estado === 'confirmada') && momento(c) > d.ahora);
  const meses: Record<string, number> = {};
  // El historial no indica centro: las inasistencias por mes son siempre de ambos.
  for (const f of Object.values(d.faltas).flat()) meses[f.slice(0, 7)] = (meses[f.slice(0, 7)] ?? 0) + 1;
  const especialidades = [...new Set([...x.citas, ...x.espera].map(c => c.esp))].sort((a, z) =>
    a.localeCompare(z, 'es'),
  );
  return {
    ...b,
    asistencia: {
      ...b.asistencia,
      sinConfirmar: ids(proximas.filter(c => c.estado === 'agendada')),
      riesgo: ids(proximas.filter(c => esRiesgo(d.faltas[c.pac] ?? [], d.hoy))),
      porMes: Object.entries(meses)
        .sort()
        .map(([mes, n]) => ({ mes, n })),
    },
    respuestas: {
      acepto: of.filter(o => o.resp === 'Aceptó').length,
      rechazo: of.filter(o => o.resp === 'Rechazó').length,
      noContesto: of.filter(o => o.resp === 'No contestó').length,
    },
    porPrioridad: PRIORIDADES.map(prio => {
      const l = x.espera.filter(p => p.prio === prio);
      return { prio, personas: l.length, promedio: promedio(l.map(p => dia(d.hoy) - dia(p.desde))) };
    }),
    porEspecialidad: especialidades.map(esp => ({
      esp,
      ...bloque({
        ...x,
        citas: x.citas.filter(c => c.esp === esp),
        cupos: x.cupos.filter(k => k.esp === esp),
        espera: x.espera.filter(p => p.esp === esp),
      }),
    })),
  };
}
