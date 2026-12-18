import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { abrir } from '../src/db';
import { NoExiste, ReglaRota, Servicio } from '../src/servicio';
import { escenario, HOY } from './ayuda';

// Jornadas al azar contra un verificador que NO usa src/reglas.ts: las reglas están escritas de nuevo, desde el enunciado y en SQL.
function azar(semilla: number) {
  let s = semilla;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
const R1 = new Set([
  'agendada confirmada',
  'confirmada llego',
  'llego atendida',
  'agendada cancelada',
  'agendada no_asistio',
  'confirmada cancelada',
  'confirmada no_asistio',
]);
const INICIO = Date.UTC(2026, 11, 16) / 6e4;
const VIVA = "estado NOT IN ('cancelada','no_asistio') AND anulada = 0";

function jornada(semilla: number) {
  const r = azar(semilla);
  const uno = <T>(l: readonly T[]) => l[Math.floor(r() * l.length)]!;
  const e = escenario('08:00');
  const s = e.servicio;
  const todas = (q: string, ...p: unknown[]) => e.db.prepare(q).all(...p) as any[];
  const pacs = Array.from({ length: 14 }, (_, i) => `PAC-${100 + i}`);
  const profs = ['P1', 'P2', 'P3', 'P9'] as const;
  const DE = {
    P1: ['Cardiología', 1, 'C1'],
    P2: ['Dermatología', 2, 'C1'],
    P3: ['Cardiología', 4, 'C1'],
    P9: ['Cardiología', 1, 'C2'],
  } as const;
  const hora = () => {
    const m = 480 + Math.floor(r() * 36) * 15;
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  };
  for (const p of pacs) {
    if (r() < 0.8)
      e.espera(
        p,
        uno(['Alta', 'Media', 'Baja']),
        `2026-1${Math.floor(r() * 2)}-0${1 + Math.floor(r() * 4)}`,
        uno(['C1', 'C1', 'C2']),
        uno(['Cardiología', 'Cardiología', 'Dermatología']),
      );
    for (let i = Math.floor(r() * 4); i > 0; i--)
      e.falta(p, uno(['2026-09-16', '2026-09-17', '2026-10-05', '2026-12-16', '2026-12-17', '2026-06-01']));
  }
  for (let i = 0; i < 30; i++) {
    const p = uno(profs);
    const [esp, box, centro] = DE[p];
    try {
      e.cita(uno(pacs), hora(), uno(['agendada', 'confirmada']), { prof: p, esp, box, centro, dur: uno([15, 30, 60]) });
    } catch {
      /* box ocupado */
    }
  }
  let ofertas: string[] = [];
  let n = { liberados: 0, aceptadas: 0, ofertas: 0, anuladas: 0, agotados: 0, ingresos: 0 };

  for (let paso = 0; paso < 90; paso++) {
    const citas = todas('SELECT * FROM citas WHERE anulada = 0');
    const cupos = todas(
      'SELECT k.*, c.fecha, c.hora, c.inicio, c.dur, c.esp, c.centro, c.box FROM cupos k JOIN citas c ON c.id = k.cita',
    );
    const que = r();
    const ahora = s.ahora();
    const c = uno(citas);
    try {
      if (que < 0.35) {
        const nuevo = uno([
          'agendada',
          'confirmada',
          'llego',
          'atendida',
          'cancelada',
          'cancelada',
          'no_asistio',
        ] as const);
        let ok = true;
        let cupo: unknown = null;
        try {
          cupo = s.cambiarEstado(c.id, nuevo, 'S1').cupo;
        } catch (x) {
          if (!(x instanceof ReglaRota)) throw x;
          ok = false;
        }
        expect(ok).toBe(
          R1.has(`${c.estado} ${nuevo}`) &&
            !(nuevo === 'no_asistio' && c.inicio > ahora) &&
            !(nuevo === 'atendida' && c.inicio - 30 > ahora) &&
            !((nuevo === 'llego' || nuevo === 'atendida') && Math.floor(c.inicio / 1440) > Math.floor(ahora / 1440)),
        ); // R1, y llegó el día de la cita
        if (ok) expect(cupo !== null).toBe(nuevo === 'cancelada' && c.inicio - ahora >= 60); // R2
        if (cupo !== null) n.liberados++;
      } else if (que < 0.7 && cupos.length) {
        const k = uno(cupos);
        // R3 y R4, calculados aparte en SQL.
        const orden = todas(
          `SELECT pac FROM espera e WHERE activa = 1 AND esp = ? AND centro = ?
          AND NOT EXISTS (SELECT 1 FROM citas c WHERE c.pac = e.pac AND ${VIVA} AND c.inicio < ? AND c.inicio + c.dur > ?)
          AND NOT EXISTS (SELECT 1 FROM ofertas o JOIN cupos k2 ON k2.id = o.cupo JOIN citas c2 ON c2.id = k2.cita
            WHERE o.pac = e.pac AND o.id NOT IN (SELECT oferta FROM anulaciones) AND c2.centro = ? AND c2.box = ? AND c2.inicio = ?)
          ORDER BY CASE prio WHEN 'Alta' THEN 1 WHEN 'Media' THEN 2 ELSE 3 END, desde, pac`,
          k.esp,
          k.centro,
          k.inicio + k.dur,
          k.inicio,
          k.centro,
          k.box,
          k.inicio,
        ).map(x => x.pac);
        expect(s.candidatos(k.id).aptos.map(p => p.pac)).toEqual(orden);
        const pac = r() < 0.8 ? (orden[0] ?? 'PAC-100') : uno(pacs);
        const resp = uno(['Aceptó', 'Rechazó', 'No contestó'] as const);
        let ok = true;
        let sig: unknown;
        try {
          sig = s.ofrecer(k.id, pac, resp, 'S1').siguiente;
        } catch (x) {
          if (!(x instanceof ReglaRota)) throw x;
          ok = false;
        }
        expect(ok).toBe(!k.tomado_por && k.inicio > ahora && orden.length > 0 && orden[0] === pac);
        if (ok) {
          n.ofertas++;
          if (resp === 'Aceptó') n.aceptadas++;
          else expect(sig).toBe(orden[1] ?? null);
        } // R5
      } else if (que < 0.78) {
        const o = uno(todas('SELECT id FROM ofertas'));
        if (o) {
          s.anular(o.id, 'S2');
          n.anuladas++;
        }
      } else if (que < 0.86) s.mover(c.id, hora(), uno(profs), 'S1', uno([HOY, '2026-12-17']));
      else if (que < 0.92) {
        // A mano, un cupo solo se ocupa si la lista ya se agotó; y entonces deja de estar por ofrecer.
        const antes = new Map(cupos.map(k => [k.id, s.candidatos(k.id).aptos.length]));
        const pac = uno(pacs);
        const libre = r() < 0.6 ? cupos.find(k => !k.tomado_por && k.inicio > ahora && !antes.get(k.id)) : undefined;
        const { id, esp, centro } = s.agendar(
          {
            pac,
            fecha: libre?.fecha ?? HOY,
            hora: libre?.hora ?? hora(),
            dur: libre?.dur ?? uno([15, 30, 60]),
            prof: libre
              ? profs.find(p => DE[p][0] === libre.esp && DE[p][1] === libre.box && DE[p][2] === libre.centro)!
              : uno(profs),
          },
          'S1',
        );
        expect(s.espera().some(p => p.pac === pac && p.esp === esp && p.centro === centro)).toBe(false);
        for (const k of todas('SELECT id FROM cupos WHERE tomado_por = ?', id)) {
          expect(antes.get(k.id)).toBe(0);
          n.agotados++;
        }
      } else if (que < 0.94) {
        const d = {
          pac: uno(pacs),
          esp: uno(['Cardiología', 'Dermatología']),
          prio: uno(['Alta', 'Media', 'Baja'] as const),
          centro: uno(['C1', 'C2']),
        };
        const antes = s.espera();
        const p = s.esperar(d, 'S1');
        n.ingresos++;
        expect(p.desde).toBe(new Date(Math.floor(ahora / 1440) * 864e5).toISOString().slice(0, 10));
        expect(s.espera().filter(x => x.id !== p.id)).toEqual(antes);
      } else if (que < 0.95) {
        const p = uno(pacs);
        const f = s.inasistencias()[p];
        if (f) s.anularInasistencia(p, uno(f), 'Error al ingresar', 'S1');
      } else s.reloj(false, ahora + Math.floor(r() * 40));
    } catch (x) {
      if (!(x instanceof ReglaRota || x instanceof NoExiste)) throw x;
    }

    // Lo que siempre debe cumplirse, pase lo que pase.
    expect(
      todas(`SELECT a.id FROM citas a JOIN citas b ON a.id < b.id AND a.centro = b.centro AND a.box = b.box AND a.inicio < b.inicio + b.dur
      AND b.inicio < a.inicio + a.dur WHERE a.${VIVA.replace('AND ', 'AND a.')} AND b.${VIVA.replace('AND ', 'AND b.')}`),
    ).toEqual([]); // R6
    expect(
      todas(
        `SELECT k.id FROM cupos k JOIN citas c ON c.id = k.cita JOIN citas x ON x.centro = c.centro AND x.box = c.box AND x.inicio < c.inicio + c.dur
      AND c.inicio < x.inicio + x.dur WHERE k.tomado_por IS NULL AND c.inicio > ? AND x.${VIVA.replace('AND ', 'AND x.')}`,
        s.ahora(),
      ),
    ).toEqual([]); // ningún cupo abierto sobre un box ocupado
    expect(todas('SELECT pac FROM espera WHERE activa = 1 GROUP BY pac, esp, centro HAVING COUNT(*) > 1')).toEqual([]); // nadie dos veces en una lista
    // Cada cupo abierto muestra a quién le toca, y es siempre la misma persona que acepta el servidor.
    const abiertos = s.cupos().filter(k => !k.tomado && Date.parse(k.fecha + 'T' + k.hora + 'Z') / 6e4 > s.ahora());
    expect(s.enCurso().map(o => [o.cupo, o.pac])).toEqual(
      abiertos.map(k => [k.id, s.candidatos(k.id).aptos[0]?.pac]).filter(x => x[1]),
    );
    // CA2: esa oferta en curso está escrita. La última anotada de cada cupo abierto es la persona a quien se le ofrece ahora.
    expect(
      todas(
        'SELECT cupo, pac FROM aperturas WHERE id IN (SELECT MAX(id) FROM aperturas GROUP BY cupo) ORDER BY cupo',
      ).filter(a => abiertos.some(k => k.id === a.cupo) && s.enCurso().some(o => o.cupo === a.cupo)),
    ).toEqual(
      s
        .enCurso()
        .map(o => ({ cupo: o.cupo, pac: o.pac }))
        .sort((a, b) => a.cupo - b.cupo),
    );
    // R5: nadie recibe dos veces la misma hora del mismo box, aunque el cupo se haya liberado más de una vez.
    expect(
      todas(`SELECT o.pac FROM ofertas o JOIN cupos k ON k.id = o.cupo JOIN citas c ON c.id = k.cita
        WHERE o.id NOT IN (SELECT oferta FROM anulaciones) GROUP BY o.pac, c.centro, c.box, c.inicio HAVING COUNT(*) > 1`),
    ).toEqual([]);
    const ahoraOfertas = todas('SELECT * FROM ofertas ORDER BY id').map(o => JSON.stringify(o));
    expect(ahoraOfertas.slice(0, ofertas.length)).toEqual(ofertas);
    ofertas = ahoraOfertas; // R5
  }
  // R7, contado fila por fila. Se descuenta lo corregido; las de hoy pueden estar en las dos fuentes.
  const hoy = Math.floor(s.ahora() / 1440);
  const dias = (f: string) => Date.parse(f) / 864e5;
  for (const c of s.agenda({})) {
    const cuenta = new Map<string, [number, number, number]>();
    const mas = (f: string, i: number) => {
      const x = cuenta.get(f) ?? [0, 0, 0];
      x[i]!++;
      cuenta.set(f, x as never);
    };
    for (const x of todas("SELECT fecha FROM historial WHERE pac = ? AND estado = 'no_asistio'", c.pac))
      mas(x.fecha, 0);
    for (const x of todas("SELECT fecha FROM citas WHERE pac = ? AND estado = 'no_asistio' AND anulada = 0", c.pac))
      mas(x.fecha, 1);
    for (const x of todas("SELECT ref FROM correcciones WHERE pac = ? AND tipo = 'inasistencia'", c.pac)) mas(x.ref, 2);
    const total = [...cuenta]
      .filter(([f]) => hoy - dias(f) >= 0 && hoy - dias(f) <= 90)
      .reduce((t, [, [h, a, x]]) => t + Math.max(0, Math.max(h, a) - x), 0);
    expect([c.pac, c.riesgo]).toEqual([c.pac, total >= 2]);
  }
  e.db.close();
  return n;
}

describe('Jornadas al azar', () => {
  const JORNADAS = Number(process.env.JORNADAS ?? 150);
  it(`${JORNADAS} jornadas cumplen R1 a R7 en cada paso`, () => {
    const t = { liberados: 0, aceptadas: 0, ofertas: 0, anuladas: 0, agotados: 0, ingresos: 0 };
    for (let i = 1; i <= JORNADAS; i++) {
      let n;
      try {
        n = jornada(i);
      } catch (x) {
        (x as Error).message = `Jornada ${i}: ${(x as Error).message}`;
        throw x;
      }
      for (const k of Object.keys(t) as (keyof typeof t)[]) t[k] += n[k];
    }
    // Si el azar no llegara a estos casos, la prueba no probaría nada.
    for (const k of Object.keys(t) as (keyof typeof t)[]) expect(t[k], k).toBeGreaterThan(JORNADAS / 10);
    console.log(JSON.stringify(t));
  }, 600_000);
  it('la fecha de inicio del verificador coincide con la del reloj', () =>
    expect(escenario('08:00').servicio.ahora()).toBe(INICIO + 480));
});

describe('Varios procesos sobre la misma base', () => {
  it('cuatro procesos responden a la vez por los mismos cupos: cada cupo se toma una vez y nadie queda con dos citas a la misma hora', async () => {
    const ruta = join(mkdtempSync(join(tmpdir(), 'cupos-')), 'x.db');
    const db = abrir(ruta);
    const s = new Servicio(db);
    const CUPOS = 12;
    db.exec(
      `INSERT INTO centros VALUES ('C1','Norte'); INSERT INTO ajustes VALUES ('base','${INICIO + 480}'),('corre','0'),('real','0')`,
    );
    for (let i = 0; i < 25; i++)
      db.prepare("INSERT INTO espera (pac,esp,prio,desde,centro) VALUES (?,'Cardiología','Alta',?,'C1')").run(
        `PAC-${100 + i}`,
        `2026-11-${10 + (i % 20)}`,
      );
    for (let b = 1; b <= CUPOS; b++)
      s.cambiarEstado(
        Number(
          db
            .prepare(
              `INSERT INTO citas (codigo,fecha,hora,inicio,dur,prof,esp,box,centro,pac,estado)
      VALUES (?,?,'12:00',?,30,?,'Cardiología',?,'C1',?,'agendada')`,
            )
            .run(`T${b}`, HOY, INICIO + 720, `P${b}`, b, `PAC-9${b}`).lastInsertRowid,
        ),
        'cancelada',
        'S1',
      );
    const codigo = `import { abrir } from './src/db'; import { Servicio, ReglaRota } from './src/servicio';
      const db = abrir(process.argv[1]!); db.pragma('busy_timeout = 20000'); const s = new Servicio(db); let choques = 0;
      for (let v = 0; v < 400; v++) { const k = s.cupos().find(k => !k.tomado); if (!k) break; const p = s.candidatos(k.id).aptos[0]; if (!p) break;
        try { s.ofrecer(k.id, p.pac, v % 3 ? 'Aceptó' : 'Rechazó', 'S' + process.pid); } catch (x) { if (!(x instanceof ReglaRota)) throw x; choques++; } }
      console.log(choques);`;
    const r = await Promise.all(
      [1, 2, 3, 4].map(
        () =>
          new Promise<[number | null, string]>(ok => {
            const p = spawn('npx', ['tsx', '-e', codigo, ruta]);
            let t = '';
            p.stdout.on('data', d => (t += d));
            p.stderr.on('data', d => (t += d));
            p.on('close', c => ok([c, t]));
          }),
      ),
    );
    for (const [c, t] of r) expect(c, t).toBe(0);
    const q = (t: string) => (db.prepare(t).get() as { n: number }).n;
    expect(q('SELECT COUNT(*) n FROM cupos WHERE tomado_por IS NOT NULL')).toBe(CUPOS);
    expect(q("SELECT COUNT(*) n FROM ofertas WHERE resp = 'Aceptó'")).toBe(CUPOS);
    expect(q("SELECT COUNT(DISTINCT pac) n FROM citas WHERE estado = 'agendada'")).toBe(CUPOS);
    expect(q('SELECT COUNT(*) n FROM (SELECT 1 FROM ofertas GROUP BY cupo, pac HAVING COUNT(*) > 1)')).toBe(0);
    console.log('Choques evitados:', r.map(x => x[1].trim()).join(', '));
  }, 60_000);
});
