import Database from 'better-sqlite3';
import { CAMBIOS } from './reglas';

export type DB = Database.Database;

const PASOS = Object.entries(CAMBIOS)
  .flatMap(([de, l]) => l.map(a => `'${de}>${a}'`))
  .join(',');
const FIJAS = ['ofertas', 'aperturas', 'anulaciones', 'eventos', 'correcciones'];

// Las reglas que no se pueden romper ni por error también viven en la base de datos.
const ESQUEMA = `
CREATE TABLE IF NOT EXISTS centros (id TEXT PRIMARY KEY, nombre TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS profesionales (
  id TEXT PRIMARY KEY,
  esp TEXT NOT NULL,
  box INTEGER NOT NULL,
  centro TEXT NOT NULL REFERENCES centros
);
CREATE TABLE IF NOT EXISTS citas (
  id INTEGER PRIMARY KEY,
  codigo TEXT UNIQUE NOT NULL,
  fecha TEXT NOT NULL,
  hora TEXT NOT NULL,
  inicio INTEGER NOT NULL,
  dur INTEGER NOT NULL CHECK (dur > 0),
  prof TEXT NOT NULL,
  esp TEXT NOT NULL,
  box INTEGER NOT NULL,
  centro TEXT NOT NULL REFERENCES centros,
  pac TEXT NOT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('agendada','confirmada','llego','atendida','cancelada','no_asistio')),
  anulada INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS citas_box ON citas (centro, box, inicio);
CREATE INDEX IF NOT EXISTS citas_pac ON citas (pac, inicio);
CREATE TABLE IF NOT EXISTS espera (
  id INTEGER PRIMARY KEY,
  pac TEXT NOT NULL,
  esp TEXT NOT NULL,
  prio TEXT NOT NULL CHECK (prio IN ('Alta','Media','Baja')),
  desde TEXT NOT NULL,
  centro TEXT NOT NULL REFERENCES centros,
  activa INTEGER NOT NULL DEFAULT 1,
  salio_por INTEGER REFERENCES citas
);
CREATE INDEX IF NOT EXISTS espera_orden ON espera (esp, centro, activa, prio, desde);
-- Listas oficiales de la Norma Técnica N°231, tal como vienen en el paquete,
-- y a qué código corresponde cada especialidad.
CREATE TABLE IF NOT EXISTS codigos (
  lista TEXT NOT NULL,
  codigo TEXT NOT NULL,
  valor TEXT NOT NULL,
  PRIMARY KEY (lista, codigo)
);
CREATE TABLE IF NOT EXISTS especialidades (nombre TEXT PRIMARY KEY, codigo TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS establecimientos (
  centro TEXT PRIMARY KEY REFERENCES centros,
  nombre TEXT NOT NULL,
  deis TEXT NOT NULL,
  region TEXT NOT NULL,
  comuna TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS historial (pac TEXT NOT NULL, fecha TEXT NOT NULL, estado TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cupos (
  id INTEGER PRIMARY KEY,
  cita INTEGER NOT NULL UNIQUE REFERENCES citas,
  liberado INTEGER NOT NULL,
  tomado_por INTEGER REFERENCES citas
);
CREATE TABLE IF NOT EXISTS ofertas (
  id INTEGER PRIMARY KEY,
  cupo INTEGER NOT NULL REFERENCES cupos,
  pac TEXT NOT NULL,
  espera INTEGER NOT NULL REFERENCES espera,
  resp TEXT NOT NULL CHECK (resp IN ('Aceptó','Rechazó','No contestó')),
  momento INTEGER NOT NULL,
  quien TEXT NOT NULL
);
-- Cada vez que un cupo empieza a ofrecerse a alguien, aunque todavía no haya respondido.
CREATE TABLE IF NOT EXISTS aperturas (
  id INTEGER PRIMARY KEY,
  cupo INTEGER NOT NULL REFERENCES cupos,
  pac TEXT NOT NULL,
  momento INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS anulaciones (
  oferta INTEGER PRIMARY KEY REFERENCES ofertas,
  momento INTEGER NOT NULL,
  quien TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS eventos (
  id INTEGER PRIMARY KEY,
  momento INTEGER NOT NULL,
  nivel INTEGER NOT NULL,
  texto TEXT NOT NULL,
  detalle TEXT NOT NULL,
  centro TEXT NOT NULL,
  quien TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS telefonos (pac TEXT PRIMARY KEY, fono TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS correcciones (
  id INTEGER PRIMARY KEY,
  tipo TEXT NOT NULL CHECK (tipo IN ('codigo','inasistencia','espera','telefono')),
  pac TEXT NOT NULL,
  ref TEXT NOT NULL,
  campo TEXT NOT NULL,
  antes TEXT NOT NULL,
  despues TEXT NOT NULL,
  motivo TEXT NOT NULL,
  momento INTEGER NOT NULL,
  quien TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS avisos (
  id INTEGER PRIMARY KEY,
  cita INTEGER NOT NULL REFERENCES citas,
  inicio INTEGER NOT NULL,
  pac TEXT NOT NULL,
  momento INTEGER NOT NULL,
  texto TEXT NOT NULL DEFAULT '',
  UNIQUE (cita, inicio, pac)
);
CREATE TABLE IF NOT EXISTS ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
-- Totales de días anteriores, sin pacientes. Sirve para cargar lo de un sistema anterior;
-- el paquete no trae esos totales, así que parte vacía.
CREATE TABLE IF NOT EXISTS historico (
  fecha TEXT NOT NULL,
  hora TEXT NOT NULL,
  centro TEXT NOT NULL,
  esp TEXT NOT NULL,
  agendado INTEGER NOT NULL,
  llegaron INTEGER NOT NULL,
  faltaron INTEGER NOT NULL,
  minFalto INTEGER NOT NULL,
  tarde INTEGER NOT NULL,
  minTarde INTEGER NOT NULL,
  liberados INTEGER NOT NULL,
  recuperados INTEGER NOT NULL,
  minRecuperado INTEGER NOT NULL,
  perdidos INTEGER NOT NULL,
  minPerdido INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS historico_fecha ON historico (fecha);
CREATE TABLE IF NOT EXISTS historico_espera (
  fecha TEXT NOT NULL,
  centro TEXT NOT NULL,
  esp TEXT NOT NULL,
  personas INTEGER NOT NULL,
  dias INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS historico_espera_fecha ON historico_espera (fecha);

-- R5: lo registrado no se edita ni se borra. Un error se corrige agregando una anulación.
CREATE TRIGGER IF NOT EXISTS ofertas_fijas_u BEFORE UPDATE ON ofertas
BEGIN SELECT RAISE(ABORT, 'Las ofertas no se modifican'); END;
CREATE TRIGGER IF NOT EXISTS ofertas_fijas_d BEFORE DELETE ON ofertas
BEGIN SELECT RAISE(ABORT, 'Las ofertas no se borran'); END;
CREATE TRIGGER IF NOT EXISTS aperturas_fijas_u BEFORE UPDATE ON aperturas
BEGIN SELECT RAISE(ABORT, 'Las ofertas abiertas no se modifican'); END;
CREATE TRIGGER IF NOT EXISTS aperturas_fijas_d BEFORE DELETE ON aperturas
BEGIN SELECT RAISE(ABORT, 'Las ofertas abiertas no se borran'); END;
CREATE TRIGGER IF NOT EXISTS anulaciones_fijas_u BEFORE UPDATE ON anulaciones
BEGIN SELECT RAISE(ABORT, 'Las anulaciones no se modifican'); END;
CREATE TRIGGER IF NOT EXISTS anulaciones_fijas_d BEFORE DELETE ON anulaciones
BEGIN SELECT RAISE(ABORT, 'Las anulaciones no se borran'); END;
CREATE TRIGGER IF NOT EXISTS eventos_fijos_u BEFORE UPDATE ON eventos
BEGIN SELECT RAISE(ABORT, 'Los eventos no se modifican'); END;
CREATE TRIGGER IF NOT EXISTS eventos_fijos_d BEFORE DELETE ON eventos
BEGIN SELECT RAISE(ABORT, 'Los eventos no se borran'); END;
CREATE TRIGGER IF NOT EXISTS correcciones_fijas_u BEFORE UPDATE ON correcciones
BEGIN SELECT RAISE(ABORT, 'Las correcciones no se modifican'); END;
CREATE TRIGGER IF NOT EXISTS correcciones_fijas_d BEFORE DELETE ON correcciones
BEGIN SELECT RAISE(ABORT, 'Las correcciones no se borran'); END;

-- INSERT OR REPLACE borra la fila anterior sin avisar a los disparadores de borrado: también se impide.
${FIJAS.map(
  t => `CREATE TRIGGER IF NOT EXISTS ${t}_fijas_r BEFORE INSERT ON ${t}
