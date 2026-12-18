// Monitor: lo urgente, lo de hoy por hora y, al final, los cupos de otros días. El lugar en la lista es la prioridad, así que nada se mueve solo.
const NIVEL = { 3: 'Crítico', 2: 'Atención', 1: 'Aviso' };
const MON = { pestana: 'activas' };

function alertas(centro) {
  const l = [];
  const lugar = c => `${c.esp}, box ${c.box}`;
  for (const k of abiertos(centro)) {
    const m = falta(k);
    l.push({
      id: 'k' + k.id,
      tipo: 'cupos',
      n: m <= 120 ? 3 : k.fecha === HOY ? 2 : 1,
      t: `Cupo libre, ${cuando(k)}`,
      sub: lugar(k),
      v: k.fecha === HOY ? `${m} min` : diaDe(k.fecha).c,
      vs: k.fecha === HOY ? 'quedan' : '',
      peso: 1e5 - m,
      accion: ['data-cupo-ver="' + k.id + '"', 'Ofrecer'],
    });
  }
  for (const c of E.citas) {
    if (c.centro !== centro || c.fecha !== HOY) continue;
    const m = -falta(c);
    if (tarde(c))
      l.push({
        id: 't' + c.id,
        tipo: 'atrasos',
        cita: c.id,
        n: m >= 20 ? 3 : m >= 10 ? 2 : 1,
        t: `${c.pac} no ha llegado`,
        sub: lugar(c),
        v: `${m} min`,
        vs: 'tarde',
        peso: 1e3 + m,
        accion:
          c.estado === 'confirmada'
            ? [`data-id="${c.id}" data-estado="llego"`, 'Llegó']
            : [`data-id="${c.id}" data-estado="confirmada"`, 'Confirmar'],
      });
    else if (pendiente(c) && riesgo(c) && m >= -60)
      l.push({
        id: 'r' + c.id,
        tipo: 'riesgo',
        cita: c.id,
        n: m >= -30 ? 2 : 1,
        t: `${c.pac} podría faltar`,
        sub: `Faltó ${faltas(c.pac)} veces, box ${c.box}`,
        v: `${-m} min`,
        vs: 'para su hora',
        peso: 500 + m,
        accion:
          c.estado === 'agendada'
            ? [`data-id="${c.id}" data-estado="confirmada"`, 'Confirmar']
            : [`data-id="${c.id}" data-estado="llego"`, 'Llegó'],
      });
  }
  return l.sort((a, b) => b.n - a.n || b.peso - a.peso);
}
/** Quienes faltan por llegar hoy y no tienen alerta: el siguiente trabajo de recepción. */
function porLlegar() {
  const ya = new Set(alertas(V.centro).map(a => a.cita));
  return delDia().filter(c => pendiente(c) && falta(c) >= 0 && !ya.has(c.id));
}
const fila1 = (id, n, hora, quien, que, cuanto, abre, [d, t]) =>
  `<li class="al a${n}" data-al="${id}"><time>${hora}</time><i class="luz" title="${NIVEL[n] || 'Por llegar'}"></i>` +
  `<button class="abre" id="al-${id}" ${abre}><b>${quien}</b><span>${que}</span></button><p>${cuanto}</p>` +
  `<button class="hacer1" id="ah-${id}" ${d}>${t}</button></li>`;
