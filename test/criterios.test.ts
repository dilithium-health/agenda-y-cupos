import { describe, expect, it } from 'vitest';
import { escenario, HOY } from './ayuda';

// Los cinco criterios de aceptación del enunciado, a través de la API.
describe('Criterios de aceptación', () => {
  it('CA1: el cupo de Cardiología se ofrece primero a PAC-022', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo();
    const { json } = await e.pedir('GET', `/cupos/${k}/candidatos`);
    expect(json.aptos.map((p: any) => p.pac)).toEqual(['PAC-022', 'PAC-014', 'PAC-031']);
  });
  it('CA2: si PAC-022 rechaza, pasa a PAC-014 y quedan las dos ofertas', async () => {
    const e = escenario();
    e.listaDelEnunciado();
    const k = e.cupo();
    const r = await e.pedir('POST', `/cupos/${k}/ofertas`, { pac: 'PAC-022', respuesta: 'Rechazó', quien: 'S1' });
    expect(r.status).toBe(201);
    expect(r.json.siguiente).toBe('PAC-014');
    // Apenas rechaza PAC-022 ya se ven las dos: la respondida y la que espera respuesta.
    expect((await e.pedir('GET', '/ofertas')).json.map((o: any) => [o.pac, o.resp])).toEqual([
      ['PAC-022', 'Rechazó'],
      ['PAC-014', 'Por responder'],
    ]);
    await e.pedir('POST', `/cupos/${k}/ofertas`, { pac: 'PAC-014', respuesta: 'Aceptó', quien: 'S1' });
    const { json } = await e.pedir('GET', '/ofertas');
    expect(json.map((o: any) => [o.pac, o.resp])).toEqual([
      ['PAC-022', 'Rechazó'],
      ['PAC-014', 'Aceptó'],
    ]);
  });
  it('CA3: una cita cancelada 30 minutos antes no libera cupo', async () => {
    const e = escenario();
    const id = e.cita('PAC-001', '10:45', 'confirmada');
    const r = await e.pedir('POST', `/citas/${id}/estado`, { estado: 'cancelada', quien: 'S1' });
    expect(r.status).toBe(200);
    expect(r.json.cupo).toBeNull();
    expect(e.servicio.cupos()).toHaveLength(0);
  });
  it('CA4: una cita atendida no puede pasar a no_asistio', async () => {
    const e = escenario();
    const id = e.cita('PAC-001', '09:00', 'atendida');
    const r = await e.pedir('POST', `/citas/${id}/estado`, { estado: 'no_asistio', quien: 'S1' });
    expect(r.status).toBe(409);
    expect(e.servicio.cita(id).estado).toBe('atendida');
  });
  it('CA5: PAC-052 aparece con marca de riesgo en la agenda del 16-12', async () => {
    const e = escenario();
    e.falta('PAC-052', '2026-10-05');
    e.falta('PAC-052', '2026-11-20');
    e.cita('PAC-052', '10:30');
    e.cita('PAC-001', '11:30');
    const { json } = await e.pedir('GET', `/agenda?fecha=${HOY}`);
    expect(json.map((c: any) => [c.pac, c.riesgo])).toEqual([
      ['PAC-052', true],
      ['PAC-001', false],
    ]);
  });
});
