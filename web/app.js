// Pantallas. Las decisiones viven en reglas.js; aquí solo se muestran y se piden.
const $ = id => document.getElementById(id);
const q = s => document.querySelector(s);
const qq = s => [...document.querySelectorAll(s)];
const V = {
  vista: 'inicio',
  per: Object.hasOwn(PERIODO, localStorage.periodo) ? localStorage.periodo : 'semana',
  dia: '',
  centro: '',
  box: null,
  sel: null,
  cupo: null,
  asis: 0,
  hora: null,
  fcita: 'todas',
  prof: '',
  esp: null,
  pac: null,
  busca: '',
  listo: null,
  todas: false,
  abre: {},
  quien: localStorage.quien || 'Secretaria 1',
};
let tAviso;

const cita = id => E.citas.find(c => c.id === id);
const cupoId = id => E.cupos.find(k => k.id === id);
const cupoDe = id => E.cupos.find(k => k.cita === id);
const vencido = k => !k.tomado && momento(k) <= AHORA;
const abiertos = centro => E.cupos.filter(k => !k.tomado && !vencido(k) && (!centro || k.centro === centro));
const fila = k => filaPara(k, E.espera, E.citas, E.ofertas);
const pendiente = c => ['agendada', 'confirmada'].includes(c.estado);
const tarde = c => pendiente(c) && momento(c) < AHORA;
const faltas = pac => faltasRecientes(FALTAS[pac] || [], HOY);
const riesgo = c => faltas(c.pac) >= FALTAS_RIESGO;
const falta = c => momento(c) - AHORA;
const diasEspera = f => dia(HOY) - dia(f);
const diaDe = f => DIAS.find(d => d.f === f) || unDia(f);
const cuando = c => (c.fecha === HOY ? '' : diaDe(c.fecha).c + ', ') + c.hora;
const enCuanto = c => {
  const m = falta(c);
  return c.fecha !== HOY ? diaDe(c.fecha).c : m < 120 ? `en ${m} min` : `en ${Math.floor(m / 60)} h`;
};
const reloj = () => hhmm(AHORA);
const num = p => p.replace('PAC-', '');
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const esc = t => String(t).replace(/[&<>"']/g, m => `&#${m.charCodeAt(0)};`);
const icono = (d, n = 24, v = 34, g = 2) =>
  `<svg width="${n}" height="${n}" viewBox="0 0 ${v} ${v}" fill="none" stroke="currentColor" stroke-width="${g}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
  `<path d="${d}"/></svg>`;
const LUPA = icono('M12.500 12.500L17 17M8.500 14a5.500 5.500 0 1 0 0-11 5.500 5.500 0 0 0 0 11z', 18, 20, 1.7);

/** Una celda del archivo: entre comillas, y sin que la planilla la tome por una fórmula. */
const celda = x =>
  `"${String(x)
    .replace(/^[=+\-@\t\r]/, "'$&")
    .replaceAll('"', '""')}"`;

/** El registro completo, también lo anulado, con cuándo y quién. */
const csvOfertas = () =>
  [
    // prettier-ignore
    ['cupo', 'fecha', 'paciente', 'respuesta', 'registrada el', 'hora', 'registro', 'anulada el', 'hora de anulación', 'anuló'],
    ...E.ofertas.map(o => {
      const k = cupoId(o.cupo);
      const x = o.anulada;
      return [
        `${k.esp} ${k.hora}`,
        k.fecha,
        o.pac,
        o.resp,
        o.fecha,
        o.hora,
        o.quien,
        ...(x ? [x.fecha, x.hora, x.quien] : ['', '', '']),
      ];
    }),
  ]
    .map(f => f.map(celda).join(';'))
    .join('\n');

// ───────── Acceso ─────────
function vAcceso() {
  return (
    `<main class="acceso"><canvas id="anillo" aria-hidden="true"></canvas>` +
    `<section>${titulos()}<h1 class="solo-voz">Dilithium Health</h1>` +
    `<button class="entrar" id="entrar" data-ir="panel">Ingresar</button></section><footer>` +
    `<span>Prototipo con datos ficticios</span></footer></main>`
  );
}

// ───────── Secretaría ─────────
const MENU = {
  sec: {
    Hoy: { panel: ['Panel', 'casa'], citas: ['Citas', 'lista'], hoy: ['Boxes', 'boxes'] },
    Cupos: { cupos: ['Ofrecer', 'cupos'], espera: ['Lista de espera', 'fila'], registro: ['Registro', 'registro'] },
    Personas: { pacientes: ['Pacientes', 'persona'], recordar: ['Recordatorios', 'mensaje'] },
  },
  jef: {
    Centro: { jefa: ['Resumen', 'barras'] },
    Indicadores: {
      jhoras: ['Horas', 'reloj'],
      jcupos: ['Cupos', 'cupos'],
      jasis: ['Asistencia', 'persona'],
      jespera: ['Lista de espera', 'fila'],
    },
    Detalle: { jesp: ['Especialidades', 'boxes'], ofertas: ['Historial', 'registro'] },
  },
};
const ic = (d, n = 20) => icono(d, n, 24, 1.8);
const esJefa = v => Object.values(MENU.jef).some(o => Object.hasOwn(o, v)) || v === 'informe';
const DIB = {
  check: 'M5 12.500l4.500 4.500L19 7.500',
  cruz: 'M7 7l10 10M17 7L7 17',
  vuelta: 'M5 12a7.500 7.500 0 1 0 2.200-5.300L5 9M5 4.500V9h4.500',
  alerta: 'M12 4.500l8.500 15h-17zM12 10.500v4M12 17h.01',
  reloj: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.500v5l3.500 2',
  mensaje:
    'M6 5h12a2 2 0 0 1 2 2v7.500a2 2 0 0 1-2 2h-6.500L7.500 20v-3.500H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM8.500 9.500h7M8.500 12.500h4',
  lista: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  fila: 'M5 5h14M5 10h10M5 15h7M5 20h4',
  persona: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 21c.7-4 3.600-6 7.500-6s6.800 2 7.500 6',
  casa: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z',
  barras: 'M5 20V10M12 20V4M19 20v-7',
  bajar: 'M12 4v11M7 10.500l5 5 5-5M5 20h14',
  boxes: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  cupos: 'M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM8 3v5M16 3v5M12 11v6M9 14h6',
  campana: 'M6 16v-5a6 6 0 0 1 12 0v5l1.500 2h-15zM10 21h4',
  registro: 'M6 3h9l4 4v14H6zM9.500 12h6M9.500 16h6',
  lupa: 'M15.500 15.500L20 20M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13z',
};
// Equipo (inventado): cada oferta queda a nombre de quien está en turno.
const EQUIPO = [
  ['Secretaria 1', 0, '08:00', '14:00'],
  ['Secretaria 2', 0, '11:00', '17:00'],
  ['Secretaria 3', 1, '08:00', '14:00'],
  ['Secretaria 4', 1, '11:00', '17:00'],
].map(([id, n, de, a], i) => ({
  id,
  ini: 'S' + (i + 1),
  get centro() {
    return Object.keys(CENTROS)[n];
  },
  de,
  a,
}));
function turno(p) {
  const m = AHORA - dia(HOY) * 1440;
  return m < enMin(p.de)
    ? [`Entra a las ${p.de}`, '']
    : m >= enMin(p.a)
      ? ['Terminó su turno', '']
      : [`En turno hasta las ${p.a}`, 'on'];
}
function persona(j) {
  if (j)
    return '<div class="yo2"><div class="tarj fijo"><i>JC</i><span><b>Jefa del centro</b>Ambos centros</span></div></div>';
  const y = EQUIPO.find(p => p.id === V.quien);
  const hechas = E.ofertas.filter(o => o.quien === y.id && !o.anulada);
  const rec = hechas.filter(o => o.resp === 'Aceptó').length;
  const hoy = hechas.length
    ? `${plural(hechas.length, 'llamada', 'llamadas')}, ${plural(rec, 'cupo', 'cupos')}`
    : 'Sin llamadas hoy';
  const cara = p => `<i class="${turno(p)[1]}">${p.ini}</i>`;
  return (
    `<div class="yo2 ${V.equipo ? 'abre' : ''}"><div class="equipo" id="equipo" ${V.equipo ? '' : 'inert'}>` +
    `<div>${EQUIPO.filter(p => p !== y && p.centro === y.centro)
      .map(
        p =>
          `<button id="eq-${p.ini}" data-quien="${p.id}">${cara(p)}<span>` +
          `<b>${p.id}</b>${turno(p)[1] ? CENTROS[p.centro] : turno(p)[0]}</span></button>`,
      )
      .join('')}</div></div>` +
    `<button class="tarj" id="yo" data-equipo aria-expanded="${!!V.equipo}" aria-controls="equipo" aria-label="${y.id}, cambiar de secretaria">${cara(y)}` +
    `<span><b>${y.id}</b>${V.equipo ? hoy : CENTROS[y.centro]}</span>${ic('M7 14l5-5 5 5', 16)}</button></div>`
  );
}
// En celular la barra muestra lo de cada hora; el resto está en Más.
const OTRAS = ['espera', 'registro', 'pacientes', 'recordar', 'jespera', 'jesp', 'ofertas'];
function abrirOtras(si) {
  const r = q('.riel');
  if (!r || !$('otras')) return;
  r.classList.toggle('ver-otras', si);
  $('hoja-otras').inert = !si;
  $('otras').setAttribute('aria-expanded', si);
}
// Conexión con el servidor. El estado vive en <body>, así no se pierde al redibujar.
const LED =
  '<span class="led" title="Conexión con el servidor"><i></i><span class="con">En línea</span><span class="sin">Sin conexión</span></span>';
/** Avanzar y +30 min, junto a la hora. A las 17:00 termina la jornada y se apagan. */
const controlesHora = () => {
  const fin = !E.corre && AHORA % 1440 >= JORNADA.hasta;
  return fin
    ? '<span class="fin-j">Jornada terminada</span><button class="pausa1" id="reinicio" data-reinicio>Reiniciar</button>'
    : `<button class="pausa1" id="pausa" data-pausa aria-pressed="${E.corre}">${E.corre ? 'Pausar' : 'Avanzar'}</button>` +
        `<button class="pausa1" id="mas30" data-mas30>+30 min</button>`;
};
const AYUDA_HORA =
  'Hora de la demo. Parte el 16-12-2026 a las 12:00, la fecha de referencia del paquete. Puedes adelantarla hasta las 17:00.';
const horaViva = () =>
  `<div class="ahora" title="${AYUDA_HORA}">${LED}<time><span>` +
  `<i>${mayus(fechaDe(HOY, { weekday: 'short' }).replace('.', ''))} </i>${+HOY.slice(8)} ${fechaDe(HOY, {
    month: 'short',
  }).replace('.', '')}</span>` +
  `<b data-reloj>${reloj()}</b></time><span class="ctl-h" id="ctl-h">${controlesHora()}</span></div>`;
function menu() {
  const j = esJefa(V.vista);
  return (
    `<aside class="riel"><nav aria-label="Secciones">${Object.entries(MENU[j ? 'jef' : 'sec'])
      .map(
        ([g, o]) =>
          `<div><p>${g}</p>${Object.entries(o)
            .map(
              ([k, [t, i]]) =>
                `<button id="v-${k}" data-ir="${k}" ${k === V.vista ? 'aria-current="page"' : ''}>${ic(DIB[i], 18)}` +
                `<span>${t}</span></button>`,
            )
            .join('')}</div>`,
      )
      .join('')}` +
    `<button id="otras" data-otras aria-expanded="false" aria-controls="hoja-otras" class="${
      OTRAS.includes(V.vista) ? 'aqui' : ''
    }">${ic('M5 12h.01M12 12h.01M19 12h.01', 18)}<span>Más</span></button></nav>` +
    `<div class="otras" id="hoja-otras" inert>${Object.values(MENU[j ? 'jef' : 'sec'])
      .flatMap(o => Object.entries(o))
      .filter(([k]) => OTRAS.includes(k))
      .map(
        ([k, [t, i]]) =>
          `<button data-ir="${k}" ${k === V.vista ? 'aria-current="page"' : ''}>${ic(DIB[i], 18)}${t}</button>`,
      )
      .join('')}</div>${persona(j)}</aside>` +
    `<header class="sup"><div class="lado"><div class="seg area-s" role="group" aria-label="Área">` +
    `<button id="sw-sec" data-ir="${j ? V.ultima || 'panel' : V.vista}" aria-pressed="${!j}">Secretaría</button>` +
    `<button id="sw-jef" data-ir="jefa" aria-pressed="${j}">Jefatura</button></div>` +
    (j
      ? `</div>${horaViva()}<div class="lado der">${centrosJefa()}`
      : `<div class="buscar">${LUPA}<input id="buscar" type="search" placeholder="${
          innerWidth <= 640 ? 'Buscar' : 'Paciente o profesional'
        }" aria-label="Buscar paciente o profesional" autocomplete="off"><div id="hallazgos"></div></div></div>${horaViva()}` +
        `<div class="lado der">${centros()}${campana()}`) +
    `<button class="redondo salir2" id="salir" data-ir="inicio" aria-label="Salir" title="Salir">${ic(
      'M14 7l5 5-5 5M19 12H9M10 4H5v16h5',
      16,
    )}</button></div></header>`
  );
}
const TITULO = {
  panel: 'Hoy',
  hoy: 'Boxes',
  citas: 'Citas',
  espera: 'Lista de espera',
  pacientes: 'Pacientes',
  cupos: 'Ofrecer cupo',
  recordar: 'Recordatorios',
  registro: 'Registro de ofertas',
  jefa: 'Resumen',
  jhoras: 'Horas perdidas',
  jcupos: 'Cupos',
  jasis: 'Asistencia',
  jespera: 'Lista de espera',
  jesp: 'Especialidades',
  informe: 'Informe',
  ofertas: 'Historial de ofertas',
};
const centros = () =>
  `<div class="seg" role="group" aria-label="Centro">${Object.entries(CENTROS)
    .map(([k, t]) => `<button id="ce-${k}" data-centro="${k}" aria-pressed="${k === V.centro}">${t}</button>`)
    .join('')}</div>`;
const cabecera = () =>
  `<header class="titular">` +
  `<h1>${TITULO[V.vista]}</h1>${
    esJefa(V.vista)
      ? `<p>${V.vista === 'ofertas' ? 'Ambos centros' : periodoTxt()}</p>`
      : `<p>${['hoy', 'citas'].includes(V.vista) ? diaDe(V.dia).l : diaDe(HOY).l}${
          V.vista === 'citas' && V.prof
            ? (p =>
                `. ${p.esp}, ${p.id}, box ${[...new Set(vigentes(c => c.prof === p.id).map(c => c.box))].join(' y ') || p.box}`)(
                PROFESIONALES.find(p => p.id === V.prof),
              )
            : ''
        }</p>`
  }</header>`;
const seccion = t => `<header class="sec2"><h2>${t}</h2></header>`;
const tecla = (k, t, d, si) =>
  `<button class="boton ${si ? 'si' : ''}" ${d} data-tecla="${k.toLowerCase()}" title="Tecla ${k}">${t}</button>`;
const ACCION = {
  confirmada: ['Confirmar', 'C'],
  llego: ['Llegó', 'L'],
  atendida: ['Marcar atendida', 'T'],
  no_asistio: ['No asistió', 'F'],
  cancelada: ['Cancelar cita', 'X'],
};
// "No asistió" se ofrece solo cuando la hora ya pasó; "Llegó" y "Atendida", solo el día de la cita.
const acciones = c =>
  CAMBIOS[c.estado]
    .filter(e => !antesDeSuHora(c, e, AHORA) && !antesDeSuDia(c, e, AHORA))
    .sort(
      (a, b) =>
        ['confirmada', 'llego', 'atendida', 'no_asistio', 'cancelada'].indexOf(a) -
        ['confirmada', 'llego', 'atendida', 'no_asistio', 'cancelada'].indexOf(b),
    );
function razon(aptos) {
  const [a, b] = aptos;
  const desde = new Intl.DateTimeFormat('es-CL', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    ...(a.desde.slice(0, 4) === HOY.slice(0, 4) ? {} : { year: 'numeric' }),
  }).format(new Date(a.desde + 'T00:00:00Z'));
  return (
    `Prioridad ${a.prio.toLowerCase()}, espera desde el ${desde}. ` +
    (!b
      ? 'Es la única persona disponible.'
      : a.prio !== b.prio
        ? 'Nadie más disponible tiene esa prioridad.'
        : a.desde !== b.desde
          ? `Tiene la misma prioridad que <span>${b.pac}</span>, pero espera desde antes.`
          : `Empata con <span>${b.pac}</span>; se usa el orden del código.`)
  );
}

