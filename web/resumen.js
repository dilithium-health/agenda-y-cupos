// Resumen del momento: se abre al tocar la esfera. Cada punto sale de la agenda y de las reglas; nada es texto generado.
const suma = l => l.reduce((a, c) => a + c.dur, 0);
function lecturas() {
  const hoy = delDia();
  const pend = hoy.filter(c => pendiente(c) && falta(c) >= 0);
  const r = [];
  const uno = sugerencias()[0];
  if (uno)
    r.push({
      t: 'Lo primero',
      f: uno.f,
      d: uno.por.at(-1) + '.',
      cita: uno.cita,
      color: COLOR[uno.tipo],
      b: uno.b,
      a: uno.d,
    });
  // R2: después de este límite, si la persona cancela, el cupo ya no se puede ofrecer.
  const x = pend
    .filter(c => falta(c) > 60 && c.id !== uno?.cita && (riesgo(c) || c.estado === 'agendada'))
    .sort((a, b) => riesgo(b) - riesgo(a) || momento(a) - momento(b))[0];
  if (x)
    r.push({
      t: 'Con hora límite',
      f: `Llama a ${x.pac} antes de las ${hhmm(momento(x) - 60)}.`,
      d: `${riesgo(x) ? `Faltó ${faltas(x.pac)} veces.` : 'Aún no confirma.'} Si cancela después, la hora de las ${x.hora} se pierde.`,
      cita: x.id,
      color: COLOR.riesgo,
      b: 'Ver cita',
      a: `data-abrir="${x.id}"`,
    });
  const prox = pend.filter(c => falta(c) <= 60);
  const sin = prox.filter(c => c.estado === 'agendada').length;
  r.push({
    t: 'Próxima hora',
    f: prox.length ? `${prox.length === 1 ? 'Llega 1 persona' : `Llegan ${prox.length} personas`}.` : 'No llega nadie.',
    d: prox.length
      ? `${sin ? `${sin} sin confirmar` : 'Todas confirmadas'}. La primera es ${prox[0].pac}, a las ${prox[0].hora}.`
      : 'Buen momento para confirmar las citas que siguen.',
    cita: prox[0]?.id,
    color: COLOR.confirmar,
    b: 'Ver citas',
    a: 'data-ir="citas"',
  });
  const porHora = {};
  for (const c of pend) if (falta(c) > 60) (porHora[c.hora.slice(0, 2)] ??= []).push(c);
  const punta = Object.entries(porHora).sort((a, b) => b[1].length - a[1].length || a[0] - b[0])[0];
  if (punta?.[1].length > 2) {
    const s = punta[1].filter(c => c.estado === 'agendada').length;
    r.push({
      t: 'Hora más cargada',
      f: `${+punta[0]}:00, con ${punta[1].length} llegadas.`,
      d: s ? `${s} sin confirmar: conviene llamarlas antes.` : 'Todas confirmadas.',
      cita: punta[1][0].id,
      color: COLOR.confirmar,
      b: 'Recordar',
      a: 'data-ir="recordar"',
    });
  }
  const libres = especialidades()
    .flatMap(esp => horas({ id: -1, pac: '', fecha: HOY, dur: 30, esp, centro: V.centro }).map(h => ({ ...h, esp })))
    .sort((a, b) => a.hora.localeCompare(b.hora));
  r.push({
    t: 'Si llega alguien sin cita',
    f: libres.length ? `Hay espacio a las ${libres[0].hora}, en ${libres[0].esp}.` : 'Hoy no quedan horarios libres.',
    d: libres.length
      ? `Box ${libres[0].box}. Quedan ${libres.length} espacios de 30 min hoy.`
      : 'Se puede agendar para otro día.',
    b: 'Agendar',
    a: 'data-nueva',
  });
  return r;
}
function balance() {
  const l = E.citas.filter(c => c.centro === V.centro && c.fecha === HOY);
  const k = E.cupos.filter(k => k.centro === V.centro && k.fecha === HOY);
  const con = new Set(k.map(k => k.cita));
  const perdido =
    suma(l.filter(c => c.estado === 'no_asistio' || (c.estado === 'cancelada' && !con.has(c.id)))) +
    suma(k.filter(vencido));
  const ganado = suma(k.filter(k => k.tomado));
  return `Hoy se han perdido ${perdido} min de consulta y se han recuperado ${ganado}.`;
}
const cuerpoResumen = () =>
  `<ul class="lect">${lecturas()
    .map(
      (x, i) =>
        `<li style="--i:${i}" data-lee="${x.cita ?? ''}" data-color="${x.color || ''}"><div><span>${x.t}</span><b>${x.f}</b><p>${x.d}</p></div>` +
        `<button class="hacer1" id="lee-${i}" ${x.a}>${x.b}</button></li>`,
    )
    .join('')}</ul><footer><p class="pista">${balance()}</p>` +
  `<button class="copia" id="copiar" data-copiar title="Copia el resumen para el cambio de turno">${ic(
    'M9 9h10v11H9zM5 15V4h10',
    14,
  )}Copiar</button></footer>`;
