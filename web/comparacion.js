// Comparación por períodos en Jefatura: selector, variación contra el período anterior, curvas y mapa de calor.
const PERIODO = { hoy: 'Hoy', tres: '3 días', semana: 'Semana', mes: 'Mes', ano: 'Año' };
const IND = {};
const llaveI = () => {
  if (!conPasado()) V.per = 'hoy';
  return V.per + '|' + (V.jc || '');
};
const I = () => IND[llaveI()];
let fallo = false;
let otra = null;
/** Trae el período elegido. Solo redibuja si cambió algo. Si no llega, lo dice y vuelve a intentar: nunca queda en blanco. */
async function traerI(anima) {
  const k = llaveI();
  let t;
  try {
    const r = await fetch(`/api/comparacion?periodo=${V.per}&centro=${V.jc || ''}`, {
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) throw 0;
    t = await r.text();
  } catch {
    if (IND[k] || k !== llaveI() || !esJefa(V.vista) || V.vista === 'ofertas') return;
    clearTimeout(otra);
    otra = setTimeout(() => {
      if (esJefa(V.vista) && !I()) traerI(true);
    }, 4000);
    if (!fallo) {
      fallo = true;
      pintar();
    }
    return;
  }
  fallo = false;
  const igual = IND[k]?.firma === t;
  IND[k] = { ...JSON.parse(t), firma: t };
  if (k !== llaveI() || !esJefa(V.vista) || V.vista === 'ofertas' || (igual && !anima)) return;
  const f = document.activeElement?.id;
  pintar(f ? '#' + f : undefined);
  if (anima) animarJ();
}
// Una sola unidad de tiempo por pantalla: minutos si es poco, horas si es mucho.
// Un solo día se lee en minutos: así las partes suman exacto, sin redondeos.
const enHoras = () => conPasado() && I().total.agendado >= 1440;
const uT = () => (enHoras() ? 'h' : 'min');
const T = m => (enHoras() ? Math.round(m / 60) : m);
const unidadLarga = () => (enHoras() ? 'Horas' : 'Minutos');
/** Reparte el total redondeado entre sus partes, para que siempre sumen lo que dice la cifra. */
function partes(l) {
  const s = l.reduce((a, n) => a + n, 0);
  const u = enHoras() ? 60 : 1;
  const r = l.map(n => Math.floor(n / u));
  let f = T(s) - r.reduce((a, n) => a + n, 0);
  l.map((n, i) => [n / u - r[i], i])
    .sort((a, b) => b[0] - a[0])
    .forEach(([, i]) => {
      if (f-- > 0) r[i]++;
    });
  return r;
}
const perdidoDe = s => s.minFalto + s.minTarde + s.minPerdido;
const corto = (f, o) => mayus(fechaDe(f, o).replace('.', ''));
const tramoF = (a, b) =>
  a === b
    ? `el ${fechaDe(a, { weekday: 'long', day: 'numeric' })}`
    : a.slice(0, 7) === b.slice(0, 7)
      ? `del ${+a.slice(8)} al ${+b.slice(8)} de ${fechaDe(b, { month: 'long' })}`
      : `del ${fechaDe(a, { day: 'numeric', month: 'short' })} al ${fechaDe(b, { day: 'numeric', month: 'short' })}`;
function periodoTxt() {
  const i = I();
  if (!i) return '';
  if (V.per === 'hoy') return `Hoy, hasta las <span data-reloj>${reloj()}</span>`;
  return V.per === 'ano'
    ? 'Desde enero hasta hoy, frente a los mismos meses del año pasado'
    : mayus(tramoF(i.desde, i.hasta)) +
        (i.hayAntes
          ? `, frente a ${tramoF(...i.antes)}`.replace('a el ', 'al ').replace('frente a del', 'frente al período del')
          : '');
}
const queAntes = () => {
  const a = I().antes[0];
  return {
    hoy: dia(HOY) - dia(a) === 1 ? 'ayer a esta hora' : `el ${fechaDe(a, { weekday: 'long' })} a esta hora`,
    tres: 'los 3 días anteriores',
    semana: 'la semana pasada',
    mes: 'el mes pasado',
    ano: 'el año pasado',
  }[V.per];
};
/** Cada grupo con su tiempo perdido ya redondeado, de modo que la columna sume el total. */
const conPerdida = l => {
  const p = partes(l.map(perdidoDe));
  return l.map((x, i) => ({ ...x, perd: p[i] }));
};
const citasPerdidas = x => x.faltaron + x.tarde + x.perdidos;
const breve = () => ['hoy', 'tres'].includes(V.per);
/** ¿La diferencia es más que azar? Con `n` casos, lo normal es que varíen cerca de su raíz cuadrada; se pide el doble, y al menos 10 de cada 100. */
const importa = (n, m) => Math.abs(n - m) > 2 * Math.sqrt(n + m) && Math.abs(n - m) >= 0.1 * m;
/** Variación contra el período anterior. `sube` dice si subir es bueno (1), malo (-1) o indiferente (0); `casos`, las citas detrás de un tiempo. */
function cambio(a, p, sube, casos = [a, p], clara = importa(...casos)) {
  if (!I().hayAntes || p === null) return '<em></em>';
  const d = a - p;
  const q = queAntes();
  if (breve()) return `<em>${mayus(q)}: ${num1(p)}</em>`; // pocos casos: se informa, no se concluye
  if (!clara || !d) return `<em>Parecido ${`a ${q}`.replace('a el ', 'al ')}</em>`;
  return `<em class="${
    !sube ? '' : d * sube > 0 ? 'mejor' : 'peor'
  }">${ic(d > 0 ? 'M7 17L17 7M9 7h8v8' : 'M7 7l10 10M17 9v8H9', 13)}${num1(Math.abs(d))} ${d > 0 ? 'más' : 'menos'} que ${q}</em>`;
}
const cambioT = (f, g, sube) => cambio(T(f(I().total)), T(f(I().previo)), sube, [g(I().total), g(I().previo)]);
const esteP = () =>
  ({ hoy: 'Hoy', tres: 'Últimos 3 días', semana: 'Esta semana', mes: 'Este mes', ano: 'Este año' })[V.per];
// Los períodos se ven siempre. Sin días anteriores registrados, solo Hoy tiene datos: los demás quedan apagados, sin inventar nada.
const SIN_PASADO = 'Se activa cuando haya días anteriores registrados. El paquete trae la agenda desde el 16-12.';
const filtroJ = extra =>
  `<div class="herr pers">` +
  `<div class="seg ch" role="group" aria-label="Período">${Object.entries(PERIODO)
    .map(
      ([k, t]) =>
        `<button id="pe-${k}" data-per="${k}" aria-pressed="${k === V.per}" ${k === 'hoy' || conPasado() ? '' : `disabled title="${SIN_PASADO}"`}>${t}</button>`,
    )
    .join('')}</div>` +
  `${
    V.vista === 'informe' ? '' : extra || ''
  }${I()?.ejemplo ? '<span class="ejem">Historial de ejemplo, no son datos reales</span>' : ''}${
    V.vista === 'informe'
      ? extra || ''
      : `<button class="inf-b" id="informe" data-ir="informe">${ic(DIB.registro, 15)}Informe</button>`
  }</div>`;

// ── Curvas: este período y el anterior ──
/** Curva suave que nunca se pasa de los puntos: no inventa máximos. */
function curva(p) {
  const n = p.length;
  if (n < 2) return '';
  const m = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0]));
  const t = p.map((_, i) =>
    !i ? m[0] : i === n - 1 ? m[n - 2] : m[i - 1] * m[i] <= 0 ? 0 : (2 * m[i - 1] * m[i]) / (m[i - 1] + m[i]),
  );
  return (
    'M' +
    p[0] +
    p
      .slice(1)
      .map((q, i) => {
        const d = (q[0] - p[i][0]) / 3;
        return `C${p[i][0] + d},${p[i][1] + t[i] * d} ${q[0] - d},${q[1] - t[i + 1] * d} ${q}`;
      })
      .join('')
  );
}
const etiqueta = t =>
  V.per === 'ano'
    ? corto(t + '-01', { month: 'short' })
    : V.per === 'mes'
      ? String(+t.slice(8))
      : corto(t, { weekday: 'short' });
