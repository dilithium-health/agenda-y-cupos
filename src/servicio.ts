import type { DB } from './db';
import { sugerir } from './asistente';
import { indicadores, type Datos } from './indicadores';
import { comparar, fechas, MESES3, filasDe, type Espera, type Fila, type Periodo } from './periodos';
import {
  antesDeSuDia,
  antesDeSuHora,
  boxOcupado,
  camino,
  CAMBIOS,
  celular,
  textoAviso,
  tocaAvisar,
  cupoEnOferta,
  cuposConLista,
  dia,
  ESTADOS,
  faltasRecientes,
  FALTAS_RIESGO,
  filaPara,
  fueraDeHorario,
  JORNADA,
  liberaCupo,
  MARGEN_ATENDIDA,
  mismaHora,
  YA_SE_OFRECIO,
  momento,
  muyLejos,
  ocupa,
  ordenEspera,
  profOcupado,
  puedeCambiar,
  seCruzan,
  type Cita,
  type Estado,
  type Persona,
  type Respuesta,
} from './reglas';

// Formas de las filas que se leen sueltas de la base.
type Id = { id: number };
type Clave = { k: string };
type Ajuste = { valor: string };
type Nombre = { nombre: string };
type Liberado = { id: number; liberado: number };
type Fono = { pac: string; fono: string };

/** Una regla impide la acción. La API responde 409 con este mensaje. */
export class ReglaRota extends Error {}
export class NoExiste extends Error {}

export interface Cupo {
  id: number;
  cita: number;
  fecha: string;
  hora: string;
  dur: number;
  centro: string;
  box: number;
  esp: string;
  prof: string;
  tomado: string | null;
}
export interface Correccion {
  id: number;
  tipo: 'codigo' | 'inasistencia' | 'espera' | 'telefono';
  pac: string;
  ref: string;
  campo: string;
  antes: string;
  despues: string;
  motivo: string;
  momento: number;
  quien: string;
}
export interface Oferta {
  id: number;
  cupo: number;
  pac: string;
  resp: Respuesta;
  momento: number;
  quien: string;
  anulada: { momento: number; quien: string } | null;
}

const aHora = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const aFecha = (m: number) => new Date(Math.floor(m / 1440) * 864e5).toISOString().slice(0, 10);
/** Minutos del centro por cada segundo real cuando el reloj corre. */
const VELOCIDAD = 12 / 60;
/** Fin de la jornada del día de un minuto dado: a esa hora el reloj del centro se detiene. */
export const finDelDia = (m: number) => Math.floor(m / 1440) * 1440 + JORNADA.hasta;

export class Servicio {
  constructor(
    private db: DB,
    private alCambiar: () => void = () => {},
  ) {}

  // ── Reloj: los datos tienen una fecha de referencia, así que la hora es del sistema y no del equipo ──
  private ajuste = (k: string) =>
    Number((this.db.prepare('SELECT valor FROM ajustes WHERE clave = ?').get(k) as Ajuste | undefined)?.valor ?? 0);
  corre = () => this.ajuste('corre') === 1;
  /** Avanza solo con el reloj andando y nunca pasa del fin de la jornada de ese día: ni si el servidor estuvo apagado, ni si el reloj del equipo retrocede. */
  ahora() {
    const base = this.ajuste('base');
    if (!this.corre()) return base;
    const paso = Math.floor(((Date.now() - this.ajuste('real')) / 1000) * VELOCIDAD);
    return base + Math.min(Math.max(paso, 0), Math.max(finDelDia(base) - base, 0));
  }
  reloj(corre: boolean, minuto = this.ahora()) {
    const p = this.db.prepare('UPDATE ajustes SET valor = ? WHERE clave = ?');
    this.db.transaction(() => {
      p.run(String(minuto), 'base');
      p.run(String(Date.now()), 'real');
      p.run(corre ? '1' : '0', 'corre');
    })();
    this.alCambiar();
  }

