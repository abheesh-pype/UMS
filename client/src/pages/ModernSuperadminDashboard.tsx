import { useState, useEffect, useCallback, type ElementType, type ReactNode } from 'react';
import {
  Building2,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Database,
  BookOpen,
  GraduationCap,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  RefreshCw,
  Server,
  Users,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import api from '@/lib/api';
import { TenantsPanel } from '@/components/panels/TenantsPanel';

interface Organization {
  name: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  status?: string | null;
}

interface University {
  id: string;
  name: string;
  code: string;
  status: string;
  category?: string | null;
  coordinatorName?: string | null;
}

interface Count { label: string; count: number; }

interface OverviewData {
  totals: { students: number; studyCenters: number; programs: number; staff: number };
  admissionsByMonth: { month: string; count: number }[];
  admissionsByStage: Count[];
  centersByStatus: Count[];
}

type Health = 'checking' | 'ok' | 'database-down' | 'unreachable';

const API_ORIGIN = (import.meta.env.VITE_API_URL || '/api/v1').replace(/\/api\/v1\/?$/, '');

export function ModernSuperadminDashboard({ initialTab, onNavigate }: { initialTab?: string, onNavigate?: (tab: string) => void }) {
  if (initialTab === 'tenants') {
    return <TenantsPanel />;
  }
  return <Overview onNavigate={onNavigate} />;
}

function Overview({ onNavigate }: { onNavigate?: (tab: string) => void }) {
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [university, setUniversity] = useState<University | null>(null);
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [health, setHealth] = useState<Health>('checking');
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);

  const checkHealth = useCallback(async () => {
    setHealth('checking');
    try {
      const response = await fetch(`${API_ORIGIN}/health`);
      const body = await response.json();
      setHealth(body.database === 'connected' ? 'ok' : 'database-down');
    } catch {
      setHealth('unreachable');
    }
    setCheckedAt(new Date());
  }, []);

  useEffect(() => {
    checkHealth();
    Promise.all([api.get('/organizations'), api.get('/operations/universities'), api.get('/dashboard/metrics')])
      .then(([organizations, universities, metrics]) => {
        setOrganization(organizations.data.data?.[0] ?? null);
        setUniversity(universities.data.data?.[0] ?? null);
        setData(metrics.data.data?.overview ?? null);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, [checkHealth]);

  if (loading) {
    return <div className="h-64 rounded-xl bg-muted animate-pulse" />;
  }

  const details = [
    { label: 'Name', value: organization?.name, icon: Building2 },
    { label: 'Email', value: organization?.email, icon: Mail },
    { label: 'Phone', value: organization?.phone, icon: Phone },
    { label: 'Address', value: organization?.address, icon: MapPin },
  ];
  const filled = details.filter(detail => detail.value).length;
  const months = (data?.admissionsByMonth ?? []).map(({ month, count }) => ({
    label: new Date(`${month}-01T00:00:00`).toLocaleString(undefined, { month: 'short' }),
    count,
  }));

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <header className="flex flex-col gap-4 pb-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Overview</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {organization?.name ? `Administration for ${organization.name}` : 'University administration'}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => onNavigate?.('complaints')}>
          <MessageSquare className="mr-2 h-4 w-4" />
          Complaints
        </Button>
      </header>

      {(failed || !data) && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
          <CircleAlert className="h-4 w-4 shrink-0 text-destructive" />
          Some figures could not be loaded. Refresh the page to try again.
        </div>
      )}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
            <Stat label="Students" value={data.totals.students} icon={GraduationCap} />
            <Stat label="Study centres" value={data.totals.studyCenters} icon={Building2} />
            <Stat label="Programmes" value={data.totals.programs} icon={BookOpen} />
            <Stat label="Active staff" value={data.totals.staff} icon={Users} />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <ChartCard className="lg:col-span-2" title="New admissions" description="Applications received in the last 6 months">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={months} margin={{ top: 24, right: 0, bottom: 0, left: -24 }}>
                  <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} tick={TICK} tickMargin={8} />
                  <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={TICK} />
                  <Tooltip cursor={{ fill: 'hsl(var(--muted))' }} contentStyle={TOOLTIP} />
                  <Bar isAnimationActive={false} dataKey="count" name="Applications" fill="var(--viz-series-1)" radius={[4, 4, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title="Admissions by stage" description="All applications to date">
              <HorizontalBars data={data.admissionsByStage} name="Applications" />
            </ChartCard>
          </div>
        </>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {data && (
          <ChartCard title="Study centres" description="By verification status">
            <HorizontalBars data={data.centersByStatus} name="Centres" />
          </ChartCard>
        )}

        {university && (
        <Card className="gap-5 py-6">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div className="space-y-2">
              <CardTitle>Your university</CardTitle>
              <CardDescription>{filled} of {details.length} details filled in</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => onNavigate?.('tenants')}>
              Universities
              <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent>
            <dl className="space-y-4">
              {details.map(({ label, value, icon: Icon }) => (
                <div key={label} className="flex items-start gap-3">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0">
                    <dt className="sr-only">{label}</dt>
                    <dd className={cn('break-words text-sm', !value && 'italic text-muted-foreground')}>
                      {value || `${label} not added`}
                    </dd>
                  </div>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
        )}

        <Card className="gap-5 py-6">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div className="space-y-2">
              <CardTitle>System status</CardTitle>
              <CardDescription>{checkedAt ? `Checked at ${checkedAt.toLocaleTimeString()}` : 'Checking…'}</CardDescription>
            </div>
            <Button variant="ghost" size="icon" aria-label="Check again" onClick={checkHealth} disabled={health === 'checking'}>
              <RefreshCw className={cn('h-4 w-4', health === 'checking' && 'animate-spin')} />
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            <StatusRow icon={Server} label="Server" health={health} ok={health === 'ok' || health === 'database-down'} />
            <StatusRow icon={Database} label="Database" health={health} ok={health === 'ok'} />
          </CardContent>
        </Card>
      </div>

      {university && (
      <Card className="py-6">
        <CardContent className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <div className="rounded-xl bg-primary/10 p-3 text-primary"><GraduationCap className="h-5 w-5" /></div>
            <div>
              <p className="font-semibold">{university?.name || 'No university set up'}</p>
              <p className="text-sm text-muted-foreground">{university ? `Code ${university.code}` : 'No university record was found.'}</p>
            </div>
          </div>
          {university && (
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-10">
              <Fact label="Status">
                <Badge variant="outline" className="capitalize">{university.status}</Badge>
              </Fact>
              <Fact label="Category">
                <span className="capitalize">{university.category?.replace(/_/g, ' ') || 'Not set'}</span>
              </Fact>
              <Fact label="Coordinator">{university.coordinatorName || 'Not assigned'}</Fact>
            </dl>
          )}
        </CardContent>
      </Card>
      )}
    </div>
  );
}

const TICK = { fontSize: 12, fill: 'hsl(var(--muted-foreground))' };
const TOOLTIP = {
  borderRadius: 8,
  border: '1px solid hsl(var(--border))',
  background: 'hsl(var(--card))',
  color: 'hsl(var(--foreground))',
  fontSize: 12,
};

function Stat({ label, value, icon: Icon }: { label: string, value: number, icon: ElementType }) {
  return (
    <Card className="py-5">
      <CardContent className="flex items-center justify-between gap-3 px-5">
        <div>
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="mt-1 text-3xl font-semibold tracking-tight">{value.toLocaleString()}</p>
        </div>
        <div className="rounded-xl bg-muted p-3 text-muted-foreground"><Icon className="h-5 w-5" /></div>
      </CardContent>
    </Card>
  );
}

function ChartCard({ title, description, className, children }: { title: string, description: string, className?: string, children: ReactNode }) {
  return (
    <Card className={cn('min-w-0 gap-5 py-6', className)}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function HorizontalBars({ data, name }: { data: Count[], name: string }) {
  return (
    <ResponsiveContainer width="100%" height={Math.max(180, data.length * 44)}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 32, bottom: 0, left: 0 }}>
        <XAxis type="number" hide allowDecimals={false} />
        <YAxis type="category" dataKey="label" width={130} axisLine={false} tickLine={false} tick={TICK} />
        <Tooltip cursor={{ fill: 'hsl(var(--muted))' }} contentStyle={TOOLTIP} />
        <Bar isAnimationActive={false} dataKey="count" name={name} fill="var(--viz-series-1)" radius={[0, 4, 4, 0]} barSize={16}>
          <LabelList dataKey="count" position="right" style={{ fontSize: 12, fill: 'hsl(var(--foreground))' }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function StatusRow({ icon: Icon, label, health, ok }: { icon: ElementType, label: string, health: Health, ok: boolean }) {
  const checking = health === 'checking';
  return (
    <div className="flex items-center justify-between rounded-xl border border-border p-3">
      <div className="flex items-center gap-3 text-sm font-medium">
        <Icon className="h-4 w-4 text-muted-foreground" />
        {label}
      </div>
      <div className="flex items-center gap-1.5 text-sm">
        {!checking && (ok
          ? <CheckCircle2 className="h-4 w-4 text-success" />
          : <CircleAlert className="h-4 w-4 text-destructive" />)}
        {checking ? 'Checking…' : ok ? 'Online' : 'Unavailable'}
      </div>
    </div>
  );
}

function Fact({ label, children }: { label: string, children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm font-medium">{children}</dd>
    </div>
  );
}
