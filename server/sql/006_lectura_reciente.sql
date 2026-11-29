-- Hasta 24 h de lecturas por equipo, ancladas a su última transmisión.
-- Un equipo sin cobertura conserva esas horas: no se miden desde "ahora".

CREATE TABLE IF NOT EXISTS lectura_reciente (
  row_key TEXT NOT NULL,
  imei TEXT NOT NULL,
  codigo TEXT NOT NULL,
  lectura_at TIMESTAMPTZ NOT NULL,
  payload JSONB NOT NULL,
  PRIMARY KEY (row_key, lectura_at)
);

CREATE INDEX IF NOT EXISTS lectura_reciente_codigo_imei
  ON lectura_reciente (codigo, imei, lectura_at DESC);

-- Evita repetir el relleno externo de 12 h para la misma última lectura.
CREATE TABLE IF NOT EXISTS lectura_relleno (
  row_key TEXT PRIMARY KEY,
  ancla TIMESTAMPTZ,
  intentado_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
