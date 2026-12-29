import { useState, useEffect, useCallback } from 'react';
import { ChevronRight, MessageSquare, Search } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import api from '@/lib/api';

interface Complaint {
  id: string;
  subject: string;
  description: string;
  category: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'medium' | 'high';
  submittedAt: string;
  resolution?: string | null;
  university: string;
  raisedBy: { name: string; email: string };
}

const STATUS = {
  open: { label: 'Open', className: 'border-warning/40 text-warning' },
  in_progress: { label: 'In progress', className: 'border-info/40 text-info' },
  resolved: { label: 'Resolved', className: 'border-success/40 text-success' },
  closed: { label: 'Closed', className: 'text-muted-foreground' },
};

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export function SuperadminComplaintsPanel() {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [university, setUniversity] = useState('all');
  const [selected, setSelected] = useState<Complaint | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.get('/tenants/complaints');
      setComplaints(response.data.data || []);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const universities = [...new Set(complaints.map(complaint => complaint.university))].sort();
  const term = query.trim().toLowerCase();
  const visible = complaints.filter(complaint =>
    (status === 'all' || complaint.status === status)
    && (university === 'all' || complaint.university === university)
    && [complaint.subject, complaint.raisedBy.name, complaint.category].some(value => value.toLowerCase().includes(term)));

  const totals = [
    { label: 'Total', value: complaints.length },
    { label: 'Open', value: complaints.filter(item => item.status === 'open').length },
    { label: 'In progress', value: complaints.filter(item => item.status === 'in_progress').length },
    { label: 'Resolved', value: complaints.filter(item => item.status === 'resolved' || item.status === 'closed').length },
  ];

  return (
    <div className="space-y-6">
      <header className="pb-2">
        <h1 className="text-3xl font-bold tracking-tight text-foreground">Complaints</h1>
        <p className="mt-1 text-sm text-muted-foreground">Complaints raised across all universities.</p>
      </header>

      {loading ? (
        <div className="h-64 rounded-xl bg-muted animate-pulse" />
      ) : failed ? (
        <Card className="py-10">
          <CardContent role="alert" className="flex flex-col items-center gap-4 text-center">
            <p className="text-sm text-muted-foreground">Complaints could not be loaded.</p>
            <Button variant="outline" onClick={load}>Try again</Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
            {totals.map(({ label, value }) => (
              <Card key={label} className="gap-1 px-5 py-4">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="text-2xl font-semibold tracking-tight">{value}</dd>
              </Card>
            ))}
          </dl>

          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input aria-label="Search complaints" placeholder="Search subject, person or category" className="pl-9"
                value={query} onChange={event => setQuery(event.target.value)} />
            </div>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger aria-label="Status" className="w-full sm:w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {Object.entries(STATUS).map(([value, { label }]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={university} onValueChange={setUniversity}>
              <SelectTrigger aria-label="University" className="w-full sm:w-56"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All universities</SelectItem>
                {universities.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <Card className="gap-0 overflow-hidden">
            {visible.length === 0 ? (
              <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
                <div className="rounded-2xl bg-muted p-4 text-muted-foreground"><MessageSquare className="h-6 w-6" /></div>
                <p className="text-sm text-muted-foreground">
                  {complaints.length === 0 ? 'No complaints have been raised.' : 'No complaints match these filters.'}
                </p>
              </CardContent>
            ) : (
              <ul className="divide-y divide-border">
                {visible.map(complaint => (
                  <li key={complaint.id}>
                    <button type="button" className="flex w-full items-center gap-4 px-6 py-4 text-left transition-colors hover:bg-muted/50" onClick={() => setSelected(complaint)}>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{complaint.subject}</p>
                        <p className="truncate text-sm text-muted-foreground">
                          {complaint.university} · {complaint.raisedBy.name} · {formatDate(complaint.submittedAt)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {complaint.priority === 'high' && <Badge variant="outline" className="border-destructive/40 text-destructive">High priority</Badge>}
                        <Badge variant="outline" className={cn(STATUS[complaint.status]?.className)}>{STATUS[complaint.status]?.label ?? complaint.status}</Badge>
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}

      <Dialog open={selected !== null} onOpenChange={open => { if (!open) setSelected(null); }}>
        <DialogContent>
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>{selected.subject}</DialogTitle>
                <DialogDescription>
                  {selected.university} · {selected.raisedBy.name} ({selected.raisedBy.email}) · {formatDate(selected.submittedAt)}
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline" className={cn(STATUS[selected.status]?.className)}>{STATUS[selected.status]?.label ?? selected.status}</Badge>
                <Badge variant="outline" className="capitalize">{selected.priority} priority</Badge>
                <Badge variant="outline" className="capitalize">{selected.category}</Badge>
              </div>
              <p className="max-h-60 overflow-auto whitespace-pre-wrap break-words text-sm">{selected.description}</p>
              <div className="rounded-lg bg-muted p-4">
                <p className="text-xs font-medium text-muted-foreground">Reply</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm">{selected.resolution || 'No reply yet.'}</p>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