// Un box puede tener varios profesionales en distintos horarios, y un profesional puede usar más de un box: manda lo que dice cada cita.
const vigentes = f =>
  E.citas
    .filter(c => c.fecha === V.dia && c.centro === V.centro && f(c) && !(cupoDe(c.id) || {}).tomado)
    .sort((a, b) => momento(a) - momento(b));
const deBox = b => vigentes(c => String(c.box) === String(b));
const boxesCentro = () =>
  [...new Set([...PROFESIONALES, ...E.citas].filter(x => x.centro === V.centro).map(x => x.box))].sort((a, b) => a - b);
/** Los profesionales de un box ese día, en orden de llegada y con su horario. Sin citas, los que lo tienen asignado. */
function turnosBox(b) {
  const r = [];
  for (const c of deBox(b)) {
    const x = r.find(x => x.prof === c.prof);
    const fin = momento(c) + c.dur;
    if (x) x.hasta = Math.max(x.hasta, fin);
    else r.push({ prof: c.prof, esp: c.esp, desde: momento(c), hasta: fin });
  }
  return r.length
    ? r
    : PROFESIONALES.filter(p => p.centro === V.centro && p.box === +b).map(p => ({ prof: p.id, esp: p.esp }));
}
/** Quién ocupa el box en este momento; si no hay nadie, quien sigue, y si ya terminó el día, el último. */
const turnoAhora = (b, c) => {
  const l = turnosBox(b);
  return l.find(x => c && x.prof === c.prof) || l.find(x => x.hasta > AHORA) || l.at(-1) || { prof: '', esp: '' };
};
// En consulta: llegó, ya es su hora y aún no se marca atendida. R1 no tiene un estado propio para esto.
const enConsulta = c => c.fecha === HOY && c.estado === 'llego' && falta(c) <= 0;
const libre = c => {
  const k = cupoDe(c.id);
  return k && !k.tomado && !vencido(k);
};