const vResumen = () =>
  `<div class="velo" data-cerrar></div><section class="hoja resu" role="dialog" aria-modal="true" aria-labelledby="t-hoja">` +
  `<header><div><h2 id="t-hoja" tabindex="-1">Resumen del momento</h2><p>${CENTROS[V.centro]}, <span data-reloj>${reloj()}</span></p></div>` +
  `<button class="cerrar" data-cerrar aria-label="Cerrar">${icono('M5 5l10 10M15 5L5 15', 20, 20, 1.8)}</button></header>` +
  `<canvas id="holo2" aria-hidden="true"></canvas><div id="z-resumen">${cuerpoResumen()}</div></section>`;

function abrirResumen() {
  V.resumen = true;
  pintar('#t-hoja');
  const x = lecturas()[0];
  enfocar(x?.cita, x?.color);
  const hoja = q('.resu');
  hoja.classList.add('entra');
  setTimeout(() => hoja.classList.remove('entra'), 1200);
  if (!quieto.matches)
    q('.hoja').animate(
      [
        { transform: 'translateX(40px)', opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
}
// La esfera mira el punto que se está leyendo.
const mirar = ev => {
  const l = ev.target.closest?.('[data-lee]');
  if (l && l.dataset.lee !== ORBE.leo) {
    ORBE.leo = l.dataset.lee;
    if (l.dataset.lee) enfocar(+l.dataset.lee, l.dataset.color);
  }
};
document.addEventListener('pointerover', mirar);
document.addEventListener('focusin', mirar);
/** Cambia solo las palabras que cambiaron. Nada se vuelve a dibujar, y lo que se está por tocar no se mueve. */
function ponerAlDia() {
  const z = $('z-resumen');
  const filas = [...z.querySelectorAll('.lect li')];
  const l = lecturas();
  const texto = (e, t) => {
    if (e.textContent !== t) e.textContent = t;
  };
  if (q('.resu').classList.contains('entra') || z.querySelector('.lect li:hover, .lect :focus')) return;
  if (filas.length !== l.length) {
    z.innerHTML = cuerpoResumen();
    return;
  }
  l.forEach((x, i) => {
    const f = filas[i];
    const b = f.querySelector('button');
    const nuevo = document.createElement('div');
    texto(f.querySelector('span'), x.t);
    texto(f.querySelector('b'), x.f);
    texto(f.querySelector('p'), x.d);
    nuevo.innerHTML = `<button class="hacer1" id="lee-${i}" ${x.a}>${x.b}</button>`;
    if (b.outerHTML !== nuevo.innerHTML) b.replaceWith(nuevo.firstChild);
    f.dataset.lee = x.cita ?? '';
    f.dataset.color = x.color || '';
  });
  texto(z.querySelector('footer .pista'), balance());
}
async function copiarResumen() {
  const texto = [
    `${CENTROS[V.centro]}, ${diaDe(HOY).l}, ${reloj()}`,
    ...lecturas().map(x => `- ${x.t}: ${x.f} ${x.d}`),
    balance(),
  ].join('\n');
  try {
    await navigator.clipboard.writeText(texto);
    avisar('Resumen copiado, listo para pegar');
  } catch {
    avisar('El navegador no permitió copiar');
  }
}
