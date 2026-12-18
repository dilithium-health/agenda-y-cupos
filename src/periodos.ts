// Comparación por períodos. Las citas registradas y el historial se llevan a la misma fila y se suman igual.
import { cerrado, dia, momento, ocupa } from './reglas';
import type { Datos } from './indicadores';

export const PERIODOS = ['hoy', 'tres', 'semana', 'mes', 'ano'] as const;
export type Periodo = (typeof PERIODOS)[number];
/** Lo ocurrido en un centro, una especialidad y una hora. El tiempo va en minutos. */
export const MEDIDAS = [
  'agendado',
  'llegaron',
  'faltaron',
  'minFalto',
  'tarde',
  'minTarde',
  'liberados',
  'recuperados',
  'minRecuperado',
  'perdidos',
  'minPerdido',
] as const;
export type Suma = Record<(typeof MEDIDAS)[number], number>;
export type Fila = Suma & { fecha: string; hora: string; centro: string; esp: string };
export interface Espera {
  fecha: string;
  centro: string;
  esp: string;
  personas: number;
  dias: number;
}

export const vacia = (): Suma => Object.fromEntries(MEDIDAS.map(m => [m, 0])) as Suma;
const sumar = (l: Fila[]) => {
  const s = vacia();
  for (const f of l) for (const m of MEDIDAS) s[m] += f[m];
  return s;
};
export const perdido = (s: Suma) => s.minFalto + s.minTarde + s.minPerdido;
export const citasPerdidas = (s: Suma) => s.faltaron + s.tarde + s.perdidos;
export const MESES3 = 91;
const fechaDe = (n: number) => new Date(n * 864e5).toISOString().slice(0, 10);
const semanaDe = (f: string) => (new Date(dia(f) * 864e5).getUTCDay() + 6) % 7;

/** Las citas registradas como filas, con los mismos criterios que los indicadores del día. Un cupo liberado para otro día cuenta hoy: ya ocurrió. */
export function filasDe(d: Datos): Fila[] {
  const conCupo = new Set(d.cupos.map(k => k.cita));
  const r: Fila[] = [];
  const fila = (c: { fecha: string; hora: string; centro: string; esp: string }) => {
    const f: Fila = {
      ...vacia(),
      fecha: c.fecha > d.hoy ? d.hoy : c.fecha,
      hora: c.hora,
      centro: c.centro,
      esp: c.esp,
    };
    r.push(f);
    return f;
  };
  for (const c of d.citas) {
    if (c.estado === 'no_asistio') {
      if (!d.sinEfecto.has(c.id)) Object.assign(fila(c), { agendado: c.dur, faltaron: 1, minFalto: c.dur });
    } else if (c.estado === 'cancelada') {
      if (!conCupo.has(c.id)) Object.assign(fila(c), { agendado: c.dur, tarde: 1, minTarde: c.dur });
    } else if (ocupa(c) && (momento(c) <= d.ahora || c.estado === 'llego' || c.estado === 'atendida'))
      Object.assign(fila(c), {
        agendado: momento(c) <= d.ahora ? c.dur : 0,
        llegaron: c.estado === 'llego' || c.estado === 'atendida' ? 1 : 0,
      });
  }
  for (const k of d.cupos) {
    const f = fila(k);
    f.liberados = 1;
    if (k.tomado) {
      f.recuperados = 1;
      f.minRecuperado = k.dur;
    } else if (momento(k) <= d.ahora) {
      f.perdidos = 1;
      f.minPerdido = k.dur;
      f.agendado = k.dur;
    }
  }
  return r;
}

