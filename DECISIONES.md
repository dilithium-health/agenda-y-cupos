# Decisiones

Lo que el enunciado no define, cómo se resolvió y por qué. Las principales están resumidas en el [README](README.md#decisiones-principales).

## Ofertas y lista de espera

- **La misma hora en el mismo box es el mismo cupo (R5).** Si quien aceptó un cupo después cancela, esa hora se vuelve a ofrecer, pero no a quienes ya respondieron por ella. En la lista aparecen fuera, con el motivo «Ya se le ofreció esta hora». «No contestó» también cuenta como respuesta. Si la respuesta anterior fue un error de registro, se puede anular y la persona vuelve a la lista.
- **Cada oferta queda escrita cuando se abre, no recién cuando la persona responde (CA2).** La tabla `aperturas` guarda a quién se le empezó a ofrecer cada cupo y cuándo; la respuesta se guarda en `ofertas`. Si la lista cambia antes de la respuesta (entra alguien con más prioridad o se corrige un dato), la oferta pasa a quien corresponde y queda el rastro de a quién se le ofrecía. Ninguna de las dos tablas se edita ni se borra.
- **Anular una respuesta permite volver a ofrecer ese cupo a la misma persona.** La anulación existe para corregir un error de registro, y queda escrita con hora y responsable.
- **Al agendar a mano, el servidor acepta cualquier minuto dentro del horario de atención.** La pantalla propone horas cada 30 minutos, como las del paquete.
- **Las ofertas no se pueden borrar ni editar.** Lo impide la propia base de datos. Un error se corrige con una anulación, que queda registrada con hora y responsable.
- **Un solo selector registra cualquier estado.** Muestra los seis y apaga los que R1 no permite, con el motivo. Si alguien llega sin haber confirmado, un clic registra los dos pasos (`POST /api/citas/:id/avance`); la ruta de un paso sigue siendo estricta.
- **Cancelar y "no asistió" piden confirmación**, porque R1 no permite volver atrás.
- **Dos secretarias a la vez:** quien responde indica a quién llamó. Si la lista cambió mientras tanto, la segunda respuesta se rechaza y se avisa a quién corresponde.
- **El box lo dice cada cita, no el profesional.** Varios profesionales pueden compartir un box en distintos horarios, y uno puede usar más de un box. Cada box es una sola tarjeta con sus turnos. Al agendar o mover a mano se usa el box habitual del profesional, el de su primera cita cargada.
- **R6 considera toda la duración de la cita**, no solo la hora de inicio.
- **R7 incluye el día 90** y cuenta también las inasistencias del día. Dos faltas el mismo día son dos; si un día está en la agenda y en el historial, se toman como las mismas citas.
- **R1, R5 y R6 también viven en la base de datos**, por si algo escribe sin pasar por el servicio.
- **Un profesional no atiende en dos boxes a la vez** al agendar o mover a mano. El enunciado solo habla del box, así que los datos cargados no se rechazan por eso.
- **Al cargar los datos**, una cita cancelada no deja cupo si su box ya se volvió a ocupar, y una persona repetida en la misma lista queda una vez, en el lugar que más la favorece.
- **Un cupo liberado no se ocupa a mano mientras quede alguien en la lista a quien ofrecerlo.** Nadie se salta el orden, tampoco la jefatura: si hay una razón clínica, se corrige la prioridad, con motivo y registro. Cuando la lista se agotó, la hora se puede agendar a otra persona y cuenta como recuperada. Mover una cita nunca usa un cupo liberado.
- **Quien pide hora hoy puede entrar a la lista de espera,** con su prioridad y la fecha del día. R4 se lee así: «quien espera» es quien está en la lista, porque sin prioridad ni fecha de ingreso R3 no puede ordenarlo.
- **Quien espera no espera una hora, sino una especialidad en un centro.** Por eso, al agendarle a mano cualquier hora de esa especialidad y centro, sale de la lista, igual que si aceptara un cupo. Lo mismo si recibe una cita al corregir un código, o si su hora atrasada se mueve al futuro. El enunciado no lo define. Si el código estaba mal y se corrige, la persona recupera su lugar.
- **Mover una cita no libera un cupo**, porque R2 solo lo hace por cancelación.
- **"En consulta" es una deducción:** la persona llegó, ya es su hora y aún no se marca atendida. R1 no tiene un estado propio para eso.
- **"No asistió" solo se acepta desde la hora de la cita.** El enunciado no lo exige, pero R2 supone que la hora ya pasó.
- **"Llegó" y "atendida" se registran el día de la cita**, aunque la persona llegue antes de su hora. Antes la cerrarían para siempre (R1) y su hora ya no se recuperaría (R2).
- **Una persona está una sola vez en cada lista**, y también lo impide la base de datos. Si al corregir un código o anular una aceptación vuelve a una lista donde ya estaba, queda en el lugar que más la favorece, como al cargar los datos. Si entretanto ya tiene otra hora de esa especialidad, no vuelve.
- **Una fecha de ingreso corregida** no puede ser futura ni de hace más de cinco años. Así no se adelanta a alguien con una fecha absurda.
- **Los pacientes se identifican por su código.** El único dato de contacto es el celular, que se puede anotar en la ficha porque la secretaria trabaja llamando; parte vacío. No se piden nombre ni RUT.
- **Los datos se corrigen, no se sobrescriben en silencio.** Se guarda el valor anterior, el nuevo, el motivo y quién; la jefa lo ve. Del teléfono solo queda que cambió, sin copiar el número.
- **Anular una inasistencia no cambia el estado de la cita**, porque R1 no lo permite. Solo deja de contar para R7.
- **El recordatorio de WhatsApp es simulado.** El envío real está fuera de alcance. Lo automático no sale con menos de 60 minutos: si la persona cancelara, por R2 el cupo ya no se recuperaría. El texto no menciona la especialidad. Cada envío tiene su día y hora según la cita, nunca antes de las 6:30. El mensaje es fijo y toma los datos de cada cita: recepción no maneja plantillas. Se guarda el texto que recibió cada persona.
- **Jefatura tiene una sección por tema** (horas perdidas, cupos, asistencia, lista de espera y especialidades), todas con la misma forma: cifras, detalle y qué conviene hacer. Esos consejos son reglas fijas, no IA. Las cifras marcadas con una flecha se abren y muestran de qué citas o personas salen. Los cálculos están en `src/indicadores.ts` y `src/periodos.ts`, con sus pruebas.
- **Jefatura compara por día, 3 días, semana, mes y año** con un período anterior del mismo largo, cortado en el mismo día y hora. En los gráficos, el día o mes en curso va punteado: un día a medias no es una mejora.
- **Una diferencia se llama mejor o peor solo si es más que azar:** el doble de la raíz de los casos sumados y al menos 10 %. Si no, dice «Parecido». En Hoy y 3 días hay pocos casos, así que solo se informa el valor anterior. El mapa de calor usa siempre 3 meses y nombra un momento solo si supera 3 desviaciones.
- **El informe en PDF** es una hoja A4 por período que guarda el propio navegador, sin librerías. No incluye códigos de pacientes.
- **Jefatura no muestra nada que no esté en los datos.** El paquete no trae la agenda de días anteriores, así que por ahora muestra solo hoy: los períodos de 3 días, semana, mes y año están a la vista, pero apagados, y se activan solos cuando haya citas de días anteriores. La asistencia de los últimos 6 meses sí viene: se usa para R7, en la ficha y en las faltas por mes.
- **Horas perdidas** suma inasistencias, cancelaciones con menos de 60 minutos y cupos que nadie tomó, sobre lo agendado hasta ese momento. Un cupo recuperado cuenta una sola vez. La marca de 20 % y la de 6 semanas salen del enunciado.
- **El asistente ordena las tareas, nunca a las personas.** `src/asistente.ts` estima los minutos de consulta que salva cada gestión: duración × probabilidad de que cambie algo × urgencia del plazo. A quién le toca un cupo lo fija R3. Las probabilidades son supuestos declarados en el archivo, por ajustar con datos reales. Desde 30 minutos de atraso propone registrar la inasistencia; bajo el límite de R2 deja de pedir confirmaciones.
- **El asistente aplica reglas, no IA generativa.** El orden de la lista tiene que ser exacto y explicable.
