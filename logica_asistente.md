# Lógica del asistente de grupos

Documento del seguimiento de WhatsApp. El reloj ya está en el asistente: la primera vez sale la gráfica y, después, el texto, la espera de 30 minutos y la gráfica de las 3 horas.

## Qué se busca

La primera vez que un equipo cumple el tiempo programado (2 h o 3 h fuera de rango, apagado o sin cobertura) el grupo ve la gráfica de 12 h y el cuadro de datos, con las personas etiquetadas.

Antes de ese primer aviso de fuera de rango, si el retorno está cerca del borde (≤10 °C) y no se aleja, el asistente espera 30 minutos sin escribir al grupo. Si tras esa espera sigue ≤5 °C del borde, espera otros 30 minutos. Solo si no recupera se manda la gráfica. Esos aplazamientos se anotan en el incidente como «evento no avisado por proximidad al rango». Casos lejos del borde o que se alejan avisan de inmediato.

Equipos cuyo nombre incluye «4G»: sin trama o cobertura inestable se clasifican como **APAGADO**, no como sin cobertura (en 4G la falta de datos indica que el equipo se apagó).

A partir de ahí el grupo no vuelve a recibir esa imagen cada hora. Los casos que siguen abiertos se recuerdan con un texto, como respuesta a la gráfica ya enviada. Una gráfica nueva sale solo en tres situaciones:

- acaba de abrirse otro equipo;
- pasaron 3 horas sin que nadie del grupo hablara de ese equipo;
- a esas 3 horas la situación empeoró y hay que mostrar la gráfica actualizada marcada como crítica.

Si la temperatura se está acercando al rango, el asistente se aguanta. No avisa para contar un equipo que va a entrar solo.

## El reloj de un caso

Cada equipo en observación tiene su propio reloj. El de un equipo no atrasa el de otro.

| Momento | Qué se envía |
|---|---|
| Cumple el umbral del grupo (primer aviso) | Gráfica de 12 h, cuadro de datos y etiquetas. Se abre el incidente. |
| Cada hora, si nadie respondió y la tendencia no mejora | Texto de respuesta a esa gráfica: el evento continúa, retorno, suministro y la pregunta de si ya llamaron a la tienda. Se vuelve a etiquetar a las mismas personas. |
| Cada 3 horas sin respuesta | Gráfica y cuadro nuevos. Si empeoró, el texto dice que la situación es crítica y en cuánto cambió. |
| Alguien del grupo nombra al equipo | Se anota la atención. Silencio de 3 horas. No se manda gráfica ni recordatorio en ese lapso. |
| Al cumplir esas 3 horas de silencio | Si sigue fuera, gráfica actualizada. Si ya volvió a rango, solo el aviso de vuelta. |
| Vuelve a rango en cualquier momento | «Ya volvió a rango» (o cobertura, o encendió), con la duración y el estado actual. Si hubo respuesta del grupo, se agradece el apoyo. Si nadie escribió, solo se informa. |

Un caso nuevo no se mezcla con los recordatorios. Cuando otro dispositivo cumple su umbral, sale su gráfica y su cuadro en ese momento. Los casos viejos, en esa misma pasada, no repiten imagen: si a ellos les toca la hora, sale solo su texto.

El primer aviso sigue respetando la ventana del grupo, el umbral de 2 h o el que tenga configurado, el deshielo de hasta 2 h y la cola entre equipos.

## Prealerta antes del primer aviso (fuera de rango)

Cuando el umbral de horas ya se cumplió y todavía no se ha avisado al grupo:

1. Si la distancia al borde es **> 10 °C**, o la tendencia se aleja → se avisa ya (gráfica 12 h).
2. Si está **≤ 10 °C** del borde y no se aleja → espera 30 min. No se escribe en WhatsApp. Se guarda en el incidente: *Evento no avisado por proximidad al rango*.
3. A los 30 min, si está **≤ 5 °C** del borde y no se aleja → otra espera de 30 min (misma nota en incidente).
4. Si tras esas esperas sigue fuera → primer aviso al grupo.
5. Si en cualquier espera vuelve a rango → se cierra el incidente sin aviso de «fuera» ni de «volvió» al grupo (recuperación leve).

