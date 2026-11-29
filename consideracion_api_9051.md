# Consideraciones API `:9051` para `z_temp`

Documento de match entre el consumo **antes** de la mejora y el contrato **actual** de `:9051` (`ztrack_a` / apiok).

Entregar este archivo al equipo de `z_temp` junto con la suite:

- UI: `http://<host>:9051/ops/ztemp.html`
- Spec: `GET /api/ops/ztemp-contract`
- Suite: `POST /api/ops/ztemp-contract/run` → descargar JSON
- Evaluación: pegar el JSON en la UI o `POST /api/ops/ztemp-contract/evaluate`

---

## 1. Cómo se comunicaba `z_temp` antes

### Flujo típico (flota)

```text
z_temp
  ├─ GET /TermoKing/ultimo_estado_dispositivos/     (sin view)
  ├─ GET /Tunel/ultimo_estado_dispositivos/         (sin view)
  ├─ GET /Starcool/dispositivos/                    (sin view / lento ~12s)
  └─ (si faltan campos)  N × GET detalle/histórico por IMEI
```

### Problemas

| Tema | Efecto |
|------|--------|
| `ultimo_dato` reducido | Dashboard incompleto vs detalle histórico |
| Completar por IMEI | Tormenta N+1; no escala a 1000 equipos |
| Starcool general lento | UX degradada / timeouts |
| Jobs embebidos en HTTP | Riesgo de colgar `:9051` mientras se consulta flota |

### Campos que faltaban en el general (ejemplos)

Los mismos que ya existían en detalle/histórico (`estructura_termoking` / oficial Starcool), entre otros:

- `ambient_air`, `relative_humidity`
- `battery_voltage`, `line_voltage`, `line_frequency`
- `consumption_ph_1/2/3`, `condenser_speed`
- `humidity_control`, `humidity_set_point`
- `fresh_air_ex_*`, `ethylene`, `sp_ethyleno`, `stateProcess`
- `alarm_present`, `alarma_01`…`alarma_10`
- `modelo`, `codigo_unidad` (Starcool)

---

## 2. Cómo debe comunicarse ahora

### Flujo recomendado

```text
z_temp (dashboard / flota)
  ├─ GET /TermoKing/ultimo_estado_dispositivos/?view=full
  ├─ GET /Tunel/ultimo_estado_dispositivos/?view=full
  └─ GET /Starcool/dispositivos/?view=full

z_temp (histórico / un equipo)
  ├─ GET /…/buscar_datos_oficiales/{imei}
  └─ GET /Starcool/ultimo_dato/{imei}   (puntual)
```

### Reglas

1. **Fuente principal de flota = general `view=full`.**
2. **No** complementar flota con detalle por IMEI.
3. Detalle/histórico solo bajo demanda (un IMEI, rango de fechas).
4. `view=compact` solo para listados livianos / ops (no dashboard de telemetría).
5. Default en `:9051`: `view=full` (TermoKing, Túnel, Starcool).

### Shape estable por dispositivo

```json
{
  "imei": "…",
  "estado_conexion": "online|wait|offline",
  "ultima_actualizacion": "ISO",
  "minutos_desde_ultimo_dato": 1.2,
  "power_state_texto": "on|off",
  "en_rango": true,
  "en_defrost": false,
  "ultimo_dato": { "... todos los campos del detalle/histórico ..." }
}
```

Más `data.resumen` con `total_dispositivos`, `online`, `wait`, `offline`, `en_defrost`, `power_on`, `power_off`, `zona_horaria`.

---

## 3. Tabla de match (antes → ahora)

| Antes (`z_temp`) | Ahora |
|------------------|--------|
| General sin `view` / payload corto | `?view=full` → `ultimo_dato` completo |
| Loop detalle por IMEI para ambient/humidity/voltajes | Leer `dispositivos[].ultimo_dato.*` del general |
| Starcool lento aceptado | Snapshot `fleet_latest_*` (objetivo ≪ 2 s) |
| Mezcla shape TK/Túnel/SC | Mismo envelope `resumen` + `dispositivos[]` |
| Depender de jobs en el mismo HTTP | Lectura independiente; workers decode/biz aparte |