// Hoy: lo urgente, los boxes y la agenda. Cada ficha se explica con su dibujo.
const delDia = () =>
  E.citas
    .filter(c => c.centro === V.centro && c.fecha === HOY && !(cupoDe(c.id) || {}).tomado)
    .sort((a, b) => momento(a) - momento(b) || a.box - b.box);
const ocupada = c => c.estado !== 'cancelada';
// Estado: los cuatro grupos siempre suman el total de citas.
function estadoDia(l) {
  const v = l.filter(ocupada);
  const n = f => v.filter(f).length;
  const g = [
    ['Atendidas', n(c => c.estado === 'atendida'), 'at'],
    ['En sala', n(c => c.estado === 'llego'), 'sa'],
    ['Por llegar', n(pendiente), 'po'],
    ['No asistió', n(c => c.estado === 'no_asistio'), 'no'],
  ];
  const T = v.length || 1;
  const L = Math.PI * 88;
  let x = 0;
  const arcos = g
    .filter(i => i[1])
    .map(([, k, cl]) => {
      const w = (k / T) * L;
      const d = `<path class="${cl}" d="M22 112a88 88 0 0 1 176 0" stroke-dasharray="${Math.max(w - 5, 0)} ${L}" stroke-dashoffset="${-x}"/>`;
      x += w;
      return d;
    })
    .join('');
  return (
    `<header><b>Estado del día</b></header>` +
    `<svg class="arco" viewBox="0 0 220 124" role="img" aria-label="${g.map(i => i[0] + ' ' + i[1]).join(', ')}"><defs>` +
    `<pattern id="raya" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">` +
    `<rect width="7" height="7" fill="#F3EAF6"/>` +
    `<rect width="3" height="7" fill="#C9A4D4"/></pattern></defs><path class="base" d="M22 112a88 88 0 0 1 176 0"/>${arcos}` +
    `<text x="110" y="100">${v.length}</text><text x="110" y="119" class="pie">citas</text></svg>` +
    `<ul class="ley2">${g
      .map(([t, k, cl]) => `<li><i class="${cl}"></i>${t}<b class="${cl === 'no' && k ? 'falto' : ''}">${k}</b></li>`)
      .join('')}</ul>`
  );
}
// El día por hora: una sola columna destacada, la hora elegida.
function elDia(l) {
  const ahora = Math.floor((AHORA - dia(HOY) * 1440) / 60);
  const H = [8, 9, 10, 11, 12, 13, 14, 15, 16];
  const de = h => l.filter(c => Math.floor(enMin(c.hora) / 60) === h && ocupada(c));
  const max = Math.max(...H.map(h => de(h).length), 1);
  const sel = V.hora ?? ahora;
  const v = de(sel);
  const hechas = v.filter(c => !pendiente(c)).length;
  return (
    `<header><b>Citas por hora</b><span>${sel}:00, ${hechas} de ${v.length} ya llegaron</span></header>` +
    `<div class="gra">${H.map(h => {
      const x = de(h);
      const n = x.filter(c => !pendiente(c)).length;
      const lib = l.some(c => Math.floor(enMin(c.hora) / 60) === h && libre(c));
      return (
        `<button id="h-${h}" data-hora="${h}" aria-pressed="${h === sel}" aria-label="${h}:00, ${x.length} citas${
          lib ? ', un cupo libre' : ''
        }">` +
        `<span style="height:${(x.length / max) * 100}%"><i style="height:${x.length ? (n / x.length) * 100 : 0}%"></i>${lib ? '<u></u>' : ''}</span>` +
        `<b>${h}</b></button>`
      );
    }).join('')}</div>`
  );
}
function listaBoxes() {
  V.dia = HOY;
  const bs = boxesCentro();
  // Cada línea responde qué pasa ahora en ese box, con palabras: quién está, quién falta, cuándo sigue o si ya terminó.
  const ahora = (l, d) => {
    const en = l.find(enConsulta);
    const t = l.find(tarde);
    const s = l.find(c => c.estado === 'llego');
    const g = l.find(c => pendiente(c) && falta(c) >= 0);
    return en
      ? ['ve', en.pac, '']
      : s
        ? ['ve', s.pac, '']
        : t
          ? ['am', t.pac, `${enHm(AHORA - momento(t))} tarde`]
          : g
            ? ['', '', `Sigue ${g.hora}`]
            : ['fin', '', l.length ? 'Terminó' : 'Sin citas'];
  };
  // Un mapa del centro: cada box siempre en su lugar, con su número y una sola palabra. El resto se ve al pasar por encima o al abrirlo.
  const n1 = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const casilla = n => {
    const l = deBox(n).filter(c => c.estado !== 'cancelada');
    const [k, quien, que] = ahora(l);
    const sigue = l.find(c => pendiente(c) && falta(c) >= 0);
    const d = turnoAhora(n, l.find(enConsulta) || l.find(tarde) || sigue);
    const cuenta = e => l.filter(c => c.estado === e).length;
    const at = cuenta('atendida');
    const no = cuenta('no_asistio');
    const dice = quien || (sigue ? sigue.hora : l.length ? 'Listo' : 'Libre');
    const largo = quien
      ? `${quien}${k === 'am' ? `, ${que}` : l.some(enConsulta) ? ', en consulta' : ', ya llegó y espera su hora'}`
      : sigue
        ? `sigue a las ${sigue.hora}`
        : l.length
          ? 'terminó por hoy'
          : 'sin citas hoy';
    return (
      `<li><button id="b-${n}" data-box="${n}" class="${k || 'sig'}" aria-label="Box ${n}, ${d.esp}, ${largo}" ` +
      `title="${turnosBox(n)
        .map(x => `${x.esp}, ${x.prof}`)
        .join(
          '. ',
        )}. ${n1(at, 'atendida', 'atendidas')}, ${n1(no, 'no llegó', 'no llegaron')}, ${l.length - at - no} por atender">` +
      `<b>Box ${n}</b><span>${dice}</span></button></li>`
    );
  };
  return (
    `<header><b>Boxes</b></header>` +
    (bs.length
      ? `<ul class="mapa-b">${bs.map(casilla).join('')}</ul>`
      : '<p class="vacio">Este centro aún no tiene agenda cargada.</p>')
  );
}
// Solo cantidades: el detalle de cada caso vive en el Asistente o en el Monitor, nunca en los dos.
function cifras(l) {
  const k = abiertos(V.centro).length;
  const rec = E.cupos.filter(x => x.centro === V.centro && x.tomado).length;
  const t = l.filter(tarde);
  const p = l.filter(c => c.estado === 'agendada' && falta(c) > 0);
  const r = p.filter(riesgo).length;
  const x = (t, n, cl, d, ir) =>
    `<button class="kpi" data-ir="${ir}"><span>${t}</span><strong class="${n ? '' : 'nada2'}">${n}</strong>` +
    `<p>${cl ? `<em class="${cl}">${d}</em>` : d}</p></button>`;
  return (
    x(
      'Cupos por ofrecer',
      k,
      '',
      k
        ? k === 1
          ? 'Hora cancelada por llenar'
          : 'Horas canceladas por llenar'
        : rec
          ? plural(rec, 'recuperado', 'recuperados')
          : 'Ninguna hora por llenar',
      'cupos',
    ) +
    x(
      'Sin llegar',
      t.length,
      t.length ? 'am' : '',
      t.length ? `hasta ${enHm(Math.max(...t.map(c => -falta(c))))} tarde` : 'Todos a tiempo',
      'citas',
    ) +
    x(
      'Por confirmar hoy',
      p.length,
      r ? 'mo' : '',
      r ? plural(r, 'podría faltar', 'podrían faltar') : p.length ? 'Nadie con faltas repetidas' : 'Todo confirmado',
      'recordar',
    )
  );
}
function vPanel() {
  V.dia = HOY;
  const l = delDia();
  return (
    `<main class="pagina tab"><h1 class="oculto">Hoy</h1><div class="f kpis" id="z-kpi">${cifras(l)}</div>` +
    `<section class="f asis" aria-label="Asistente"><header><b>Asistente</b><span>Toca la esfera</span></header>` +
    `<button class="esfera" id="esfera" data-resumen aria-label="Ver el resumen del momento">` +
    `<canvas id="holo" aria-hidden="true"></canvas></button>` +
    `<div id="z-asis">${asistente()}</div></section>${monitor()}<section class="f" id="z-estado">${estadoDia(l)}</section>` +
    `<section class="f dia3" id="z-dia">${elDia(l)}</section><section class="f" id="z-boxes">${listaBoxes()}</section></main>`
  );
}
// Un tono por especialidad, siempre el mismo en todas las pantallas. Solo acompaña: el nombre va escrito al lado.
const TONOS_E = [
  '226 78 124',
  '238 138 62',
  '62 168 96',
  '24 164 188',
  '150 88 222',
  '62 112 232',
  '190 150 40',
  '110 130 160',
];
const tonoDe = e =>
  TONOS_E[
    Math.max(0, [...new Set([...PROFESIONALES, ...E.espera].map(p => p.esp))].sort().indexOf(e)) % TONOS_E.length
  ];