/** Un momento se nombra solo si supera con claridad lo esperable por azar: 3 desviaciones sobre el promedio. Primero se busca una casilla; si no, una hora de todos los días; si no, un día. */
export function critico(calor: Record<string, { citas: number }>) {
  const l = Object.entries(calor).map(([k, c]) => ({ d: +k.split('-')[0]!, h: +k.split('-')[1]!, n: c.citas }));
  const total = l.reduce((a, x) => a + x.n, 0);
  if (total < 100) return { tipo: 'faltan' as const };
  const destaca = (n: number, m: number) => n > m + 3 * Math.sqrt(m);
  const mejor = l.reduce((a, x) => (x.n > a.n ? x : a));
  if (destaca(mejor.n, total / l.length)) return { tipo: 'hora' as const, d: mejor.d, h: mejor.h };
  const horas = [...new Set(l.map(x => x.h))].map(h => ({
    h,
    n: l.filter(x => x.h === h).reduce((a, x) => a + x.n, 0),
  }));
  const hora1 = horas.reduce((a, x) => (x.n > a.n ? x : a));
  if (destaca(hora1.n, total / horas.length)) return { tipo: 'franja' as const, h: hora1.h };
  const dias = [0, 1, 2, 3, 4].map(d => ({ d, n: l.filter(x => x.d === d).reduce((a, x) => a + x.n, 0) }));
  const dia1 = dias.reduce((a, x) => (x.n > a.n ? x : a));
  return destaca(dia1.n, total / 5) ? { tipo: 'dia' as const, d: dia1.d } : { tipo: 'nada' as const };
}

interface Punto {
  t: string;
  a: [string, string];
  p: [string, string];
  hora?: number;
}
const habiles = (desde: string, hasta: string) => {
  const r: string[] = [];
  for (let n = dia(desde); n <= dia(hasta); n++) if (!cerrado(fechaDe(n))) r.push(fechaDe(n));
  return r;
};
/** Fechas del período, del anterior y los puntos del gráfico. El anterior se corta en el mismo punto, para comparar lo mismo con lo mismo. */
export function fechas(periodo: Periodo, hoy: string) {
  const atras = (n: number) => habiles(fechaDe(dia(hoy) - n * 3 - 14), fechaDe(dia(hoy) - 1)).slice(-n);
  const un = (f: string): [string, string] => [f, f];
  if (periodo === 'hoy') {
    const [p = ''] = atras(1);
    return {
      a: un(hoy),
      p: un(p),
      puntos: Array.from({ length: 9 }, (_, i): Punto => ({ t: String(i + 8), a: un(hoy), p: un(p), hora: i + 8 })),
    };
  }
  if (periodo === 'tres') {
    const l = [...atras(5), hoy];
    const a = l.slice(3);
    const p = l.slice(0, 3);
    return {
      a: [a[0]!, hoy] as [string, string],
      p: [p[0]!, p[2]!] as [string, string],
      puntos: a.map((f, i): Punto => ({ t: f, a: un(f), p: un(p[i]!) })),
    };
  }
  if (periodo === 'semana') {
    const l = dia(hoy) - semanaDe(hoy);
    return {
      a: [fechaDe(l), hoy] as [string, string],
      p: [fechaDe(l - 7), fechaDe(dia(hoy) - 7)] as [string, string],
      puntos: Array.from({ length: 5 }, (_, i): Punto => ({
        t: fechaDe(l + i),
        a: un(fechaDe(l + i)),
        p: un(fechaDe(l + i - 7)),
      })),
    };
  }
  if (periodo === 'mes') {
    const ini = hoy.slice(0, 8) + '01';
    const finAntes = fechaDe(dia(ini) - 1);
    const a = habiles(ini, hoy);
    const p = habiles(finAntes.slice(0, 8) + '01', finAntes);
    return {
      a: [ini, hoy] as [string, string],
      p: [p[0]!, p[Math.min(a.length, p.length) - 1]!] as [string, string],
      puntos: a.map((f, i): Punto => ({ t: f, a: un(f), p: un(p[i] ?? '') })),
    };
  }
  const y = Number(hoy.slice(0, 4));
  const antes = `${y - 1}${hoy.slice(4)}`;
  return {
    a: [`${y}-01-01`, hoy] as [string, string],
    p: [`${y - 1}-01-01`, antes] as [string, string],
    puntos: Array.from({ length: 12 }, (_, i): Punto => {
      const m = `-${String(i + 1).padStart(2, '0')}`;
      return { t: y + m, a: [y + m + '-01', y + m + '-31'], p: [y - 1 + m + '-01', y - 1 + m + '-31'] };
    }),
  };
}

