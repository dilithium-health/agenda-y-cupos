// Editar la ficha. Toda corrección pide un motivo y queda registrada en el servidor.
const fono = p => {
  const f = FONOS[p];
  return f ? `+56 9 ${f.slice(4, 8)} ${f.slice(8)}` : '';
};
const MOTIVOS = ['Error al ingresar', 'Lo informó el paciente', 'Indicación clínica'];
const opciones = (l, sel) => l.map(o => `<option ${o === sel ? 'selected' : ''}>${esc(o)}</option>`).join('');
const lapiz = (t, d) => (V.edita ? `<button class="lk fch" ${d}>${t}</button>` : '');

function lineaFono(p) {
  if (!V.edita) return fono(p) ? `<p class="fono">${fono(p)}</p>` : '';
  return (
    `<form class="linea-f" data-form="fono"><label class="oculto" for="c-fono">Celular</label>` +
    `<input id="c-fono" type="tel" inputmode="tel" placeholder="Celular, 9 dígitos" maxlength="18" autocomplete="off" value="${fono(p)}">` +
    `<button class="mini si">Guardar</button></form>`
  );
}
// Un solo formulario abierto a la vez, debajo de lo que se corrige.
function formulario(tipo, ref) {
  if (!V.edita || V.corr?.tipo !== tipo || V.corr.ref !== String(ref)) return '';
  const x = tipo === 'espera' && E.espera.find(e => e.id === +ref);
  const campo = (id, t, h) => `<label for="${id}">${t}${h}</label>`;
  const que =
    tipo === 'codigo'
      ? campo(
          'c-pac',
          'Código correcto',
          '<input id="c-pac" inputmode="numeric" placeholder="Por ejemplo 052" maxlength="10" autocomplete="off">',
        )
      : tipo === 'espera'
        ? campo('c-prio', 'Prioridad', `<select id="c-prio">${opciones(['Alta', 'Media', 'Baja'], x.prio)}</select>`) +
          campo(
            'c-esp',
            'Especialidad',
            `<select id="c-esp">${opciones(
              [...new Set(PROFESIONALES.filter(p => p.centro === x.centro).map(p => p.esp))],
              x.esp,
            )}</select>`,
          ) +
          campo(
            'c-desde',
            'Ingresó el',
            `<input id="c-desde" type="date" min="${[x.desde, Number(HOY.slice(0, 4)) - 5 + HOY.slice(4)].sort()[0]}" max="${HOY}" value="${x.desde}">`,
          )
        : '<p>Dejará de contar para el riesgo. La cita conserva su estado.</p>';
  return (
    `<li class="cor"><form data-form="${tipo}">${que}${campo(
      'c-motivo',
      'Motivo',
      `<select id="c-motivo">${opciones(MOTIVOS)}</select>`,
    )}<div>` +
    `<button type="button" class="mini" data-corr="">Volver</button><button class="mini si">Guardar corrección</button></div></form></li>`
  );
}
const correcciones = p => E.correcciones.filter(c => c.pac === p || c.antes === p).reverse();
const filaCorreccion = c =>
  `<li class="hecha"><b>${c.campo}</b>` +
  `<span>${c.tipo === 'telefono' ? c.despues.toLowerCase() : `${esc(c.antes)} → ${esc(c.despues)}`}</span>` +
  `<span>${c.hora}, ${esc(c.quien)}${c.tipo === 'telefono' ? '' : '. ' + c.motivo}</span></li>`;
const repintarFicha = foco => {
  if ($('z-ficha')) $('z-ficha').innerHTML = ficha(V.pac);
  if (foco) $(foco)?.focus({ preventScroll: true });
};

