# Plan: aviso urgente por “llamada” / voz en WhatsApp

Objetivo: cuando un equipo está **grave / urgente de atender**, el bot debe contactar a una persona concreta, de forma más fuerte que un texto en el grupo, y decirle qué equipo está grave (idealmente ~30 s de voz).

Este documento valida qué se puede hacer con **nuestro bot actual** y propone un plan realista.

---

## 1. Qué bot tenemos hoy (hecho, no supuesto)

| Pieza | Realidad en este repo |
|--------|------------------------|
| Librería | `whatsapp-web.js` `^1.34.2` (`server/package.json`) |
| Canal | Sesión de **WhatsApp Web** en Chromium/Puppeteer (`server/lib/wa/client.js`, perfil en `wa-sessions`) |
| No es | API oficial Cloud de Meta (Business / Graph Calling API) |
| Envíos actuales | Texto, menciones en grupo, imágenes/gráficas vía `MessageMedia` + outbox |
| Urgencia ya existente | `faseDeHoras` → `urgente` (≥6 h), `avisarSituacionGrave` (correo a `ztrack@zgroup.com.pe`), menciones en grupo, ventana de escucha 10 min |
| Contactos | JIDs en `cfg.menciones` del grupo + `telefonoDesarrollo` en ajustes WA |

Conclusión de base: el bot es un **simulador de WhatsApp Web**, no un cliente móvil ni la API de llamadas de Meta.

---

## 2. Validación de capacidades: ¿puede “llamar 30 segundos”?

### 2.1 Llamada de voz saliente por API del bot (`whatsapp-web.js`)

**No es viable con el stack de librería actual.**

Razones técnicas:

1. La API pública de `whatsapp-web.js` respecto a llamadas se limita a:
   - evento `call` / `incoming_call` (alguien te llama);
   - `call.reject()` (colgar/rechazar);
   - `client.createCallLink(startTime, 'voice'|'video')` → genera un **enlace** tipo `https://call.whatsapp.com/...`, **no** marca al contacto ni reproduce audio.
2. No hay `makeCall` estable documentado para: marcar → detectar contestación → TTS 30 s → colgar.
3. Nota de contexto (2026): Meta anunció **Web Calling** en WhatsApp Web (llamadas 1:1 y grupales desde el navegador, rollout gradual). Eso cambia el panorama de la **UI** de `web.whatsapp.com`, pero **no** significa que nuestro bot en Puppeteer ya pueda llamar por API. Hasta que la lib exponga llamadas salientes fiables, el camino de código del servidor sigue sin esa capacidad.

**Riesgos si se fuerza por hack no documentado en el contenedor del bot:** ban de sesión, rotura en cada update de WhatsApp Web, inestabilidad Docker, sin soporte upstream.

### 2.1-bis Idea: WhatsApp Web abierto en la interfaz de Grok + el agente hace la llamada

**Idea propuesta:** dejar `web.whatsapp.com` abierto/activo en el navegador de la interfaz de Grok (Cursor), y que un programa “despierte” a Grok para que entre a ese WhatsApp Web, marque a un número, espere hasta ~30 s **o** hasta que conteste, y **cuando vea que contestó, corte** (patrón de “llamada perdida” / llamar la atención, no conversar).

#### Qué sí hay a favor

| Factor | Detalle |
|--------|---------|
| Web Calling en navegador | Desde el anuncio de Meta (jul 2026, rollout gradual), en cuentas donde ya apareció el botón **Call → Voice**, un humano (o un agente que controle la UI) *podría* iniciar una llamada desde el navegador. |
| Herramientas de Grok/Cursor | El agente puede usar el navegador integrado (`browser_navigate`, `browser_snapshot`, `browser_click`, etc.) para clics en una página ya abierta. |
| Objetivo de negocio distinto al TTS | Si el fin es que **suene el teléfono** del contacto y quede llamada perdida / se corte al contestar, no hace falta inyectar audio en la llamada: basta marcar y colgar. |

#### Por qué **no** es una solución de producción para telemetría 24/7

