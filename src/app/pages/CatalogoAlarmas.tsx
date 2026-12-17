import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../AuthContext';
import type { AlarmCatalogEntry } from '../modules/alarma';
import {
  getAlarmCatalogEntries,
  addAlarmCatalogEntry,
  updateAlarmCatalogEntry,
  deleteAlarmCatalogEntry,
  ensureAlarmCatalog,
} from '../modules/alarma';
import { userCanManageUsers } from '../modules/usuario';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { Checkbox } from '../components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui/table';
import { Badge } from '../components/ui/badge';
import { AlarmCatalogDetailPanel } from '../components/AlarmCatalogDetailPanel';
import { BookOpen, Plus, Pencil, Trash2, Search } from 'lucide-react';
import { useLocale, useT } from '../i18n';

const emptyForm = {
  code: '',
  model: 'MP4000',
  mensajeUsuario: '',
  titleEs: '',
  titleEn: '',
  descriptionEs: '',
  descriptionEn: '',
  correctiveActionEs: '',
  correctiveActionEn: '',
  archived: false,
};

function entryToForm(e: AlarmCatalogEntry) {
  return {
    code: String(e.code),
    model: e.model,
    mensajeUsuario: e.mensajeUsuario ?? e.titleEs,
    titleEs: e.titleEs,
    titleEn: e.titleEn,
    descriptionEs: e.descriptionEs,
    descriptionEn: e.descriptionEn,
    correctiveActionEs: e.correctiveActionEs,
    correctiveActionEn: e.correctiveActionEn,
    archived: e.archived,
  };
}

function displayUserMessage(e: AlarmCatalogEntry, locale: string): string {
  if (locale === 'en') {
    const en = e.titleEn?.trim();
    if (en) return en;
  }
  return e.mensajeUsuario || e.titleEs;
}

function displayTechTitle(e: AlarmCatalogEntry, locale: string): string {
  if (locale === 'en') {
    const en = e.titleEn?.trim();
    if (en) return en;
  }
  return e.titleEs;
}

