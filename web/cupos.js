// Ofrecer un cupo: a quién llamar (R3 y R4), la lista de espera del cupo y el registro de ofertas.
// Cupos: una llamada a la vez
const puedeAnular = o => {
  const k = cupoId(o.cupo);
  // Si la hora volvió a liberarse, una respuesta mal registrada en el cupo anterior todavía se puede corregir.
  const reabierto = E.cupos.some(
    x =>
      x.id !== k.id &&
      !x.tomado &&
      x.centro === k.centro &&
      x.box === k.box &&
      x.fecha === k.fecha &&
      x.hora === k.hora,
  );
  return !o.anulada && momento(k) > AHORA && (!k.tomado || o.resp === 'Aceptó' || reabierto);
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
/** A quién llamar por este cupo (R3 y R4), con los tres botones de respuesta. Si no queda nadie, se puede dar a otra persona. */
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