document.addEventListener('submit', async ev => {
  const tipo = ev.target.dataset.form;
  if (!tipo) return;
  ev.preventDefault();
  const p = V.pac;
  const ref = V.corr?.ref;
  const v = id => $(id)?.value.trim();
  const base = { motivo: v('c-motivo'), quien: V.quien };
  let r;
  let pac = p;
  if (tipo === 'fono')
    r = await enviar(`pacientes/${p}/telefono`, { telefono: v('c-fono'), quien: V.quien }, 'PUT', true);
  else if (tipo === 'codigo') {
    pac = codigo(v('c-pac'));
    if (!pac) return avisar('Escribe solo los números del código');
    r = await enviar(`citas/${ref}/codigo`, { pac, ...base }, 'POST', true);
  } else if (tipo === 'inasistencia')
    r = await enviar('inasistencias/anulacion', { pac: p, fecha: ref, ...base }, 'POST', true);
  else
    r = await enviar(
      `espera/${ref}/correccion`,
      { prioridad: v('c-prio'), especialidad: v('c-esp'), desde: v('c-desde'), ...base },
      'POST',
      true,
    );
  if (!r) return;
  Object.assign(V, { corr: null, edita: tipo !== 'fono', pac });
  if (pac !== p) V.busca = num(pac);
  pintar('#editar');
  avisar(tipo === 'fono' ? 'Teléfono guardado' : 'Corrección guardada. Queda en el registro.');
});
function clicFicha(b, d) {
  if ('edita' in d) {
    V.edita = !V.edita;
    V.corr = null;
    repintarFicha('editar');
  } else if ('corr' in d) {
    const [tipo, ref] = d.corr.split('|');
    V.corr = tipo ? { tipo, ref } : null;
    repintarFicha(tipo ? { codigo: 'c-pac', espera: 'c-prio', inasistencia: 'c-motivo' }[tipo] : 'editar');
  } else return false;
  return true;
}