  // ── Lectura ──
  private static CITA = `
    SELECT id, codigo, fecha, hora, dur, prof, esp, box, centro, pac, estado,
      tipo_consulta AS tipoConsulta, tipo_id AS tipoId
    FROM citas`;
  private static NUEVA_CITA = `
    INSERT INTO citas (codigo, fecha, hora, inicio, dur, prof, esp, box, centro, pac, estado)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'agendada')`;
  citas(): Cita[] {
    return this.db.prepare(`${Servicio.CITA} WHERE anulada = 0 ORDER BY inicio, box`).all() as Cita[];
  }
  cita(id: number): Cita {
    const c = this.db.prepare(`${Servicio.CITA} WHERE id = ? AND anulada = 0`).get(id) as Cita | undefined;
    if (!c) throw new NoExiste('Esa cita no existe');
    return c;
  }
  espera(): (Persona & { id: number })[] {
    return this.db.prepare('SELECT id, pac, esp, prio, desde, centro FROM espera WHERE activa = 1').all() as never;
  }
  private static CUPO = `
    SELECT k.id, k.cita, c.fecha, c.hora, c.dur, c.centro, c.box, c.esp, c.prof, t.pac AS tomado
    FROM cupos k
    JOIN citas c ON c.id = k.cita
    LEFT JOIN citas t ON t.id = k.tomado_por`;
  cupos(): Cupo[] {
    return this.db.prepare(`${Servicio.CUPO} ORDER BY k.id`).all() as Cupo[];
  }
  cupo(id: number): Cupo {
    const k = this.db.prepare(`${Servicio.CUPO} WHERE k.id = ?`).get(id) as Cupo | undefined;
    if (!k) throw new NoExiste('Ese cupo no existe');
    return k;
  }
  ofertas(): Oferta[] {
    return (
      this.db
        .prepare(
          `SELECT o.id, o.cupo, o.pac, o.resp, o.momento, o.quien, a.momento AS am, a.quien AS aq
           FROM ofertas o
           LEFT JOIN anulaciones a ON a.oferta = o.id
           ORDER BY o.id`,
        )
        .all() as (Oferta & { am: number | null; aq: string })[]
    ).map(({ am, aq, ...o }) => ({ ...o, anulada: am === null ? null : { momento: am, quien: aq } }));
  }
  /** Inasistencias marcadas por error, por persona y día: siguen registradas, pero no cuentan. */
  private corregidas() {
    const r = new Map<string, number>();
    const filas = this.db.prepare("SELECT pac || ref AS k FROM correcciones WHERE tipo = 'inasistencia'").all();
    for (const { k } of filas as Clave[]) r.set(k, (r.get(k) ?? 0) + 1);
    return r;
  }
  /** Las citas de la agenda a las que corresponde cada corrección. */
  private sinEfecto(citas: Cita[]) {
    const faltan = this.corregidas();
    const r = new Set<number>();
    for (const c of citas) {
      const k = c.pac + c.fecha;
      const n = faltan.get(k) ?? 0;
      if (c.estado === 'no_asistio' && n) {
        r.add(c.id);
        faltan.set(k, n - 1);
      }
    }
    return r;
  }
  correcciones(): Correccion[] {
    return this.db.prepare('SELECT * FROM correcciones ORDER BY id').all() as Correccion[];
  }
  telefono(pac: string) {
    return (
      (this.db.prepare('SELECT fono FROM telefonos WHERE pac = ?').get(pac) as { fono: string } | undefined)?.fono ?? ''
    );
  }
  avisos() {
    return {
      activo: this.ajuste('aviso_activo') === 1,
      horas: this.ajuste('aviso_horas') || 2,
      enviados: this.db.prepare('SELECT cita, inicio, pac, momento, texto FROM avisos ORDER BY id').all() as {
        cita: number;
        inicio: number;
        pac: string;
        momento: number;
        texto: string;
      }[],
    };
  }
  /** Dos faltas el mismo día son dos. Si un día está en la agenda y en el historial, son las mismas citas: manda la fuente que trae más. */
  inasistencias(): Record<string, string[]> {
    // Sin prototipo: un código de paciente como "__proto__" en los datos no rompe nada.
    const r: Record<string, string[]> = Object.create(null);
    const no = this.corregidas();
    const q = `SELECT pac, fecha, MAX(n) AS n FROM (SELECT pac, fecha, COUNT(*) AS n FROM historial WHERE estado = 'no_asistio' GROUP BY pac, fecha
      UNION ALL SELECT pac, fecha, COUNT(*) FROM citas WHERE estado = 'no_asistio' AND anulada = 0 GROUP BY pac, fecha) GROUP BY pac, fecha ORDER BY fecha`;
    for (const f of this.db.prepare(q).all() as { pac: string; fecha: string; n: number }[])
      for (let i = no.get(f.pac + f.fecha) ?? 0; i < f.n; i++) (r[f.pac] ??= []).push(f.fecha);
    return r;
  }
  /** En cada cupo abierto, a quién le toca llamar y desde cuándo. Queda escrito en `aperturas` (ver `anotarOfertasAbiertas`); la respuesta, en `ofertas`. */
  enCurso() {
    const ahora = this.ahora();
    const espera = this.espera();
    const citas = this.citas();
    const ofertas = this.ofertas();
    const libre = new Map(
      (this.db.prepare('SELECT id, liberado FROM cupos').all() as Liberado[]).map(k => [k.id, k.liberado]),
    );
    const cupos = this.cupos();
    return cupos
      .filter(k => !k.tomado && momento(k) > ahora)
      .flatMap(k => {
        const toca = filaPara(k, espera, citas, ofertas, cupos).aptos[0];
        const previas = ofertas.filter(o => o.cupo === k.id).map(o => o.anulada?.momento ?? o.momento);
        return toca
          ? [
              {
                id: null,
                cupo: k.id,
                pac: toca.pac,
                resp: 'Por llamar' as const,
                momento: Math.max(libre.get(k.id)!, ...previas),
                quien: '',
                anulada: null,
              },
            ]
          : [];
      });
  }
  /** Lo que la Norma N°231 dice de cada dato que se usa: código y nombre oficial. */
  norma() {
    const t = <T>(q: string) => this.db.prepare(q).all() as T[];
    const par = (l: { k: string; codigo: string; oficial: string }[]) =>
      Object.fromEntries(l.map(({ k, ...x }) => [k, x]));
    return {
      especialidades: par(
        t(
          `SELECT e.nombre AS k, e.codigo, c.valor AS oficial
           FROM especialidades e
           JOIN codigos c ON c.lista = 'especialidad' AND c.codigo = e.codigo`,
        ),
      ),
      consultas: par(t("SELECT codigo AS k, codigo, valor AS oficial FROM codigos WHERE lista = 'consulta'")),
      identificadores: par(
        t(
          `SELECT codigo AS k, codigo, valor AS oficial
           FROM codigos
           WHERE lista = 'identificador' AND codigo IN (SELECT tipo_id FROM citas UNION SELECT tipo_id FROM espera)`,
        ),
      ),
      centros: Object.fromEntries(
        t<{ centro: string }>(
          `SELECT e.*, r.valor AS nombreRegion, m.valor AS nombreComuna
           FROM establecimientos e
           LEFT JOIN codigos r ON r.lista = 'region' AND r.codigo = e.region
           LEFT JOIN codigos m ON m.lista = 'comuna' AND m.codigo = e.comuna`,
        ).map(({ centro, ...x }) => [centro, x]),
      ),
    };
  }
  /** El historial del paquete, resumido: por persona y por mes. */
  asistencias() {
    const t = <T>(q: string) => this.db.prepare(q).all() as T[];
    const cuenta =
      "SUM(estado = 'asistio') AS asistio, SUM(estado = 'no_asistio') AS falto, SUM(estado = 'cancelada') AS cancelo";
    type C = { k: string; asistio: number; falto: number; cancelo: number };
    return {
      personas: Object.fromEntries(
        t<C>(`SELECT pac AS k, ${cuenta} FROM historial GROUP BY pac`).map(({ k, ...x }) => [k, x]),
      ),
      meses: t<C>(`SELECT substr(fecha, 1, 7) AS k, ${cuenta} FROM historial GROUP BY 1 ORDER BY 1`),
    };
  }
  candidatos(idCupo: number) {
    return filaPara(this.cupo(idCupo), this.espera(), this.citas(), this.ofertas(), this.cupos());
  }
  agenda(f: { fecha?: string; centro?: string; profesional?: string }) {
    const faltas = this.inasistencias();
    const hoy = aFecha(this.ahora());
    const { especialidades: n } = this.norma();
    return this.citas()
      .filter(
        c =>
          (!f.fecha || c.fecha === f.fecha) &&
          (!f.centro || c.centro === f.centro) &&
          (!f.profesional || c.prof === f.profesional),
      )
      .map(c => ({
        ...c,
        espCodigo: n[c.esp]?.codigo ?? '',
        riesgo: faltasRecientes(faltas[c.pac] ?? [], hoy) >= FALTAS_RIESGO,
        puedePasarA: CAMBIOS[c.estado],
      }));
  }
  /** Qué conviene hacer primero en un centro. */
  sugerencias(centro: string) {
    return sugerir({
      ahora: this.ahora(),
      centro,
      citas: this.citas(),
      cupos: this.cupos(),
      espera: this.espera(),
      ofertas: this.ofertas(),
      profesionales: this.db.prepare('SELECT * FROM profesionales').all() as {
        id: string;
        esp: string;
        box: number;
        centro: string;
      }[],
      faltas: this.inasistencias(),
    });
  }
  /** Para la jefa: todos los centros, o uno. */
  resumen(centro = '') {
    return indicadores(this.datos(), centro);
  }
  private datos(): Datos {
    const ahora = this.ahora();
    const citas = this.citas();
    return {
      ahora,
      hoy: aFecha(ahora),
      citas,
      cupos: this.cupos(),
      ofertas: this.ofertas(),
      espera: this.espera(),
      faltas: this.inasistencias(),
      sinEfecto: this.sinEfecto(citas),
    };
  }
  /** Un período frente al anterior. Los días anteriores a la primera cita registrada salen del historial. */
  comparar(periodo: Periodo, centro = '') {
    const d = this.datos();
    const f = fechas(periodo, d.hoy);
    const mio = (x: { centro: string }) => !centro || x.centro === centro;
    const primera = d.citas[0]?.fecha ?? d.hoy;
    const antiguas = this.db
      .prepare('SELECT * FROM historico WHERE fecha >= ? AND fecha < ? AND fecha <= ?')
      .all(
        [f.p[0] || d.hoy, new Date((dia(d.hoy) - MESES3) * 864e5).toISOString().slice(0, 10)].sort()[0],
        primera,
        d.hoy,
      ) as Fila[];
    const fotos = this.db
      .prepare('SELECT * FROM historico_espera WHERE fecha >= ? AND fecha < ?')
      .all(f.p[0] || d.hoy, primera) as Espera[];
    const grupos = new Map<string, Espera & { total: number }>();
    for (const p of d.espera.filter(mio)) {
      const k = p.centro + p.esp;
      const g = grupos.get(k) ?? { fecha: d.hoy, centro: p.centro, esp: p.esp, personas: 0, dias: 0, total: 0 };
      g.personas++;
      g.total += dia(d.hoy) - dia(p.desde);
      g.dias = g.total / g.personas;
      grupos.set(k, g);
    }
    return {
      ...comparar(periodo, d.hoy, aHora(d.ahora), [...antiguas, ...filasDe(d)].filter(mio), fotos.filter(mio), [
        ...grupos.values(),
      ]),
      ejemplo: antiguas.length > 0,
    };
  }
  estado() {
    const t = (q: string) => this.db.prepare(q).all();
    return {
      ahora: this.ahora(),
      corre: this.corre(),
      centros: t('SELECT * FROM centros ORDER BY id'),
      profesionales: t('SELECT * FROM profesionales ORDER BY centro, box, id'),
      citas: this.citas(),
      espera: this.espera(),
      cupos: this.cupos(),
      norma: this.norma(),
      asistencias: this.asistencias(),
      ofertas: this.ofertas(),
      enCurso: this.enCurso(),
      faltas: this.inasistencias(),
      eventos: (t('SELECT * FROM eventos ORDER BY id DESC LIMIT 60') as unknown[]).reverse(),
      resumen: Object.fromEntries(
        ['', ...(this.db.prepare('SELECT id FROM centros').all() as { id: string }[]).map(c => c.id)].map(c => [
          c,
          this.resumen(c),
        ]),
      ),
      correcciones: this.correcciones(),
      avisos: this.avisos(),
      telefonos: Object.fromEntries(
        (t("SELECT pac, fono FROM telefonos WHERE fono <> ''") as Fono[]).map(x => [x.pac, x.fono]),
      ),
    };
  }

