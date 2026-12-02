import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { DispositivoUltimoEstado } from '../types';
import {
  borrarLoteAsimilacion,
  commitAsimilacion,
  descargarPlantillaAsimilacion,
  fetchAsimilacionMeta,
  fetchLotesAsimilacion,
  fileToBase64,
  previewAsimilacion,
  type CampoAsimilacionMeta,
  type FormatoFechaMeta,
  type LoteAsimilacion,
  type PreviewAsimilacion,
} from '../api/asimilacion';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Checkbox } from './ui/checkbox';
import { Badge } from './ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import {
  Download,
  Upload,
  Loader2,
  Search,
  Trash2,
  FileSpreadsheet,
  CheckCircle2,
} from 'lucide-react';

const DEFAULT_CAMPOS = [
  'set_point',
  'return_air',
  'temp_supply_1',
  'evaporation_coil',
  'relative_humidity',
];

type Props = {
  dispositivos: DispositivoUltimoEstado[];
};

function deviceOptionLabel(d: DispositivoUltimoEstado): string {
  const nombre =
    d.nombre_contenedor?.trim() && d.nombre_contenedor !== 'SIN ASIGNAR'
      ? d.nombre_contenedor
      : d.imei;
  return `${nombre} · ${d.codigo} · ${d.imei}`;
}