// Boxes: quién está y quién sigue.
function tarjeta(b) {
  const l = deBox(b);
  const hoy = V.dia === HOY;
  const en = hoy && l.find(enConsulta);
  const t = hoy && l.find(tarde);
  const s = hoy && l.find(c => c.estado === 'llego');
  const sig = l.find(c => pendiente(c) && falta(c) >= 0);
  const n = l.filter(c => c.estado !== 'cancelada').length;
  const x = en || t || s;
  const pie = (en && t) || sig;
  const turnos = turnosBox(b);
  const d = turnoAhora(b, x || sig);
  const otros = turnos.filter(y => y.prof !== d.prof);
  const van = `${l.filter(c => c.estado === 'atendida').length} de ${plural(n, 'atendida', 'atendidas')}`;
  const [quien, det] = en
    ? [en.pac, van]
    : t
      ? [t.pac, `<span class="am">${enHm(AHORA - momento(t))} tarde</span>`]
      : s
        ? [s.pac, `Ya llegó, su cita es a las ${s.hora}`]
        : hoy
          ? ['Sin paciente', van]
          : [n ? plural(n, 'cita', 'citas') : 'Sin citas', sig ? `Desde las ${sig.hora}` : ''];
  return (
    `<button class="box" style="--e:${tonoDe(d.esp)}" id="b-${b}" data-box="${b}"><span class="rot">Box ${b}` +
    `<small>${d.esp}, ${d.prof}</small>${en ? '<em class="uso si">En consulta</em>' : ''}</span>` +
    `<strong>${quien}${x && riesgo(x) ? '<u>Riesgo de inasistencia</u>' : ''}</strong><span>${det}</span>` +
    `${
      otros.length
        ? `<span class="otros">${otros
            .map(
              o =>
                `${o.desde > AHORA ? `Desde las ${hhmm(o.desde)}` : 'Antes'}: ${o.prof}${o.esp === d.esp ? '' : `, ${o.esp}`}`,
            )
            .join('. ')}</span>`
        : ''
    }` +
    `<em>${
      hoy
        ? pie
          ? `<b>${pie.hora}</b>${pie.pac}${
              pie === t
                ? `<u class="am">${enHm(AHORA - momento(t))} tarde</u>`
                : riesgo(pie)
                  ? '<u>Riesgo de inasistencia</u>'
                  : ''
            }`
          : 'No quedan citas'
        : 'Ver su día'
    }</em></button>`
  );
}
const boxesDelDia = () =>
  boxesCentro()
    .filter(b => !V.area || turnosBox(b).some(t => t.esp === V.area))
    .map(tarjeta)
    .join('');
const botonNueva = () =>
  `<button class="nueva" id="nueva" data-nueva>${ic('M12 5v14M5 12h14', 15)}Agendar cita</button>`;
function vHoy() {
  return (
    `<main class="pagina">${cabecera()}<div class="herr">${segDias('cdia', V.dia)}${menuCal()}` +
    `${isla('farea', [['', 'Todas las áreas'], ...especialidades().map(e => [e, e])], V.area || '', 'Área')}${botonNueva()}</div>` +
    `<div class="boxes n3">${boxesDelDia()}</div></main>`
  );
}
// Cada estado tiene su signo y su color: se distinguen aunque no se perciba el color.
const estadoBox = c =>
  libre(c)
    ? ['libre', 'Por ofrecer']
    : enConsulta(c)
      ? ['consulta', 'En consulta']
      : tarde(c)
        ? ['tarde', c.fecha === HOY ? `${enHm(AHORA - momento(c))} tarde` : 'Sin cerrar']
        : [c.estado, ESTADOS[c.estado]];
const SIGNO = {
  atendida: 'M7 12.500l3.500 3.500L17 9',
  cancelada: 'M8 8l8 8M16 8l-8 8',
  no_asistio: 'M8 8l8 8M16 8l-8 8',
  libre: 'M12 7v10M7 12h10',
  tarde: 'M12 7v5.500l3 2',
};
const nodo = k => `<i class="nodo" aria-hidden="true">${SIGNO[k] ? icono(SIGNO[k], 14, 24, 2.4) : ''}</i>`;
/** El día del box en una franja: cada tramo mide lo que dura su cita. */
const franjaBox = l =>
  l.length
    ? `<div class="franja" aria-hidden="true">${l.map(c => `<i class="e-${estadoBox(c)[0]}" style="flex:${c.dur}"></i>`).join('')}</div>` +
      `<p class="van">${l.filter(c => c.estado === 'atendida').length} de ${plural(l.filter(c => c.estado !== 'cancelada').length, 'atendida', 'atendidas')}</p>`
    : '';
// Hoja lateral: el día de un box. Las acciones aparecen al elegir una cita.
/** Una cita abierta en la hoja del box: su ficha y los cambios de estado que R1 permite. */
function detalleDeCita(c, enRiesgo) {
  const ficha =
    `<button class="lk fch" data-ficha="${c.pac}">Ver ficha de ${c.pac}</button>` +
    (tipoDe(c) ? `<p>${tipoDe(c)}</p>` : '');
  const pasos = acciones(c);
  if (!pasos.length) return ficha + '<p>Esta cita está cerrada y no admite cambios.</p>';
  const historial = enRiesgo
    ? `<p>Faltó ${faltas(c.pac)} veces en los últimos 90 días. Está ${ESTADOS[c.estado].toLowerCase()}.</p>`
    : '';
  const botones =
    pasos.map((e, i) => tecla(ACCION[e][1], ACCION[e][0], `data-estado="${e}" data-id="${c.id}"`, !i)).join('') +
    (pendiente(c) ? tecla('M', 'Mover', `data-mueve="${c.id}"`) : '');
  const sinCupo =
    pendiente(c) && !liberaCupo(c, 'cancelada', AHORA)
      ? '<p>Queda menos de 1 hora: si se cancela, el cupo no se ofrece.</p>'
      : '';
  return `${ficha}${historial}<div class="botones">${botones}</div>${sinCupo}`;
}
/** Lo que se despliega bajo la fila elegida: mover la cita, ofrecer el cupo libre o el detalle de la cita. */
function filaAbierta(c, esCupoLibre, enRiesgo) {
  if (V.mueve?.id === c.id && pendiente(c)) return vMover(c);
  if (esCupoLibre)
    return `<div class="botones"><button class="boton si" data-cupo-ver="${cupoDe(c.id).id}">Ofrecer este cupo</button></div>`;
  return detalleDeCita(c, enRiesgo);
}
/** Una fila de la hoja del box. Antes de ella puede ir la marca de «Ahora» o el nombre del profesional que empieza. */
function filaDeBox(c, i, lista, variosTurnos) {
  const abierta = c.id === V.sel;
  const esCupoLibre = libre(c);
  const [clase, texto] = estadoBox(c);
  const enRiesgo = riesgo(c) && pendiente(c);
  const yaPaso = momento(c) <= AHORA;
  const anterior = lista[i - 1];
  const empiezaLoQueViene = V.dia === HOY && !yaPaso && (!i || momento(anterior) <= AHORA);
  const cambiaDeProfesional = variosTurnos && (!i || anterior.prof !== c.prof);
  const cerrada = ['atendida', 'cancelada', 'no_asistio'].includes(c.estado) && !esCupoLibre;
  return (
    (empiezaLoQueViene
      ? `<li class="ahora-l" aria-label="Ahora"><time data-reloj>${reloj()}</time><i></i><span>Ahora</span></li>`
      : '') +
    (cambiaDeProfesional ? `<li class="turno-b"><b>${c.prof}</b>${c.esp}</li>` : '') +
    `<li class="e-${clase} ${yaPaso ? 'ya' : ''} ${abierta ? 'abierta' : ''}">` +
    `<button class="linea ${cerrada ? 'fue' : ''}" id="f${c.id}" data-cita="${c.id}" aria-expanded="${abierta}">` +
    `<time>${c.hora}</time>${nodo(clase)}` +
    `<b>${esCupoLibre ? 'Cupo libre' : c.pac}${enRiesgo && !esCupoLibre ? '<small>Riesgo de inasistencia</small>' : ''}</b>` +
    `<span>${texto}</span></button>` +
    (abierta ? `<div class="que">${filaAbierta(c, esCupoLibre, enRiesgo)}</div>` : '') +
    '</li>'
  );
}
function vHoja() {
  if (V.det) return vDetalle();
  if (V.nueva) return vNueva();
  if (V.resumen) return vResumen();
  if (!V.box) return '';
  const lista = deBox(V.box);
  const turnos = turnosBox(V.box);
  const variosTurnos = turnos.length > 1;
  const areas = [...new Set(turnos.map(t => t.esp))];
  const quienAtiende = variosTurnos
    ? `${areas.join(' y ')}, ${turnos.length} profesionales`
    : turnos.map(t => `${t.esp}, ${t.prof}`);
  const dia = diaDe(V.dia).c === 'Hoy' ? 'hoy' : diaDe(V.dia).c;
  const filas =
    lista.map((c, i) => filaDeBox(c, i, lista, variosTurnos)).join('') || '<li class="vacio">Sin citas este día.</li>';
  const agendar =
    V.dia >= HOY && !cerrado(V.dia)
      ? areas
          .map(e => `<li class="mas1"><button class="lk fch" data-nueva="${e}">Agendar en ${e}</button></li>`)
          .join('')
      : '';
  return (
    `<div class="velo" data-cerrar></div>` +
    `<section class="hoja dia-b" role="dialog" aria-modal="true" aria-labelledby="t-hoja"><header><div>` +
    `<h2 id="t-hoja" tabindex="-1">Box ${V.box}</h2><p>${quienAtiende}, ${dia}</p></div>` +
    `<button class="cerrar" data-cerrar aria-label="Cerrar">${icono('M5 5l10 10M15 5L5 15', 20, 20, 1.8)}</button></header>` +
    `${franjaBox(lista)}<ul>${filas}${agendar}</ul></section>`
  );
}