  // ── Escritura: cada acción valida y guarda en una sola transacción ──
  private anotar(nivel: number, texto: string, c: { esp: string; box?: number; centro: string }, quien: string) {
    this.db
      .prepare('INSERT INTO eventos (momento, nivel, texto, detalle, centro, quien) VALUES (?, ?, ?, ?, ?, ?)')
      .run(this.ahora(), nivel, texto, c.box ? `${c.esp}, box ${c.box}` : c.esp, c.centro, quien);
  }
  /**
   * CA2 y R5: a quién se le está ofreciendo cada cupo queda escrito en el momento en que le toca, no recién cuando responde.
   * Si la lista cambia antes de la respuesta, queda el rastro de a quién se le ofrecía.
   */
  private anotarOfertasAbiertas() {
    const ultima = this.db.prepare('SELECT pac FROM aperturas WHERE cupo = ? ORDER BY id DESC LIMIT 1');
    // Si ya respondió por este cupo y vuelve a tocarle (se anuló su respuesta), es un ofrecimiento nuevo.
    const veces = (tabla: 'aperturas' | 'ofertas', cupo: number, pac: string) =>
      (this.db.prepare(`SELECT COUNT(*) AS n FROM ${tabla} WHERE cupo = ? AND pac = ?`).get(cupo, pac) as { n: number })
        .n;
    const anotar = this.db.prepare('INSERT INTO aperturas (cupo, pac, momento) VALUES (?, ?, ?)');
    const ahora = this.ahora();
    for (const o of this.enCurso())
      if (
        (ultima.get(o.cupo) as { pac: string } | undefined)?.pac !== o.pac ||
        veces('ofertas', o.cupo, o.pac) >= veces('aperturas', o.cupo, o.pac)
      )
        anotar.run(o.cupo, o.pac, ahora);
  }
  /** Tras cargar los datos: anota las ofertas que ya están abiertas. */
  ponerAlDia() {
    this.db.transaction(() => this.anotarOfertasAbiertas()).immediate();
  }
  /** Todas las ofertas que se han abierto, en orden: a quién y cuándo. */
  ofertasAbiertas() {
    return this.db.prepare('SELECT id, cupo, pac, momento FROM aperturas ORDER BY id').all() as {
      id: number;
      cupo: number;
      pac: string;
      momento: number;
    }[];
  }
  private hacer<T>(f: () => T): T {
    const r = this.db
      .transaction(() => {
        this.anotarOfertasAbiertas(); // lo que estaba abierto antes del cambio, por si los datos se cargaron aparte
        const r = f();
        this.anotarOfertasAbiertas();
        return r;
      })
      .immediate();
    this.alCambiar();
    return r;
  }