1. **Grok no es un demonio de alertas.** El agente corre en un chat/sesión interactiva. No está “escuchando” el motor de `gruposAlerta` a las 3 a.m. Un programa externo tendría que abrir/continuar una sesión de agente en cada urgencia; eso es frágil, caro y no está pensado como SLA operativo.
2. **Conflicto de sesión con el bot actual.** El servidor ya mantiene WhatsApp Web en Chromium (`wa-sessions`). Abrir **otra** pestaña/perfil con el **mismo** número en el navegador de Grok compite por la sesión vinculada (candados de perfil, desconexiones, QR, “WhatsApp está abierto en otro lugar”). Dos automatizaciones sobre la misma cuenta se pisan.
3. **Rollout incompleto.** Web Calling “puede no estar disponible aún” en la cuenta del bot (FAQ oficial). Si no aparece el botón Call, el agente no puede inventarlo.
4. **Detección de “contestó” por UI es incierta.** Habría que scrapear el panel de llamada (textos/ARIA que Meta cambia sin aviso): “Calling…”, “Ringing…”, “Connected”, temporizador `0:01`. Falsos positivos/negativos: cortar tarde (el humano ya habló al vacío) o no cortar (queda colgado). No hay API limpia “onAnswered” en ese flujo de UI.
5. **Permisos WebRTC / micrófono en el browser embebido.** Aunque solo se quiera marcar y colgar, el navegador de la IDE puede pedir micrófono, fallar en headless/remoto, o no completar el handshake de llamada. En entornos sin audio real la llamada puede no iniciar.
6. **Selectores frágiles.** Cada update de WhatsApp Web rompe clics por texto/coords. El bot de producción ya sufre roturas; sumar automatización UI en Grok multiplica el mantenimiento.
7. **ToS / riesgo de ban.** Automatizar llamadas masivas o “ring y cuelga” desde un cliente no oficial + bot de mensajes puede marcar la cuenta (spam de llamadas perdidas). Peor si es el mismo número que atiende grupos de clientes.
8. **Latencia humana de la cadena.** Alerta → webhook → “dile a Grok” → Grok lee el chat → toma el browser → busca el contacto → Call → Voice → espera → End. En urgencia real eso puede tardar minutos o fallar si nadie tiene la sesión de Grok abierta con WA logueado.
9. **No escala.** Un caso a la vez en un browser de IDE; varios equipos graves en paralelo no caben en “una pestaña de Grok”.
10. **Seguridad.** Dejar WhatsApp Web logueado en la interfaz de un agente con capacidad de clic implica que cualquier prompt malicioso o error puede enviar mensajes o llamar a contactos.

#### Veredicto de esta vía

| Pregunta | Respuesta |
|----------|-----------|
| ¿Se puede prototipar a mano (humano + Grok en el browser)? | **Sí, como demo** si la cuenta ya tiene Web Calling: abrir chat → Call → Voice → End al conectar o a los 30 s. |
| ¿Un programa puede pedirle a Grok que lo haga solo, 24/7? | **No de forma confiable** como arquitectura de alertas. Grok no sustituye un servicio en el servidor. |
| ¿Sirve para “avisar equipo grave” en operación? | **No recomendado.** Mejor: nota de voz/DM desde el bot, o llamada PSTN (Twilio), o esperar API de llamadas en wwebjs / Cloud API. |
| ¿Encaja con “cuando contesta corta”? | Conceptualemente es “missed call alert”; en UI es posible a medias, pero el destinatario puede molestarse y el valor es solo “me sonó WhatsApp”, sin decir qué equipo está grave — **habría que mandar texto/voz aparte igual**. |

#### Si igual se quisiera un experimento controlado (no producción)

1. Usar un **número de prueba** distinto al bot de grupos (segunda cuenta vinculada solo para el experimento).
2. Confirmar que en esa cuenta ya aparece **Call → Voice** en WhatsApp Web.
3. Probar **manual** en el browser de Cursor: marcar, ver estados, colgar al conectar; anotar selectores.
4. Opcional: script Puppeteer **aparte** (no Grok) que haga lo mismo en un Chromium dedicado — más serio que “despertar al agente”, pero sigue siendo UI scraping frágil.
5. Siempre acompañar con mensaje de texto: “Te llamé por el equipo ZGRU…; revisa el grupo.” Sin eso, la llamada perdida no comunica el equipo.

**Conclusión:** abrir WA Web en Grok y pedirle al agente que marque/corte es una **idea de laboratorio**, no un plan operativo. No reemplaza Fase A (nota de voz) ni una llamada telefónica real.

### 2.2 Lo que sí puede el bot hoy (o con poco trabajo)

