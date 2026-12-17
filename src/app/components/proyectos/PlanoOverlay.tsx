import React from 'react';
import type { Proyecto, ProyectoContenedor, DispositivoUltimoEstado } from '../../types';
import { findDeviceByToken } from '../../modules/proyectos/deviceFromToken';
import { displayToken } from '../../modules/proyectos';
import { cn } from '../ui/utils';
import { formatTemperatura, normalizeTemperaturaUnidad } from '../../lib/temperatureUnit';

type Props = {
  proyecto: Proyecto;
  dispositivos: DispositivoUltimoEstado[];
  tempUnidad?: 'C' | 'F';
  selectedId?: string | null;
  onSelect?: (c: ProyectoContenedor) => void;
  editable?: boolean;
};

export function PlanoOverlay({
  proyecto,
  dispositivos,
  tempUnidad = 'C',
  selectedId,
  onSelect,
  editable,
}: Props) {
  const unidad = normalizeTemperaturaUnidad(tempUnidad);

  return (
    <div className="relative w-full overflow-hidden rounded-lg border bg-muted/20 aspect-[1024/572]">
      {proyecto.planoUrl ? (
        <img
          src={proyecto.planoUrl}
          alt={proyecto.nombre}
          className="absolute inset-0 h-full w-full object-fill select-none"
          draggable={false}
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
          Sin plano
        </div>
      )}
      {proyecto.contenedores.map((c) => {
        const device = findDeviceByToken(dispositivos, c.deviceToken);
        const setP = device?.ultimo_dato?.set_point ?? null;
        const selected = selectedId === c.id;
        return (
          <button
            key={c.id}
            type="button"
            disabled={!editable && !onSelect}
            onClick={() => onSelect?.(c)}
            className={cn(
              'absolute rounded-[2px] transition-colors text-left p-0',
              selected
                ? 'z-10 border-[3px] border-emerald-500 bg-emerald-500/30 shadow-[0_0_0_1px_rgba(16,185,129,0.5)]'
                : c.tieneMaquinaReefer
                  ? 'border border-sky-700/50 bg-sky-500/10 hover:bg-sky-500/20'
                  : 'border border-amber-700/40 bg-amber-500/10 hover:bg-amber-500/18',
              onSelect && 'cursor-pointer'
            )}
            style={{
              left: `${c.rect.x}%`,
              top: `${c.rect.y}%`,
              width: `${c.rect.w}%`,
              height: `${c.rect.h}%`,
            }}
            title={
              c.tieneMaquinaReefer
                ? `${c.codigo} · ${displayToken(c.deviceToken)}`
                : `${c.codigo} · sin máquina`
            }
          >
            <div className="h-full flex flex-col justify-between overflow-hidden px-1.5 py-1">
              <span
                className={cn(
                  'text-[10px] sm:text-xs font-bold leading-none rounded px-1 w-fit',
                  selected ? 'bg-emerald-600 text-white' : 'bg-background/75 text-foreground'
                )}
              >
                {c.label || c.codigo}
              </span>
              {c.tieneMaquinaReefer && (
                <span className="text-[9px] sm:text-[10px] font-medium tabular-nums bg-background/80 rounded px-1 w-fit">
                  {c.deviceToken ? formatTemperatura(setP, unidad) : '—'}
                </span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