  /** Lleva la cita hasta un estado pasando por los intermedios. Cada paso queda en el registro; si uno falla, no se guarda ninguno. */
  avanzar(id: number, hasta: Estado, quien: string) {
    return this.hacer(() => {
      const c = this.cita(id);
      const pasos = camino(c.estado, hasta);
      if (!pasos.length)
        throw new ReglaRota(
          `No se puede pasar de ${ESTADOS[c.estado].toLowerCase()} a ${ESTADOS[hasta].toLowerCase()}`,
        );
      return pasos.map(p => this.cambiarEstado(id, p, quien)).at(-1)!;
    });
  }
  cambiarEstado(id: number, nuevo: Estado, quien: string) {
    return this.hacer(() => {
      const c = this.cita(id);
      const ahora = this.ahora();
      if (!puedeCambiar(c, nuevo))
        throw new ReglaRota(
          `No se puede pasar de ${ESTADOS[c.estado].toLowerCase()} a ${ESTADOS[nuevo].toLowerCase()}`,
        );
      if (antesDeSuHora(c, nuevo, ahora))
        throw new ReglaRota(
          nuevo === 'atendida'
            ? `Atendida se registra desde ${MARGEN_ATENDIDA} minutos antes de la hora de la cita`
            : 'Aún no es la hora de la cita',
        );
      if (antesDeSuDia(c, nuevo, ahora)) throw new ReglaRota(`${ESTADOS[nuevo]} se registra el día de la cita`);
      const libera = liberaCupo(c, nuevo, ahora);
      this.db.prepare('UPDATE citas SET estado = ? WHERE id = ?').run(nuevo, id);
      if (nuevo === 'llego') this.sacarDeEspera(id, c); // Si con su hora atrasada había vuelto a la lista, ya no espera: está aquí.
      const cupo = libera
        ? Number(this.db.prepare('INSERT INTO cupos (cita, liberado) VALUES (?, ?)').run(id, ahora).lastInsertRowid)
        : null;
      this.anotar(
        libera ? 3 : nuevo === 'cancelada' || nuevo === 'no_asistio' ? 1 : 0,
        libera ? `${c.pac} canceló: cupo libre a las ${c.hora}` : `${c.pac}: ${ESTADOS[nuevo].toLowerCase()}`,
        c,
        quien,
      );
      return { cita: this.cita(id), cupo };
    });
  }

