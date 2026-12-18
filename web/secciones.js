// Citas, Lista de espera y Pacientes. Solo leen el estado y usan las reglas.
// R7: la marca no depende del estado de la cita.
const marcaRiesgo = c => (riesgo(c) ? '<small>Riesgo de inasistencia</small>' : '');
const segm = (g, l, sel, et) =>
  `<div class="seg ch" role="group" aria-label="${et}">${l
    .map(([k, t]) => `<button id="${g}-${k}" data-${g}="${k}" aria-pressed="${k === sel}">${t}</button>`)
    .join('')}</div>`;
/** Las que atiende el centro y las que alguien espera ahí, aunque aún no tengan agenda. */
const especialidades = () => [
  ...new Set([...PROFESIONALES, ...E.espera].filter(p => p.centro === V.centro).map(p => p.esp)),
];

// Citas: la agenda completa del día, con su estado y la acción que corresponde.
const FCITAS = {
  todas: ['Todas las citas', () => true],
  llegar: ['Por llegar', c => pendiente(c)],
  sala: ['En sala', c => c.estado === 'llego'],
  riesgo: ['Podrían faltar', c => riesgo(c) && pendiente(c)],
  cerradas: ['Cerradas', c => ['atendida', 'cancelada', 'no_asistio'].includes(c.estado) && !libre(c)],
};
/** El día del profesional o del box elegido: a quién se atiende, quién sigue y cuánto queda. */
function diaDoc() {
  if (!V.prof && !V.fbox) return '';
  const l = vigentes(c => (!V.prof || c.prof === V.prof) && (!V.fbox || String(c.box) === V.fbox)).filter(
    c => !libre(c) && c.estado !== 'cancelada',
  );
  const hoy = V.dia === HOY;
  const en = hoy && l.find(enConsulta);
  const sig = l.filter(c => c !== en && (pendiente(c) || c.estado === 'llego'))[0];
  const n = e => l.filter(c => c.estado === e).length;
  const dato = (t, v, x = '') => `<div><dt>${t}</dt><dd>${v}${x ? `<span>${x}</span>` : ''}</dd></div>`;
  return (
    `<dl class="doc">${hoy ? dato('Ahora', en ? en.pac : 'Sin paciente') : ''}` +
    dato(
      hoy ? 'Sigue' : 'Primera cita',
      sig ? sig.pac : 'Nadie más',
      sig ? `${sig.hora}${sig.estado === 'llego' ? ', ya llegó' : tarde(sig) ? ', no ha llegado' : ''}` : '',
    ) +
    (hoy ? dato('Atendidas', `${n('atendida')} de ${l.length}`) : dato('Citas', l.length)) +
    `${l.length ? `<button class="lk fch" data-box="${(en || sig || l[0]).box}">Ver el día del box</button>` : ''}</dl>`
  );
}
/** Abre las citas de hoy de un profesional, desde la búsqueda. */
function verDoc(id) {
  const p = PROFESIONALES.find(p => p.id === id);
  Object.assign(V, { centro: p.centro, dia: HOY, prof: id, fbox: '', fcita: 'todas', todas: false });
  if (V.vista === 'citas') pintar('#v-citas');
  else location.hash = 'citas';
}
function filasCitas() {
  const l = E.citas
    .filter(
      c =>
        c.fecha === V.dia &&
        c.centro === V.centro &&
        !(cupoDe(c.id) || {}).tomado &&
        (!V.prof || c.prof === V.prof) &&
        (!V.fbox || String(c.box) === V.fbox) &&
        (!V.fesp || c.esp === V.fesp) &&
        FCITAS[V.fcita][1](c),
    )
    .sort((a, b) => momento(a) - momento(b) || a.box - b.box);
  const n = V.todas ? l.length : 12;
  // Hoy se parte desde la hora actual: lo que ya pasó queda a un clic.
  const viva = l.findIndex(c => pendiente(c) || c.estado === 'llego' || libre(c));
  const ini = V.todas || V.dia !== HOY || V.fcita !== 'todas' ? 0 : Math.max(viva, 0);
  const fila1 = c => {
    const lib = libre(c);
    return (
      `<tr><td><b>${c.hora}</b></td><td>` +
      `<button class="lk" id="ct-${c.id}" data-abrir="${c.id}">${lib ? 'Por ofrecer' : c.pac}</button>${lib ? '' : marcaRiesgo(c)}</td><td><em class="espe" style="--e:${tonoDe(c.esp)}">${c.esp}</em>` +
      `<span>${c.prof}</span></td><td>${c.box}</td><td>${c.dur} min</td><td>${selectorEstado(c)}</td>` +
      `<td>${lib ? `<button class="hacer1 fuerte" data-cupo-ver="${cupoDe(c.id).id}">Ofrecer</button>` : ''}</td></tr>`
    );
  };
  if (!l.length) {
    const otras = V.fcita !== 'todas' || V.prof || V.fbox || V.fesp;
    return (
      diaDoc() +
      `<div class="sin">` +
      `<p>${otras ? 'No hay citas con ese filtro.' : `No hay citas para el ${diaDe(V.dia).l.toLowerCase()}.`}</p>${
        !otras && V.dia >= HOY && !cerrado(V.dia) ? '<button class="lk fch" data-nueva>Agendar la primera</button>' : ''
      }</div>`
    );
  }
  const v = l.slice(ini, ini + n);
  return (
    diaDoc() +
    `<table>` +
    `<thead><tr>` +
    `<th>Hora</th><th>Paciente</th><th>Profesional</th><th>Box</th><th>Duración</th><th>Estado</th><th></th></tr></thead>` +
    `<tbody>${v.map(fila1).join('') || '<tr><td colspan="7" class="vacio">No hay citas en este grupo.</td></tr>'}</tbody></table>${
      // Lo que ya pasó hoy queda al final, en una barra aparte: se despliega con un clic.
      ini
        ? `<button class="mas antes" data-todas>Ver ${plural(ini, 'cita anterior', 'citas anteriores')}${ic('M6 9l6 6 6-6', 14)}</button>`
        : ini + n < l.length
          ? `<button class="mas" data-todas>Ver las ${l.length} citas del día</button>`
          : ''
    }`
  );
}
// Box y profesional son preguntas distintas, así que cada uno tiene su filtro.
const islaBox = () =>
  isla(
    'fbox',
    [['', 'Todos los boxes'], ...boxesCentro().map(b => [String(b), `Box ${b}`, `Box ${b}`, turnosBox(b)[0]?.esp])],
    V.fbox || '',
    'Box',
  );