---

## 4. Endpoints canónicos

### Generales (flota)

| Origen | URL |
|--------|-----|
| TermoKing | `GET /TermoKing/ultimo_estado_dispositivos/?view=full` |
| Túnel | `GET /Tunel/ultimo_estado_dispositivos/?view=full` |
| Starcool | `GET /Starcool/dispositivos/?view=full` |
| Starcool (alias) | `GET /Starcool/ultimo_estado_dispositivos/?view=full` |

### Detalle / histórico (no flota)

| Origen | URL |
|--------|-----|
| TermoKing puntual | `/TermoKing/ConsultarUltimaTrama/{imei}` |
| TermoKing histórico | `/TermoKing/buscar_datos_oficiales/{imei}` |
| Túnel histórico | `/Tunel/buscar_datos_oficiales/{imei}` |
| Starcool puntual | `/Starcool/ultimo_dato/{imei}` |
| Starcool histórico | `/Starcool/buscar_datos_oficiales/{imei}` |

---

## 5. Campos de `ultimo_dato` (paridad con detalle)

Con `view=full`, `ultimo_dato` debe ser el **documento oficial** (misma familia de campos que el histórico), no el subset compact.

### TermoKing / Túnel (núcleo)

Incluye, entre otros: temperaturas (`temp_supply_*`, `return_air`, coils, cargo_*), atmósfera (`ambient_air`, `relative_humidity`, `co2_reading`, `o2_reading`, setpoints O2/CO2), eléctrico (`line_voltage`, `line_frequency`, `consumption_ph_*`, `battery_voltage`, `power_*`), control (`set_point`, `power_state`, `capacity_load`, `humidity_*`, `fresh_air_ex_*`, `ethylene`, `sp_ethyleno`, `stateProcess`), alarmas (`alarm_present` / `numero_alarma`, `alarma_01`…), geo (`latitud`, `longitud`), tiempo (`fecha` / `created_at`), `imei`.

### Starcool

Misma familia + `modelo`, `codigo_unidad`, `humidity_set_point`, etc. (ver objeto oficial Starcool).

Lista machine-readable: `GET /api/ops/ztemp-contract` → `ahora.origenes[].campos_ultimo_dato_esperados`.

---

## 6. Checklist de adaptación en `z_temp`

- [ ] Cambiar URLs de flota a `?view=full`
- [ ] Mapear UI a `dispositivos[].ultimo_dato.<campo>` (mismos nombres del detalle)
- [ ] Quitar N+1 de detalle en pantallas de flota
- [ ] Usar `resumen.online|wait|offline`
- [ ] Dejar histórico solo en vistas de un equipo / rangos
- [ ] Correr `http://<host>:9051/ops/ztemp.html` → **Correr pruebas** → **Descargar JSON**
- [ ] Entregar el JSON al equipo `:9051` para concluir el cierre

---

## 7. Criterio de cierre de integración

| Verdict | Significado |
|---------|-------------|
| `PASS` | Generales OK, cobertura de campos vs detalle suficiente con telemetría real |
| `WARN` | Shape/HTTP OK pero snapshots aún pobres (falta decode) o warnings menores → repetir en prod |
| `FAIL` | Rompe contrato (status, shape, latencia fuera de presupuesto, etc.) |

Presupuesto orientativo local/prod:

- TermoKing / Túnel `view=full`: &lt; 800 ms
- Starcool `view=full`: &lt; 2000 ms (objetivo operativo ≪ baseline 12 s)

---

## 8. Qué no cambia para `z_temp`

- Host/puerto de lectura `:9051`
- Paths base de TermoKing / Túnel / Starcool
- Uso de detalle histórico cuando realmente se necesita serie temporal

## 9. Qué sí debe dejar de hacer

- Completar flota con `ConsultarUltimaTrama` / `ultimo_dato/{imei}` en bucle
- Asumir que el general trae solo 10–20 campos
- Tratar Starcool `:9051` como “siempre lento” (si vuelve a ~12 s, abrir incidente ops)

---

*Generado junto a la mejora fases 1–3 de `9051_mejora.md`. Suite: `/ops/ztemp.html`.*