  /** Registra la respuesta de quien corresponde llamar. Si la lista cambió mientras tanto, se rechaza. */
  ofrecer(idCupo: number, pac: string, resp: Respuesta, quien: string) {
    return this.hacer(() => {
      const cupo = this.cupo(idCupo);
      const ahora = this.ahora();
      if (cupo.tomado) throw new ReglaRota(`Este cupo ya lo tomó ${cupo.tomado}`);
      if (momento(cupo) <= ahora) throw new ReglaRota('Este cupo ya venció');
      const primero = this.candidatos(idCupo).aptos[0] as (Persona & { id: number }) | undefined;
      if (!primero) throw new ReglaRota('Nadie de la lista puede tomar este cupo');
      if (this.candidatos(idCupo).fuera.some(p => p.pac === pac && p.motivo === YA_SE_OFRECIO))
        throw new ReglaRota(`A ${pac} ya se le ofreció esta hora: corresponde llamar a ${primero.pac}`);
      if (primero.pac !== pac)
        throw new ReglaRota(
          this.espera().some(p => p.pac === pac && p.esp === cupo.esp && p.centro === cupo.centro)
            ? `La lista cambió: ahora corresponde llamar a ${primero.pac}`
            : `${pac} no está en la lista de este cupo: corresponde llamar a ${primero.pac}`,
        );
      const oferta = Number(
        this.db
          .prepare('INSERT INTO ofertas (cupo, pac, espera, resp, momento, quien) VALUES (?, ?, ?, ?, ?, ?)')
          .run(idCupo, pac, primero.id, resp, ahora, quien).lastInsertRowid,
      );
      let cita: number | null = null;
      if (resp === 'Aceptó') {
        if (boxOcupado({ ...cupo, id: -1 }, this.citas())) throw new ReglaRota('El box ya está ocupado a esa hora');
        cita = Number(
          this.db
            .prepare(Servicio.NUEVA_CITA)
            .run(
              `OFERTA-${oferta}`,
              cupo.fecha,
              cupo.hora,
              momento(cupo),
              cupo.dur,
              cupo.prof,
              cupo.esp,
              cupo.box,
              cupo.centro,
              pac,
            ).lastInsertRowid,
        );
        this.db.prepare('UPDATE cupos SET tomado_por = ? WHERE id = ?').run(cita, idCupo);
        this.db
          .prepare('UPDATE espera SET activa = 0, tenia_hora = ? WHERE id = ?')
          .run(this.citaPendiente(pac, cupo.esp, cupo.centro, cita) ? 1 : 0, primero.id);
      }
      this.anotar(
        0,
        resp === 'Aceptó' ? `${pac} tomó el cupo de las ${cupo.hora}` : `${pac}: ${resp.toLowerCase()}`,
        cupo,
        quien,
      );
      return { oferta, cita, siguiente: cita ? null : (this.candidatos(idCupo).aptos[0]?.pac ?? null) };
    });
  }

  /** Corrige un error sin borrar: la oferta queda en el registro, marcada como anulada y por quién. */
  anular(idOferta: number, quien: string) {
    return this.hacer(() => {
      const oferta = this.db.prepare('SELECT * FROM ofertas WHERE id = ?').get(idOferta) as
        { cupo: number; pac: string; espera: number; resp: Respuesta } | undefined;
      if (!oferta) throw new NoExiste('Esa oferta no existe');
      if (this.db.prepare('SELECT 1 FROM anulaciones WHERE oferta = ?').get(idOferta))
        throw new ReglaRota('Esa oferta ya estaba anulada');
      const cupo = this.cupo(oferta.cupo);
      if (momento(cupo) <= this.ahora()) throw new ReglaRota('La hora del cupo ya pasó');
      // Si la hora volvió a liberarse, una respuesta mal registrada sigue dejando a la persona fuera (R5): se puede corregir.
      const reabierto = this.cupos().some(k => k.id !== cupo.id && !k.tomado && mismaHora(k, cupo));
      if (oferta.resp !== 'Aceptó' && cupo.tomado && !reabierto)
        throw new ReglaRota(`El cupo ya lo tomó ${cupo.tomado}`);
      if (oferta.resp === 'Aceptó') {
        const c = this.db
          .prepare(
            'SELECT c.id, c.estado, c.fecha, c.hora, c.box FROM cupos k JOIN citas c ON c.id = k.tomado_por WHERE k.id = ?',
          )
          .get(oferta.cupo) as { id: number; estado: Estado; fecha: string; hora: string; box: number } | undefined;
        if (!c || c.estado !== 'agendada' || c.fecha !== cupo.fecha || c.hora !== cupo.hora || c.box !== cupo.box)
          throw new ReglaRota('La cita ya avanzó: cancélala en vez de anular la oferta');
        this.db.prepare('UPDATE cupos SET tomado_por = NULL WHERE id = ?').run(oferta.cupo);
        this.db.prepare('UPDATE citas SET anulada = 1 WHERE id = ?').run(c.id);
        this.volverALista(oferta.espera);
        // Si además había salido antes por una cita mal registrada, vuelve a su lugar original y no al de su segundo ingreso.
        for (const { id } of this.db.prepare('SELECT id FROM espera WHERE salio_por = ?').all(c.id) as { id: number }[])
          this.volverALista(id);
      }
      this.db.prepare('INSERT INTO anulaciones VALUES (?, ?, ?)').run(idOferta, this.ahora(), quien);
      this.anotar(1, `Se anuló "${oferta.resp.toLowerCase()}" de ${oferta.pac}`, cupo, quien);
    });
  }