function evolucion(titulo, sub, f, g = (s, c) => s[c] && f(s[c])) {
  // Con pocos casos una curva sube y baja sin decir nada: bastan dos barras.
  if (breve())
    return barrasJ(titulo, sub, [
      { t: V.per === 'hoy' ? 'Hoy' : 'Últimos 3 días', n: f(I().total) },
      ...(I().hayAntes ? [{ t: mayus(queAntes()), n: f(I().previo), c: 'gris' }] : []),
    ]);
  const l = I().serie.map(s => ({ t: s.t, curso: s.curso, a: g(s, 'a'), p: g(s, 'p') }));
  const tope0 = Math.max(...l.flatMap(x => [x.a ?? 0, x.p ?? 0]), 1);
  const paso = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000].find(s => tope0 / s <= 4) || 1e4;
  const tope = Math.ceil(tope0 / paso) * paso;
  const x = i => (l.length < 2 ? 50 : (i / (l.length - 1)) * 100);
  const y = n => 100 - (n / tope) * 100;
  const pts = c => l.map((v, i) => (v[c] === null || v[c] === undefined ? null : [x(i), y(v[c])])).filter(Boolean);
  const salto = Math.ceil(l.length / 12);
  const A = pts('a');
  const u = A.at(-1);
  const abierto = l.some(v => v.curso) && A.length > 1;
  const firme = abierto ? A.slice(0, -1) : A;
  const q2 = queAntes();
  return carta(
    titulo,
    sub,
    `<div class="evo" role="img" aria-label="${titulo}. ${l
      .filter(v => v.a !== null)
      .map(v => `${etiqueta(v.t)}: ${v.a}`)
      .join(', ')}">` +
      `<div class="ejey">${Array.from(
        { length: tope / paso + 1 },
        (_, i) => `<span style="bottom:${((i * paso) / tope) * 100}%">${num1(i * paso)}</span>`,
      ).join('')}</div><div class="lienzo">` +
      `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="pa" d="${curva(pts('p'))}"/>` +
      `<path class="ac" pathLength="1" d="${curva(firme)}"/>${abierto ? `<path class="cu" d="M${A.at(-2)}L${u}"/>` : ''}</svg>${
        A.length < 13
          ? A.map(
              (p, i) =>
                `<i class="${abierto && i === A.length - 1 ? 'curso' : ''}" style="left:${p[0]}%;top:${p[1]}%"></i>`,
            ).join('')
          : u
            ? `<i class="${abierto ? 'curso' : ''}" style="left:${u[0]}%;top:${u[1]}%"></i>`
            : ''
      }${l
        .map(
          (v, i) =>
            `<div class="zona" style="left:${x(i)}%;width:${100 / Math.max(1, l.length - 1)}%">` +
            `<p class="${i > l.length * 0.7 ? 'izq' : ''}">` +
            `<b>${V.per === 'ano' ? corto(v.t + '-01', { month: 'long' }) : diaDe(v.t).c}</b>${
              v.a === null ? '' : `<span>${v.curso ? 'Hasta ahora' : 'Este período'}<b>${num1(v.a)}</b></span>`
            }${v.p === null ? '' : `<span>Anterior<b>${num1(v.p)}</b></span>`}</p></div>`,
        )
        .join('')}</div>` +
      `<div class="ejex">${l.map((v, i) => (i % salto ? '' : `<span style="left:${x(i)}%">${etiqueta(v.t)}</span>`)).join('')}</div></div>` +
      `<p class="ley lin"><span class="a">${esteP()}</span>${I().hayAntes ? `<span class="b">${mayus(q2)}</span>` : ''}${
        abierto ? `<span class="c">${V.per === 'ano' ? 'Mes' : 'Día'} en curso</span>` : ''
      }</p>`,
  );
}

