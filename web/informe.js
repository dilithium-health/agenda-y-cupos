// Informe de Jefatura: una página A4 con lo consolidado del período. No lleva datos de pacientes, porque un informe circula.
// El PDF lo crea el navegador al imprimir: no hace falta instalar nada y el texto se puede copiar.
const NOMBRE_I = {
  hoy: 'Informe del día',
  tres: 'Informe de 3 días',
  semana: 'Informe semanal',
  mes: 'Informe mensual',
  ano: 'Informe anual',
};
const DE_AHORA = ['jcupos', 'jasis', 'jespera'];
function lecturaI(a, p, sube, clara) {
  return !I().hayAntes || p === null
    ? 'Sin comparación'
    : breve()
      ? 'Pocos casos'
      : !clara
        ? 'Parecido'
        : (a - p) * sube > 0
          ? 'Mejor'
          : 'Peor';
}
function hojaInforme() {
  const {
      total: a,
      previo: p,
      espera: e,
      esperaAntes: ep,
      porEsp,
      porCentro,
      desde,
      hasta,
      antes,
      hayAntes,
      ejemplo,
    } = I(),
    u = enHoras() ? 'horas' : 'minutos',
    perd = perdidoDe(a),
    cada = perd ? Math.round(a.agendado / perd) : 0;
  const m = partes([a.minFalto, a.minTarde, a.minPerdido]),
    causas = Object.values(CAUSAS).map((t, i) => ({ t, n: m[i] })),
    peor = [...causas].sort((x, y) => y.n - x.n)[0],
    max = Math.max(...m, 1);
  const cifras = [
    [`Tiempo perdido, en ${u}`, T(perd), T(perdidoDe(p)), -1, importa(citasPerdidas(a), citasPerdidas(p))],
    ['Cupos liberados', a.liberados, p.liberados, 0, false],
    ['Cupos recuperados', a.recuperados, p.recuperados, 1, importa(a.recuperados, p.recuperados)],
    ['Citas a las que no llegaron', a.faltaron, p.faltaron, -1, importa(a.faltaron, p.faltaron)],
    ['Espera promedio, en días', e, ep, -1, ep !== null && Math.abs(e - ep) >= 3 && Math.abs(e - ep) >= 0.1 * ep],
  ];
  const tb = (cab, l) =>
    `<table><thead><tr>${cab.map(c => `<th>${c}</th>`).join('')}</tr></thead>` +
    `<tbody>${l.map(f => `<tr>${f.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const grupo = (t, l, nom) =>
    tb(
      [t, `Tiempo perdido (${u})`, 'Cupos recuperados', 'No llegaron', 'Espera (días)'],
      conPerdida(l).map(x => [
        nom(x.k),
        num1(x.perd),
        `${num1(x.recuperados)} de ${num1(x.liberados)}`,
        num1(x.faltaron),
        x.espera,
      ]),
    );
  const lista = consejos(res())
    .filter(x => DE_AHORA.includes(x.en.split(' ')[0]))
    .slice(0, 3);
  return (
    `<article class="a4"><header><div><h2>${NOMBRE_I[V.per]}</h2><p>${V.jc ? CENTROS[V.jc] : Object.values(CENTROS).join(' y ')}</p></div><dl>` +
    `<dt>Período</dt><dd>${mayus(tramoF(desde, hasta)).replace('El ', '')}</dd>${
      hayAntes ? `<dt>Comparado con</dt><dd>${mayus(tramoF(...antes)).replace('El ', '')}</dd>` : ''
    }<dt>Emitido</dt>` +
    `<dd>${fechaDe(HOY, { day: 'numeric', month: 'long', year: 'numeric' })}, ${reloj()}</dd></dl></header>` +
    `<p class="concl">${
      perd
        ? `Se perdieron <b>${num1(T(perd))} ${u}</b> de consulta: 1 de cada ${cada}. El motivo principal fue «${peor.t.toLowerCase()}».`
        : 'No se perdió tiempo de consulta en este período.'
    }</p>` +
    `<section><h3>Cifras principales</h3>${
      hayAntes
        ? tb(
            ['Indicador', 'Este período', 'Anterior', 'Lectura'],
            cifras.map(([t, x, y, s, c]) => [t, num1(x), y !== null ? num1(y) : '–', s ? lecturaI(x, y, s, c) : '–']),
          )
        : tb(
            ['Indicador', 'Hoy'],
            cifras.map(([t, x]) => [t, num1(x)]),
          )
    }</section>` +
    `<section><h3>Por qué se pierde tiempo</h3>` +
    `<ul>${causas
      .map(
        c =>
          `<li><span>${c.t}</span><i><u style="width:${(c.n / max) * 100}%"></u></i>` + `<b>${num1(c.n)} ${u}</b></li>`,
      )
      .join('')}</ul></section>` +
    `<section><h3>Por especialidad</h3>${grupo('Especialidad', porEsp, k => k)}</section>${
      V.jc ? '' : `<section><h3>Por centro</h3>${grupo('Centro', porCentro, k => CENTROS[k])}</section>`
    }` +
    (lista.length
      ? `<section><h3>Qué conviene hacer ahora</h3>` +
        `<ol>${lista.map(x => `<li><b>${x.t}.</b> ${x.d}</li>`).join('')}</ol></section>`
      : '') +
    `<footer><p>Tiempo perdido: personas que no llegaron, cancelaciones con menos de 1 hora y cupos que nadie tomó.${hayAntes ? ' «Parecido» indica que la diferencia puede ser azar.' : ''}</p>${
      ejemplo
        ? '<p><b>Incluye un historial de ejemplo inventado. Estas cifras no describen a un centro real.</b></p>'
        : ''
    }</footer></article>`
  );
}
const vInforme = conI(
  () =>
    `<main class="pagina jefat inf">${cabecera()}${filtroJ(
      `<div class="bot-i">` +
        `<button class="vol" data-ir="jefa">Volver</button>` +
        `<button class="inf-b" id="guardar-pdf" data-pdf>${ic(DIB.bajar, 15)}Guardar PDF</button></div>`,
    )}${hojaInforme()}</main>`,
);
/** El navegador propone el título de la página como nombre del archivo. */
function guardarPdf() {
  const t = document.title;
  document.title = `${NOMBRE_I[V.per]} ${HOY}${V.jc ? ' ' + CENTROS[V.jc] : ''}`;
  addEventListener(
    'afterprint',
    () => {
      document.title = t;
    },
    { once: true },
  );
  print();
}