/** Primera consulta o consulta de seguimiento, con el nombre oficial. Vacío en las citas creadas aquí. */
const tipoDe = c => E.norma.consultas[c.tipoConsulta]?.oficial || '';
/** Quién es, tres respuestas rápidas y una sola línea de tiempo: lo que viene y lo que ya pasó. */
function ficha(p) {
  const citas = E.citas.filter(c => c.pac === p && !libre(c));
  const espera = E.espera.filter(x => x.pac === p);
  const ofertas = E.ofertas.filter(o => o.pac === p);
  const n = faltas(p);
  const prox = citas.filter(c => pendiente(c) && c.fecha >= HOY).sort((a, b) => momento(a) - momento(b));
  const lugar = x => enEspera(x.esp, x.centro).indexOf(x) + 1;
  const cuantos = x => enEspera(x.esp, x.centro).length;
  const h = E.asistencias.personas[p] || { asistio: 0, falto: 0, cancelo: 0 };
  const hubo = (...l) => citas.filter(c => l.includes(c.estado)).length;
  const fue = h.asistio + hubo('llego', 'atendida');
  const no = h.falto + hubo('no_asistio');
  const cancelo = h.cancelo + hubo('cancelada');
  const centro = CENTROS[(prox[0] || citas[0] || espera[0])?.centro] || '';
  const id = E.norma.identificadores[citas[0]?.tipoId || '7']?.oficial || 'Paciente';
  const u = prox[0];
  const x0 = espera[0];
  const dato = (t, v, d, cl = '') => `<div class="${cl}"><dt>${t}</dt><dd>${v}</dd><p>${d}</p></div>`;
  const fila = (cuandoFue, que, detalle, lado, cl = '', form = '') =>
    `<li class="${cl}"><time>${cuandoFue}</time><i aria-hidden="true"></i><div><b>${que}</b>${detalle ? `<span>${detalle}</span>` : ''}</div>${lado}</li>${form}`;
  const dCita = c => [`Box ${c.box}`, tipoDe(c).toLowerCase()].filter(Boolean).join(', ');
  const corr = (t, tipo, ref, si) => (V.edita ? lapiz(t, `data-corr="${tipo}|${ref}"`) : si);
  const citaF = c =>
    fila(
      `${c.fecha === HOY ? 'Hoy' : diaDe(c.fecha).c}, ${c.hora}`,
      `<button class="lk" data-abrir="${c.id}">${c.esp}</button>`,
      dCita(c),
      pendiente(c)
        ? corr('Código equivocado', 'codigo', c.id, pill(c))
        : c.estado === 'no_asistio' && FALTAS[p]?.includes(c.fecha)
          ? corr('Fue un error', 'inasistencia', c.fecha, pill(c))
          : pill(c),
      c.estado === 'no_asistio' ? 'malo' : c.estado === 'atendida' || c.estado === 'llego' ? 'bueno' : '',
      formulario('codigo', c.id) || (c.estado === 'no_asistio' ? formulario('inasistencia', c.fecha) : ''),
    );
  // Una falta de hoy ya se ve como cita; aquí van las demás.
  const deHoy = {};
  for (const c of citas) if (c.estado === 'no_asistio') deHoy[c.fecha] = (deHoy[c.fecha] || 0) + 1;
  const viejas = (FALTAS[p] || []).filter(f => !(deHoy[f]-- > 0));
  const viene = [
    ...prox.map(citaF),
    ...espera.map(x =>
      fila(
        `Desde ${fechaCorta(x.desde)}`,
        `En espera de ${x.esp}`,
        `Lugar ${lugar(x)} de ${cuantos(x)}`,
        corr('Corregir', 'espera', x.id, `<em class="pr p${x.prio[0]}">${x.prio}</em>`),
        'espera',
        formulario('espera', x.id),
      ),
    ),
  ];
  const antes = [
    ...citas.filter(c => !prox.includes(c)).map(c => [momento(c), citaF(c)]),
    ...viejas.map(f => [
      dia(f) * 1440,
      fila(
        fechaCorta(f),
        'No asistió',
        `Hace ${dias(diasEspera(f))}`,
        corr(
          'Fue un error',
          'inasistencia',
          f,
          `<small>${diasEspera(f) <= VENTANA_RIESGO ? 'Cuenta para el riesgo' : 'Ya no cuenta'}</small>`,
        ),
        'malo',
        formulario('inasistencia', f),
      ),
    ]),
    ...ofertas.map(o => {
      const k = cupoId(o.cupo);
      return [
        o.momento,
        fila(
          o.fue,
          `Se le ofreció ${k.esp}`,
          `${cuando(k)}, box ${k.box}`,
          `<small>${o.resp}${o.anulada ? ', anulada' : ''}</small>`,
        ),
      ];
    }),
  ]
    .sort((a, b) => b[0] - a[0])
    .map(x => x[1]);
  const grupo = (t, l, nada) =>
    l.length
      ? `<section><h3>${t}</h3><ol class="linea-p">${l.join('')}</ol></section>`
      : nada
        ? `<section><h3>${t}</h3><p class="nada-p">${nada}</p></section>`
        : '';
  return (
    `<header class="fi"><div><small>${id}</small><h2 id="t-ficha" tabindex="-1">${p}</h2></div>${lineaFono(p)}` +
    `<button class="editar" id="editar" data-edita aria-pressed="${!!V.edita}">${V.edita ? 'Listo' : 'Editar ficha'}</button></header>` +
    (n >= FALTAS_RIESGO
      ? `<p class="riesgo-p"><b>Riesgo de inasistencia</b>Faltó ${n} veces en los últimos 90 días.</p>`
      : '') +
    `<dl class="tres-p">${dato('Próxima cita', u ? `${u.fecha === HOY ? 'Hoy' : diaDe(u.fecha).c}, ${u.hora}` : 'Sin cita', u ? `${u.esp}, ${centro}` : 'No tiene horas tomadas')}` +
    dato(
      'Lista de espera',
      x0 ? `${lugar(x0)} de ${cuantos(x0)}` : 'No espera',
      x0
        ? `${x0.esp}${espera.length > 1 ? ` y ${espera.length - 1} más` : `, hace ${dias(diasEspera(x0.desde))}`}`
        : 'No está en ninguna lista',
    ) +
    dato(
      'Asistencia',
      fue + no ? `${fue} de ${fue + no}` : 'Sin registro',
      fue + no || cancelo ? `En 6 meses. Canceló ${cancelo}` : 'Primera vez',
    ) +
    '</dl>' +
    `<div class="fi2">${grupo('Lo que viene', viene, 'No tiene citas ni espera una hora.')}${grupo('Historial', antes, 'Aún no hay nada registrado.')}` +
    (correcciones(p).length
      ? `<section><h3>Correcciones</h3><ul>${correcciones(p).map(filaCorreccion).join('')}</ul></section>`
      : '') +
    '</div>'
  );
}