WHEN EXISTS (SELECT 1 FROM ${t} WHERE rowid = NEW.rowid)
BEGIN SELECT RAISE(ABORT, '${t}: no se borran ni se reemplazan'); END;`,
).join('\n')}

-- R1: la lista de cambios permitidos sale de reglas.ts, para que no haya dos versiones.
CREATE TRIGGER IF NOT EXISTS estado_valido BEFORE UPDATE OF estado ON citas
WHEN OLD.estado <> NEW.estado AND OLD.estado || '>' || NEW.estado NOT IN (${PASOS})
BEGIN SELECT RAISE(ABORT, 'Cambio de estado no permitido'); END;

-- R6: dos citas vigentes no se cruzan en el mismo box.
CREATE TRIGGER IF NOT EXISTS box_libre_i BEFORE INSERT ON citas
WHEN NEW.anulada = 0 AND NEW.estado NOT IN ('cancelada','no_asistio') AND EXISTS (
  SELECT 1 FROM citas c
  WHERE c.centro = NEW.centro AND c.box = NEW.box
    AND c.anulada = 0 AND c.estado NOT IN ('cancelada','no_asistio')
    AND c.inicio < NEW.inicio + NEW.dur AND NEW.inicio < c.inicio + c.dur
)
BEGIN SELECT RAISE(ABORT, 'El box ya está ocupado a esa hora'); END;
CREATE TRIGGER IF NOT EXISTS box_libre_u BEFORE UPDATE OF inicio, dur, box, centro ON citas
WHEN NEW.anulada = 0 AND NEW.estado NOT IN ('cancelada','no_asistio') AND EXISTS (
  SELECT 1 FROM citas c
  WHERE c.id <> NEW.id AND c.centro = NEW.centro AND c.box = NEW.box
    AND c.anulada = 0 AND c.estado NOT IN ('cancelada','no_asistio')
    AND c.inicio < NEW.inicio + NEW.dur AND NEW.inicio < c.inicio + c.dur
)
BEGIN SELECT RAISE(ABORT, 'El box ya está ocupado a esa hora'); END;
-- Tampoco al revivir una cita que se había retirado.
CREATE TRIGGER IF NOT EXISTS box_libre_r BEFORE UPDATE OF anulada, estado ON citas
WHEN NEW.anulada = 0 AND NEW.estado NOT IN ('cancelada','no_asistio') AND EXISTS (
  SELECT 1 FROM citas c
  WHERE c.id <> NEW.id AND c.centro = NEW.centro AND c.box = NEW.box
    AND c.anulada = 0 AND c.estado NOT IN ('cancelada','no_asistio')
    AND c.inicio < NEW.inicio + NEW.dur AND NEW.inicio < c.inicio + c.dur
)
BEGIN SELECT RAISE(ABORT, 'El box ya está ocupado a esa hora'); END;
`;

