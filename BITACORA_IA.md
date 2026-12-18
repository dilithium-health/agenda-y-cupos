# Bitácora de uso de IA

Se usó Claude Code para diseñar, programar y probar.

| Qué propuso la IA | Qué se corrigió y por qué |
|---|---|
| Calendario grande como pantalla principal | Se descartó: mostraba lo que ya pasó. Se cambió por boxes: quién está ahora y quién sigue. |
| Panel con muchas tarjetas | Se simplificó varias veces hasta dejar lo que exige una acción. |
| Alertas fijas | Se cambió a un monitor donde cada alerta tiene severidad y sube con el tiempo. |
| Botón Deshacer que borraba la oferta | Rompía R5. Se reemplazó por una anulación registrada. |
| Deshacer cambios de estado | Rompía R1. Se reemplazó por una confirmación previa. |
| Reglas probadas solo con los casos del enunciado | Se pidió una auditoría aparte: jornadas al azar contra un verificador escrito de nuevo desde el enunciado, varios procesos a la vez y sabotajes al código. Encontró 8 fallas que las pruebas anteriores no veían; cada una quedó con su prueba en `test/auditoria.test.ts`. |
| Historial inventado en Jefatura, para mostrar comparaciones | Se probó con un aviso visible y al final se quitó. Todo se calcula de lo registrado. |
| Teléfonos ficticios y un simulador de llegadas | Se quitaron: no vienen en el paquete. El reloj solo avanza la hora. |
| La segunda oferta de CA2 se registraba recién al responder | Se agregó la oferta «Por llamar» apenas pasa el turno, y después quedó escrita en la base al abrirse. El archivo oficial espera dos. |
| Al agendar a mano, la persona seguía en la lista de espera | Sale de la lista, porque ya tiene hora. Si el código estaba mal, recupera su lugar. |
| Dos inasistencias el mismo día contaban como una, y otras fallas de borde | Aparecieron al revisar con casos al azar. Cada una quedó con su prueba. |