// Cupos: una llamada a la vez
const puedeAnular = o => {
  const k = cupoId(o.cupo);
  return !o.anulada && momento(k) > AHORA && (!k.tomado || o.resp === 'Aceptó');
};
/** Registro de ofertas: arriba, la que espera respuesta en cada cupo; después, las respondidas, de la más nueva a la más antigua. */
const tabla = (l, curso = []) =>
  l.length || curso.length
    ? `<div class="tabla"><table><thead><tr><th>Cupo</th><th>Persona</th><th>Respuesta</th><th>Cuándo</th><th>Registró</th>` +
      `<th></th></tr></thead><tbody>${curso
        .map(o => {
          const k = cupoId(o.cupo);
          return (
            `<tr class="curso"><td>${k.esp}, box ${k.box}, ${cuando(k)}</td><td><b>${o.pac}</b></td><td><span>Por responder</span></td><td>${o.fue}</td><td></td>` +
            `<td></td></tr>`
          );
        })
        .join('')}${[...l]
        .reverse()
        .map(o => {
          const k = cupoId(o.cupo);
          return (
            `<tr class="${o.anulada ? 'anu' : ''}"><td>${k.esp}, box ${k.box}, ${cuando(k)}</td><td><b>${o.pac}</b></td>` +
            `<td class="${o.resp === 'Aceptó' ? 'ok' : ''}">` +
            `<span>${o.resp}</span></td><td>${o.fue}</td><td>${esc(o.quien)}</td>` +
            `<td>${
              o.anulada
                ? `Anulada ${o.anulada.fue.replace('Hoy', 'hoy')}, ${esc(o.anulada.quien)}`
                : !esJefa(V.vista) && puedeAnular(o)
                  ? `<button class="lk2" data-anular="${o.id}">Anular</button>`
                  : ''
            }</td></tr>`
          );
        })
        .join('')}</tbody></table></div>`
    : '<p class="vacio" style="padding:10px 0">Aún no hay ofertas. Aparecen al registrar una respuesta en Ofrecer, y no se pueden borrar.</p>';
const desplegar = (id, t, h) =>
  `<details id="de-${id}" ${V.abre[id] ? 'open' : ''}><summary>${t}</summary>${h}</details>`;
/** El cupo ya se llenó: quién lo tomó y qué sigue. */
function cupoRecuperado(tomada, quedanCupos, registro) {
  return (
    `<main class="pagina foco">${cabecera()}<section class="llamada"><p class="ctx ve">Cupo recuperado</p>` +
    `<h2 id="persona" tabindex="-1">${tomada.pac}</h2>` +
    `<p class="porque">Quedó en la agenda: ${cuando(tomada)}, ${tomada.esp}, box ${tomada.box}.</p>` +
    `<div class="botones"><button class="boton si" ${quedanCupos ? 'data-seguir' : 'data-ir="panel"'}>${
      quedanCupos ? 'Ir al siguiente cupo' : 'Volver al panel'
    }</button></div></section>${registro}</main>`
  );
}
function sinCuposPorOfrecer(registro) {
  return (
    `<main class="pagina foco">${cabecera()}<section class="llamada"><h2 style="font-size:34px">No hay cupos por ofrecer</h2>` +
    `<p class="porque">Cuando alguien cancele con 1 hora o más de anticipación, verás aquí a quién llamar.</p></section>${registro}</main>`
  );
}
/**
 * Los cupos por ofrecer, cada uno en su ficha: cuándo es y de qué especialidad. El box se agrega solo si dos serían iguales.
 * Hasta 6 se ven todos. Si hay más, los 5 más próximos y el resto en una lista; el elegido siempre está a la vista.
 */
function fichasDeCupos(cupos, elegido) {
  const seRepite = x => cupos.some(y => y !== x && y.esp === x.esp && momento(y) === momento(x));
  const diaDelCupo = x => (x.fecha === HOY ? 'Hoy' : diaDe(x.fecha).c);
  const conBox = x => (seRepite(x) ? `, box ${x.box}` : '');
  const caben = cupos.length > 6 ? 5 : cupos.length;
  const aLaVista = cupos.slice(0, caben);
  if (!aLaVista.includes(elegido)) aLaVista[caben - 1] = elegido;
  if (cupos.length > caben)
    FILTROS.cupos = {
      sel: String(elegido.id),
      l: cupos.map(x => [String(x.id), '', `${diaDelCupo(x)}, ${x.hora}${conBox(x)}`, x.esp]),
    };
  if (cupos.length <= 1) return '';
  const ficha = x =>
    `<button id="cu${x.id}" data-cupo-ver="${x.id}" aria-pressed="${x === elegido}" style="--e:${tonoDe(x.esp)}">` +
    `<span>${diaDelCupo(x)}</span><b>${x.hora}</b><em>${x.esp}${conBox(x)}</em></button>`;
  const losDemas =
    cupos.length > caben
      ? `<button class="mas-k" id="es-f-cupos" data-filtro="cupos" aria-haspopup="menu" aria-expanded="false">` +
        `<b>${cupos.length - caben} más</b><em>Ver los ${cupos.length}</em></button>`
      : '';
  return `<div class="fichas-k" role="group" aria-label="Cupos por ofrecer">${aLaVista.map(ficha).join('')}${losDemas}</div>`;
}
/** A quién llamar por este cupo (R2 y R3), con los tres botones de respuesta. Si no queda nadie, se puede dar a otra persona. */
function aQuienLlamar(cupo, aptos) {
  const primero = aptos[0];
  if (!primero)
    return (
      '<h2 id="persona" tabindex="-1">Sin candidatos</h2>' +
      '<p class="porque">Nadie más de la lista puede tomar este cupo. Puedes dárselo a otra persona.</p>' +
      `<div class="botones"><button class="boton si" id="dar-cupo" data-nueva="${cupo.esp}" data-dia="${cupo.fecha}">Agendar a otra persona</button></div>`
    );
  const respuesta = (letra, texto, principal) =>
    tecla(letra, texto, `data-resp="${texto}" data-cupo="${cupo.id}"`, principal);
  return (
    `<h2 id="persona" tabindex="-1"><small>Llamar a</small>${primero.pac}</h2>` +
    (fono(primero.pac) ? `<p class="fono">${fono(primero.pac)}</p>` : '') +
    (riesgo(primero)
      ? `<p class="en-riesgo">Riesgo de inasistencia: faltó ${faltas(primero.pac)} veces en 90 días</p>`
      : '') +
    `<p class="porque">${razon(aptos)}</p>` +
    `<div class="botones">${respuesta('A', 'Aceptó', 1)}${respuesta('R', 'Rechazó')}${respuesta('N', 'No contestó')}</div>`
  );
}
/** La lista de espera de este cupo: quienes pueden tomarlo en orden, quienes ya respondieron y quienes quedan fuera, con el motivo. */
function colaDelCupo(cupo, aptos, fuera) {
  const yaRespondieron = E.ofertas.filter(o => o.cupo === cupo.id && !o.anulada);
  const persona = (e, lugar, detalle, clase) =>
    `<li class="${clase}" data-pac="${e.pac}"><i>${lugar}</i>` +
    `<b>${e.pac}${clase === 'yo' || !clase ? marcaRiesgo(e) : ''}</b><span>${detalle}</span></li>`;
  return (
    aptos
      .map((e, i) =>
        persona(e, i + 1, `<em class="p${e.prio[0]}">${e.prio}</em>${diasEspera(e.desde)} días`, i ? '' : 'yo'),
      )
      .join('') +
    yaRespondieron.map(o => persona(o, '', o.resp + ', ' + o.fue.replace('Hoy ', ''), 'ya')).join('') +
    fuera.map(e => persona(e, '', e.motivo, 'no')).join('')
  );
}
function vCupos() {
  const delCentro = o => cupoId(o.cupo).centro === V.centro;
  const cupos = E.cupos
    .filter(k => k.centro === V.centro && !k.tomado && !vencido(k))
    .sort((a, b) => momento(a) - momento(b));
  const elegido = cupos.find(k => k.id === V.cupo) || cupos[0];
  const registradas = E.ofertas.filter(delCentro);
  const porResponder = E.enCurso.filter(delCentro);
  const registro = registradas.length
    ? desplegar('reg', `Registro de ofertas (${registradas.length})`, tabla(registradas, porResponder))
    : '';
  const tomada = V.listo && cita(V.listo);
  if (tomada) return cupoRecuperado(tomada, cupos.length, registro);
  if (!elegido) return sinCuposPorOfrecer(registro);
  const { aptos, fuera } = fila(elegido);
  return (
    `<main class="pagina cupos">${cabecera()}${fichasDeCupos(cupos, elegido)}<div class="par2"><section class="llamada">` +
    `<p class="ctx">${elegido.esp}, box ${elegido.box}, ${cuando(elegido)}</p>` +
    aQuienLlamar(elegido, aptos) +
    `<div id="z-tiempo">${tiempoCupo(elegido)}</div></section>` +
    `<section class="f lista-e"><header><b>Lista de espera</b>` +
    `<span>${plural(aptos.length, 'disponible', 'disponibles')}</span></header>` +
    `<ol class="cola2">${colaDelCupo(elegido, aptos, fuera)}</ol></section></div>` +
    `<section class="f reg"><header><b>Registro de ofertas</b></header>${tabla(registradas, porResponder)}</section></main>`
  );
}
// Cuánto le queda al cupo: de la liberación a su hora.
function tiempoCupo(k) {
  const q = falta(k);
  const hoy = k.fecha === HOY;
  const p = hoy ? Math.min(100, Math.max(0, 100 - (q / 120) * 100)) : 0;
  return (
    `<div class="resta ${hoy && q <= 30 ? 'poco' : ''}"><p><span>${hoy ? 'Ahora, ' + reloj() : 'Hoy'}</span>` +
    `<b>${hoy ? `quedan ${q} min` : diaDe(k.fecha).c}</b><span>${k.hora}</span></p><i style="--p:${p}%"></i></div>`
  );
}

