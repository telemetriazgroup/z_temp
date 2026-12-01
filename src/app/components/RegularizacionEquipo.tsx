import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { DispositivoUltimoEstado } from '../types';
import { useAuth } from '../AuthContext';
import {
  crearRegularizacion,
  fetchRegularizacion,
  quitarRegularizacion,
  type PuntoRegularizacion,
} from '../api/regularizacion';
import {
  dateToDatetimeLocalInTz,
  formatDateTimeInTz,
  parseDatetimeLocalInTz,
  TELEMETRY_SOURCE_TZ,
} from '../lib/telemetryTimezone';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';

const ZONA = 'America/Lima';

const CAMPOS = [
  { key: 'set_point', label: 'Set', min: -40, max: 50 },
  { key: 'temp_supply_1', label: 'Suministro', min: -45, max: 50 },
  { key: 'return_air', label: 'Retorno', min: -45, max: 50 },
  { key: 'evaporation_coil', label: 'Evaporador', min: -70, max: 99 },
  { key: 'compress_coil_1', label: 'Compresor', min: -45, max: 120 },
] as const;

function numeroInicial(valor: unknown): string {
  const n = Number(valor);
  return Number.isFinite(n) ? String(n) : '';
}

export function RegularizacionEquipo({
  dispositivo,
  onActualizado,
}: {
  dispositivo: DispositivoUltimoEstado;
  onActualizado: () => void;
}) {
  const { user } = useAuth();
  const superadmin = user?.superUser === true || user?.category === 'superadmin';
  const abiertoAFormulario = dispositivo.estado_conexion !== 'online';
  const [abierto, setAbierto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [puntos, setPuntos] = useState<PuntoRegularizacion[]>([]);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [power, setPower] = useState('');
  const [cuando, setCuando] = useState('');
  const [nota, setNota] = useState('');

  useEffect(() => {
    if (!abierto || !dispositivo.codigo) return;
    void fetchRegularizacion(dispositivo.codigo, dispositivo.imei)
      .then((body) => setPuntos(body.puntos ?? []))
      .catch(() => setPuntos([]));
  }, [abierto, dispositivo.codigo, dispositivo.imei]);

  if (!superadmin || !dispositivo.codigo) return null;
  if (!abiertoAFormulario && !dispositivo.regularizacion) return null;

  const abrir = () => {
    const dato = dispositivo.ultimo_dato ?? {};
    const inicial: Record<string, string> = {};
    for (const campo of CAMPOS) inicial[campo.key] = numeroInicial(dato[campo.key]);
    setValores(inicial);
    const crudo = Number(dato.power_state);
    setPower(crudo === 0 || crudo === 1 ? String(crudo) : dispositivo.power_state_texto === 'on' ? '1' : dispositivo.power_state_texto === 'off' ? '0' : '');
    setCuando(dateToDatetimeLocalInTz(new Date(), ZONA));
    setNota(dispositivo.regularizacion?.nota ?? '');
    setAbierto(true);
  };

  const guardar = async () => {
    const momento = parseDatetimeLocalInTz(cuando, TELEMETRY_SOURCE_TZ);
    if (momento == null) {
      toast.error('Indica la fecha de la lectura');
      return;
    }
    const body: Record<string, unknown> = {
      codigo: dispositivo.codigo,
      imei: dispositivo.imei,
      lectura_at: momento.toISOString(),
      nota,
    };
    for (const campo of CAMPOS) {
      const texto = valores[campo.key]?.trim() ?? '';
      if (texto) body[campo.key] = Number(texto);
    }
    if (power === '0' || power === '1') body.power_state = Number(power);
    setGuardando(true);
    try {
      await crearRegularizacion(body);
      toast.success('Regularización guardada. Ya se ve en los datos y en la gráfica.');
      setAbierto(false);
      onActualizado();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo guardar');
    } finally {
      setGuardando(false);
    }
  };

  const quitar = async (id: string) => {
    setGuardando(true);
    try {
      await quitarRegularizacion(id);
      setPuntos((prev) => prev.filter((p) => p.id !== id));
      toast.success('Se quitó esa lectura');
      onActualizado();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo quitar');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <>
      {abiertoAFormulario && (
        <Button type="button" variant="outline" size="sm" className="h-7" onClick={abrir}>
          Regularizar
        </Button>
      )}
      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent className="max-h-[90vh] overflow-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Regularizar {dispositivo.imei}</DialogTitle>
            <DialogDescription>
              El equipo no está online. Estos datos se muestran en el detalle y en la gráfica
              hasta que vuelva una trama real más nueva. La conexión sigue como está.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            {CAMPOS.map((campo) => (
              <div key={campo.key} className="space-y-1">
                <Label htmlFor={`reg-${campo.key}`}>
                  {campo.label} (°C)
                </Label>
                <Input
                  id={`reg-${campo.key}`}
                  inputMode="decimal"
                  value={valores[campo.key] ?? ''}
                  placeholder={`${campo.min} a ${campo.max}`}
                  onChange={(e) =>
                    setValores((prev) => ({ ...prev, [campo.key]: e.target.value }))
                  }
                />
              </div>
            ))}
            <div className="space-y-1">
              <Label htmlFor="reg-power">Equipo</Label>
              <select
                id="reg-power"
                className="flex h-9 w-full rounded-md border bg-input-background px-3 text-sm"
                value={power}
                onChange={(e) => setPower(e.target.value)}
              >
                <option value="">Sin cambio</option>
                <option value="1">Encendido</option>
                <option value="0">Apagado</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="reg-cuando">Fecha de la lectura</Label>
              <Input
                id="reg-cuando"
                type="datetime-local"
                value={cuando}
                onChange={(e) => setCuando(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="reg-nota">Nota</Label>
            <Textarea
              id="reg-nota"
              value={nota}
              maxLength={240}
              placeholder="Qué se observó mientras se corrige la decodificación"
              onChange={(e) => setNota(e.target.value)}
            />
          </div>
          {puntos.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Lecturas cargadas
              </p>
              {puntos.map((punto) => (
                <div key={punto.id} className="flex items-start justify-between gap-2 rounded-md border p-2 text-sm">
                  <div>
                    <p>{formatDateTimeInTz(punto.lectura_at, ZONA)}</p>
                    <p className="text-muted-foreground">
                      {Object.entries(punto.payload)
                        .map(([k, v]) => `${k} ${v}`)
                        .join(' · ')}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={guardando}
                    onClick={() => void quitar(punto.id)}
                  >
                    Quitar
                  </Button>
                </div>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAbierto(false)}>
              Cancelar
            </Button>
            <Button type="button" disabled={guardando || !abiertoAFormulario} onClick={() => void guardar()}>
              {guardando ? 'Guardando…' : 'Guardar regularización'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function MarcaRegularizacion({
  at,
}: {
  at?: string | null;
}) {
  if (!at) return null;
  return (
    <Badge variant="outline" className="border-amber-500 text-amber-800 dark:text-amber-200">
      Regularización {formatDateTimeInTz(at, ZONA)}
    </Badge>
  );
}