  /** Lo que debe cumplir todo horario elegido a mano, sea para mover o para agendar. */
  private exigirLibre(nueva: Cita, reservados: Cupo[] = this.cupos()) {
    const ahora = this.ahora();
    const citas = this.citas();
    if (Number.isNaN(dia(nueva.fecha)) || momento(nueva) <= ahora) throw new ReglaRota('Ese horario ya pasó');
    if (muyLejos(nueva.fecha, ahora)) throw new ReglaRota('Solo se agenda hasta un año adelante');
    const fuera = fueraDeHorario(nueva);
    if (fuera) throw new ReglaRota(fuera);
    if (boxOcupado(nueva, citas)) throw new ReglaRota('El box ya está ocupado a esa hora');
    if (profOcupado(nueva, citas)) throw new ReglaRota('El profesional tiene otra cita a esa hora');
    if (cupoEnOferta(nueva, reservados, ahora))
      throw new ReglaRota('Ese horario es un cupo liberado: se ofrece a la lista de espera');
    if (citas.some(o => o.id !== nueva.id && o.pac === nueva.pac && ocupa(o) && seCruzan(o, nueva)))
      throw new ReglaRota(`${nueva.pac} tiene otra cita a esa hora`);
  }
  /** Un centro atiende una especialidad si tiene quien la atienda o si ya hay personas esperándola ahí. */
  private atiende(esp: string, centro: string) {
    return this.db
      .prepare(
        'SELECT 1 FROM profesionales WHERE esp = ? AND centro = ? UNION SELECT 1 FROM espera WHERE esp = ? AND centro = ?',
      )
      .get(esp, centro, esp, centro);
  }
  private profesional(id: string) {
    return this.db.prepare('SELECT * FROM profesionales WHERE id = ?').get(id) as
      { id: string; box: number; esp: string; centro: string } | undefined;
  }

  /** Extra, fuera del enunciado: mueve una cita pendiente a otro horario libre de la misma especialidad y centro. */
  mover(id: number, hora: string, prof: string, quien: string, fecha?: string) {
    return this.hacer(() => {
      const c = this.cita(id);
      const profesional = this.profesional(prof);
      if (!profesional || profesional.esp !== c.esp || profesional.centro !== c.centro)
        throw new ReglaRota('Debe ser la misma especialidad y el mismo centro');
      if (c.estado !== 'agendada' && c.estado !== 'confirmada') throw new ReglaRota('Solo se mueven citas pendientes');
      const nueva = { ...c, fecha: fecha ?? c.fecha, hora, prof, box: profesional.box };
      this.exigirLibre(nueva);
      this.db
        .prepare('UPDATE citas SET fecha = ?, hora = ?, inicio = ?, prof = ?, box = ? WHERE id = ?')
        .run(nueva.fecha, hora, momento(nueva), prof, profesional.box, id);
      this.sacarDeEspera(id, nueva); // Si había vuelto a la lista mientras su hora estaba atrasada, ahora tiene hora otra vez.
      this.anotar(
        0,
        `${c.pac} cambió de las ${c.hora} a las ${hora}${
          nueva.fecha === c.fecha ? '' : ` del ${nueva.fecha.slice(8)}-${nueva.fecha.slice(5, 7)}`
        }`,
        nueva,
        quien,
      );
      return this.cita(id);
    });
  }