| Capacidad | Estado | Notas |
|-----------|--------|--------|
| Mensaje de texto privado al JID del contacto | Sí | `sendMessage('51…@c.us', texto)` |
| Mención en grupo + texto urgente | Ya existe | `menciones` + fase `urgente` |
| Enviar **nota de voz** (PTT, burbuja de micrófono) | Factible | `MessageMedia` + `sendAudioAsVoice: true` (ogg/opus mono ~48 kHz) |
| Enviar audio como archivo | Factible | Ya hay ruta de media; hoy fuerza documento si no es imagen |
| Enlace de llamada grupal/programada | Limitado | `createCallLink` — el humano debe tocar el link; no es una llamada automática de 30 s |
| Rechazar llamadas entrantes al bot | Sí | `call.reject()` — no aporta al aviso urgente |
| Llamada telefónica PSTN (celular real) | Fuera de WA | Twilio / similar — canal aparte |
| Calling API oficial Meta | No aplica | Requiere migrar a WhatsApp Business Cloud API + requisitos de negocio/región |

---

## 3. Interpretación del pedido de negocio

Lo que el negocio quiere lograr:

1. **Atención inmediata** cuando el caso es grave (equipo lejos de rango, muchas horas, sin respuesta en grupo).
2. Que un **contacto fijo** (supervisor / guardia / número de operaciones) se entere sin depender de que mire el grupo.
3. Preferible **voz** (~30 s) para forzar atención (notificación distinta a texto).

Con WhatsApp Web, el equivalente práctico no es “llamar y hablar 30 s”, sino:

> **DM urgente + nota de voz TTS (~20–30 s)** al contacto configurado, opcionalmente reforzado con mención en el grupo y el correo grave que ya existe.

Eso reproduce el efecto “alguien me habla del equipo X” sin fingir una llamada que la plataforma no permite.

---

## 4. Propuesta recomendada (faseable)

### Fase A — Nota de voz urgente (recomendado, alineado al bot actual)

**Trigger (reutilizar lógica existente):**

- Entrar en `fase === 'urgente'` (≥6 h fuera / apagado / cobertura, según reglas actuales), **o**
- Criterio más estricto nuevo (ej. crítico + sin respuesta en grupo + distancia al rango alta), para no saturar al contacto.

**Destinatario:**

- Nuevo campo de config por grupo, p. ej. `contactoUrgente` / `jidLlamadaVoz` (un número), distinto de la lista de menciones.
- Fallback: `telefonoDesarrollo` solo para pruebas.

**Contenido de la nota de voz (TTS, español Perú):**

Plantilla corta (~20–30 s), ejemplo:

> “Alerta ZTRACK. Equipo *ZGRU517570 Plaza Vea Ventanilla* lleva *seis horas* fuera de rango. Retorno *menos seis punto dos*. Situación urgente. Revisar el grupo ASISTENCIAS-TELEMETRIA.”

**Pipeline técnico:**

1. Generar texto del guion (`nombre`, `kind`, `horas`, `retorno`, `grupo`).
2. TTS → WAV/MP3 (opciones: `edge-tts`, Google TTS, AWS Polly, o un WAV pregrabado + slots).
3. Convertir con `ffmpeg` a **ogg/opus mono 48 kHz** sin metadatos (Chromium del contenedor ya usa ecosistema donde se puede añadir ffmpeg si falta).
4. Extender el sender de `client.js` / outbox:
   - hoy: no-imagen → `sendMediaAsDocument: true`;
   - nuevo: flag `sendAudioAsVoice: true` y `sendMediaAsDocument: false` para PTT.
5. Enviar **chat 1:1** al contacto (no solo al grupo).
6. Opcional: un texto previo “Te dejo nota de voz del equipo grave…” + link/cita al mensaje del grupo si existe `quotedMessageId`.
7. Registrar en `wa_incidente` nota de sistema: `voz_urgente enviada a @…`.
8. Antispam: 1 voz por equipo/episodio; cooldown 2–3 h; no repetir si el grupo ya respondió (`silencioHasta` / atención reconocida).

**Esfuerzo estimado:** medio (1–3 días de implementación + pruebas de sesión WA).

### Fase B — Refuerzos sin fingir llamada

- Mantener / enriquecer `avisarSituacionGrave` (correo).
- Push/SMS o llamada **PSTN** real (Twilio Voice) de 30 s al mismo número: aquí sí hay “llamada de 30 segundos” con TTS, **fuera de WhatsApp**.
- En el chat WA, enviar además el `createCallLink` solo si el equipo humano quiere entrar a una sala; es opcional y de baja utilidad para urgencia.

### Fase C — Solo si el negocio exige llamada WhatsApp nativa

Migración (proyecto aparte, no un parche al bot actual):

1. Evaluar **WhatsApp Business Cloud API** + Calling API (disponibilidad por país/cuenta).
2. Dual-run o cutover: grupos y gráficas actuales vs. API oficial.
3. Costos, plantillas, verificación de negocio, webhooks.

Hasta entonces, **no** planificar “llamada WA de 30 s” sobre `whatsapp-web.js`.