Ejemplo: set −25 °C, rango −35 a −15. Retorno −5.6 °C → 9.4 °C del borde (−15) → dentro de 10 °C → espera 30 min. Luego −11 °C → 4 °C del borde → espera otros 30 min. Si no entra a rango, recién ahí se alerta.

## La espera de 30 minutos (después del primer aviso)

Esto aplica al fuera de rango. Apagado y cobertura no tienen pendiente de temperatura: en esos casos se cumple el reloj de la tabla, sin espera extra.

Antes de mandar un recordatorio o una gráfica de seguimiento, el asistente mira la serie local del retorno, no un solo dato. La banda es la que ya usa la alerta (set y tolerancia del equipo, o la banda del grupo). Se mide la distancia del retorno al borde más cercano.

- Retorno por encima del máximo: la distancia es `retorno − máximo`. Acercarse es bajar.
- Retorno por debajo del mínimo: la distancia es `mínimo − retorno`. Acercarse es subir.

Una lectura imposible (retorno o suministro por encima de 120 °C o por debajo de −45 °C) no entra en la pendiente. Un deshielo vigente tampoco cuenta como empeora.

Reglas de la espera, en este orden:

1. Si desde el último aviso la distancia al rango aumentó en al menos dos lecturas seguidas, no hay espera. A la hora se envía el texto de que la situación continúa. Si eso se mantiene hasta la marca de 3 horas, la gráfica se renueva y el texto dice que es crítica, con el valor inicial y el actual.
2. Si la distancia bajó, se difiere 30 minutos. No se envía nada.
3. A los 30 minutos se vuelve a medir. Si la pendiente sigue hacia el rango, se difieren otros 30 minutos.
4. Hay como máximo tres esperas de 30 minutos (90 minutos encima de la hora). La tercera solo se concede si el retorno ya está en la zona cercana: a 3 °C o menos del borde, y más cerca que en la espera anterior.
5. Pasada la tercera espera, si todavía no cruzó el borde, se envía el aviso que estaba pendiente, con el retorno y el suministro de ese momento.
6. Si en cualquiera de esas esperas el equipo entra a rango, no sale el recordatorio. Sale el aviso de vuelta.
7. Si la distancia deja de bajar (se queda o se invierte), se corta la espera y se envía el aviso pendiente. No se regalan los 30 minutos que faltan.
8. Si no hay al menos tres retornos válidos en los últimos 40 minutos, no se inventa una pendiente favorable. Se cumple el reloj y se avisa.

La zona cercana de 3 °C es un dato fijo del asistente, no un ajuste por grupo. El ejemplo de abajo es el caso que esta regla tiene que reproducir.

### Ejemplo que se acerca

Set −20 °C. Rango válido de −28 °C a −12 °C. El borde que importa es −12 °C. La zona cercana empieza en −9 °C.

1. A las 2 h el retorno está en +5 °C. Corresponde la primera gráfica y el cuadro. Queda en observación.
2. A la hora de avisar de nuevo, el retorno está en −2 °C. Bajó desde +5 °C. Hay pendiente hacia el rango. Primera espera de 30 minutos. No se escribe en el grupo.
3. A los 30 minutos el retorno está en −11 °C. Sigue bajando y ya está a 1 °C del borde, dentro de la zona de 3 °C. Segunda espera de 30 minutos.
4. Sigue fuera, por ejemplo en −11.9 °C, todavía más cerca. Tercera y última espera de 30 minutos. Puede entrar solo y no hace falta molestar al grupo.
5. Si a los 30 minutos no llegó a −12 °C, se responde a la gráfica original con el estatus: evento continúa, retorno, suministro y si ya llamaron a la tienda.
6. Si en esa última media hora cruzó −12 °C, se avisa que volvió a rango y no se manda el recordatorio.

### Ejemplo que empeora

El mismo equipo pasa de +5 °C a +7 °C y luego a +8 °C.

- A la hora no hay espera y no sale otra gráfica. Se responde con un texto, se vuelve a etiquetar y se pregunta el estatus de la atención. El texto lleva retorno, suministro y cuánto se alejó del rango, por ejemplo 4.0 °C si pasó de estar a 17 °C del borde a 21 °C.
- La gráfica renovada espera a las 3 horas sin respuesta. Alejarse no la adelanta.

