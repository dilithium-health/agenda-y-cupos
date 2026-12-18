// Corre las pantallas de verdad, sin navegador: mismos archivos, misma API y base en memoria.
// El documento es mínimo: guarda el HTML que se dibuja y permite pulsar los botones que aparecen en él.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { buildSync } from 'esbuild';
import type { escenario } from './ayuda';

const reglas = buildSync({
  entryPoints: ['src/pantalla.ts'],
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'Reglas',
}).outputFiles[0]!.text;
const archivos = [...readFileSync('web/index.html', 'utf8').matchAll(/<script src="([^"]+)"/g)]
  .map(m => m[1]!)
  .filter(f => f !== 'reglas.js');
// Cada archivo corre como un script aparte y en el orden de index.html, igual que en el navegador:
// así, usar al cargar algo que se define en un archivo posterior falla aquí también.
const guiones = [
  { nombre: 'reglas.js', codigo: reglas },
  ...archivos.map(f => ({ nombre: f, codigo: readFileSync('web/' + f, 'utf8') })),
];

/** Un elemento que acepta cualquier uso y recuerda su HTML. */
function elemento(datos: Record<string, unknown> = {}): any {
  const base: Record<string | symbol, unknown> = {
    innerHTML: '',
    textContent: '',
    className: '',
    dataset: {},
    style: {},
    scrollTop: 0,
    scrollHeight: 0,
    clientHeight: 0,
    offsetHeight: 40,
    isConnected: true,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    querySelector: () => null,
    querySelectorAll: () => [],
    closest: () => null,
    contains: () => false,
    matches: () => false,
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 0, height: 0 }),
    focus() {},
    scrollIntoView() {},
    animate() {},
    addEventListener() {},
    setAttribute() {},
    append() {},
    ...datos,
  };
  return new Proxy(base, {
    get: (o, k) => (k in o ? o[k] : undefined),
    set: (o, k, v) => {
      o[k] = v;
      return true;
    },
  });
}

export async function abrirPantalla(e: ReturnType<typeof escenario>, vista = 'panel') {
  const ids = new Map<string, any>();
  const oyentes: Record<string, ((ev: unknown) => void)[]> = {};
  const pendientes = new Set<Promise<unknown>>();
  const app = elemento();
  const mensaje = elemento();
  const red = elemento();
  ids.set('app', app);
  ids.set('mensaje', mensaje);
  ids.set('red', red);
  const menu = elemento();
  ids.set('menu-e', menu);
  const porId = (id: string) => ids.get(id) ?? (app.innerHTML.includes(`id="${id}"`) ? elemento({ id }) : null);
  const escuchar = (t: string, f: (ev: unknown) => void) => void (oyentes[t] ??= []).push(f);
  const pedir = (ruta: string, o: { method?: string; body?: string } = {}) => {
    const p = e.pedir(o.method ?? 'GET', ruta.replace('/api', ''), o.body ? JSON.parse(o.body) : undefined).then(r => ({
      ok: r.status < 400,
      status: r.status,
      json: async () => r.json,
      text: async () => JSON.stringify(r.json),
    }));
    pendientes.add(p);
    return p;
  };
  const cuerpo = elemento();
  const mundo: Record<string, unknown> = {
    console,
    Intl,
    Date,
    Math,
    JSON,
    URL,
    Blob,
    AbortSignal,
    performance,
    setTimeout,
    clearTimeout,
    fetch: pedir,
    localStorage: {},
    innerWidth: 1280,
    innerHeight: 800,
    devicePixelRatio: 1,
    location: { hash: '#' + vista },
    history: { pushState() {} },
    document: {
      hidden: false,
      title: '',
      body: cuerpo,
      documentElement: elemento(),
      activeElement: null,
      addEventListener: escuchar,
      getElementById: porId,
      createElement: () => elemento(),
      querySelector: (s: string) =>
        s.startsWith('#') && !s.includes(' ')
          ? porId(s.slice(1))
          : s === '.fondo' || s === '.hoja' || s.startsWith('[data-isla=')
            ? elemento()
            : null,
      querySelectorAll: () => [],
    },
    addEventListener() {},
    scrollTo() {},
    print() {},
    matchMedia: () => ({ matches: true, addEventListener() {} }),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    getComputedStyle: () => ({}),
    EventSource: class {
      addEventListener() {}
      close() {}
    },
    ResizeObserver: class {
      observe() {}
    },
  };
  mundo.window = mundo;
  vm.createContext(mundo);
  for (const g of guiones) vm.runInContext(g.codigo, mundo, { filename: g.nombre });
  const calma = async () => {
    for (let i = 0; i < 12; i++) {
      await Promise.all(pendientes);
      await new Promise(r => setTimeout(r, 0));
    }
  };
  await calma();
  const html = () => (app.innerHTML + menu.innerHTML) as string;
  const texto = () =>
    html()
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ');
  /** Los botones dibujados, con sus datos, tal como los recibe el manejador de clics. */
  const botones = () =>
    [...html().matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map(([, atributos = '', dentro = '']) => {
      const dataset: Record<string, string> = {};
      for (const [, k = '', v = ''] of atributos.matchAll(/\sdata-([\w-]+)(?:="([^"]*)")?/g))
        dataset[k.replace(/-(\w)/g, (_, x: string) => x.toUpperCase())] = v;
      return {
        dataset,
        id: /\sid="([^"]+)"/.exec(atributos)?.[1] ?? '',
        texto: dentro
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim(),
        apagado: /\s(aria-)?disabled/.test(atributos),
      };
    });
  const pulsar = async (cual: (b: ReturnType<typeof botones>[number]) => boolean) => {
    const b = botones().find(x => !x.apagado && cual(x));
    if (!b) throw new Error('No está ese botón. En pantalla: ' + texto().slice(0, 400));
    const el = elemento({ id: b.id, dataset: { ...b.dataset }, textContent: b.texto });
    el.getAttribute = () => null;
    const enMenu = menu.innerHTML.includes(`data-id="${b.dataset.id}" data-estado="${b.dataset.estado}"`);
    el.closest = (s: string) => (s.includes('button') ? el : s === '#menu-e' && enMenu ? menu : null);
    for (const f of oyentes.click ?? []) f({ target: el, preventDefault() {} });
    await calma();
    return el;
  };
  const evaluar = (c: string) => vm.runInContext(c, mundo);
  const ir = async (v: string) => {
    evaluar(`location.hash = '#${v}'; ir()`);
    await calma();
  };
  return {
    html,
    texto,
    botones,
    pulsar,
    ir,
    evaluar,
    calma,
    mensaje: () =>
      String(mensaje.innerHTML)
        .replace(/<[^>]+>/g, ' ')
        .trim(),
  };
}
