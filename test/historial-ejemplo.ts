// Historial inventado, SOLO para probar la comparación por períodos. La aplicación no lo usa.
import type { DB } from '../src/db';
import { cerrado, dia, enMin } from '../src/reglas';
import { MEDIDAS, vacia, type Suma } from '../src/periodos';

/** Azar repetible: siempre sale el mismo historial. */
function azar(semilla: number) {
  let s = semilla;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const PESO_DIA = [1.4, 0.9, 0.85, 0.95, 1.3];

export function crearHistorial(db: DB, desde = '2025-01-02') {
  if (db.prepare('SELECT 1 FROM historico LIMIT 1').get()) return;
  const primera = (db.prepare('SELECT MIN(fecha) AS f FROM citas').get() as { f: string | null }).f;
  if (!primera) return;
  const boxes = db
    .prepare('SELECT esp, centro, COUNT(*) AS n FROM profesionales GROUP BY esp, centro ORDER BY centro, esp')
    .all() as { esp: string; centro: string; n: number }[];
  const lista = db
    .prepare(
      'SELECT esp, centro, COUNT(*) AS n, AVG(julianday(?) - julianday(desde)) AS d FROM espera WHERE activa = 1 GROUP BY esp, centro',
    )
    .all(primera) as { esp: string; centro: string; n: number; d: number }[];
  // Solo a las horas en que cada especialidad atiende según la agenda cargada.
  const horas = new Map<string, number[]>();
  for (const h of db.prepare('SELECT DISTINCT esp, centro, hora FROM citas ORDER BY hora').all() as {
    esp: string;
    centro: string;
    hora: string;
  }[])
    horas.set(h.centro + h.esp, [...(horas.get(h.centro + h.esp) ?? []), enMin(h.hora)]);
  const r = azar(231);
  const guardar = db.prepare(
    `INSERT INTO historico (fecha, hora, centro, esp, ${MEDIDAS.join(', ')}) VALUES (?, ?, ?, ?, ${MEDIDAS.map(
      () => '?',
    ).join(', ')})`,
  );
  const esperar = db.prepare('INSERT INTO historico_espera VALUES (?, ?, ?, ?, ?)');
  db.transaction(() => {
    for (let n = dia(desde); n < dia(primera); n++) {
      const f = new Date(n * 864e5).toISOString().slice(0, 10);
      if (cerrado(f)) continue;
      const sem = (new Date(n * 864e5).getUTCDay() + 6) % 7;
      const mes = +f.slice(5, 7);
      const delDia = PESO_DIA[sem]! * (mes >= 6 && mes <= 8 ? 1.2 : 1) * (0.7 + r() * 0.6);
      for (const b of boxes)
        for (const m of horas.get(b.centro + b.esp) ?? []) {
          const s: Suma = vacia();
          const falta =
            0.11 * delDia * (m <= 540 ? 1.4 : m >= 900 ? 1.35 : 0.85) * (b.esp === 'Dermatología' ? 1.25 : 1);
          for (let i = 0; i < b.n; i++) {
            if (r() > 0.56) continue;
            const x = r();
            s.agendado += 30;
            if (x < falta) {
              s.faltaron++;
              s.minFalto += 30;
            } else if (x < falta + 0.035) {
              s.tarde++;
              s.minTarde += 30;
            } else if (x < falta + 0.12) {
              s.liberados++;
              if (r() < 0.42) {
                s.recuperados++;
                s.minRecuperado += 30;
                s.llegaron++;
              } else {
                s.perdidos++;
                s.minPerdido += 30;
              }
            } else s.llegaron++;
          }
          if (s.agendado)
            guardar.run(
              f,
              `${String((m / 60) | 0).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`,
              b.centro,
              b.esp,
              ...MEDIDAS.map(k => s[k]),
            );
        }
      // La espera se mueve despacio y termina cerca de la actual.
      const falta = dia(primera) - n;
      lista.forEach((l, i) =>
        esperar.run(
          f,
          l.centro,
          l.esp,
          Math.max(1, l.n + Math.round(1.5 * Math.sin(n / 23 + i))),
          Math.max(
            3,
            Math.round(l.d + Math.min(1, falta / 25) * (5 * Math.sin(n / 40 + i) + 3 * Math.sin(n / 11 + i * 2))),
          ),
        ),
      );
    }
  })();
}
