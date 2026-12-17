import React, { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { useAuth } from '../AuthContext';
import { useT } from '../i18n';
import type { Proyecto } from '../types';
import { fetchProyectos } from '../modules/proyectos';
import { userIsSuperAdmin } from '../modules/usuario';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { FolderKanban, RefreshCw, Map, Boxes } from 'lucide-react';

export default function Proyectos() {
  const t = useT();
  const { user } = useAuth();
  const [list, setList] = useState<Proyecto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const canManage = userIsSuperAdmin(user);

  const reload = useCallback(async () => {
    if (!user?.username) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchProyectos(user.username);
      setList(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('proyectos.loadError'));
    } finally {
      setLoading(false);
    }
  }, [user?.username, t]);

  useEffect(() => {
    if (!userIsSuperAdmin(user)) return;
    void reload();
  }, [reload, user]);

  if (!userIsSuperAdmin(user)) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <FolderKanban className="h-8 w-8" />
            {t('proyectos.title')}
          </h1>
          <p className="text-muted-foreground mt-1">{t('proyectos.subtitle')}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void reload()} disabled={loading}>
          <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
          {t('common.update')}
        </Button>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading && list.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
      ) : list.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground">
            {t('proyectos.empty')}
            {canManage && (
              <p className="text-xs mt-2">{t('proyectos.emptyHint')}</p>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p) => {
            const machines = p.contenedores.filter((c) => c.tieneMaquinaReefer).length;
            const assigned = p.contenedores.filter((c) => c.deviceToken).length;
            return (
              <Card key={p.id} className="hover:border-primary/40 transition-colors">
                <CardHeader className="pb-2">
                  <CardTitle className="text-lg flex items-center gap-2">
                    <Map className="h-4 w-4 shrink-0" />
                    {p.nombre}
                  </CardTitle>
                  <CardDescription className="line-clamp-2">
                    {p.descripcion || t('proyectos.noDescription')}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="secondary">
                      {t('proyectos.containersCount', { count: p.contenedores.length })}
                    </Badge>
                    <Badge variant="outline" className="gap-1">
                      <Boxes className="h-3 w-3" />
                      {t('proyectos.machinesAssigned', {
                        assigned,
                        total: machines,
                      })}
                    </Badge>
                  </div>
                  <Button asChild className="w-full">
                    <Link to={`/proyectos/${p.id}`}>{t('proyectos.open')}</Link>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
