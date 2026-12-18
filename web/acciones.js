// Dibujar la pantalla y registrar lo que hace la secretaria: estados, respuestas y anulaciones.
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