---

## 5. Diseño funcional sugerido (Fase A)

```
[Asistente grupos] ──fase urgente / crítico──► ¿contactoUrgente configurado?
        │                                         │ sí
        │                                         ▼
        │                              ¿ya se envió voz en este episodio?
        │                                         │ no
        │                                         ▼
        │                              TTS → ffmpeg opus → outbox DM
        │                                         │
        ▼                                         ▼
   alerta grupo (gráfica/texto)          nota incidente + cooldown
```

**Reglas de negocio propuestas:**

| Condición | Acción |
|-----------|--------|
| Urgente y contacto configurado | DM texto + nota de voz |
| Grupo ya contestó atención | No enviar voz |
| Mismo episodio, voz ya enviada | No reenviar |
| Equipo volvió a rango / encendió | Cancelar pendiente de voz |
| Solo prueba | Usar `telefonoDesarrollo` |

---

## 6. Cambios de código previstos (cuando se apruebe implementar)

1. `server/lib/wa/client.js` — soportar `sendAudioAsVoice` en el sender del outbox.
2. `server/lib/wa/outbox.js` — tipo de ítem `voz` / media de audio.
3. Nuevo módulo p. ej. `server/lib/wa/vozUrgente.js` — guion, TTS, conversión, envío, dedupe.
4. `gruposAlerta.js` / `seguimientoAlerta.js` — enganchar en `fase === 'urgente'` (junto a `avisarSituacionGrave`).
5. Config de grupo — campo `contactoUrgente` (UI administración WA).
6. Dependencia — TTS + `ffmpeg` en imagen Docker si no está.
7. Pruebas — selftest del guion + envío manual a `telefonoDesarrollo` antes de producción.

---

## 7. Alternativas descartadas (y por qué)

| Idea | Veredicto |
|------|-----------|
| `client.makeCall` + TTS 30 s en la llamada | No existe de forma usable en la API de wwebjs actual |
| Contestar llamada entrante y hablar | Solo `reject`; no hay answer + stream de audio estable |
| Automatizar UI del teléfono emparejado | Frágil, no está en el servidor, no automatizable desde este bot |
| Enviar solo enlace `createCallLink` | No “llama”; el humano debe entrar; poco útil para urgencia |
| Hacerlo igual que Meta Calling API en este bot | Canal distinto; no se “activa” cambiando un flag |
| WA Web en la interfaz de Grok + agente marca 30 s / corta al contestar | Demo manual posible si hay Web Calling; **no** sirve como alerta 24/7 (sesión, SLA, selectores, conflicto con el bot). Ver §2.1-bis |

---

## 8. Decisión recomendada

1. **Documentar hacia negocio:** la API del bot **no** marca llamadas; Grok+navegador **no** es arquitectura de producción para urgencias.
2. **Implementar el equivalente operativo:** nota de voz TTS al contacto urgente + texto DM + (ya existente) alerta de grupo y correo grave.
3. Si exigen que **suene el teléfono:** **Twilio Voice** (o similar) en paralelo — ahí sí hay “marcar 30 s / colgar” con control de programa, sin depender de Grok ni del UI de WA.
4. Revisar más adelante si `whatsapp-web.js` o la Cloud API exponen llamadas salientes estables cuando el rollout de Web Calling madure en la cuenta.

---

## 9. Criterios de aceptación (Fase A)

- [ ] Con un equipo en fase urgente de prueba, el contacto configurado recibe DM + burbuja de nota de voz.
- [ ] El audio dura ≤ ~30 s e identifica equipo, horas y tipo de evento.
- [ ] No se spamea (1 por episodio; respeta respuesta del grupo).
- [ ] Queda nota en el incidente.
- [ ] Fallo de TTS/ffmpeg no tumba el asistente de grupos (solo log + fallback a texto).
- [ ] Sesión `whatsapp-web.js` sigue estable tras N envíos de voz.

---

## 10. Próximo paso

Validar con operaciones:

1. ¿Aceptan **nota de voz DM** como reemplazo de la “llamada” mientras sigamos en WhatsApp Web?
2. ¿Un solo `contactoUrgente` por grupo o varios en ronda?
3. ¿Quieren además llamada telefónica PSTN (Twilio) para los casos ≥6 h?
4. ¿El interés en “llamar y cortar al contestar” es solo para que **suene** el móvil? Si sí, Twilio (o demo Grok con número de prueba) encaja mejor que forzar el bot de grupos.

Con esas respuestas se puede bajar este plan a tickets sin apostar la operación a automatizar la UI de Grok.
