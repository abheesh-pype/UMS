import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { AlertCircle, CheckCircle, Clock, FileText, Loader2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { isAxiosError } from 'axios';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { applyBrand, type Brand } from '@/lib/brand';
import api from '@/lib/api';

interface Uni { id: string; name: string; code: string; fee?: number | null; }
interface Invite {
  inviteType?: string;
  registered: boolean;
  brand?: Brand;
  universities: Uni[];
  programs?: { id: string; name: string; code: string }[];
  centerName?: string;
  status?: string;
  remarks?: string | null;
  paymentProofSubmitted?: boolean;
  canSubmitPayment?: boolean;
  totalFee?: number;
  bankDetails?: Record<string, string> | null;
  login?: { userId: string; email: string } | null;
}

const FIELDS = [
  { key: 'name', label: 'Centre name' },
  { key: 'code', label: 'Centre code' },
  { key: 'address', label: 'Address' },
  { key: 'contact', label: 'Contact number' },
  { key: 'email', label: 'Email address', type: 'email' },
] as const;

const BANK = { accountHolder: 'Account holder', bankName: 'Bank', accountNumber: 'Account number', ifscCode: 'IFSC', branch: 'Branch', upiId: 'UPI ID' };

const messageOf = (error: unknown, fallback: string) =>
  (isAxiosError<{ message?: string }>(error) && error.response?.data?.message) || fallback;

const multipart = { headers: { 'Content-Type': 'multipart/form-data' } };

function Notice({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardContent className="space-y-3 py-6 text-center">
          <div className="flex justify-center">{icon}</div>
          <h1 className="text-xl font-bold">{title}</h1>
          {children}
        </CardContent>
      </Card>
    </main>
  );
}

export default function PublicRegisterPage() {
  const token = new URLSearchParams(window.location.search).get('token') || '';
  const url = `/public/center-invite/${encodeURIComponent(token)}`;

  const [invite, setInvite] = useState<Invite | null>(null);
  const [error, setError] = useState(token ? '' : 'No invite token found in the address.');
  const [form, setForm] = useState({ name: '', code: '', address: '', contact: '', email: '', password: '' });
  const [files, setFiles] = useState<File[]>([]);
  const [receipt, setReceipt] = useState<File | null>(null);
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const data: Invite = (await api.get(url)).data.data;
      if (data.inviteType === 'student') {
        window.location.replace(`/apply?invite=${encodeURIComponent(token)}`);
        return;
      }
      applyBrand(data.brand);
      setInvite(data);
    } catch (failure) {
      setError(messageOf(failure, 'Could not open this invite link. Try again later.'));
    }
  }, [token, url]);

  useEffect(() => {
    load();
    return () => applyBrand(null);
  }, [load]);

  const send = async (path: string, body: FormData, done: string) => {
    setBusy(true);
    try {
      await api.post(`${url}/${path}`, body, multipart);
      toast.success(done);
      await load();
    } catch (failure) {
      toast.error(messageOf(failure, 'Could not submit. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const register = (event: FormEvent) => {
    event.preventDefault();
    if (!files.length) { toast.error('Upload at least one document'); return; }
    const body = new FormData();
    Object.entries(form).forEach(([key, value]) => body.append(key, value));
    files.forEach(file => body.append('documents', file));
    send('register', body, 'Registration submitted');
  };

  const pay = (event: FormEvent) => {
    event.preventDefault();
    if (!receipt) return;
    const body = new FormData();
    body.append('paymentProof', receipt);
    body.append('remarks', remarks);
    send('payment', body, 'Receipt submitted');
  };

  if (error) {
    return <Notice icon={<AlertCircle className="h-12 w-12 text-destructive" />} title="Invite link not available"><p className="text-sm text-muted-foreground">{error}</p></Notice>;
  }
  if (!invite) {
    return <main className="flex min-h-screen items-center justify-center bg-background"><Loader2 className="h-8 w-8 animate-spin text-primary" /></main>;
  }

  if (invite.registered && !invite.canSubmitPayment) {
    const active = invite.status === 'active';
    const rejected = invite.status?.endsWith('rejected');
    const title = active ? 'Your centre is approved' : rejected ? 'Application not approved' : invite.paymentProofSubmitted ? 'Payment being checked' : 'Application under review';
    const Icon = active ? CheckCircle : rejected ? AlertCircle : Clock;
    return (
      <Notice icon={<Icon className={`h-12 w-12 ${active ? 'text-success' : rejected ? 'text-destructive' : 'text-primary'}`} />} title={title}>
        <p className="text-sm text-muted-foreground">
          {active ? `${invite.centerName} can now sign in.`
            : rejected ? `Please contact the university about ${invite.centerName}.`
              : invite.paymentProofSubmitted ? `Finance is checking the receipt for ${invite.centerName}.`
                : `${invite.centerName} is being checked. Return to this link to follow progress.`}
        </p>
        {invite.remarks && <p className="rounded-lg bg-muted p-3 text-sm">{invite.remarks}</p>}
        {invite.login && !rejected && <p className="text-sm">Sign in with <strong>{invite.login.email}</strong> or user ID <strong>{invite.login.userId}</strong>{active ? '.' : ' once approved.'}</p>}
        {active && <Button onClick={() => window.location.assign('/')}>Sign in</Button>}
      </Notice>
    );
  }

  if (invite.registered) {
    return (
      <main className="min-h-screen bg-background px-4 py-10">
        <div className="mx-auto max-w-xl space-y-6">
          <header>
            <h1 className="text-2xl font-bold">Authorisation fee payment</h1>
            <p className="text-sm text-muted-foreground">{invite.centerName}</p>
          </header>
          {invite.remarks && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">Finance returned your receipt: {invite.remarks}</p>}
          <Card>
            <CardHeader><CardTitle>Amount to pay</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {invite.universities.map(university => (
                <div key={university.id} className="flex justify-between gap-4">
                  <span>{university.name}</span>
                  <span className="font-semibold">{university.fee == null ? 'Ask the university' : `₹${university.fee.toLocaleString()}`}</span>
                </div>
              ))}
              <div className="flex justify-between border-t border-border pt-2 text-base font-bold">
                <span>Total</span><span>₹{(invite.totalFee ?? 0).toLocaleString()}</span>
              </div>
              {invite.bankDetails && (
                <dl className="mt-4 space-y-1 rounded-lg bg-muted p-4">
                  {Object.entries(BANK).filter(([key]) => invite.bankDetails?.[key]).map(([key, label]) => (
                    <div key={key} className="flex justify-between gap-4"><dt className="text-muted-foreground">{label}</dt><dd className="font-medium">{invite.bankDetails![key]}</dd></div>
                  ))}
                </dl>
              )}
            </CardContent>
          </Card>
          <form onSubmit={pay} className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Payment receipt</CardTitle>
                <CardDescription>PDF, JPG or PNG, under 5 MB.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Input type="file" accept=".pdf,.jpg,.jpeg,.png" required aria-label="Payment receipt" onChange={event => setReceipt(event.target.files?.[0] ?? null)} />
                <div className="space-y-2">
                  <Label htmlFor="remarks">Transaction ID or remarks (optional)</Label>
                  <Input id="remarks" value={remarks} onChange={event => setRemarks(event.target.value)} />
                </div>
              </CardContent>
            </Card>
            <Button type="submit" className="w-full" disabled={busy || !receipt}>{busy ? 'Submitting…' : 'Submit receipt'}</Button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto max-w-xl space-y-6">
        <header>
          <h1 className="text-2xl font-bold">Study centre registration</h1>
          <p className="text-sm text-muted-foreground">Register your centre with {invite.universities[0]?.name ?? 'the university'}.</p>
        </header>
        <form onSubmit={register} className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Centre details</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {FIELDS.map(({ key, label, ...field }) => (
                <div key={key} className="space-y-2">
                  <Label htmlFor={key}>{label}</Label>
                  <Input id={key} type={'type' in field ? field.type : 'text'} required value={form[key]} onChange={event => setForm(current => ({ ...current, [key]: event.target.value }))} />
                </div>
              ))}
              <div className="space-y-2">
                <Label htmlFor="password">Password for your centre account</Label>
                <PasswordInput id="password" required minLength={8} autoComplete="new-password" value={form.password} onChange={event => setForm(current => ({ ...current, password: event.target.value }))} />
                <p className="text-xs text-muted-foreground">At least 8 characters. You can sign in after approval.</p>
              </div>
            </CardContent>
          </Card>

          {Boolean(invite.programs?.length) && (
            <Card>
              <CardHeader><CardTitle>Programmes you can offer</CardTitle></CardHeader>
              <CardContent className="text-sm">{invite.programs!.map(program => program.name).join(', ')}</CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Documents</CardTitle>
              <CardDescription>Up to 5 files: PDF, JPG, PNG or Word, each under 5 MB.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-6 transition-colors hover:border-primary/50">
                <Upload className="h-8 w-8 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">Choose documents</span>
                <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" className="sr-only" onChange={event => setFiles(Array.from(event.target.files ?? []))} />
              </label>
              {files.map(file => <p key={file.name} className="flex items-center gap-2 text-sm"><FileText className="h-4 w-4 text-muted-foreground" />{file.name}</p>)}
            </CardContent>
          </Card>

          <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Submitting…' : 'Submit registration'}</Button>
        </form>
      </div>
    </main>
  );
}
