#!/usr/bin/env python3
"""Vista previa de un día ya procesado: gráfica y horas, sin publicar."""

from __future__ import annotations

import base64
import json
import sys

import pandas as pd

from ztrack_core import (
    analisis_diario,
    detectar_defrost,
    intervalo_nominal,
    mascara_defrost,
    mascara_preparacion,
    resumen_horario,
)
from ztrack_informe import grafica_dia


def leer_fechas(serie: pd.Series) -> pd.Series:
    """Acepta marcas con nanosegundos y offset, como 2026-11-18 12:01:51.733608303-05:00."""
    texto = serie.astype(str).str.strip()
    texto = texto.str.replace(r"(\.\d{6})\d+", r"\1", regex=True)
    return pd.to_datetime(texto, format="mixed", utc=True).dt.tz_convert("America/Lima")


def main() -> int:
    datos, cfg_path, dia = sys.argv[1], sys.argv[2], sys.argv[3]
    with open(cfg_path, encoding="utf-8") as fh:
        cfg = json.load(fh)
    df = pd.read_csv(datos)
    df["fecha"] = leer_fechas(df["fecha"])
    if "origen" not in df.columns:
        df["origen"] = "real"
    if df.empty or df["set_point"].dropna().empty:
        raise SystemExit("No hay datos procesados de ese equipo")
    tol = float(cfg.get("tolerancia", 9))
    sensor = cfg.get("sensor_control", "return_air")
    sp = float(df["set_point"].median())
    banda = (sp - tol, sp + tol)
    eventos = detectar_defrost(
        df,
        float(cfg.get("defrost_umbral_inicio", -8)),
        float(cfg.get("defrost_umbral_fin", -14)),
        float(cfg.get("defrost_duracion_max_min", 60)),
        sensor_recuperacion=sensor,
        banda=banda,
    )
    mask = mascara_defrost(df["fecha"], eventos)
    intervalo = intervalo_nominal(df)
    mask_prep = mascara_preparacion(
        df, sensor, tol, sp,
        gap_min_min=float(cfg.get("hueco_min_min", 120)),
        duracion_max_h=float(cfg.get("preparacion_max_h", 8)),
    )
    resumen = analisis_diario(df, eventos, mask, sensor, tol, intervalo, mask_prep=mask_prep)
    marcas = pd.to_datetime(resumen["dia"]).dt.strftime("%Y-%m-%d")
    fila = resumen[marcas == dia]
    if fila.empty:
        raise SystemExit("Ese día no está en el informe procesado")
    r = fila.iloc[0]
    dia_date = pd.Timestamp(dia).date()
    png = grafica_dia(
        df, mask, dia_date, sensor, tol, intervalo,
        dpi=100, idioma="es", mask_prep=mask_prep,
    )
    horas = resumen_horario(df, mask, dia_date, sensor, tol, intervalo, mask_prep=mask_prep)
    estados = [
        {"hora": int(h["hora"]), "estado": str(h["estado"])}
        for _, h in horas.iterrows()
    ]
    print(json.dumps({
        "png": base64.b64encode(png).decode("ascii"),
        "horas_fuera_rango": float(r["horas_fuera_rango"]),
        "horas_defrost": float(r["horas_defrost"]),
        "horas_en_rango": float(r["horas_en_rango"]),
        "horas_sin_dato": float(r["horas_sin_dato"]),
        "estados": estados,
    }))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