Un salto de una sola muestra no alcanza para declarar que empeora. Hacen falta dos lecturas válidas en el mismo sentido.

## Cómo se reconoce una respuesta del grupo

El asistente mantiene la lista de equipos en observación de ese grupo, con el nombre visible, el ZGRU y el lugar. No hace falta etiquetar al bot.

Un mensaje cuenta como atención si nombra a un solo equipo de esa lista. Sirve el ZGRU o una parte clara del nombre, aunque venga con un error corto: «plaza vea ayacuchi» alcanza para «ZGRU102020 PLAZA VEA AYACUCHO» si ese equipo está abierto en el grupo y ningún otro abierto se parece igual.

Ejemplos que sí anotan atención:

- «plaza vea ayacucho cliente no responde»
- «zgru102020 ya llamamos»
- «ayacucho sin respuesta de tienda»

Al reconocerlo:

- se guarda el texto, el autor y la hora en el incidente;
- se apaga el recordatorio y la gráfica de seguimiento durante 3 horas, solo en ese grupo;
- el bot no contesta en el grupo por el mero hecho de haberlo anotado.

Si el texto coincide con dos equipos abiertos, no se calla ninguno. Se pregunta, etiquetando a quien escribió, de cuál se trata. Si no nombra a ningún equipo en observación, el mensaje se ignora para esta lógica. Las consultas de gráfica que ya existen, cuando etiquetan al bot, siguen como están.

A las 3 horas de esa nota se mira el equipo otra vez:

- sigue fuera y empeoró: gráfica actualizada y texto crítico;
- sigue fuera y no empeoró: gráfica actualizada, sin tratarla como crítica;
- ya está en rango: aviso de vuelta y agradecimiento por el apoyo.

Si nadie escribió en esas 3 horas y el equipo volvió a rango, el aviso de vuelta informa y no agradece.

La atención de un grupo no apaga el aviso de otro grupo que tenga el mismo equipo.

## Qué se guarda en el incidente

El incidente automático que ya se abre con la primera alerta es el expediente. Cada decisión del asistente se anota ahí, en una nota del sistema, para que se pueda leer por qué avisó o por qué se esperó. El reloj vivo puede seguir en el archivo de avisos del grupo, pero la explicación queda en el incidente.

Cada nota de decisión lleva:

- hora de Lima;
- acción: `grafica`, `texto`, `espera`, `prealerta` o `silencio`;
- motivo, en una frase: primera alerta, hora cumplida, pendiente hacia el rango, proximidad ≤10 °C, empeora, respuesta de Juan, tercera espera agotada, volvió a rango;
- retorno, suministro, set y borde usado;
- distancia al borde y si la pendiente baja, sube o no hay datos;
- esperas de 30 minutos ya usadas en este ciclo (0, 1, 2 o 3);
- cuándo toca la próxima revisión;
- si hubo respuesta humana: autor, texto y hasta qué hora dura el silencio.

Ejemplo de nota:

`2026-11-30 15:40 espera. Retorno −11.0 °C, borde −12 °C, distancia 1.0 °C, pendiente a la baja. Espera 2 de 3. Próxima revisión 16:10. No se avisó al grupo.`

Al cerrar, la solución del incidente sigue siendo la frase de vuelta que ya se usa, y se agrega si el grupo había respondido.

## De qué nos apoyamos

Estos pedazos ya están y el asistente nuevo los usa en lugar de crear otro canal.

- La serie local de las últimas 24 h (`lectura_reciente`, muestras de unos 10 minutos). La pendiente sale de ahí. No hace falta llamar la API de detalle para decidir si se espera.
- El retorno y el suministro ya se descartan cuando no pueden ser de caja (más de 120 °C o menos de −45 °C). La misma lectura sana sirve para la pendiente, el texto y la gráfica.
- El umbral por grupo, la ventana horaria, las etiquetas, la cola de 4 minutos entre equipos y el tope de 15 alertas por hora.
- El incidente `wa_incidente` de origen automático, sus notas y el cierre al volver a rango (`registrarSeguimientoAlerta`, `cerrarSeguimientoAutomatico`).
- El envío abierto por grupo, equipo y tipo, con la hora de inicio y las personas que se etiquetaron.
- El texto de vuelta, con duración y estado actual, y la marca azul en la gráfica de recuperación.
- El descuento de deshielo de hasta 2 h antes de dar por fuera de rango.
- El orden de nombres del grupo (`rankearReefers`) para reconocer ZGRU, cotización y lugar, incluidos parecidos.
- La gráfica de 12 h y el cuadro de datos, que se siguen usando en el primer aviso, en el renovado de 3 h y cuando entra un caso nuevo.