  /** Quien ya tiene hora para esa especialidad en ese centro deja de esperarla. Se anota qué cita la resolvió, por si el código estaba mal. */
  private sacarDeEspera(cita: number, c: { pac: string; esp: string; centro: string }) {
    this.db
      .prepare(
        'UPDATE espera SET activa = 0, salio_por = ?, tenia_hora = ? WHERE pac = ? AND esp = ? AND centro = ? AND activa = 1',
      )
      .run(cita, this.citaPendiente(c.pac, c.esp, c.centro, cita) ? 1 : 0, c.pac, c.esp, c.centro);
  }
  /** ¿Ya tiene hora? Una cita de esa especialidad en ese centro, agendada o confirmada y por venir, o para la que hoy ya llegó. */
  private citaPendiente(pac: string, esp: string, centro: string, menos = 0) {
    const ahora = this.ahora();
    const hoy = aFecha(ahora);
    return this.citas().find(
      c =>
        c.id !== menos &&
        c.pac === pac &&
        c.esp === esp &&
        c.centro === centro &&
        (c.estado === 'llego'
          ? c.fecha === hoy
          : (c.estado === 'agendada' || c.estado === 'confirmada') && momento(c) >= ahora),
    );
  }
  /** Devuelve a alguien a la lista, en el lugar que tenía. Si ya tiene otra hora de esa especialidad, no vuelve. Si ya había vuelto a esa lista,
   * queda una sola vez, en el lugar que más lo favorece, igual que al cargar los datos. */
  private volverALista(fila: number) {
    const p = this.db
      .prepare('SELECT id, pac, esp, prio, desde, centro, tenia_hora AS tenia FROM espera WHERE id = ?')
      .get(fila) as (Persona & { id: number; tenia: number }) | undefined;
    if (!p) return;
    // Si ya tiene otra hora de esa especialidad, sigue fuera, pero ahora por esa hora: si también se corrige, recupera su lugar.
    const otraHora = p.tenia ? undefined : this.citaPendiente(p.pac, p.esp, p.centro);
    this.db.prepare('UPDATE espera SET salio_por = ? WHERE id = ?').run(otraHora?.id ?? null, fila);
    if (otraHora) return;
    const otra = this.espera().find(x => x.id !== p.id && x.pac === p.pac && x.esp === p.esp && x.centro === p.centro);
    if (otra && ordenEspera(otra, p) <= 0) return;
    if (otra) this.db.prepare('UPDATE espera SET activa = 0 WHERE id = ?').run(otra.id);
    this.db.prepare('UPDATE espera SET activa = 1 WHERE id = ?').run(fila);
  }
  /** Extra, fuera del enunciado: anota a quien pide hora hoy. Ingresa con la fecha del día, así que por R3 queda detrás de quienes ya tenían su prioridad. */
  esperar(persona: Omit<Persona, 'desde'>, quien: string) {
    return this.hacer(() => {
      if (!this.atiende(persona.esp, persona.centro)) throw new ReglaRota('Ese centro no atiende esa especialidad');
      const mismo = (x: { pac: string; esp: string; centro: string }) =>
        x.pac === persona.pac && x.esp === persona.esp && x.centro === persona.centro;
      if (this.espera().some(mismo)) throw new ReglaRota(`${persona.pac} ya espera esa especialidad`);
      if (this.citaPendiente(persona.pac, persona.esp, persona.centro))
        throw new ReglaRota(`${persona.pac} ya tiene cita de ${persona.esp}`);
      const id = Number(
        this.db
          .prepare('INSERT INTO espera (pac, esp, prio, desde, centro) VALUES (?, ?, ?, ?, ?)')
          .run(persona.pac, persona.esp, persona.prio, aFecha(this.ahora()), persona.centro).lastInsertRowid,
      );
      this.anotar(
        0,
        `${persona.pac} entró a la lista de espera, prioridad ${persona.prio.toLowerCase()}`,
        persona,
        quien,
      );
      return this.espera().find(p => p.id === id)!;
    });
  }
  /** Extra, fuera del enunciado: crea una cita a mano. Parte agendada, como cualquier otra.
   * Puede ocupar un cupo liberado solo si ya no queda nadie en la lista a quien ofrecerlo; en ese caso, el cupo se da por recuperado. */
  agendar(pedido: { pac: string; fecha: string; hora: string; dur: number; prof: string }, quien: string) {
    return this.hacer(() => {
      const profesional = this.profesional(pedido.prof);
      if (!profesional) throw new NoExiste('Ese profesional no existe');
      const nueva: Cita = {
        id: -1,
        ...pedido,
        esp: profesional.esp,
        box: profesional.box,
        centro: profesional.centro,
        estado: 'agendada',
      };
      const cupos = this.cupos();
      this.exigirLibre(nueva, cuposConLista(cupos, this.espera(), this.citas(), this.ofertas()));
      const agotados = cupos.filter(agotado => cupoEnOferta(nueva, [agotado], this.ahora()));
      const sig = (this.db.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS n FROM citas').get() as { n: number }).n;
      const id = Number(
        this.db
          .prepare(Servicio.NUEVA_CITA)
          .run(
            `MANUAL-${sig}`,
            nueva.fecha,
            nueva.hora,
            momento(nueva),
            nueva.dur,
            nueva.prof,
            nueva.esp,
            nueva.box,
            nueva.centro,
            nueva.pac,
          ).lastInsertRowid,
      );
      this.sacarDeEspera(id, nueva);
      for (const agotado of agotados)
        this.db.prepare('UPDATE cupos SET tomado_por = ? WHERE id = ?').run(id, agotado.id);
      this.anotar(0, `${nueva.pac} quedó con cita a las ${nueva.hora}`, nueva, quien);
      return this.cita(id);
    });
  }

  // ── Correcciones: se guarda el valor anterior, el nuevo, el motivo y quién. Nunca se borran. ──
  private corregir(
    tipo: Correccion['tipo'],
    pac: string,
    ref: string,
    campo: string,
    antes: string,
    despues: string,
    motivo: string,
    quien: string,
  ) {
    this.db
      .prepare(
        'INSERT INTO correcciones (tipo, pac, ref, campo, antes, despues, motivo, momento, quien) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(tipo, pac, ref, campo, antes, despues, motivo, this.ahora(), quien);
  }
  /** El número no se copia al registro: solo queda que cambió, cuándo y por quién. */
  /** ¿Hay algún registro de esta persona? No hay tabla de pacientes: existe si tiene citas, espera o historial. */
  private conocido(pac: string) {
    return ['citas', 'espera', 'historial'].some(t => this.db.prepare(`SELECT 1 FROM ${t} WHERE pac = ?`).get(pac));
  }
  ponerTelefono(pac: string, texto: string, quien: string) {
    return this.hacer(() => {
      if (!this.conocido(pac)) throw new NoExiste('Ese paciente no existe');
      const f = celular(texto);
      const antes = this.telefono(pac);
      if (f === null) throw new ReglaRota('Escribe un celular de 9 dígitos, por ejemplo 9 0000 0052');
      if (f === antes) return f;
      this.db
        .prepare('INSERT INTO telefonos VALUES (?, ?) ON CONFLICT (pac) DO UPDATE SET fono = excluded.fono')
        .run(pac, f);
      this.corregir(
        'telefono',
        pac,
        pac,
        'Teléfono',
        antes ? 'Anterior' : 'Sin teléfono',
        f ? 'Actualizado' : 'Sin teléfono',
        'Edición de la ficha',
        quien,
      );
      return f;
    });
  }
  corregirCodigo(id: number, pac: string, motivo: string, quien: string) {
    return this.hacer(() => {
      const c = this.cita(id);
      if (c.estado !== 'agendada' && c.estado !== 'confirmada')
        throw new ReglaRota('Solo se corrige el código de una cita pendiente');
      if (c.pac === pac) throw new ReglaRota('Ese ya es el código de la cita');
      if (
        this.db
          .prepare(
            "SELECT 1 FROM cupos k JOIN citas c ON c.id = k.tomado_por WHERE c.id = ? AND c.codigo LIKE 'OFERTA-%'",
          )
          .get(id)
      )
        throw new ReglaRota('Esta cita viene de una oferta: anula la oferta en vez de cambiar el código');
      if (this.citas().some(o => o.id !== id && o.pac === pac && ocupa(o) && seCruzan(o, c)))
        throw new ReglaRota(`${pac} tiene otra cita a esa hora`);
      this.db.prepare('UPDATE citas SET pac = ? WHERE id = ?').run(pac, id);
      // La cita era de otra persona: quien la tenía recupera su lugar en la lista, y quien la recibe ya tiene hora, así que deja de esperar.
      for (const { id: fila } of this.db.prepare('SELECT id FROM espera WHERE salio_por = ?').all(id) as Id[])
        this.volverALista(fila);
      if (momento(c) >= this.ahora()) this.sacarDeEspera(id, { ...c, pac });
      this.corregir(
        'codigo',
        pac,
        String(id),
        `Cita del ${c.fecha.slice(8)}-${c.fecha.slice(5, 7)}, ${c.hora}`,
        c.pac,
        pac,
        motivo,
        quien,
      );
      this.anotar(1, `Código corregido: ${c.pac} por ${pac}`, c, quien);
      return this.cita(id);
    });
  }
  /** La cita conserva su estado, porque R1 no permite volver atrás; solo deja de contar para R7. */
  anularInasistencia(pac: string, fecha: string, motivo: string, quien: string) {
    return this.hacer(() => {
      if (!this.inasistencias()[pac]?.includes(fecha))
        throw new NoExiste('Esa inasistencia no existe o ya se corrigió');
      this.corregir(
        'inasistencia',
        pac,
        fecha,
        `Inasistencia del ${fecha.slice(8)}-${fecha.slice(5, 7)}`,
        'Contaba',
        'No cuenta',
        motivo,
        quien,
      );
    });
  }
  corregirEspera(id: number, d: { prio: Persona['prio']; esp: string; desde: string }, motivo: string, quien: string) {
    return this.hacer(() => {
      const p = this.espera().find(x => x.id === id);
      if (!p) throw new NoExiste('Esa persona ya no está en la lista');
      if (!this.atiende(d.esp, p.centro)) throw new ReglaRota('Ese centro no atiende esa especialidad');
      if (d.esp !== p.esp && this.citaPendiente(p.pac, d.esp, p.centro))
        throw new ReglaRota(`${p.pac} ya tiene cita de ${d.esp}`);
      if (this.espera().some(x => x.id !== id && x.pac === p.pac && x.esp === d.esp && x.centro === p.centro))
        throw new ReglaRota('Esa persona ya espera esa especialidad');
      if (d.desde !== p.desde && dia(d.desde) > dia(aFecha(this.ahora())))
        throw new ReglaRota('La fecha de ingreso no puede ser futura');
      const hoy = aFecha(this.ahora());
      if (d.desde !== p.desde && d.desde < `${Number(hoy.slice(0, 4)) - 5}${hoy.slice(4)}`)
        throw new ReglaRota('La fecha de ingreso no puede ser de hace más de cinco años');
      const cambios = (
        [
          ['Prioridad', p.prio, d.prio],
          ['Especialidad', p.esp, d.esp],
          ['Fecha de ingreso', p.desde, d.desde],
        ] as const
      ).filter(([, a, b]) => a !== b);
      if (!cambios.length) throw new ReglaRota('No cambiaste ningún dato');
      this.db.prepare('UPDATE espera SET prio = ?, esp = ?, desde = ? WHERE id = ?').run(d.prio, d.esp, d.desde, id);
      for (const [campo, a, b] of cambios) this.corregir('espera', p.pac, String(id), campo, a, b, motivo, quien);
    });
  }

  // ── Recordatorio automático. SIMULADO: queda registrado, pero no sale ningún mensaje. ──
  configurarAvisos(activo: boolean, horas: number) {
    const p = this.db.prepare(
      'INSERT INTO ajustes VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor',
    );
    this.hacer(() => {
      p.run('aviso_activo', activo ? '1' : '0');
      p.run('aviso_horas', String(horas));
    });
  }
  private registrarAviso(c: Cita, quien: string) {
    const centro = (this.db.prepare('SELECT nombre FROM centros WHERE id = ?').get(c.centro) as Nombre).nombre;
    this.db
      .prepare('INSERT INTO avisos (cita, inicio, pac, momento, texto) VALUES (?, ?, ?, ?, ?)')
      .run(c.id, momento(c), c.pac, this.ahora(), textoAviso(c, centro));
    this.anotar(0, `Recordatorio simulado a ${c.pac}, cita de las ${c.hora}`, c, quien);
  }
  /** Envío a mano, a quienes eligió la secretaria. Funciona aunque lo automático esté apagado. Quien ya lo recibió se salta. */
  enviarAvisos(ids: number[], quien: string) {
    return this.hacer(() => {
      const { enviados } = this.avisos();
      const ya = new Set(enviados.map(a => `${a.cita}|${a.inicio}|${a.pac}`));
      const listos: string[] = [];
      const saltados: { pac: string; motivo: string }[] = [];
      for (const id of new Set(ids)) {
        const c = this.cita(id);
        const motivo =
          c.estado !== 'agendada' && c.estado !== 'confirmada'
            ? 'la cita ya no está pendiente'
            : momento(c) <= this.ahora()
              ? 'la hora ya pasó'
              : ya.has(`${c.id}|${momento(c)}|${c.pac}`)
                ? 'ya lo recibió'
                : null;
        if (motivo) saltados.push({ pac: c.pac, motivo });
        else {
          this.registrarAviso(c, quien);
          listos.push(c.pac);
        }
      }
      return { enviados: listos, saltados };
    });
  }
  /** Una sola vez por persona y horario. Si la cita se mueve, se avisa el horario nuevo. */
  avisarCitas() {
    const { activo, horas, enviados } = this.avisos();
    if (!activo) return 0;
    const ahora = this.ahora();
    const ya = new Set(enviados.map(a => `${a.cita}|${a.inicio}|${a.pac}`));
    const l = this.citas().filter(c => tocaAvisar(c, horas, ahora) && !ya.has(`${c.id}|${momento(c)}|${c.pac}`));
    if (!l.length) return 0;
    this.hacer(() => {
      for (const c of l) this.registrarAviso(c, 'Automático');
    });
    return l.length;
  }
}
export { aFecha, aHora };
