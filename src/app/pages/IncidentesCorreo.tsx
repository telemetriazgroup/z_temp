import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../AuthContext';
import {
  fetchServerGrupos,
  fetchServerIncidentes,
  comentarIncidente,
  atenderIncidente,
  archiveIncidente,
  archiveAllIncidentes,
} from '../modules/correo/correoServerApi';
import {
  rowKeysCorreoActivosForUser,
  userHasCorreoIncidentAccess,
  incidenteVisibleParaUser,
  incidenteDiaKey,
} from '../modules/correo/incidentAccess';
import { formatUmbralAlerta } from '../modules/correo/types';
import type { CorreoIncidente, GrupoCorreo } from '../modules/correo/types';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Checkbox } from '../components/ui/checkbox';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../components/ui/alert-dialog';
import {
  Mail,
  RefreshCw,
  Loader2,
  MessageSquare,
  CheckCircle2,
  Archive,
  ArchiveRestore,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '../components/ui/utils';
import { useLocale, useT } from '../i18n';
import {
  formatDateTimeInTz,
  resolveDisplayTimeZone,
} from '../lib/telemetryTimezone';

export default function IncidentesCorreo() {
  const t = useT();
  const { intlLocale } = useLocale();
  const { user } = useAuth();
  const displayTz = useMemo(
    () => resolveDisplayTimeZone(user?.zonaHoraria),
    [user?.zonaHoraria]
  );
  const formatDt = useCallback(
    (value: string | null | undefined) =>
      formatDateTimeInTz(value, displayTz.iana, undefined, intlLocale),
    [displayTz.iana, intlLocale]
  );
  const esSuperUser = user?.superUser === true;
  const [grupos, setGrupos] = useState<GrupoCorreo[]>([]);
  const [incidentes, setIncidentes] = useState<CorreoIncidente[]>([]);
  const [meta, setMeta] = useState({ hoy: '', ayer: '' });
  const [loading, setLoading] = useState(true);
  const [filtro, setFiltro] = useState<'pendiente' | 'atendida' | 'todos'>('pendiente');
  const [incluirArchivados, setIncluirArchivados] = useState(false);
  const [detalle, setDetalle] = useState<CorreoIncidente | null>(null);
  const [comentario, setComentario] = useState('');
  const [accionando, setAccionando] = useState(false);
  const [archivarOpen, setArchivarOpen] = useState(false);
  const [archivarTodosOpen, setArchivarTodosOpen] = useState(false);

  const rowKeysUsuario = useMemo(() => rowKeysCorreoActivosForUser(user, grupos), [user, grupos]);
  const tieneAcceso = userHasCorreoIncidentAccess(user, grupos);

  const diaRelativo = useCallback(
    (diaCalendario: string) => {
      if (diaCalendario === meta.hoy) return t('incidentes.today');
      if (diaCalendario === meta.ayer) return t('incidentes.yesterday');
      return diaCalendario;
    },
    [meta.hoy, meta.ayer, t]
  );

  const tipoEventoLabel = useCallback(
    (tipo: 'operaciones' | 'mantenimiento') =>
      tipo === 'mantenimiento'
        ? t('incidentes.eventMaintenance')
        : t('incidentes.eventOperations'),
    [t]
  );

  const estadoLabel = useCallback(
    (estado: CorreoIncidente['estado']) => {
      if (estado === 'pendiente') return t('incidentes.statusPending');
      if (estado === 'cerrado') return t('incidentes.statusClosed');
      return t('incidentes.statusAttended');
    },
    [t]
  );

  const incidenteTitulo = useCallback(
    (inc: CorreoIncidente) => {
      if (inc.subject) return inc.subject;
      if (inc.tipo === 'episodio_cerrado') {
        return inc.alertKind === 'apagado'
          ? t('incidentes.episodeClosedOff')
          : t('incidentes.episodeClosedRange');
      }
      return t('incidentes.alertFallback');
    },
    [t]
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const g = await fetchServerGrupos();
      setGrupos(g);

      if (!userHasCorreoIncidentAccess(user, g)) {
        setIncidentes([]);
        return;
      }

      const rowKeys = rowKeysCorreoActivosForUser(user, g);
      const res = await fetchServerIncidentes({
        todos: esSuperUser,
        rowKeys: esSuperUser ? undefined : rowKeys,
        estado: filtro === 'todos' ? undefined : filtro,
        incluirArchivados,
      });

      const visibles = esSuperUser
        ? res.data
        : res.data.filter((inc) => incidenteVisibleParaUser(user, inc, g));

      setIncidentes(visibles);
      setMeta({ hoy: res.meta.hoy, ayer: res.meta.ayer });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('incidentes.loadError'));
    } finally {
      setLoading(false);
    }
  }, [user, filtro, esSuperUser, incluirArchivados, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const agrupados = useMemo(() => {
    const map = new Map<string, CorreoIncidente[]>();
    for (const inc of incidentes) {
      const key = incidenteDiaKey(inc);
      const list = map.get(key) ?? [];
      list.push(inc);
      map.set(key, list);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [incidentes]);

  const emptyMessage = useMemo(() => {
    if (filtro === 'todos') return t('incidentes.empty');
    const filter =
      filtro === 'pendiente'
        ? t('incidentes.emptyFilterPending')
        : t('incidentes.emptyFilterAttended');
    const scope = incluirArchivados
      ? t('incidentes.emptyScopeArchived')
      : t('incidentes.emptyScopeActive');
    return t('incidentes.emptyFiltered', { filter, scope });
  }, [filtro, incluirArchivados, t]);

  const handleComentar = async () => {
    if (detalle == null || !comentario.trim() || !user) return;
    setAccionando(true);
    try {
      const updated = await comentarIncidente(detalle.id, comentario.trim(), user.username);
      setDetalle(updated);
      setComentario('');
      await load();
      toast.success(t('incidentes.toastCommentSaved'));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('common.error'));
    } finally {
      setAccionando(false);
    }
  };

  const handleAtender = async () => {
    if (detalle == null || !user) return;
    setAccionando(true);
    try {
      await atenderIncidente(detalle.id, user.username, comentario.trim() || undefined);
      setDetalle(null);
      setComentario('');
      await load();
      toast.success(t('incidentes.toastMarkedAttended'));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('common.error'));
    } finally {
      setAccionando(false);
    }
  };

  const handleArchivar = async () => {
    if (detalle == null || !user || !esSuperUser) return;
    setAccionando(true);
    try {
      await archiveIncidente(detalle.id, user.username);
      setArchivarOpen(false);
      setDetalle(null);
      setComentario('');
      await load();
      toast.success(t('incidentes.toastArchived'));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('incidentes.toastArchiveError'));
    } finally {
      setAccionando(false);
    }
  };

  const handleArchivarTodos = async () => {
    if (!user || !esSuperUser) return;
    setAccionando(true);
    try {
      const { count } = await archiveAllIncidentes(user.username);
      setArchivarTodosOpen(false);
      await load();
      toast.success(t('incidentes.toastArchivedCount', { count }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('incidentes.toastArchiveError'));
    } finally {
      setAccionando(false);
    }
  };

  if (!tieneAcceso && !loading) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-muted-foreground">
          {t('incidentes.noDevices')}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Mail className="h-8 w-8 text-blue-600" />
            {t('incidentes.title')}
          </h1>
          <p className="text-muted-foreground mt-1">
            {esSuperUser ? t('incidentes.subtitleSuper') : t('incidentes.subtitleAdmin')}
          </p>
          {!esSuperUser && rowKeysUsuario.length > 0 && (
            <p className="text-xs text-muted-foreground mt-1">
              {t('incidentes.activeDevicesCount', { count: rowKeysUsuario.length })}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {esSuperUser && (
            <Button
              variant="outline"
              onClick={() => setArchivarTodosOpen(true)}
              disabled={loading || accionando}
            >
              <Archive className="h-4 w-4 mr-2" />
              {t('incidentes.archiveAll')}
            </Button>
          )}
          <Button variant="outline" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={cn('h-4 w-4 mr-2', loading && 'animate-spin')} />
            {t('common.update')}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <Tabs value={filtro} onValueChange={(v) => setFiltro(v as typeof filtro)}>
          <TabsList>
            <TabsTrigger value="pendiente">{t('incidentes.pending')}</TabsTrigger>
            <TabsTrigger value="atendida">{t('incidentes.attended')}</TabsTrigger>
            <TabsTrigger value="todos">{t('incidentes.all')}</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex items-center gap-2">
          <Checkbox
            id="ver-archivados"
            checked={incluirArchivados}
            onCheckedChange={(v) => setIncluirArchivados(v === true)}
          />
          <Label htmlFor="ver-archivados" className="text-sm cursor-pointer">
            {t('incidentes.archived')}
          </Label>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-16 text-muted-foreground gap-2">
          <Loader2 className="h-5 w-5 animate-spin" />
          {t('common.loading')}
        </div>
      ) : incidentes.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            {emptyMessage}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {agrupados.map(([dia, lista]) => (
            <Card key={dia}>
              <CardHeader className="pb-2">
                <CardTitle className="text-lg">
                  {diaRelativo(dia)}
                  <span className="text-sm font-normal text-muted-foreground ml-2">({dia})</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {lista.map((inc) => (
                  <button
                    key={inc.id}
                    type="button"
                    onClick={() => {
                      setDetalle(inc);
                      setComentario('');
                    }}
                    className={cn(
                      'w-full text-left border rounded-lg p-3 hover:bg-muted/40 transition-colors',
                      inc.archivado && 'opacity-70 bg-muted/20'
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      {inc.tipoEvento != null && (
                        <Badge
                          className={
                            inc.tipoEvento === 'mantenimiento' ? 'bg-amber-600' : 'bg-blue-600'
                          }
                        >
                          {tipoEventoLabel(inc.tipoEvento)}
                        </Badge>
                      )}
                      {inc.tipo === 'episodio_cerrado' && (
                        <Badge variant="outline">{t('incidentes.badgeEpisodeClosed')}</Badge>
                      )}
                      <Badge
                        variant={
                          inc.estado === 'pendiente'
                            ? 'destructive'
                            : 'secondary'
                        }
                      >
                        {estadoLabel(inc.estado)}
                      </Badge>
                      {inc.umbralHoras != null && (
                        <Badge variant="outline">
                          {formatUmbralAlerta(inc.umbralHoras)} {t('incidentes.outOfRange')}
                        </Badge>
                      )}
                      {inc.archivado && (
                        <Badge variant="outline" className="gap-1">
                          <ArchiveRestore className="h-3 w-3" />
                          {t('incidentes.badgeArchived')}
                        </Badge>
                      )}
                    </div>
                    <p className="font-medium text-sm">{incidenteTitulo(inc)}</p>
                    <p className="text-sm text-muted-foreground">
                      {inc.descripcionEquipo} · {inc.nombrePlataforma}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {inc.grupoNombre != null && <>{inc.grupoNombre} · </>}
                      IMEI {inc.imei} · {formatDt(inc.enviadoAt)}
                    </p>
                  </button>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={detalle != null} onOpenChange={(o) => !o && setDetalle(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          {detalle != null && (
            <>
              <DialogHeader>
                <DialogTitle className="text-base">{incidenteTitulo(detalle)}</DialogTitle>
              </DialogHeader>
              <div className="space-y-3 text-sm">
                <div className="flex flex-wrap gap-2">
                  {detalle.tipoEvento != null && (
                    <Badge
                      className={
                        detalle.tipoEvento === 'mantenimiento' ? 'bg-amber-600' : 'bg-blue-600'
                      }
                    >
                      {tipoEventoLabel(detalle.tipoEvento)}
                    </Badge>
                  )}
                  <Badge
                    variant={detalle.estado === 'pendiente' ? 'destructive' : 'secondary'}
                  >
                    {estadoLabel(detalle.estado)}
                  </Badge>
                  {detalle.archivado && (
                    <Badge variant="outline">{t('incidentes.badgeArchived')}</Badge>
                  )}
                </div>
                {detalle.diaCalendario != null && (
                  <p>
                    <strong>{t('incidentes.day')}:</strong>{' '}
                    {diaRelativo(detalle.diaCalendario)} ({detalle.diaCalendario})
                  </p>
                )}
                {detalle.descripcion != null && detalle.descripcion !== '' && (
                  <p>{detalle.descripcion}</p>
                )}
                {detalle.umbralHoras != null && (
                  <p>
                    <strong>{t('incidentes.threshold')}:</strong>{' '}
                    {t('incidentes.thresholdOver', {
                      value: formatUmbralAlerta(detalle.umbralHoras),
                    })}
                    {detalle.horasFueraRango != null && (
                      <>
                        {' '}
                        {t('incidentes.hoursAccumulated', {
                          hours: detalle.horasFueraRango,
                        })}
                      </>
                    )}
                  </p>
                )}
                {detalle.durationHours != null && detalle.since != null && (
                  <p>
                    <strong>{t('incidentes.interval')}:</strong> {formatDt(detalle.since)} →{' '}
                    {detalle.endedAt ? formatDt(detalle.endedAt) : '—'} (~
                    {detalle.durationHours} h)
                  </p>
                )}
                <p>
                  <strong>{t('incidentes.device')}:</strong> {detalle.descripcionEquipo} /{' '}
                  {detalle.nombrePlataforma}
                </p>
                {(detalle.destinatarios?.length ?? 0) > 0 && (
                  <p>
                    <strong>{t('incidentes.recipients')}:</strong>{' '}
                    {detalle.destinatarios!.join(', ')}
                  </p>
                )}
                {detalle.atendidaAt != null && (
                  <p className="text-emerald-700">
                    {t('incidentes.attendedBy', {
                      who: detalle.atendidaPor ?? '—',
                      when: formatDt(detalle.atendidaAt),
                    })}
                  </p>
                )}
                {detalle.archivadoAt != null && (
                  <p className="text-muted-foreground">
                    {t('incidentes.archivedBy', {
                      who: detalle.archivadoPor ?? '—',
                      when: formatDt(detalle.archivadoAt),
                    })}
                  </p>
                )}
                {(detalle.comentarios?.length ?? 0) > 0 && (
                  <div className="border rounded-md p-3 space-y-2 bg-muted/20">
                    <p className="font-medium flex items-center gap-1">
                      <MessageSquare className="h-4 w-4" />
                      {t('incidentes.comments')}
                    </p>
                    {detalle.comentarios.map((c) => (
                      <div key={c.id} className="text-xs border-l-2 pl-2 border-primary/40">
                        <span className="font-medium">{c.autor}</span> · {formatDt(c.createdAt)}
                        <p className="mt-0.5">{c.texto}</p>
                      </div>
                    ))}
                  </div>
                )}
                {detalle.estado === 'pendiente' && (
                  <Textarea
                    value={comentario}
                    onChange={(e) => setComentario(e.target.value)}
                    placeholder={t('incidentes.commentPlaceholder')}
                    rows={3}
                  />
                )}
              </div>
              <DialogFooter className="flex-col sm:flex-row gap-2">
                {esSuperUser && !detalle.archivado && (
                  <Button
                    variant="outline"
                    disabled={accionando}
                    onClick={() => setArchivarOpen(true)}
                    className="sm:mr-auto"
                  >
                    <Archive className="h-4 w-4 mr-2" />
                    {t('incidentes.archive')}
                  </Button>
                )}
                {detalle.estado === 'pendiente' && (
                  <>
                    <Button
                      variant="outline"
                      disabled={accionando || !comentario.trim()}
                      onClick={() => void handleComentar()}
                    >
                      <MessageSquare className="h-4 w-4 mr-2" />
                      {t('incidentes.comment')}
                    </Button>
                    <Button disabled={accionando} onClick={() => void handleAtender()}>
                      <CheckCircle2 className="h-4 w-4 mr-2" />
                      {t('incidentes.markAttended')}
                    </Button>
                  </>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={archivarOpen} onOpenChange={setArchivarOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('incidentes.confirmArchive')}</AlertDialogTitle>
            <AlertDialogDescription>{t('incidentes.confirmArchiveDesc')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={accionando}>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              disabled={accionando}
              onClick={(e) => {
                e.preventDefault();
                void handleArchivar();
              }}
            >
              {accionando ? t('incidentes.archiving') : t('incidentes.archive')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={archivarTodosOpen} onOpenChange={setArchivarTodosOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('incidentes.confirmArchiveAll')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('incidentes.confirmArchiveAllDesc')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={accionando}>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              disabled={accionando}
              onClick={(e) => {
                e.preventDefault();
                void handleArchivarTodos();
              }}
            >
              {accionando ? t('incidentes.archiving') : t('incidentes.archiveAll')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