const islaEsp = () =>
  filtro(
    'fesp',
    [['', 'Todas las especialidades'], ...especialidades().map(e => [e, e])],
    V.fesp || '',
    'Especialidad',
  );
const islaProf = () =>
  isla(
    'fprof',
    [
      ['', 'Todos los profesionales'],
      ...PROFESIONALES.filter(p => p.centro === V.centro).map(p => [p.id, `${p.id}, ${p.esp}`, p.id, p.esp]),
    ],
    V.prof,
    'Profesional',
  );
/** Si el box y el profesional elegidos no coinciden ese día, manda el último que se tocó. */
function cuadrarFiltros(ultimo) {
  if (
    !V.fbox ||
    !V.prof ||
    E.citas.some(c => c.fecha === V.dia && c.centro === V.centro && c.prof === V.prof && String(c.box) === V.fbox)
  )
    return;
  if (ultimo === 'fbox') {
    V.prof = '';
    q('[data-isla=fprof]').outerHTML = islaProf();
  } else {
    V.fbox = '';
    q('[data-isla=fbox]').outerHTML = islaBox();
  }
}
function vCitas() {
  return (
    `<main class="pagina">${cabecera()}` +
    `<div class="herr">${segDias('cdia', V.dia)}${menuCal()}${filtro(
      'fcita',
      Object.entries(FCITAS).map(([k, [t]]) => [k, t]),
      V.fcita,
      'Estado de la cita',
    )}${islaEsp()}${islaBox()}${islaProf()}${botonNueva()}</div><section class="f tb" id="z-citas">${filasCitas()}</section></main>`
  );
}

// Lista de espera: el orden es el de la regla R3 y no se puede mover a mano.
const enEspera = (esp, centro) => E.espera.filter(p => p.esp === esp && p.centro === centro).sort(ordenEspera);
const fechaCorta = f =>
  `${+f.slice(8)} ${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][f.slice(5, 7) - 1]}`;