// Recordatorios: a quién confirmar primero
const porRecordar = () =>
  E.citas
    .filter(c => c.centro === V.centro && c.estado === 'agendada' && falta(c) > 0)
    .sort(
      (a, b) => riesgo(b) - riesgo(a) || (riesgo(a) ? faltas(b.pac) - faltas(a.pac) : 0) || momento(a) - momento(b),
    );

const vOfertas = () =>
  `<main class="pagina">${cabecera()}` +
  `<section class="f">${tabla(...[E.ofertas, E.enCurso].map(l => (esJefa(V.vista) ? l : l.filter(o => cupoId(o.cupo).centro === V.centro))))}</section>${
    esJefa(V.vista) && E.correcciones.length
      ? `<section class="f" style="margin-top:16px"><header><b>Correcciones de datos</b></header><div class="tabla corrs"><table>` +
        `<thead><tr><th>Paciente</th><th>Dato</th><th>Antes</th><th>Después</th><th>Motivo</th><th>Cuándo</th><th>Registró</th></tr></thead>` +
        `<tbody>${[...E.correcciones]
          .reverse()
          .map(
            c =>
              `<tr><td><b>${c.pac}</b></td><td>${c.campo}</td><td>${esc(c.antes)}</td><td>${esc(c.despues)}</td><td>${c.motivo}</td><td>${c.fue}</td>` +
              `<td>${esc(c.quien)}</td></tr>`,
          )
          .join('')}</tbody></table></div></section>`
      : ''
  }</main>`;

// ───────── Dibujo y acciones ─────────
const VISTAS = {
  citas: vCitas,
  espera: vEspera,
  pacientes: vPacientes,
  panel: vPanel,
  hoy: vHoy,
  cupos: vCupos,
  recordar: vRecordar,
  registro: vOfertas,
  jefa: vJefa,
  jhoras: vHoras,
  jcupos: vCuposJ,
  jasis: vAsis,
  jespera: vEsperaJ,
  jesp: vEspJ,
  informe: vInforme,
  ofertas: vOfertas,
};
function pintar(foco) {
  const guarda = ['.fondo', '.hoja ul'].map(s => [s, q(s)?.scrollTop || 0, q(s)?.scrollLeft || 0]);
  const misma = $('app').dataset.vista === V.vista;
  $('app').dataset.vista = V.vista;
  $('app').className = V.vista === 'inicio' ? '' : esJefa(V.vista) ? 'app jefa' : 'app';
  $('app').innerHTML =
    V.vista === 'inicio'
      ? vAcceso()
      : `<div class="fondo" ${V.box || V.nueva || V.resumen || V.det ? 'inert' : ''}>${menu()}${VISTAS[V.vista]()}</div>${vHoja()}`;
  if (misma)
    guarda.forEach(([s, t, l]) => {
      const e = q(s);
      if (e) {
        e.scrollTop = t;
        e.scrollLeft = l;
      }
    });
  if (V.vista === 'inicio') anillo(abiertos().length);
  if (V.vista === 'recordar') ponerBarra();
  if (V.vista === 'cupos') {
    const e = q('.fichas-k [aria-pressed=true]');
    if (e) e.parentElement.scrollLeft = e.offsetLeft - (e.parentElement.clientWidth - e.offsetWidth) / 2;
  }
  if (V.vista === 'panel') {
    if (MON.pestana === 'activas') $('alertas').scrollTop = MON.alto || 0;
    ayuda('hora');
  }
  if (V.vista === 'citas') ayuda('citas');
  colocarGuia();
  if (foco) q(foco)?.focus({ preventScroll: true });
}
function avisar(t, oferta) {
  $('mensaje').innerHTML = `<span style="padding-right:${oferta ? 0 : 10}px">${esc(t)}</span>${
    oferta ? `<button data-anular="${oferta}">Anular</button>` : ''
  }`;
  $('mensaje').classList.add('ver');
  clearTimeout(tAviso);
  tAviso = setTimeout(() => $('mensaje').classList.remove('ver'), oferta ? 7000 : 3600);
}
// Cancelar y "no asistió" cierran la cita para siempre (R1): antes se pregunta, con todas sus letras, junto al botón que se tocó.
const pide = { cancelada: ['¿Canceló la cita?', 'Sí, canceló'], no_asistio: ['¿No asistió?', 'Sí, no asistió'] };
const pregunta = (t, nota, si, datos) =>
  `<div class="pregunta"><b>${t}</b><span>${nota}</span></div>` +
  `<button role="menuitem" class="resp si" ${datos}>${si}</button><button role="menuitem" class="resp" data-volver>Volver</button>`;
