// Los boxes del día y la hoja de un box, con cada cita y lo que se puede hacer con ella.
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