export function AsimilacionDataloggerPanel({ dispositivos }: Props) {
  const [camposMeta, setCamposMeta] = useState<CampoAsimilacionMeta[]>([]);
  const [formatos, setFormatos] = useState<FormatoFechaMeta[]>([]);
  const [maxFilas, setMaxFilas] = useState(100000);
  const [deviceSearch, setDeviceSearch] = useState('');
  const [imei, setImei] = useState('');
  const [codigo, setCodigo] = useState('');
  const [campos, setCampos] = useState<string[]>(DEFAULT_CAMPOS);
  const [formatoFecha, setFormatoFecha] = useState('YYYY-MM-DD HH:mm:ss');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewAsimilacion | null>(null);
  const [lotes, setLotes] = useState<LoteAsimilacion[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [campoSearch, setCampoSearch] = useState('');

  useEffect(() => {
    void fetchAsimilacionMeta()
      .then((m) => {
        setCamposMeta(m.campos ?? []);
        setFormatos(m.formatosFecha ?? []);
        setMaxFilas(m.maxFilas ?? 100000);
        if (m.formatosFecha?.[0]?.id) setFormatoFecha(m.formatosFecha[0].id);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : 'No se cargó el catálogo'));
  }, []);

  const equiposFiltrados = useMemo(() => {
    const q = deviceSearch.trim().toLowerCase();
    const list = [...dispositivos].sort((a, b) =>
      deviceOptionLabel(a).localeCompare(deviceOptionLabel(b), 'es')
    );
    if (!q) return list.slice(0, 80);
    return list
      .filter((d) => deviceOptionLabel(d).toLowerCase().includes(q))
      .slice(0, 80);
  }, [dispositivos, deviceSearch]);

  const camposVisibles = useMemo(() => {
    const q = campoSearch.trim().toLowerCase();
    if (!q) return camposMeta;
    return camposMeta.filter(
      (c) =>
        c.key.toLowerCase().includes(q) || c.label.toLowerCase().includes(q)
    );
  }, [camposMeta, campoSearch]);

  const reloadLotes = useCallback(async () => {
    if (!codigo || !imei) {
      setLotes([]);
      return;
    }
    try {
      setLotes(await fetchLotesAsimilacion(codigo, imei));
    } catch {
      setLotes([]);
    }
  }, [codigo, imei]);

  useEffect(() => {
    void reloadLotes();
  }, [reloadLotes]);

  const seleccionarEquipo = (value: string) => {
    const [cod, ...rest] = value.split('::');
    const im = rest.join('::');
    setCodigo(cod);
    setImei(im);
    setPreview(null);
    setMsg(null);
    setErr(null);
  };

  const toggleCampo = (key: string, on: boolean) => {
    setCampos((prev) => {
      const set = new Set(prev);
      if (on) set.add(key);
      else set.delete(key);
      return [...set];
    });
    setPreview(null);
  };

  const onDescargarPlantilla = async () => {
    setErr(null);
    setMsg(null);
    setBusy(true);
    try {
      const blob = await descargarPlantillaAsimilacion(campos, formatoFecha);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'plantilla_asimilacion_datalogger.xlsx';
      a.click();
      URL.revokeObjectURL(url);
      setMsg('Plantilla descargada. Complete los datos sin renombrar las claves de la fila 2.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo generar la plantilla');
    } finally {
      setBusy(false);
    }
  };

  const onPreview = async () => {
    if (!codigo || !imei) {
      setErr('Seleccione un equipo');
      return;
    }
    if (!file) {
      setErr('Seleccione el archivo Excel');
      return;
    }
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const fileBase64 = await fileToBase64(file);
      const r = await previewAsimilacion({
        codigo,
        imei,
        campos,
        formatoFecha,
        fileBase64,
      });
      setPreview(r);
      setMsg(
        `Validación: ${r.filasOk} filas OK · ${r.filasOmitidas} omitidas · ${r.filasError} con error. Rango: ${r.rango_desde ?? '—'} → ${r.rango_hasta ?? '—'}`
      );
    } catch (e) {
      setPreview(null);
      setErr(e instanceof Error ? e.message : 'Preview falló');
    } finally {
      setBusy(false);
    }
  };

  const onCommit = async () => {
    if (!codigo || !imei || !file) {
      setErr('Equipo y archivo son obligatorios');
      return;
    }
    if (!preview || preview.filasOk < 1) {
      setErr('Ejecute primero la validación y asegúrese de que haya filas OK');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const fileBase64 = await fileToBase64(file);
      const lote = await commitAsimilacion({
        codigo,
        imei,
        campos,
        formatoFecha,
        fileBase64,
      });
      setMsg(
        `Asimilado lote ${lote.id}: ${lote.filas_ok} puntos · ${lote.rango_desde} → ${lote.rango_hasta}. Ya disponibles en historial (gráfica/tabla). No generan alertas.`
      );
      setPreview(null);
      setFile(null);
      await reloadLotes();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo asimilar');
    } finally {
      setBusy(false);
    }
  };

  const onBorrarLote = async (id: string) => {
    if (!window.confirm('¿Borrar este lote y todos sus puntos asimilados?')) return;
    setBusy(true);
    setErr(null);
    try {
      await borrarLoteAsimilacion(id);
      setMsg('Lote eliminado');
      await reloadLotes();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo borrar');
    } finally {
      setBusy(false);
    }
  };

  const equipoValue = codigo && imei ? `${codigo}::${imei}` : '';

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Asimilación de datalogger</CardTitle>
          <CardDescription>
            Para equipos en operación sin telemetría en línea: descargue la plantilla,
            cargue la masa de datos del logger y asimílela al historial (gráfica y tabla).
            Los datos asimilados <strong>no generan alertas</strong> de correo ni WhatsApp.
            Si hay solape con la API oficial, gana la API.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <Label>Equipo</Label>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  className="pl-8 h-8 text-sm mb-2"
                  placeholder="Buscar IMEI / contenedor…"
                  value={deviceSearch}
                  onChange={(e) => setDeviceSearch(e.target.value)}
                />
              </div>
              <Select value={equipoValue || undefined} onValueChange={seleccionarEquipo}>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccione equipo" />
                </SelectTrigger>
                <SelectContent>
                  {equiposFiltrados.map((d) => (
                    <SelectItem
                      key={`${d.codigo}-${d.imei}`}
                      value={`${d.codigo}::${d.imei}`}
                    >
                      {deviceOptionLabel(d)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Formato de fecha del archivo</Label>
              <Select value={formatoFecha} onValueChange={(v) => {
                setFormatoFecha(v);
                setPreview(null);
              }}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {formatos.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.label} (ej. {f.example})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Zona: GMT-5. Máx. {maxFilas.toLocaleString('es')} filas por lote.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>Campos a asimilar</Label>
              <div className="flex gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() =>
                    setCampos(camposVisibles.map((c) => c.key))
                  }
                >
                  Todos (filtrados)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => setCampos([...DEFAULT_CAMPOS])}
                >
                  Básicos
                </Button>
              </div>
            </div>
            <Input
              className="h-8 text-sm"
              placeholder="Buscar campo…"
              value={campoSearch}
              onChange={(e) => setCampoSearch(e.target.value)}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto rounded-md border p-2">
              {camposVisibles.map((c) => (
                <label
                  key={c.key}
                  className="flex items-center gap-2 text-xs cursor-pointer"
                >
                  <Checkbox
                    checked={campos.includes(c.key)}
                    onCheckedChange={(v) => toggleCampo(c.key, v === true)}
                  />
                  <span>
                    {c.label}
                    <span className="text-muted-foreground ml-1">({c.key})</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy || campos.length === 0}
              onClick={() => void onDescargarPlantilla()}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Download className="h-4 w-4 mr-2" />
              )}
              Descargar plantilla
            </Button>
          </div>

          <div className="space-y-2">
            <Label htmlFor="asim-file">Archivo Excel llenado</Label>
            <Input
              id="asim-file"
              type="file"
              accept=".xlsx,.xls"
              disabled={busy}
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setPreview(null);
              }}
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={busy || !file || !codigo}
              onClick={() => void onPreview()}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-4 w-4 mr-2" />
              )}
              Validar
            </Button>
            <Button
              type="button"
              disabled={busy || !preview || preview.filasOk < 1}
              onClick={() => void onCommit()}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Upload className="h-4 w-4 mr-2" />
              )}
              Asimilar
            </Button>
          </div>

          {preview && (
            <div className="rounded-md border bg-muted/30 p-3 text-sm space-y-1">
              <p className="font-medium flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Resumen de validación
              </p>
              <p>
                Leídas: {preview.filasLeidas} · OK: {preview.filasOk} · Omitidas:{' '}
                {preview.filasOmitidas} · Error: {preview.filasError}
              </p>
              <p>
                Rango cubierto:{' '}
                <span className="font-mono text-xs">
                  {preview.rango_desde ?? '—'} → {preview.rango_hasta ?? '—'}
                </span>
              </p>
              {preview.erroresMuestra?.length > 0 && (
                <ul className="text-xs text-destructive list-disc pl-4 max-h-24 overflow-y-auto">
                  {preview.erroresMuestra.map((e, i) => (
                    <li key={`${e.fila}-${i}`}>
                      Fila {e.fila}: {e.error}
                      {e.valor ? ` (${e.valor})` : ''}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {msg && (
            <p className="text-sm text-emerald-700 dark:text-emerald-400">{msg}</p>
          )}
          {err && <p className="text-sm text-destructive">{err}</p>}
        </CardContent>
      </Card>

      {codigo && imei && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Lotes asimilados de este equipo</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {lotes.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin lotes todavía.</p>
            ) : (
              lotes.map((l) => (
                <div
                  key={l.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">{l.filas_ok} pts</Badge>
                      <span className="text-muted-foreground">{l.actor}</span>
                      <span className="font-mono">{l.created_at}</span>
                    </div>
                    <p className="font-mono text-[11px] text-muted-foreground truncate">
                      {l.rango_desde} → {l.rango_hasta}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-destructive"
                    disabled={busy}
                    onClick={() => void onBorrarLote(l.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1" />
                    Revertir
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