function vEspera() {
  const es = especialidades();
  const esp = es.includes(V.esp) ? V.esp : es[0];
  const l = enEspera(esp, V.centro);
  const k = abiertos(V.centro)
    .filter(k => k.esp === esp)
    .sort((a, b) => momento(a) - momento(b))[0];
  const sit = p => {
    const o = E.ofertas.filter(o => o.pac === p.pac && !o.anulada && cupoId(o.cupo).esp === esp).pop();
    const c = E.citas.find(c => c.pac === p.pac && pendiente(c) && falta(c) >= 0);
    return o
      ? `${o.resp} ${o.fecha === HOY ? 'a las' : `el ${unDia(o.fecha).c}, a las`} ${o.hora}`
      : c
        ? `Cita de ${c.esp} ${c.fecha === HOY ? 'hoy' : 'el ' + diaDe(c.fecha).c} a las ${c.hora}`
        : 'Disponible';
  };
  return (
    `<main class="pagina">${cabecera()}<div class="herr">${segm(
      'esp',
      es.map(e => [e, e]),
      esp,
      'Especialidad',
    )}<button class="nueva" id="anotar-l" data-en-lista="${esp}">${ic('M12 5v14M5 12h14', 15)}` +
    'Agregar a la lista</button></div>' +
    (k
      ? `<button class="f tira1" data-cupo-ver="${k.id}"><i></i><b>Cupo libre, ${cuando(k)}</b>` +
        `<span>${fila(k).aptos[0] ? `Corresponde a ${fila(k).aptos[0].pac}` : 'Nadie puede tomarlo'}</span><u>Ofrecer</u></button>`
      : '') +
    `<section class="f tb esp"><header><b>${plural(l.length, 'persona', 'personas')} en ${esp}</b></header><table><thead><tr><th>Lugar</th><th>Paciente</th><th>Prioridad</th><th>Desde</th>` +
    `<th>Espera</th><th>Situación</th></tr></thead>` +
    `<tbody>${
      l
        .map(
          (p, i) =>
            `<tr><td><b>${i + 1}</b></td><td><button class="lk" data-ficha="${p.pac}">${p.pac}</button>${marcaRiesgo(p)}</td><td>` +
            `<em class="pr p${p.prio[0]}">${p.prio}</em></td><td>${fechaCorta(p.desde)}</td><td>${diasEspera(p.desde)} días</td>` +
            `<td class="${sit(p) === 'Disponible' ? 've' : ''}">${sit(p)}</td></tr>`,
        )
        .join('') || '<tr><td colspan="6" class="vacio">Nadie espera esta especialidad.</td></tr>'
    }</tbody></table></section></main>`
  );
}

// Pacientes: todo lo que se sabe de una persona, por su código.
function personas() {
  const s = new Set([...E.citas.map(c => c.pac), ...E.espera.map(p => p.pac), ...Object.keys(FALTAS)]);
  const n = (V.busca || '')
    .toUpperCase()
    .replace(/^PAC-?/, '')
    .trim();
  return [...s].filter(p => num(p).includes(n)).sort((a, b) => faltas(b) - faltas(a) || a.localeCompare(b));
}
function listaPersonas() {
  const l = personas();
  const n = 9;
  return (
    l
      .slice(0, n)
      .map(p => {
        const c = E.citas
          .filter(c => c.pac === p && pendiente(c) && falta(c) >= 0)
          .sort((a, b) => momento(a) - momento(b))[0];
        const e = E.espera.find(x => x.pac === p);
        return (
          `<li><button id="pe-${p}" data-ficha="${p}" aria-pressed="${p === V.pac}"><b>${p}</b>` +
          `<span>${
            c ? `${c.fecha === HOY ? 'Hoy' : diaDe(c.fecha).c}, ${c.hora}` : e ? 'En espera' : 'Sin próximas citas'
          }</span>${faltas(p) >= FALTAS_RIESGO ? '<i title="Riesgo de inasistencia"></i>' : ''}</button></li>`
        );
      })
      .join('') +
    (l.length > n
      ? `<li class="res">${l.length - n} más. Escribe su código para encontrarlos.</li>`
      : l.length
        ? ''
        : '<li class="res">No hay pacientes con ese código.</li>')
  );
}
function vPacientes() {
  V.pac ||= personas()[0];
  return (
    `<main class="pagina">${cabecera()}<div class="par3"><section class="f lp">` +
    `<input id="filtro-pac" type="search" placeholder="Código, por ejemplo 052" aria-label="Filtrar pacientes por código" value="${esc(
      V.busca || '',
    )}" autocomplete="off"><ul id="z-personas">${listaPersonas()}</ul></section>` +
    `<section class="f fic" id="z-ficha">${V.pac ? ficha(V.pac) : '<p class="vacio">Aún no hay pacientes.</p>'}</section></div></main>`
  );
}
