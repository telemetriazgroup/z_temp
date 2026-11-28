import type { MarcaEjeFecha } from '../lib/ejeFechas';

type Props = {
  x?: number;
  y?: number;
  payload?: { value?: number };
  indice: Map<number, MarcaEjeFecha>;
};

/** Fecha en negrita y hora normal, ambas en vertical bajo el eje. */
export function EjeFechaTick({ x = 0, y = 0, payload, indice }: Props) {
  const t = Number(payload?.value);
  const marca = indice.get(t);
  const xx = Number(x);
  const yy = Number(y) + 4;
  if (!marca || !Number.isFinite(xx) || !Number.isFinite(yy)) return null;
  return (
    <text
      x={xx}
      y={yy}
      transform={`rotate(-90 ${xx} ${yy})`}
      textAnchor="end"
      fontSize={11}
      fontWeight={marca.fecha ? 700 : 400}
      fill={marca.fecha ? '#111111' : '#555555'}
    >
      {marca.texto}
    </text>
  );
}
