-- Lectura cargada a mano por el superadmin mientras el procesador no entrega trama.
-- No entra en lectura_reciente: las alertas siguen mirando solo la trama real.

CREATE TABLE IF NOT EXISTS regularizacion_lectura (
  id TEXT PRIMARY KEY,
  row_key TEXT NOT NULL,
  imei TEXT NOT NULL,
  codigo TEXT NOT NULL,
  lectura_at TIMESTAMPTZ NOT NULL,
  payload JSONB NOT NULL,
  nota TEXT,
  actor TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS regularizacion_lectura_row
  ON regularizacion_lectura (row_key, lectura_at DESC);
