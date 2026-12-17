import React, { useMemo, useState } from 'react';
import {
  PRESET_ORDER,
  chartableFields,
  tableableFields,
  prefsFromPreset,
  type HistorialFieldDef,
  type HistorialPresetId,
  type HistorialVistaPrefs,
} from '../modules/historialVista';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Checkbox } from './ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import { Loader2, Search } from 'lucide-react';
import { useT } from '../i18n';
import {
  historialFieldLabel,
  historialPresetLabel,
} from '../modules/historialVista/fieldLabels';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: HistorialVistaPrefs;
  saving?: boolean;
  onSave: (prefs: HistorialVistaPrefs) => void | Promise<void>;
};

function matchesSearch(
  f: HistorialFieldDef,
  q: string,
  localizedLabel: string
): boolean {
  if (!q) return true;
  const n = q.trim().toLowerCase();
  if (!n) return true;
  return (
    localizedLabel.toLowerCase().includes(n) ||
    f.label.toLowerCase().includes(n) ||
    f.key.toLowerCase().includes(n) ||
    (f.axis != null && f.axis.toLowerCase().includes(n))
  );
}

function colorForField(
  draft: HistorialVistaPrefs,
  f: HistorialFieldDef
): string {
  return draft.chartColors?.[f.key] ?? f.color ?? '#757575';
}

