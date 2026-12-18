// Un cupo recuperado se celebra con un soplo de luces: menos de un segundo, sin tapar nada ni recibir clics.
const TONOS = ['#671E75', '#9B6BD6', '#5C96FA', '#E28ADE', '#E9A27E'];
function celebrar(desde) {
  if (!desde || quieto.matches) return;
  const r = desde.getBoundingClientRect();
  const capa = document.createElement('div');
  capa.className = 'luces';
  capa.ariaHidden = 'true';
  for (let i = 0; i < 22; i++) {
    const p = document.createElement('i');
    const cinta = i % 3 === 0;
    const lado = ((i + 0.5) / 22) * 2 - 1;
    const azar = Math.random();
    const x = lado * (90 + 70 * azar);
    const alto = -(34 + 46 * azar) * (1.15 - Math.abs(lado) * 0.6);
    const giro = (azar - 0.5) * 420;
    p.className = cinta ? 'cinta' : '';
    p.style.background = TONOS[i % TONOS.length];
    p.style.left = `${r.left + r.width / 2 + lado * r.width * 0.28}px`;
    p.style.top = `${r.top + r.height * 0.35}px`;
    capa.append(p);
    p.animate(
      [
        { transform: 'translate(0, 0) scale(.3)', opacity: 0, easing: 'cubic-bezier(.1, .7, .3, 1)' },
        {
          transform: `translate(${x * 0.6}px, ${alto}px) scale(1) rotate(${giro * 0.5}deg)`,
          opacity: 1,
          offset: 0.42,
          easing: 'cubic-bezier(.45, 0, .8, .7)',
        },
        { transform: `translate(${x}px, ${alto + 30}px) scale(.6) rotate(${giro}deg)`, opacity: 0 },
      ],
      { duration: 720 + 160 * azar, fill: 'both' },
    );
  }
  document.body.append(capa);
  setTimeout(() => capa.remove(), 950);
}
