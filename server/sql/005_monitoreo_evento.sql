-- Eventos de flota detectados en cada sincronización, a partir del despliegue.
-- No reemplaza el análisis mensual: estos registros se abren y se cierran, no se regeneran.

CREATE TABLE IF NOT EXISTS monitoreo_cursor (
  row_key TEXT PRIMARY KEY,
  imei TEXT NOT NULL,
  codigo TEXT,
  ultima_ms BIGINT,
  set_sostenido DOUBLE PRECISION,
  set_candidato DOUBLE PRECISION,
  set_muestras INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS monitoreo_evento (
  id BIGSERIAL PRIMARY KEY,
  row_key TEXT NOT NULL,
  imei TEXT NOT NULL,
  codigo TEXT,
  nombre TEXT,
  tipo TEXT NOT NULL,
  desde TIMESTAMPTZ NOT NULL,
  hasta TIMESTAMPTZ NOT NULL,
  abierto BOOLEAN NOT NULL DEFAULT true,
  set_point DOUBLE PRECISION,
  set_anterior DOUBLE PRECISION,
  margen_bajo DOUBLE PRECISION,
  margen_alto DOUBLE PRECISION,
  detalle JSONB NOT NULL DEFAULT '{}'::jsonb,
  muestras JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS monitoreo_evento_abierto_idx
  ON monitoreo_evento (row_key, tipo)
  WHERE abierto = true;

CREATE INDEX IF NOT EXISTS monitoreo_evento_hasta_idx
  ON monitoreo_evento (hasta DESC);
