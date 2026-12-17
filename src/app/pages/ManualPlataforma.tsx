import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '../components/ui/button';
import { cn } from '../components/ui/utils';
import { getPasosManual, type PasoManual } from '../modules/ayuda/manualIlustrado';
import { useLocale, useT } from '../i18n';

const base = import.meta.env.BASE_URL;

function partesConNegrita(texto: string) {
  return texto.split(/(\*\*[^*]+\*\*)/g).filter((parte) => parte.length > 0);
}

function TextoRico({ texto }: { texto: string }) {
  return (
    <>
      {partesConNegrita(texto).map((parte, i) =>
        parte.startsWith('**') && parte.endsWith('**') ? (
          <strong key={i} className="font-semibold text-slate-900">
            {parte.slice(2, -2)}
          </strong>
        ) : (
          <span key={i}>{parte}</span>
        ),
      )}
    </>
  );
}

function Captura({
  paso,
  onMarco,
}: {
  paso: PasoManual;
  onMarco?: () => void;
}) {
  return (
    <div className="relative">
      <img
        src={`${base}guia/${paso.imagen}?v=5`}
        alt={paso.titulo}
        className="block w-full h-auto rounded-md border bg-white"
      />
      {paso.marcos.map((marco) => (
        <div
          key={`${paso.id}-${marco.etiqueta}`}
          role={onMarco ? 'button' : undefined}
          tabIndex={onMarco ? 0 : undefined}
          onClick={onMarco}
          onKeyDown={
            onMarco
              ? (event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onMarco();
                  }
                }
              : undefined
          }
          className="marco-guia absolute cursor-pointer rounded-md border-2 border-sky-800 bg-transparent text-left"
          style={{
            top: `${marco.top}%`,
            left: `${marco.left}%`,
            width: `${marco.width}%`,
            height: `${marco.height}%`,
            background: 'transparent',
            backgroundColor: 'transparent',
          }}
        >
          <span className="absolute left-2 top-0 -translate-y-1/2 rounded bg-sky-800 px-2 py-0.5 text-[11px] font-medium leading-4 text-white shadow">
            {marco.etiqueta}
          </span>
        </div>
      ))}
    </div>
  );
}

function Cuerpo({ paso }: { paso: PasoManual }) {
  return (
    <div className="space-y-3">
      <h2 className="text-xl font-semibold">{paso.titulo}</h2>
      <p className="text-sm leading-6 text-slate-700">
        <TextoRico texto={paso.texto} />
      </p>
      <ol className="list-decimal space-y-1 pl-5 text-sm leading-6 text-slate-800">
        {paso.acciones.map((accion) => (
          <li key={accion}>
            <TextoRico texto={accion} />
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function ManualPlataforma() {
  const t = useT();
  const { locale } = useLocale();
  const pasos = useMemo(
    () => getPasosManual(locale === 'en' ? 'en' : 'es'),
    [locale]
  );
  const [indice, setIndice] = useState(0);
  const paso = pasos[Math.min(indice, pasos.length - 1)];
  const ir = (siguiente: number) => {
    setIndice(Math.min(pasos.length - 1, Math.max(0, siguiente)));
  };

  return (
    <div>
      <style>{`
        .marco-guia { background: transparent !important; background-color: transparent !important; }
        .impresion { display: none; }
        @media print {
          @page { margin: 12mm; }
          .no-print { display: none !important; }
          .solo-pantalla { display: none !important; }
          .impresion { display: block !important; }
          .marco-guia {
            background: transparent !important;
            background-color: transparent !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .marco-guia span {
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .paso-impreso {
            break-before: page;
            page-break-before: always;
            break-inside: auto;
            page-break-inside: auto;
          }
          .paso-impreso:first-of-type {
            break-before: auto;
            page-break-before: auto;
          }
          .impresion img {
            width: 100% !important;
            height: auto !important;
          }
        }
      `}</style>

      <div className="no-print mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            {t('ayuda.guideTitle')}
          </p>
          <h1 className="text-2xl font-semibold">{t('ayuda.guideHeading')}</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">{t('ayuda.guideIntro')}</p>
        </div>
        <Button type="button" variant="outline" onClick={() => window.print()}>
          <Download className="mr-2 h-4 w-4" />
          {t('ayuda.downloadPdf')}
        </Button>
      </div>

      <div className="solo-pantalla grid items-start gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
        <ol className="no-print space-y-1 lg:sticky lg:top-4 lg:max-h-[calc(100vh-8rem)] lg:overflow-auto">
          {pasos.map((item, i) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => ir(i)}
                className={cn(
                  'w-full rounded-md px-2 py-1.5 text-left text-sm',
                  i === indice ? 'bg-sky-800 text-white' : 'hover:bg-slate-100',
                )}
              >
                <span className="mr-2 tabular-nums text-xs opacity-70">{i + 1}</span>
                {item.titulo}
              </button>
            </li>
          ))}
        </ol>

        <section className="space-y-4">
          <p className="text-xs text-slate-500">
            {indice + 1} / {pasos.length}
          </p>
          <Cuerpo paso={paso} />
          <Captura paso={paso} onMarco={() => ir(indice + 1)} />
          <div className="no-print flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => ir(indice - 1)}
              disabled={indice === 0}
            >
              {t('ayuda.previous')}
            </Button>
            <Button
              type="button"
              onClick={() => ir(indice + 1)}
              disabled={indice === pasos.length - 1}
            >
              {t('ayuda.next')}
            </Button>
          </div>
        </section>
      </div>

      <div className="impresion space-y-8">
        <h1 className="text-2xl font-semibold">{t('ayuda.printTitle')}</h1>
        <p className="text-sm">{t('ayuda.printIntro')}</p>
        {pasos.map((item, i) => (
          <section key={item.id} className="paso-impreso space-y-3">
            <p className="text-xs text-slate-500">
              {i + 1} / {pasos.length}
            </p>
            <Cuerpo paso={item} />
            <Captura paso={item} />
          </section>
        ))}
      </div>
    </div>
  );
}