export function comparar(
  periodo: Periodo,
  hoy: string,
  hora: string,
  filas: Fila[],
  espera: Espera[],
  ahoraEspera: Espera[],
) {
  const f = fechas(periodo, hoy);
  const en = ([d, h]: [string, string], x: { fecha: string }) => x.fecha >= d && x.fecha <= h;
  // El último día del período anterior se corta a esta misma hora.
  const antes = filas.filter(x => en(f.p, x) && (x.fecha < f.p[1] || x.hora <= hora));
  const actual = filas.filter(x => en(f.a, x));
  const prom = (l: Espera[]) => {
    const n = l.reduce((a, x) => a + x.personas, 0);
    return n ? Math.round(l.reduce((a, x) => a + x.dias * x.personas, 0) / n) : null;
  };
  const foto = (hasta: string, desde = '') => {
    const l = espera.filter(x => x.fecha <= hasta && x.fecha >= desde);
    const u = l.reduce((m, x) => (x.fecha > m ? x.fecha : m), '');
    return prom(l.filter(x => x.fecha === u));
  };
  const porFecha = (l: Fila[]) => {
    const m = new Map<string, Fila[]>();
    for (const x of l) {
      const k = m.get(x.fecha);
      if (k) k.push(x);
      else m.set(x.fecha, [x]);
    }
    return m;
  };
  const A = porFecha(actual);
  const P = porFecha(filas.filter(x => x.fecha >= f.p[0] && x.fecha < f.a[0]));
  const junta = (m: Map<string, Fila[]>, r: [string, string], h?: number) => {
    const s = vacia();
    for (const [k, l] of m)
      if (k >= r[0] && k <= r[1])
        for (const x of l) if (h === undefined || +x.hora.slice(0, 2) === h) for (const q of MEDIDAS) s[q] += x[q];
    return s;
  };
  // En el gráfico, el período anterior va completo y el punto en curso se marca: un día a medias no es una mejora.
  const serie = f.puntos.map(q => {
    const futuro = q.a[0] > hoy || (q.hora !== undefined && q.hora > +hora.slice(0, 2));
    const sinAntes = !q.p[0] || antes.length === 0;
    return {
      t: q.t,
      curso: !futuro && q.a[1] >= hoy && (q.hora === undefined || q.hora === +hora.slice(0, 2)),
      a: futuro ? null : junta(A, q.a, q.hora),
      p: sinAntes ? null : junta(P, q.p, q.hora),
      ea: futuro || q.hora !== undefined ? null : q.a[1] >= hoy ? prom(ahoraEspera) : foto(q.a[1], q.a[0]),
      ep: sinAntes || q.hora !== undefined ? null : foto(q.p[1], q.p[0]),
    };
  });
  // El mapa usa siempre los últimos 3 meses: en una semana cada casilla tendría uno o dos casos.
  const calor: Record<string, { citas: number; perdido: number }> = {};
  const desde = fechaDe(dia(hoy) - MESES3);
  for (const x of filas)
    if (x.fecha >= desde && x.fecha <= hoy) {
      const c = (calor[`${semanaDe(x.fecha)}-${+x.hora.slice(0, 2)}`] ??= { citas: 0, perdido: 0 });
      c.citas += citasPerdidas(x);
      c.perdido += perdido(x);
    }
  const grupo = (k: 'esp' | 'centro') =>
    [...new Set([...actual, ...ahoraEspera].map(x => x[k]))]
      .sort((a, b) => a.localeCompare(b, 'es'))
      .map(v => ({
        k: v,
        ...sumar(actual.filter(x => x[k] === v)),
        espera: prom(ahoraEspera.filter(x => x[k] === v)) ?? 0,
        personas: ahoraEspera.filter(x => x[k] === v).reduce((a, x) => a + x.personas, 0),
      }));
  return {
    periodo,
    desde: f.a[0],
    hasta: hoy,
    antes: f.p,
    hayAntes: antes.length > 0,
    total: sumar(actual),
    previo: sumar(antes),
    espera: prom(ahoraEspera) ?? 0,
    esperaAntes: foto(f.p[1]),
    serie,
    calor,
    critico: critico(calor),
    porEsp: grupo('esp'),
    porCentro: grupo('centro'),
  };
}
