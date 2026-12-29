import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { getUniversityCode, withUniversity } from '@/lib/university';
import api from '@/lib/api';

const PUBLIC_APPLICATION_STATUS_CREDENTIALS_KEY = 'publicApplicationStatusCredentials';

export function Login() {
  const { login } = useAuth();
  // Set when arriving from a university's website
  const code = getUniversityCode();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    const credentials = {
      email: email.trim(),
      password,
    };
    let loginError: any;

    try {
      const success = await login(credentials.email, credentials.password);
      if (success) {
        setIsLoading(false);
        return;
      }
    } catch (error: any) {
      loginError = error;
    }

    try {
      const response = await api.post('/public/student-applications/status', credentials);
      if (response.data.success) {
        sessionStorage.setItem(PUBLIC_APPLICATION_STATUS_CREDENTIALS_KEY, JSON.stringify(credentials));
        window.location.assign(withUniversity('/application-status'));
        return;
      }
    } catch (statusError: any) {
      const statusMessage = statusError.response?.data?.message;
      if (statusMessage && statusError.response?.status !== 401) {
        setError(statusMessage);
        setIsLoading(false);
        return;
      }
    }

    if (loginError?.response?.status && loginError.response.status !== 401) {
      const responseData = loginError.response?.data;
      const serverMessage = typeof responseData === 'string'
        ? responseData
        : responseData?.message;
      setError(serverMessage || 'Invalid email/user ID or password. Applicants can check status using their email and date of birth.');
    } else {
      setError('Invalid email/user ID or password. Applicants can check status using their email and date of birth.');
    }
    setIsLoading(false);
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-7 shadow-sm sm:p-9">
        <div className="mb-8 flex flex-col items-center gap-4 text-center">
          <img src="/logo.png" alt="" className="h-16 w-16 rounded-2xl object-contain" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Sign in</h1>
            <p className="mt-1 text-sm text-muted-foreground">Use your email address or User ID.</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <label htmlFor="email" className="block text-sm font-medium">Email address or User ID</label>
            <Input id="email" type="text" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" required autoComplete="username" />
          </div>
          <div className="space-y-2">
            <label htmlFor="password" className="block text-sm font-medium">Password</label>
            <PasswordInput id="password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-11" required autoComplete="current-password" />
          </div>
          {error && (
            <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>
          )}
          <Button type="submit" className="h-11 w-full" disabled={isLoading}>
            {isLoading ? 'Signing in...' : 'Sign in'}
            {!isLoading && <ArrowRight className="ml-2 h-4 w-4" />}
          </Button>
        </form>

        {code && <div className="mt-6 flex flex-col items-center gap-1 border-t border-border pt-5">
          <Button type="button" variant="link" className="h-auto p-0" onClick={() => window.location.assign(withUniversity('/application-status'))}>
            Check application status
          </Button>
        </div>}
      </div>
    </main>
  );
}