export default function CatalogoAlarmas() {
  const t = useT();
  const { locale } = useLocale();
  const { user } = useAuth();
  const [entries, setEntries] = useState<AlarmCatalogEntry[]>([]);
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [detailEntry, setDetailEntry] = useState<AlarmCatalogEntry | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState<string | null>(null);

  const canManage = userCanManageUsers(user);

  const reload = useCallback(() => {
    ensureAlarmCatalog();
    setEntries(
      getAlarmCatalogEntries({ includeArchived: showArchived || undefined })
    );
  }, [showArchived]);

  useEffect(() => {
    reload();
  }, [reload]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        String(e.code).includes(q) ||
        (e.mensajeUsuario ?? '').toLowerCase().includes(q) ||
        e.titleEs.toLowerCase().includes(q) ||
        e.titleEn.toLowerCase().includes(q) ||
        e.model.toLowerCase().includes(q)
    );
  }, [entries, search]);

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...emptyForm });
    setError(null);
    setDialogOpen(true);
  };

  const openEdit = (e: AlarmCatalogEntry) => {
    setEditingId(e.id);
    setForm(entryToForm(e));
    setError(null);
    setDialogOpen(true);
  };

  const submit = () => {
    setError(null);
    const code = Number(form.code);
    if (!Number.isInteger(code) || code < 0) {
      setError(t('catalogoAlarmas.codeRequired'));
      return;
    }
    if (!form.mensajeUsuario.trim()) {
      setError(t('catalogoAlarmas.messageRequired'));
      return;
    }
    if (!form.titleEs.trim()) {
      setError(t('catalogoAlarmas.titleEsRequired'));
      return;
    }
    if (!form.model.trim()) {
      setError(t('catalogoAlarmas.modelRequired'));
      return;
    }

    const payload = {
      code,
      model: form.model.trim(),
      mensajeUsuario: form.mensajeUsuario.trim(),
      titleEs: form.titleEs.trim(),
      titleEn: form.titleEn.trim(),
      descriptionEs: form.descriptionEs.trim(),
      descriptionEn: form.descriptionEn.trim(),
      correctiveActionEs: form.correctiveActionEs.trim(),
      correctiveActionEn: form.correctiveActionEn.trim(),
      archived: form.archived,
    };

    try {
      if (editingId) {
        updateAlarmCatalogEntry(editingId, payload);
      } else {
        addAlarmCatalogEntry(payload);
      }
      setDialogOpen(false);
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('catalogoAlarmas.saveError'));
    }
  };

  const handleDelete = (e: AlarmCatalogEntry) => {
    const label = displayUserMessage(e, locale);
    if (
      !window.confirm(
        t('catalogoAlarmas.deleteConfirm', { name: label, code: e.code })
      )
    ) {
      return;
    }
    deleteAlarmCatalogEntry(e.id);
    reload();
    if (detailEntry?.id === e.id) setDetailEntry(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:justify-between lg:items-start gap-4">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <BookOpen className="h-8 w-8" />
            {t('catalogoAlarmas.title')}
          </h1>
          <p className="text-gray-500 mt-1">
            {canManage
              ? t('catalogoAlarmas.subtitleManage')
              : t('catalogoAlarmas.subtitleView')}{' '}
            {t('catalogoAlarmas.relatedCode')}
          </p>
        </div>
        {canManage && (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4 mr-2" />
            {t('catalogoAlarmas.newAlarm')}
          </Button>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('catalogoAlarmas.registered')}</CardTitle>
          <CardDescription>
            {t('catalogoAlarmas.entriesCount', { count: entries.length })}
          </CardDescription>
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder={
                  canManage
                    ? t('catalogoAlarmas.searchManage')
                    : t('catalogoAlarmas.searchView')
                }
                value={search}
                onChange={(ev) => setSearch(ev.target.value)}
              />
            </div>
            {canManage && (
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <Checkbox
                  checked={showArchived}
                  onCheckedChange={(c) => setShowArchived(c === true)}
                />
                {t('catalogoAlarmas.includeArchived')}
              </label>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('catalogoAlarmas.colCode')}</TableHead>
                {canManage && <TableHead>{t('catalogoAlarmas.colModel')}</TableHead>}
                <TableHead>{t('catalogoAlarmas.colUserMessage')}</TableHead>
                {canManage && <TableHead>{t('catalogoAlarmas.colTechTitle')}</TableHead>}
                {canManage && <TableHead>{t('catalogoAlarmas.colStatus')}</TableHead>}
                {canManage && (
                  <TableHead className="text-right">{t('common.actions')}</TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((e) => (
                <TableRow
                  key={e.id}
                  className="cursor-pointer"
                  onClick={() => setDetailEntry(e)}
                >
                  <TableCell className="font-mono">{e.code}</TableCell>
                  {canManage && <TableCell>{e.model}</TableCell>}
                  <TableCell className="max-w-md truncate font-medium">
                    {displayUserMessage(e, locale)}
                  </TableCell>
                  {canManage && (
                    <TableCell className="max-w-xs truncate text-muted-foreground text-sm">
                      {displayTechTitle(e, locale)}
                    </TableCell>
                  )}
                  {canManage && (
                    <TableCell>
                      {e.archived ? (
                        <Badge variant="secondary">{t('catalogoAlarmas.archived')}</Badge>
                      ) : (
                        <Badge>{t('catalogoAlarmas.active')}</Badge>
                      )}
                    </TableCell>
                  )}
                  {canManage && (
                    <TableCell className="text-right space-x-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          openEdit(e);
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          handleDelete(e);
                        }}
                      >
                        <Trash2 className="h-4 w-4 text-red-600" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {detailEntry && (
        <AlarmCatalogDetailPanel
          catalog={detailEntry}
          showTechnical={canManage}
        />
      )}

      {canManage && (
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {editingId
                  ? t('catalogoAlarmas.editAlarm')
                  : t('catalogoAlarmas.newAlarm')}
              </DialogTitle>
              <DialogDescription>{t('catalogoAlarmas.dialogHint')}</DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-2">
              <div className="grid grid-cols-2 gap-4">
                <div className="grid gap-2">
                  <Label>{t('catalogoAlarmas.colCode')}</Label>
                  <Input
                    type="number"
                    value={form.code}
                    onChange={(ev) => setForm((f) => ({ ...f, code: ev.target.value }))}
                  />
                </div>
                <div className="grid gap-2">
                  <Label>{t('catalogoAlarmas.colModel')}</Label>
                  <Input
                    value={form.model}
                    onChange={(ev) => setForm((f) => ({ ...f, model: ev.target.value }))}
                  />
                </div>
              </div>
              <div className="grid gap-2 rounded-md border border-amber-200 bg-amber-50/60 p-3">
                <Label className="text-amber-950">
                  {t('catalogoAlarmas.userMessageRequired')}
                </Label>
                <Textarea
                  rows={2}
                  value={form.mensajeUsuario}
                  onChange={(ev) =>
                    setForm((f) => ({ ...f, mensajeUsuario: ev.target.value }))
                  }
                />
                <p className="text-xs text-amber-900/80">
                  {t('catalogoAlarmas.userMessageHint')}
                </p>
              </div>
              <div className="grid gap-2">
                <Label>{t('catalogoAlarmas.titleEs')}</Label>
                <Input
                  value={form.titleEs}
                  onChange={(ev) => setForm((f) => ({ ...f, titleEs: ev.target.value }))}
                />
              </div>
              <div className="grid gap-2">
                <Label>{t('catalogoAlarmas.titleEn')}</Label>
                <Input
                  value={form.titleEn}
                  onChange={(ev) => setForm((f) => ({ ...f, titleEn: ev.target.value }))}
                />
              </div>
              <div className="grid gap-2">
                <Label>{t('catalogoAlarmas.descriptionEs')}</Label>
                <Textarea
                  rows={4}
                  value={form.descriptionEs}
                  onChange={(ev) =>
                    setForm((f) => ({ ...f, descriptionEs: ev.target.value }))
                  }
                />
              </div>
              <div className="grid gap-2">
                <Label>{t('catalogoAlarmas.descriptionEn')}</Label>
                <Textarea
                  rows={3}
                  value={form.descriptionEn}
                  onChange={(ev) =>
                    setForm((f) => ({ ...f, descriptionEn: ev.target.value }))
                  }
                />
              </div>
              <div className="grid gap-2">
                <Label>{t('catalogoAlarmas.correctiveEs')}</Label>
                <Textarea
                  rows={4}
                  value={form.correctiveActionEs}
                  onChange={(ev) =>
                    setForm((f) => ({ ...f, correctiveActionEs: ev.target.value }))
                  }
                />
              </div>
              <div className="grid gap-2">
                <Label>{t('catalogoAlarmas.correctiveEn')}</Label>
                <Textarea
                  rows={3}
                  value={form.correctiveActionEn}
                  onChange={(ev) =>
                    setForm((f) => ({ ...f, correctiveActionEn: ev.target.value }))
                  }
                />
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox
                  checked={form.archived}
                  onCheckedChange={(c) =>
                    setForm((f) => ({ ...f, archived: c === true }))
                  }
                />
                <span className="text-sm">{t('catalogoAlarmas.archivedCheckbox')}</span>
              </label>
              {error && <p className="text-sm text-red-600">{error}</p>}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDialogOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button onClick={submit}>{t('common.save')}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
