// Títulos del acceso: una palabra a la vez, como los créditos de una película, en bucle hasta que la persona ingresa.
// Los colores son los del anillo y se encadenan: casi siempre una palabra parte del tono en que terminó la anterior.
const VIOLETA = '#6A2380';
const AZUL = '#2A6FCB';
const INDIGO = '#3F3A9E';
const CORAL = '#D2603A';
const TITULOS = [
  ['Health', VIOLETA, AZUL],
  ['Medical', AZUL, INDIGO],
  ['Trust', INDIGO, VIOLETA],
  ['Care', VIOLETA, CORAL],
  ['Time', CORAL, VIOLETA],
  ['People', VIOLETA, INDIGO],
];
// El movimiento es solo CSS (estilos/titulos.css). Para el lector de pantalla, el título es el nombre de la aplicación.
const titulos = () =>
  `<div class="titulos" lang="en" aria-hidden="true" style="--n:${TITULOS.length}">${TITULOS.map(
    ([p, de, a], i) =>
      `<span style="--p:${i};--t:${p.length};--de:${de};--a:${a}">${[...p].map((l, j) => `<i style="--l:${j}">${l}</i>`).join('')}</span>`,
  ).join('')}</div>`;