// ── Mapa de calor: qué día y a qué hora ──
function mapa() {
  const { calor: c, critico: k } = I();
  const D = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
  const H = [...new Set(Object.keys(c).map(x => +x.split('-')[1]))].sort((a, b) => a - b);
  const v = (d, h) => c[`${d}-${h}`]?.perdido || 0;
  const hr = m => Math.round(m / 60);
  const max = Math.max(...D.flatMap((_, d) => H.map(h => v(d, h))), 1);
  const frase = {
    hora: () => `El momento más crítico es el <b>${D[k.d].toLowerCase()} a las ${k.h}:00</b>.`,
    franja: () => `A las <b>${k.h}:00</b> es cuando más se pierde, sumando todos los días.`,
    dia: () => `El <b>${D[k.d].toLowerCase()}</b> es el día en que más se pierde. Ninguna hora destaca por sí sola.`,
    nada: () => 'Ningún día ni hora destaca con claridad.',
    faltan: () => 'Todavía hay pocas citas para ver un patrón.',
  }[k.tipo]();
  return carta(
    'Cuándo se pierde más',
    'Horas perdidas en los últimos 3 meses, según el día y la hora',
    `<p class="peak">${frase}</p>${
      k.tipo === 'faltan'
        ? ''
        : `<div class="mapa" style="--n:${H.length}" role="table" aria-label="Horas perdidas por día y hora"><div role="row">` +
          `<span role="columnheader"></span>${H.map(h => `<span role="columnheader">${h}</span>`).join('')}</div>${D.map(
            (t, d) =>
              `<div role="row"><span role="rowheader">${t.slice(0, 3)}` +
              `<s>${t.slice(3)}</s></span>${H.map(
                (h, i) =>
                  `<i role="cell" style="--c:${6 + (v(d, h) / max) * 74}%;--i:${
                    d + i
                  }" title="${t} a las ${h}: ${hr(v(d, h))} h">${hr(v(d, h))}</i>`,
              ).join('')}</div>`,
          ).join('')}</div>`
    }`,
  );
}
/** La parte que se pierde, dicha como una persona: 1 de cada tantas. */
function unaDeCada() {
  const { total: a, previo: p, hayAntes } = I();
  const cada = s => (perdidoDe(s) ? Math.max(1, Math.round(s.agendado / perdidoDe(s))) : 0);
  const l = [
    [esteP(), cada(a), 'mal'],
    ...(hayAntes ? [[mayus(queAntes()), cada(p), '']] : []),
    ['Punto de partida', Math.round(100 / PUNTO_PARTIDA), ''],
  ];
  return carta(
    'Qué parte se pierde',
    'De las horas agendadas',
    `<p class="peak">${l[0][1] ? `Se pierde <b>1 de cada ${l[0][1]} horas</b>.` : 'No se ha perdido tiempo.'}</p>` +
      `<ul class="cada">${l
        .map(
          ([t, n, c]) =>
            `<li><p><span>${t}</span><b>${n ? `1 de cada ${n}` : 'Nada'}</b></p>` +
            `<div class="${c}" aria-hidden="true">${'<i></i>'.repeat(Math.min(n || 1, 30))}</div></li>`,
        )
        .join('')}</ul>`,
  );
}

/** Al entrar o cambiar de período: las cifras cuentan y las curvas se dibujan. */
function animarJ() {
  if (quieto.matches) return;
  const m = q('.jefat');
  if (!m) return;
  m.classList.add('anima');
  setTimeout(() => m.classList.remove('anima'), 1300);
  qq('.jefat [data-n]').forEach(e => {
    const n = +e.dataset.n;
    const t0 = performance.now();
    const paso = t => {
      if (!e.isConnected) return;
      const f = Math.min(1, (t - t0) / 650);
      e.textContent = num1(Math.round(n * (1 - (1 - f) ** 3)));
      if (f < 1) requestAnimationFrame(paso);
    };
    if (n > 3) requestAnimationFrame(paso);
  });
}