const enHm = m => (m < 60 ? `${m} min` : `${(m / 60) | 0} h ${String(m % 60).padStart(2, 0)}`);
const QUE = { cupos: 'Por ofrecer', atrasos: 'No ha llegado', riesgo: 'Podría faltar' };
function filaAlerta(a) {
  if (a.tipo === 'cupos') {
    const k = cupoId(+a.id.slice(1));
    const yo = fila(k).aptos[0];
    const hoy = k.fecha === HOY;
    return fila1(
      a.id,
      a.n,
      hoy ? k.hora : diaDe(k.fecha).c,
      hoy ? 'Cupo libre' : `${k.hora}, ${k.esp}`,
      `${hoy ? k.esp + '. ' : ''}${yo ? `Le toca a ${yo.pac}` : 'Nadie puede tomarlo'}`,
      hoy ? enHm(falta(k)) : '',
      a.accion[0],
      a.accion,
    );
  }
  const c = cita(a.cita);
  return fila1(
    a.id,
    a.n,
    c.hora,
    c.pac,
    `Box ${c.box}, ${QUE[a.tipo].toLowerCase()}`,
    a.tipo === 'atrasos' ? `${enHm(-falta(c))} tarde` : `en ${enHm(falta(c))}`,
    `data-abrir="${a.cita}"`,
    a.accion,
  );
}
/** Lo crítico queda fijo: nunca sale de la pantalla. */
function filasFijas() {
  const l = MON.pestana === 'historial' ? [] : porAtender().filter(a => a.n === 3);
  return l.length ? `<h3 class="rotulo">Ahora</h3><ul class="fijas">${l.map(filaAlerta).join('')}</ul>` : '';
}
/** Lo de hoy en orden de hora, con lo atrasado arriba; después, los cupos de otros días por fecha. */
function grupos() {
  const l = porAtender().filter(a => a.n < 3);
  const deHoy = a => a.tipo !== 'cupos' || cupoId(+a.id.slice(1)).fecha === HOY;
  const cuando1 = a => momento(a.tipo === 'cupos' ? cupoId(+a.id.slice(1)) : cita(a.cita));
  const hoy = [
    ...l.filter(deHoy).map(a => [cuando1(a), filaAlerta(a)]),
    ...porLlegar().map(c => [
      momento(c),
      fila1(
        'c' + c.id,
        0,
        c.hora,
        c.pac,
        `Box ${c.box}, ${c.esp.toLowerCase()}`,
        falta(c) ? `en ${enHm(falta(c))}` : 'ahora',
        `data-abrir="${c.id}"`,
        c.estado === 'confirmada'
          ? [`data-id="${c.id}" data-estado="llego"`, 'Llegó']
          : [`data-id="${c.id}" data-estado="confirmada"`, 'Confirmar'],
      ),
    ]),
  ];
  return [
    ['Hoy', hoy],
    ['Cupos por ofrecer, próximos días', l.filter(a => !deHoy(a)).map(a => [cuando1(a), filaAlerta(a)])],
  ]
    .filter(([, x]) => x.length)
    .map(([t, x]) => [t, x.sort((a, b) => a[0] - b[0]).map(y => y[1])]);
}
function filasMonitor() {
  if (MON.pestana === 'historial')
    return `<ul>${
      E.eventos
        .filter(e => e.centro === V.centro)
        .map(
          e =>
            `<li class="ev"><time>${e.hora}</time><i class="luz l${e.nivel}"></i><div><b>${esc(e.texto)}</b></div>` +
            `<span>${esc(e.quien)}</span></li>`,
        )
        .join('') || '<li class="limpio">Aún no hay movimientos. Aquí queda todo lo que se registre.</li>'
    }</ul>`;
  return (
    grupos()
      .map(([t, l]) => `<h3 class="rotulo">${t}<span>${l.length}</span></h3><ul>${l.join('')}</ul>`)
      .join('') || '<ul><li class="limpio">Nada más por atender hoy</li></ul>'
  );
}
const porAtender = () => alertas(V.centro);
const conteo = () => {
  const l = porAtender();
  return [3, 2, 1]
    .filter(n => l.some(a => a.n === n))
    .map(
      n =>
        `<span><i class="luz l${n}"></i>${(k =>
          `${k} ${NIVEL[n].toLowerCase()}${k > 1 ? (n === 2 ? 'es' : 's') : ''}`.replace('atenciónes', 'atenciones'))(
          l.filter(a => a.n === n).length,
        )}</span>`,
    )
    .join('');
};
function monitor() {
  const b = (g, k, t, on) => `<button id="${g}-${k}" data-${g}="${k}" aria-pressed="${on}">${t}</button>`;
  return (
    `<section class="f monitor" aria-label="Monitor de alertas"><header><b>Monitor</b><div class="conteo" id="conteo">${conteo()}</div>` +
    `<div class="seg ch" role="group" aria-label="Vista">${b('pest', 'activas', 'Activas', MON.pestana === 'activas')}${b(
      'pest',
      'historial',
      'Historial',
      MON.pestana === 'historial',
    )}</div>` +
    `</header>` +
    `<div id="fijas">${filasFijas()}</div>` +
    `<div class="alertas ${MON.pestana}" id="alertas">${filasMonitor()}</div></section>`
  );
}

