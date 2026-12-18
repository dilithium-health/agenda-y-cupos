// El Panel: qué pasa hoy en el centro, box por box, y las cifras del día.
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
