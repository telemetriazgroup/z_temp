-- Asimilación masiva de datalogger (superadmin).
-- No entra en lectura_reciente ni en alertas: solo historial gráfica/tabla.

CREATE TABLE IF NOT EXISTS asimilacion_lote (
  id TEXT PRIMARY KEY,
  row_key TEXT NOT NULL,
  imei TEXT NOT NULL,
  codigo TEXT NOT NULL,
  actor TEXT NOT NULL,
  campos JSONB NOT NULL DEFAULT '[]'::jsonb,
  formato_fecha TEXT NOT NULL,
  zona TEXT NOT NULL DEFAULT 'GMT-5',
  filas_ok INTEGER NOT NULL DEFAULT 0,
  filas_error INTEGER NOT NULL DEFAULT 0,
  filas_omitidas INTEGER NOT NULL DEFAULT 0,
  rango_desde TIMESTAMPTZ,
  rango_hasta TIMESTAMPTZ,
  nota TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS asimilacion_lote_row
  ON asimilacion_lote (row_key, created_at DESC);

CREATE TABLE IF NOT EXISTS asimilacion_lectura (
  id TEXT PRIMARY KEY,
  lote_id TEXT NOT NULL REFERENCES asimilacion_lote(id) ON DELETE CASCADE,
  row_key TEXT NOT NULL,
  imei TEXT NOT NULL,
  codigo TEXT NOT NULL,
  lectura_at TIMESTAMPTZ NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (row_key, lectura_at)
);

CREATE INDEX IF NOT EXISTS asimilacion_lectura_row_ts
  ON asimilacion_lectura (row_key, lectura_at);