export function abrir(ruta: string): DB {
  const db = new Database(ruta);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  crearTablas(db);
  return db;
}
function crearTablas(db: DB) {
  db.exec(ESQUEMA);
  // Una persona está una sola vez en cada lista de espera. Una base anterior que no lo cumpla no se abre, y se dice cómo seguir.
  try {
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS espera_una_vez ON espera (pac, esp, centro) WHERE activa = 1');
  } catch (e) {
    if ((e as { code?: string }).code !== 'SQLITE_CONSTRAINT_UNIQUE') throw e;
    throw new Error(
      'Esta base tiene a una persona dos veces en una misma lista de espera, algo que esta versión no permite. ' +
        'Bórrala con npm run reiniciar: al iniciar se cargan de nuevo los datos del paquete.',
    );
  }
  // Columnas que se agregaron después: el tipo de consulta y de identificador son códigos de la Norma N°231.
  for (const [tabla, columna] of [
    ['citas', 'tipo_consulta'],
    ['citas', 'tipo_id'],
    ['espera', 'tipo_id'],
  ] as const)
    if (!(db.pragma(`table_info(${tabla})`) as { name: string }[]).some(c => c.name === columna))
      db.exec(`ALTER TABLE ${tabla} ADD COLUMN ${columna} TEXT NOT NULL DEFAULT ''`);
  // Bases creadas antes de guardar el texto de cada recordatorio.
  if (!(db.pragma('table_info(avisos)') as { name: string }[]).some(c => c.name === 'texto'))
    db.exec("ALTER TABLE avisos ADD COLUMN texto TEXT NOT NULL DEFAULT ''");
  // Bases creadas antes de anotar qué cita a mano sacó a la persona de la lista.
  if (!(db.pragma('table_info(espera)') as { name: string }[]).some(c => c.name === 'salio_por'))
    db.exec('ALTER TABLE espera ADD COLUMN salio_por INTEGER REFERENCES citas');
  // Si al salir de la lista ya tenía otra hora de esa especialidad: entonces, si la salida fue un error, vuelve igual.
  if (!(db.pragma('table_info(espera)') as { name: string }[]).some(c => c.name === 'tenia_hora'))
    db.exec('ALTER TABLE espera ADD COLUMN tenia_hora INTEGER NOT NULL DEFAULT 0');
}
/** Solo para la demo pública: rehace las tablas y las llena de nuevo. Todo o nada: si la carga falla, queda lo que había. */
export function rehacer(db: DB, llenar: () => void) {
  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      for (const { name } of db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
        .all() as { name: string }[])
        db.exec(`DROP TABLE "${name.replaceAll('"', '""')}"`);
      crearTablas(db);
      llenar();
    })();
  } finally {
    db.pragma('foreign_keys = ON');
  }
}