function preguntar(b, id, estado) {
  const c = cita(id);
  const [t, si] = pide[estado];
  const pill = b.closest('#menu-e') && $('es-' + V.menu);
  const nota =
    estado !== 'cancelada'
      ? 'Queda registrado y no se puede deshacer.'
      : liberaCupo(c, 'cancelada', AHORA)
        ? 'No se puede deshacer. El cupo se ofrecerá a la lista de espera.'
        : 'No se puede deshacer. Queda menos de 1 hora: el cupo no se ofrece.';
  abrirMenu(
    pill || b,
    pill ? id : 'ok-' + id,
    `<p>${c.pac}<small>${c.hora}, ${c.esp}</small></p>` +
      pregunta(t, nota, si, `data-id="${id}" data-estado="${estado}" data-ok`),
  );
}
async function cambiar(id, nuevo) {
  const c = cita(id);
  const varios = camino(c.estado, nuevo).length > 1;
  const r = await enviar(`citas/${id}/${varios ? 'avance' : 'estado'}`, { estado: nuevo, quien: V.quien });
  if (!r) return;
  V.listo = null;
  V.asis = 0;
  if (V.box && !r.cupo) V.sel = null;
  // Desde la campana no se borra lo que se esté escribiendo en una ficha.
  if (V.camp && V.edita) refrescar();
  else pintar(V.camp ? '#campana' : q('#f' + id) ? '#f' + id : q('#es-' + id) ? '#es-' + id : undefined);
  avisar(
    r.cupo
      ? 'Cita cancelada. Ya puedes ofrecer el cupo.'
      : nuevo === 'cancelada'
        ? 'Cita cancelada. El cupo no se ofrece: queda menos de 1 hora.'
        : `${c.pac}: ${ESTADOS[nuevo].toLowerCase()}`,
  );
}
let enviando = false;
async function responder(idCupo, resp) {
  if (enviando) return;
  enviando = true; // un doble clic no registra dos respuestas
  if (resp === 'Aceptó') abrirAudio();
  const k = cupoId(idCupo);
  const yo = fila(k).aptos[0];
  const antes = posiciones();
  const r = yo && (await enviar(`cupos/${idCupo}/ofertas`, { pac: yo.pac, respuesta: resp, quien: V.quien }));
  enviando = false;
  if (!r) return;
  V.cupo = idCupo;
  V.listo = r.cita;
  V.asis = 0;
  pintar('#persona');
  relevo(antes);
  if (r.cita) {
    timbal();
    celebrar($('persona'));
  }
  avisar(resp === 'Aceptó' ? `${yo.pac} quedó a las ${k.hora}` : `${yo.pac}: ${resp.toLowerCase()}`, r.oferta);
}
async function anular(id) {
  const o = E.ofertas.find(o => o.id === id);
  if (!(await enviar(`ofertas/${id}/anulacion`, { quien: V.quien }))) return;
  V.listo = null;
  V.cupo = o.cupo;
  pintar('#persona');
  avisar(`Se anuló "${o.resp.toLowerCase()}" de ${o.pac}. Queda en el registro.`);
}
// Llegó un aviso del servidor: otra secretaria hizo algo o avanzó la hora.
function alCambiar(datos) {
  if (V.vista === 'inicio') return;
  const a = document.activeElement;
  if (esJefa(V.vista)) {
    traerI();
    if (!datos) return refrescar();
  }
  if (!datos || (V.vista === 'panel' && !V.box)) return refrescar();
  if (a?.matches('input, select') || q('.isla.estira') || V.cal || V.camp || V.menu || V.edita || q('[data-ok]'))
    return refrescar();
  pintar(a?.id ? '#' + a.id : undefined);
}
// Relevo: la siguiente persona sube a su lugar.
const posiciones = () => Object.fromEntries(qq('[data-pac]').map(e => [e.dataset.pac, e.getBoundingClientRect().top]));
function relevo(y) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const op = { duration: 460, easing: 'cubic-bezier(.2,.8,.2,1)' };
  $('persona')?.animate(
    [
      { transform: 'translateY(34px) scale(.86)', transformOrigin: 'left', opacity: 0 },
      { transform: 'none', transformOrigin: 'left', opacity: 1 },
    ],
    op,
  );
  qq('[data-pac]').forEach(e => {
    const d = y[e.dataset.pac];
    e.animate(
      d
        ? [{ transform: `translateY(${d - e.getBoundingClientRect().top}px)` }, { transform: 'none' }]
        : [{ opacity: 0 }, { opacity: 1 }],
      op,
    );
  });
}
/** Busca pacientes por código, y profesionales por código o por área: "PRO-01", "cardio". */
const llano = t =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
function hallazgos(t) {
  const n = llano(t.trim()).replace(/^PAC-?/, '');
  if (!n) return ($('hallazgos').innerHTML = '');
  const docs = PROFESIONALES.filter(p =>
    /^\d+$/.test(n) ? num(p.id) === n : llano(p.id).startsWith(n) || (n.length > 2 && llano(p.esp).startsWith(n)),
  ).slice(0, 6);
  // Cada paciente con lo suyo: su ficha, sus citas y con quién se atiende. Primero quien calza desde el inicio del código.
  const pacs = [...new Set([...E.citas.filter(c => !cupoDe(c.id)).map(c => c.pac), ...E.espera.map(p => p.pac)])]
    .filter(p => num(p).includes(n))
    .sort((a, b) => num(b).startsWith(n) - num(a).startsWith(n) || a.localeCompare(b))
    .slice(0, 4);
  // Sus citas: primero las que vienen, después la más reciente.
  const citasDe = p => {
    const l = E.citas.filter(c => c.pac === p && !cupoDe(c.id)).sort((a, b) => momento(a) - momento(b));
    const vienen = l.filter(c => pendiente(c) || c.estado === 'llego');
    return [...vienen, ...l.filter(c => !vienen.includes(c)).reverse()].slice(0, 3);
  };
  const espera = p => E.espera.filter(x => x.pac === p).map(x => x.esp);
  $('hallazgos').innerHTML =
    `<div class="hallazgos">${docs
      .map(
        p =>
          `<button data-doc="${p.id}"><b>${p.id}</b><span>${p.esp}, box ${p.box}, ${CENTROS[p.centro]}</span></button>`,
      )
      .join('')}${pacs
      .map(
        p =>
          `<div class="hp"><button class="hp-p" data-ficha="${p}"><b>${p}</b><span>${espera(p).length ? `Espera ${espera(p).join(' y ')}` : 'Ver ficha'}</span></button>` +
          `${citasDe(p)
            .map(
              c =>
                `<button class="hp-c" data-hallar="${c.id}"><time>${cuando(c)}</time><span>${c.esp}, ${c.prof}</span>` +
                `<em>${ESTADOS[c.estado]}</em></button>`,
            )
            .join('')}</div>`,
      )
      .join('')}` +
    `${docs.length || pacs.length ? '' : '<p>No hay pacientes ni profesionales con ese dato.</p>'}</div>`;
}
function ir() {
  const h = location.hash.slice(1);
  const a = Object.hasOwn(VISTAS, h) ? h : 'inicio';
  const de = V.vista;
  if (VISTAS[a] && !esJefa(a)) V.ultima = a;
  Object.assign(V, {
    vista: a,
    equipo: false,
    camp: false,
    det: null,
    todas: false,
    box: null,
    sel: null,
    mueve: null,
    nueva: null,
    resumen: false,
    cal: null,
    edita: !!V.editaYa,
    editaYa: false,
    corr: null,
    av: null,
    listo: null,
  });
  pintar(a === 'inicio' ? '#entrar' : '#v-' + a);
  scrollTo(0, 0);
  if (esJefa(a) && a !== 'ofertas') {
    if (I()) animarJ();
    traerI();
  }
  if (de !== a && !matchMedia('(prefers-reduced-motion: reduce)').matches)
    (q('.pagina') || $('app').firstElementChild).animate(
      [
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
}
// Se despliega dentro del menú: solo cambia la clase, para que el movimiento sea continuo.
function abrirEquipo(si) {
  V.equipo = si;
  const t = document.createElement('div');
  t.innerHTML = persona(false);
  q('.yo2').classList.toggle('abre', si);
  $('equipo').inert = !si;
  $('yo').setAttribute('aria-expanded', si);
  $('yo').querySelector('span').innerHTML = t.querySelector('#yo span').innerHTML;
}
const abrir = (box, sel) => {
  V.mueve = null;
  V.resumen = false;
  V.box = String(box);
  V.sel = sel ?? null;
  pintar('#t-hoja');
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    q('.hoja').animate(
      [
        { transform: 'translateX(40px)', opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  q('.hoja .abierta')?.scrollIntoView({ block: 'center' });
};
const cerrar = () => {
  if (V.det) {
    V.det = null;
    return pintar('#' + V.detDe);
  }
  if (V.resumen) {
    V.resumen = false;
    ORBE.leo = null;
    return pintar('#esfera');
  }
  V.cal = null;
  if (V.nueva) {
    V.nueva = null;
    return pintar(q('#nueva') ? '#nueva' : '#v-' + V.vista);
  }
  const b = V.box;
  V.box = V.sel = V.mueve = null;
  pintar(q('#b-' + b) ? '#b-' + b : '#v-' + V.vista);
};
addEventListener('hashchange', ir);
// La marca de foco es para quien usa teclado; con el mouse no aporta.
addEventListener('pointerdown', () => document.body.classList.add('raton'), true);
addEventListener(
  'keydown',
  ev => {
    if (['Tab', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(ev.key))
      document.body.classList.remove('raton');
  },
  true,
);
document.addEventListener('click', ev => {
  if (V.cal?.ctx === 'vista' && !ev.target.closest('.ancla')) cerrarCal();
  if (clicMenu(ev)) return;
  clicCampana(ev);
  if (clicIsla(ev)) return;
  const b = ev.target.closest('button, [data-cerrar]');
  if (!ev.target.closest('.buscar') && $('hallazgos')) $('hallazgos').innerHTML = '';
  if (V.equipo && !ev.target.closest('.yo2')) abrirEquipo(false);
  if (!ev.target.closest('#otras')) abrirOtras(false);
  if (!b) return;
  const d = b.dataset;
  // Solo si cambia algo: tocar la opción que ya está puesta no suena.
  if (/^(sw|ce|jc)-/.test(b.id) && b.ariaPressed === 'false') {
    const l = [...b.parentElement.children];
    toque(l.indexOf(b) > l.findIndex(x => x.ariaPressed === 'true'));
  }
  if ('resumen' in d) {
    campanita();
    return abrirResumen();
  }
  if ('copiar' in d) return copiarResumen();
  if ('otras' in d) return abrirOtras(!q('.riel').classList.contains('ver-otras'));
  if (clicCal(b, d) || clicJefa(d, b)) return;
  if (clicManual(b, d) || clicFicha(b, d) || clicAvisos(b, d)) return;
  if (b.id === 'entrar')
    cruzar(() => {
      location.hash = d.ir;
    });
  else if (d.ir) {
    if (location.hash.slice(1) === d.ir) ir();
    else location.hash = d.ir === 'inicio' ? '' : d.ir;
  } else if (d.anular) anular(+d.anular);
  else if ('cerrar' in d) cerrar();
  else if ('seguir' in d) {
    V.listo = null;
    V.cupo = null;
    pintar('#persona');
  } else if ('todas' in d) {
    V.todas = true;
    pintar();
  } else if (d.centro) {
    // Cada centro tiene su equipo: al cambiar de centro, registra una de sus secretarias.
    if (EQUIPO.find(p => p.id === V.quien)?.centro !== d.centro) {
      const l = EQUIPO.filter(p => p.centro === d.centro);
      V.quien = localStorage.quien = (l.find(p => turno(p)[1]) || l[0]).id;
    }
    Object.assign(V, { centro: d.centro, todas: false, listo: null, asis: 0, prof: '', fbox: '', fesp: '', area: '' });
    pintar('#ce-' + d.centro);
  } else if (d.box) abrir(d.box);
  else if (d.cupoVer) {
    V.cupo = +d.cupoVer;
    V.nueva = null;
    if (V.vista === 'cupos') {
      V.listo = null;
      pintar('#cu' + V.cupo);
    } else location.hash = 'cupos';
  } else if (d.estado) {
    if (pide[d.estado] && !('ok' in d)) preguntar(b, +d.id, d.estado);
    else {
      cerrarMenu();
      cambiar(+d.id, d.estado);
    }
  } else if ('volver' in d) cerrarMenu(true);
  // 5. Terminada la jornada, se puede volver a empezar: también se pregunta antes.
  else if ('reinicio' in d)
    abrirMenu(
      b,
      'reinicio',
      pregunta(
        '¿Volver a las 12:00?',
        'Se cargan de nuevo los datos del paquete y se borra lo registrado en esta demo.',
        'Sí, reiniciar',
        'data-reinicio-ok',
      ),
    );
  else if ('reinicioOk' in d) {
    cerrarMenu();
    enviar('reinicio', {}).then(r => {
      if (!r) return;
      Object.assign(V, { listo: null, cupo: null, asis: 0, sel: null });
      pintar();
      avisar('Jornada reiniciada: 16-12, 12:00');
    });
  } else if (d.resp) responder(+d.cupo, d.resp);
  else if (d.doc) verDoc(d.doc);
  else if (d.hallar) {
    const c = cita(+d.hallar);
    Object.assign(V, { dia: c.fecha, centro: c.centro });
    if (!['hoy', 'panel', 'citas', 'pacientes'].includes(V.vista)) {
      V.vista = 'hoy';
      history.pushState(null, '', '#hoy');
    }
    abrir(c.box, c.id);
  } else if ('equipo' in d) {
    burbuja(!V.equipo);
    abrirEquipo(!V.equipo);
  } else if (d.quien) {
    const p = EQUIPO.find(p => p.id === d.quien);
    const otra = p.id !== V.quien;
    if (otra) toque(true);
    Object.assign(V, { equipo: false, quien: p.id });
    localStorage.quien = p.id;
    if (otra) {
      Object.assign(V, { centro: p.centro, prof: '', fbox: '', fesp: '', area: '', asis: 0, listo: null, cupo: null });
    }
    pintar('#yo');
    if (otra) avisar(`Ahora registra ${p.id}, ${CENTROS[p.centro]}`);
  } else if (d.cdia) {
    cerrarCal();
    verDia(d.cdia);
    $('cdia-' + d.cdia).focus({ preventScroll: true });
  } else if (d.esp) {
    V.esp = d.esp;
    pintar('#esp-' + d.esp);
  } else if (d.ficha) {
    V.pac = d.ficha;
    V.edita = 'editaYa' in d;
    V.corr = null;
    V.box = V.sel = null;
    if (V.vista === 'pacientes') {
      pintar('#t-ficha');
      if (innerWidth <= 820) $('z-ficha').scrollIntoView({ block: 'start' });
    } else {
      V.box = null;
      V.editaYa = V.edita;
      V.busca = num(d.ficha);
      location.hash = 'pacientes';
    }
  } else if (d.mover) reubicar(+d.mover, d.a, d.prof, d.fecha);
  else if (d.asis) {
    V.asis = +d.asis;
    refrescar();
    $('as-' + d.asis)?.focus();
  } else if (d.hora) {
    V.hora = +d.hora;
    $('z-dia').innerHTML = elDia(delDia());
    $('h-' + d.hora).focus();
  } else if (d.pest) {
    MON.pestana = d.pest;
    pintar('#pest-' + d.pest);
    const u = $('alertas');
    u.scrollTop = d.pest === 'historial' ? u.scrollHeight : 0;
  } else if ('pausa' in d) {
    enviar('reloj', { corre: !E.corre }).then(() => pintar('#pausa'));
  } else if ('mas30' in d) {
    enviar('reloj', { adelanta: 30 }).then(r => {
      if (!r) return;
      pintar('#mas30');
      // Una sola vez: la demo es compartida.
      if (!localStorage.avisoHora) {
        localStorage.avisoHora = '1';
        avisar('La hora cambia para todos los que están viendo la demo.');
      }
    });
  } else if ('bajar' in d) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csvOfertas()], { type: 'text/csv' }));
    a.download = 'registro-ofertas.csv';
    a.click();
    avisar(E.ofertas.length ? 'Registro descargado' : 'Registro descargado, aún sin ofertas');
  } else if ('buscar' in d) {
    scrollTo(0, 0);
    q('.fondo').scrollTop = 0;
    $('buscar').focus();
  } else if (d.abrir) {
    const c = cita(+d.abrir);
    V.dia = c.fecha;
    abrir(c.box, c.id);
  } else if (d.cita) {
    V.mueve = null;
    V.sel = V.sel === +d.cita ? null : +d.cita;
    pintar('#' + b.id);
  }
});
document.addEventListener(
  'toggle',
  ev => {
    if (ev.target.id?.startsWith('de-')) V.abre[ev.target.id.slice(3)] = ev.target.open;
  },
  true,
);
document.addEventListener('input', ev => {
  if (ev.target.id === 'filtro-pac') {
    V.busca = ev.target.value;
    $('z-personas').innerHTML = listaPersonas();
  }
  if (ev.target.id === 'buscar') hallazgos(ev.target.value);
});
document.addEventListener('keydown', ev => {
  if (teclaMenu(ev)) return;
  if (ev.key === 'Escape' && V.det) return cerrar();
  if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.repeat || V.vista === 'inicio' || esJefa(V.vista)) return;
  if (ev.target.id === 'buscar') {
    if (ev.key === 'Enter') q('#hallazgos button')?.click();
    if (ev.key === 'Escape') {
      ev.target.value = '';
      hallazgos('');
      ev.target.blur();
    }
    return;
  }
  if (ev.target.matches?.('select, input') && !(V.nueva && ev.key === 'Escape')) return;
  if (ev.key === 'Escape' && V.cal) {
    const c = V.cal.ctx;
    cerrarCal();
    return $('bcal-' + c)?.focus();
  }
  if (ev.key === 'Escape' && q('.isla.estira')) return cerrarIslas();
  if (ev.key === 'Escape' && q('.ver-otras')) {
    abrirOtras(false);
    return $('otras').focus();
  }
  if (ev.key === 'Escape' && V.camp) {
    abrirCampana(false);
    return $('campana').focus();
  }
  if (ev.key === 'Escape' && V.equipo) {
    abrirEquipo(false);
    return $('yo').focus();
  }
  if (ev.key === 'Escape' && (V.box || V.nueva || V.resumen)) return cerrar();
  if (ev.key === '/' && !V.box && !V.nueva && !V.resumen) {
    ev.preventDefault();
    $('buscar').focus();
  } else if (/^[a-z]$/i.test(ev.key)) {
    // Con una hoja abierta, las teclas actúan solo en ella: nunca sobre lo que quedó detrás.
    (q('.hoja') || document).querySelector(`[data-tecla="${ev.key.toLowerCase()}"]`)?.click();
  }
});
cargar()
  .then(() => {
    const h = location.hash.slice(1);
    const y = EQUIPO.find(p => p.id === V.quien) || EQUIPO[0];
    Object.assign(V, {
      vista: Object.hasOwn(VISTAS, h) ? h : 'inicio',
      dia: HOY,
      quien: y.id,
      centro: CENTROS[y.centro] ? y.centro : Object.keys(CENTROS)[0],
    });
    pintar();
    escuchar();
  })
  .catch(() => {
    $('app').innerHTML =
      '<p style="padding:40px;text-align:center">No hay conexión con el servidor. Revisa que esté iniciado y recarga la página.</p>';
  });