document.addEventListener(
  'scroll',
  ev => {
    if (ev.target.id === 'alertas' && MON.pestana === 'activas') MON.alto = ev.target.scrollTop;
  },
  true,
);

// Solo se redibuja lo que cambió, sin perder el foco ni el lugar.
function refrescar() {
  qq('[data-reloj]').forEach(e => (e.textContent = reloj()));
  const ctl = $('ctl-h');
  const h = controlesHora();
  if (ctl && ctl.dataset.h !== h && !ctl.contains(document.activeElement)) {
    ctl.innerHTML = ctl.dataset.h = h;
  }
  refrescarCampana();
  if (V.vista === 'citas' && !V.box && !q('#z-citas')?.contains(document.activeElement)) {
    const h = filasCitas();
    if ($('z-citas').dataset.h !== h) {
      $('z-citas').innerHTML = h;
      $('z-citas').dataset.h = h;
    }
  }
  if (V.vista === 'cupos') {
    const k = abiertos(V.centro).sort((a, b) => momento(a) - momento(b));
    const x = k.find(k => k.id === V.cupo) || k[0];
    if ($('z-tiempo')) {
      if (x) $('z-tiempo').innerHTML = tiempoCupo(x);
      else pintar();
    }
  }
  // Boxes: el uso cambia con la hora aunque nadie registre nada.
  if (V.vista === 'hoy' && !V.box) {
    const z = q('.boxes');
    const id = document.activeElement?.id;
    const h = boxesDelDia();
    if (z.dataset.h !== h) {
      z.innerHTML = h;
      z.dataset.h = h;
      if (id && document.activeElement?.id !== id) $(id)?.focus({ preventScroll: true });
    }
  }
  if (V.vista === 'recordar' && $('z-prog') && !$('z-prog').contains(document.activeElement)) {
    const h = filasProg();
    const z = $('z-prog');
    if (z.dataset.h !== h) {
      z.innerHTML = z.dataset.h = h;
      ponerBarra();
    }
  }
  if (V.resumen) ponerAlDia();
  if (V.vista !== 'panel') return;
  const y = {};
  const foco = document.activeElement?.id;
  const ul = $('alertas');
  const abajo = ul.scrollHeight - ul.scrollTop - ul.clientHeight < 30;
  qq('[data-al]').forEach(e => (y[e.dataset.al] = [e.getBoundingClientRect().top, e.className]));
  const poner = (id, h) => {
    const e = $(id);
    if (e && e.dataset.h !== h) {
      e.innerHTML = h;
      e.dataset.h = h;
    }
  };
  poner('conteo', conteo());
  poner('fijas', filasFijas());
  poner('alertas', filasMonitor());
  const l = delDia();
  poner('z-kpi', cifras(l));
  poner('z-asis', asistente());
  poner('z-estado', estadoDia(l));
  poner('z-dia', elDia(l));
  poner('z-boxes', listaBoxes());
  if (foco && document.activeElement?.id !== foco) $(foco)?.focus({ preventScroll: true });
  if (MON.pestana === 'historial' && abajo) ul.scrollTop = ul.scrollHeight;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  qq('[data-al]').forEach(e => {
    const p = y[e.dataset.al];
    const dy = p ? p[0] - e.getBoundingClientRect().top : 24;
    if (Math.abs(dy) > 1)
      e.animate(
        [
          { transform: `translateY(${dy}px)`, opacity: p ? 1 : 0 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 620, easing: 'cubic-bezier(.2,.8,.2,1)' },
      );
    if (p && p[1] !== e.className)
      e.animate([{ backgroundColor: 'rgba(229,80,31,.16)' }, { backgroundColor: 'transparent' }], { duration: 1600 });
  });
}