## Retos

1. El recordatorio de cada hora entra hoy por la misma salida que la primera alerta. Por eso vuelve a salir la imagen. El texto de seguimiento tiene que ser otro envío, sin imagen, y tiene que citar la gráfica original. Para citarla hay que guardar el id del mensaje de WhatsApp. Si el proceso se reinicia y ese id se perdió, el texto sale igual, con el nombre del equipo en negrita, sin citar.
2. Las respuestas del grupo solo se guardan unos minutos después del aviso, y solo se leen con atención si etiquetan al bot. Para esta lógica hay que leer los mensajes del grupo mientras exista un equipo en observación, y guardar el silencio de 3 horas en la base, no en la memoria del proceso.
3. El parecido de nombres puede callar al equipo equivocado. Solo se compara contra los equipos abiertos de ese grupo. Si hay dos parecidos, se pregunta. Un mensaje que no trae ZGRU ni lugar no alcanza.
4. Una sola lectura no demuestra la pendiente. Sin tres retornos válidos en 40 minutos se avisa al cumplir la hora. Un hueco de cobertura no se rellena con una pendiente optimista.
5. El deshielo y un cambio de set a mitad del caso reinician la comparación. Si no, una subida de deshielo se leería como empeora, y un set nuevo dejaría vieja la distancia.
6. Una espera de 30 minutos que cae fuera de la ventana del grupo no se manda al abrirse la ventana como si fuera una gráfica atrasada. Se revisa la tendencia en la primera pasada dentro de la ventana y se decide ahí.
7. Diez recordatorios de texto no pueden tapar la gráfica de un caso nuevo, ni consumir el cupo de 15 alertas con imágenes y dejar al caso nuevo afuera. El caso nuevo va primero. El texto de seguimiento tiene su propio cupo.
8. El mismo equipo en dos grupos lleva dos relojes. La respuesta en uno no borra el aviso del otro.
9. «Cliente no responde» es atención, no un cierre. El incidente sigue abierto. A las 3 horas se muestra el dato, aunque la persona haya dicho que la tienda no contestó. El asistente no discute ese mensaje en el grupo.
10. Hay que dejar escrita en el incidente cada espera. Si no, un reinicio del programa no sabe cuántas esperas de 30 minutos ya se usaron y puede mandar la gráfica que se había decidido aguantar.

## Qué queda igual

- El primer aviso (tras umbral y, si aplica, prealerta de proximidad) sigue llevando gráfica, cuadro y etiquetas.
- La vuelta a rango, a cobertura o el encendido se avisan en cuanto ocurren, también durante una espera de 30 minutos — salvo recuperación durante prealerta (sin aviso al grupo).
- Apagado y cobertura usan el reloj configurado en texto y gráfica, sin la espera por pendiente de temperatura. 4G sin trama = apagado.
- No se manda un mensaje de prueba al grupo para validar esta lógica. Se prueba con la serie guardada y con el texto que el asistente habría enviado.

## Orden para construirlo

1. Guardar en el incidente el estado del asistente: último retorno válido, distancia, esperas usadas, próximo aviso, id del mensaje de la gráfica y silencio hasta tal hora.
2. Separar el envío de seguimiento en texto, citado a la gráfica, del envío que lleva imagen.
3. Calcular la pendiente con la serie local y aplicar las tres esperas de 30 minutos solo en fuera de rango.
4. Escuchar el grupo mientras haya equipos en observación y anotar la atención con silencio de 3 horas.
5. A las 3 horas sin respuesta, o al terminar el silencio, renovar la gráfica y marcarla crítica solo si la distancia creció.
6. Dejar en la nota del incidente la frase de la decisión, para poder revisar un caso sin leer el grupo.
