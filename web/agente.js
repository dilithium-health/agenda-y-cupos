// El asistente en pantalla: pone en palabras lo que decide src/asistente.ts, el mismo código que usa el servidor. Aquí no se decide nada.
const enPalabras = {
  ofrecer(s) {
    const k = cupoId(s.cupo);
    const p = E.espera.find(p => p.pac === s.pac && p.esp === k.esp && p.centro === k.centro);
    const hoy = k.fecha === HOY;
    return {
      tipo: 'cupos',
      cita: k.cita,
      f: `Ofrece el cupo ${hoy ? `de las ${k.hora}` : `del ${diaDe(k.fecha).c}, ${k.hora},`} a ${s.pac}.`,
      por: [
        `Prioridad ${p.prio.toLowerCase()}, espera ${diasEspera(p.desde)} días`,
        hoy ? `Quedan ${enHm(falta(k))} para usarlo` : 'Hay tiempo para avisarle',
      ],
      b: 'Ofrecer',
      d: `data-cupo-ver="${k.id}"`,
    };
  },
  sin_candidatos(s) {
    const k = cupoId(s.cupo);
    const n = fila(k).fuera;
    return {
      tipo: 'cupos',
      cita: k.cita,
      f: `Nadie puede tomar el cupo ${k.fecha === HOY ? `de las ${k.hora}` : `del ${diaDe(k.fecha).c}`}.`,
      por: [n[0] ? `${n[0].pac}: ${n[0].motivo.toLowerCase()}` : `No queda nadie en espera de ${k.esp}`],
      b: 'Ver cupo',
      d: `data-cupo-ver="${k.id}"`,
    };
  },
  mover: s => ({
    tipo: 'atrasos',
    f: `Si ${s.pac} aún viene, muévelo a las ${s.hora}.`,
    por: [`Lleva ${enHm(s.atraso)} de atraso`, `Box ${s.box} está libre por ${cita(s.cita).dur} min`],
    b: 'Reubicar',
    d: `data-mover="${s.cita}" data-a="${s.hora}" data-prof="${s.prof}"`,
  }),
  buscar: s => ({
    tipo: 'atrasos',
    f: `Llama a ${s.pac}: no ha llegado.`,
    por: [
      `Lleva ${enHm(s.atraso)} de atraso`,
      s.espacio ? `Si se demora, hay espacio a las ${s.espacio}` : 'Hoy no queda otro horario libre',
    ],
    b: 'Ver cita',
    d: `data-abrir="${s.cita}"`,
  }),
  inasistencia: s => ({
    tipo: 'atrasos',
    f: `${s.pac} no llegó. Registra su inasistencia.`,
    por: [`Lleva ${enHm(s.atraso)} de atraso`, 'Su hora ya no se recupera'],
    b: 'No asistió',
    d: `data-id="${s.cita}" data-estado="no_asistio"`,
  }),
  confirmar(s) {
    const c = cita(s.cita);
    const hoy = c.fecha === HOY;
    return {
      tipo: s.riesgo ? 'riesgo' : 'confirmar',
      f: hoy ? `Llama a ${s.pac} antes de las ${hhmm(s.limite)}.` : `Adelanta: confirma a ${s.pac}.`,
      por: [
        s.riesgo
          ? `Faltó ${faltas(s.pac)} veces en 90 días`
          : `Cita ${hoy ? 'de hoy' : 'del ' + diaDe(c.fecha).c} a las ${c.hora}, sin confirmar`,
        s.reemplazo ? `Si cancela a tiempo, sigue ${s.reemplazo}` : 'Si cancela, no hay reemplazo',
      ],
      b: 'Confirmó',
      d: `data-id="${c.id}" data-estado="confirmada"`,
    };
  },
};
const sugerencias = () =>
  sugerir({
    ahora: AHORA,
    centro: V.centro,
    citas: E.citas,
    cupos: E.cupos,
    espera: E.espera,
    ofertas: E.ofertas,
    profesionales: PROFESIONALES,
    faltas: FALTAS,
  }).map(s => ({ id: s.id, cita: s.cita, ...enPalabras[s.tipo](s) }));
const COLOR = { cupos: '229,80,31', atrasos: '226,146,20', riesgo: '199,60,140', confirmar: '103,30,117' };
/** Lo que el asistente muestra ahora. El monitor no lo repite. */
const propuesta = (l = sugerencias()) => l[Math.min(V.asis, l.length - 1)];
function asistente() {
  const l = sugerencias();
  const a = propuesta(l);
  const i = l.indexOf(a);
  if (!V.resumen) enfocar(a?.cita, COLOR[a?.tipo]);
  if (!a) return '<p class="frase">Todo al día. No hay nada que proponer.</p>';
  return (
    `<p class="frase">${a.f}</p>` +
    `<ul class="por" aria-label="Por qué">${a.por
      .slice(0, 2)
      .map(t => `<li>${ic('M5 12.500l4.500 4.500L19 7.500', 13)}${t}</li>`)
      .join('')}</ul>` +
    `<button class="pild" id="paso" ${a.d}>${a.b}</button>` +
    (l.length > 1
      ? `<div class="pts" role="group" aria-label="Sugerencias">${l
          .map(
            (_, n) =>
              `<button id="as-${n}" data-asis="${n}" aria-pressed="${n === i}" aria-label="Sugerencia ${n + 1}"></button>`,
          )
          .join('')}</div>`
      : '')
  );
}
async function reubicar(id, hora, prof, fecha) {
  const c = cita(id);
  const r = await enviar(`citas/${id}/horario`, { hora, profesional: prof, quien: V.quien, ...(fecha && { fecha }) });
  if (!r) return;
  V.asis = 0;
  V.mueve = null;
  if (V.box) {
    Object.assign(V, { box: String(r.box), dia: r.fecha, sel: id });
    pintar('#f' + id);
  } else pintar('#paso');
  avisar(`${c.pac} quedó ${r.fecha === HOY ? 'hoy' : 'el ' + diaDe(r.fecha).c} a las ${hora}, box ${r.box}`);
}