export function HistorialVistaConfigDialog({
  open,
  onOpenChange,
  initial,
  saving = false,
  onSave,
}: Props) {
  const t = useT();
  const [draft, setDraft] = useState<HistorialVistaPrefs>(initial);
  const [chartSearch, setChartSearch] = useState('');
  const [tableSearch, setTableSearch] = useState('');

  React.useEffect(() => {
    if (open) {
      setDraft(initial);
      setChartSearch('');
      setTableSearch('');
    }
  }, [open, initial]);

  const chartFields = useMemo(() => chartableFields(), []);
  const tableFields = useMemo(() => tableableFields(), []);

  const chartFiltered = useMemo(
    () =>
      chartFields.filter((f) =>
        matchesSearch(f, chartSearch, historialFieldLabel(f.key, t))
      ),
    [chartFields, chartSearch, t]
  );
  const tableFiltered = useMemo(
    () =>
      tableFields.filter((f) =>
        matchesSearch(f, tableSearch, historialFieldLabel(f.key, t))
      ),
    [tableFields, tableSearch, t]
  );

  const setPreset = (preset: HistorialPresetId) => {
    if (preset === 'CUSTOM') {
      setDraft((d) => ({ ...d, preset: 'CUSTOM' }));
      return;
    }
    setDraft((d) => ({
      ...prefsFromPreset(preset),
      chartColors: d.chartColors,
    }));
  };

  const toggleChart = (key: string, on: boolean) => {
    setDraft((d) => {
      const set = new Set(d.chartKeys);
      const labels = new Set(d.labelKeys ?? []);
      if (on) set.add(key);
      else {
        set.delete(key);
        labels.delete(key);
      }
      return {
        ...d,
        preset: 'CUSTOM',
        chartKeys: [...set],
        labelKeys: [...labels],
      };
    });
  };

  const toggleTable = (key: string, on: boolean) => {
    setDraft((d) => {
      const set = new Set(d.tableKeys);
      if (on) set.add(key);
      else set.delete(key);
      return { ...d, preset: 'CUSTOM', tableKeys: [...set] };
    });
  };

  const toggleLabel = (key: string, on: boolean) => {
    setDraft((d) => {
      const labels = new Set(d.labelKeys ?? []);
      const chart = new Set(d.chartKeys);
      if (on) {
        labels.add(key);
        chart.add(key);
      } else {
        labels.delete(key);
      }
      return {
        ...d,
        preset: 'CUSTOM',
        chartKeys: [...chart],
        labelKeys: [...labels],
      };
    });
  };

  const setChartColor = (key: string, color: string) => {
    setDraft((d) => ({
      ...d,
      chartColors: { ...(d.chartColors ?? {}), [key]: color },
    }));
  };

  const setChartKeysBulk = (keys: string[], on: boolean) => {
    setDraft((d) => {
      const set = new Set(d.chartKeys);
      const labels = new Set(d.labelKeys ?? []);
      for (const key of keys) {
        if (on) set.add(key);
        else {
          set.delete(key);
          labels.delete(key);
        }
      }
      return {
        ...d,
        preset: 'CUSTOM',
        chartKeys: [...set],
        labelKeys: [...labels],
      };
    });
  };

  const setTableKeysBulk = (keys: string[], on: boolean) => {
    setDraft((d) => {
      const set = new Set(d.tableKeys);
      for (const key of keys) {
        if (on) set.add(key);
        else set.delete(key);
      }
      return { ...d, preset: 'CUSTOM', tableKeys: [...set] };
    });
  };

  const chartFilteredKeys = chartFiltered.map((f) => f.key);
  const tableFilteredKeys = tableFiltered.map((f) => f.key);
  const chartAllOn =
    chartFilteredKeys.length > 0 &&
    chartFilteredKeys.every((k) => draft.chartKeys.includes(k));
  const tableAllOn =
    tableFilteredKeys.length > 0 &&
    tableFilteredKeys.every((k) => draft.tableKeys.includes(k));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('historial.configTitle')}</DialogTitle>
          <DialogDescription>{t('historial.configDesc')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="grid gap-2">
            <Label>{t('historial.profileLabel')}</Label>
            <Select
              value={draft.preset}
              onValueChange={(v) => setPreset(v as HistorialPresetId)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRESET_ORDER.map((id) => (
                  <SelectItem key={id} value={id}>
                    {historialPresetLabel(id, t)}
                  </SelectItem>
                ))}
                <SelectItem value="CUSTOM">
                  {t('historial.presetCustom')}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">{t('historial.inChart')}</p>
              <div className="flex flex-wrap gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={chartFilteredKeys.length === 0}
                  onClick={() => setChartKeysBulk(chartFilteredKeys, true)}
                >
                  {t('historial.all')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={chartFilteredKeys.length === 0}
                  onClick={() => setChartKeysBulk(chartFilteredKeys, false)}
                >
                  {t('historial.none')}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={chartFilteredKeys.length === 0}
                  onClick={() =>
                    setChartKeysBulk(chartFilteredKeys, !chartAllOn)
                  }
                >
                  {chartAllOn
                    ? t('historial.hideFiltered')
                    : t('historial.showFiltered')}
                </Button>
              </div>
            </div>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={chartSearch}
                onChange={(e) => setChartSearch(e.target.value)}
                placeholder={t('historial.searchField')}
                className="h-8 pl-8 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto rounded-md border p-2">
              {chartFiltered.length === 0 ? (
                <p className="col-span-full text-xs text-muted-foreground py-4 text-center">
                  {t('historial.noFieldMatch')}
                </p>
              ) : (
                <>
                  <div className="col-span-full flex items-center justify-end gap-3 px-1 text-[10px] text-muted-foreground">
                    <span>{t('historial.series')}</span>
                    <span className="w-10 text-center">{t('historial.values')}</span>
                    <span className="w-7 text-center">{t('historial.color')}</span>
                  </div>
                  {chartFiltered.map((f) => {
                    const color = colorForField(draft, f);
                    const inChart = draft.chartKeys.includes(f.key);
                    const hasLabel = (draft.labelKeys ?? []).includes(f.key);
                    const label = historialFieldLabel(f.key, t);
                    return (
                      <div
                        key={f.key}
                        className="flex items-center gap-2 text-xs min-w-0"
                      >
                        <Checkbox
                          checked={inChart}
                          onCheckedChange={(v) =>
                            toggleChart(f.key, v === true)
                          }
                          id={`chart-${f.key}`}
                        />
                        <label
                          htmlFor={`chart-${f.key}`}
                          className="flex-1 min-w-0 cursor-pointer truncate"
                          title={`${label} (${f.key})`}
                        >
                          {label}
                          <span className="text-muted-foreground ml-1">
                            ({f.axis})
                          </span>
                        </label>
                        <Checkbox
                          checked={hasLabel}
                          disabled={!inChart}
                          onCheckedChange={(v) =>
                            toggleLabel(f.key, v === true)
                          }
                          aria-label={t('historial.labelsOf', { name: label })}
                          title={t('historial.valueLabels')}
                          className="mx-1"
                        />
                        <input
                          type="color"
                          value={color}
                          title={t('historial.colorOf', { name: label })}
                          aria-label={t('historial.colorOf', { name: label })}
                          className="h-6 w-7 shrink-0 cursor-pointer rounded border border-input bg-transparent p-0.5"
                          onChange={(e) => setChartColor(f.key, e.target.value)}
                        />
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">{t('historial.inTable')}</p>
              <div className="flex flex-wrap gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={tableFilteredKeys.length === 0}
                  onClick={() => setTableKeysBulk(tableFilteredKeys, true)}
                >
                  {t('historial.all')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={tableFilteredKeys.length === 0}
                  onClick={() => setTableKeysBulk(tableFilteredKeys, false)}
                >
                  {t('historial.none')}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={tableFilteredKeys.length === 0}
                  onClick={() =>
                    setTableKeysBulk(tableFilteredKeys, !tableAllOn)
                  }
                >
                  {tableAllOn
                    ? t('historial.hideFiltered')
                    : t('historial.showFiltered')}
                </Button>
              </div>
            </div>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder={t('historial.searchColumn')}
                className="h-8 pl-8 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto rounded-md border p-2">
              {tableFiltered.length === 0 ? (
                <p className="col-span-full text-xs text-muted-foreground py-4 text-center">
                  {t('historial.noColumnMatch')}
                </p>
              ) : (
                tableFiltered.map((f) => (
                  <label
                    key={f.key}
                    className="flex items-center gap-2 text-xs cursor-pointer min-w-0"
                    title={f.key}
                  >
                    <Checkbox
                      checked={draft.tableKeys.includes(f.key)}
                      onCheckedChange={(v) => toggleTable(f.key, v === true)}
                    />
                    <span className="truncate">
                      {historialFieldLabel(f.key, t)}
                    </span>
                  </label>
                ))
              )}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            disabled={saving || draft.chartKeys.length === 0}
            onClick={() => void onSave(draft)}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
            {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
