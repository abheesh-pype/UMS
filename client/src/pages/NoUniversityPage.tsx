import { Button } from '@/components/ui/button';

export default function NoUniversityPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background p-6 text-center">
      <h1 className="text-2xl font-bold">Page not available</h1>
      <p className="max-w-sm text-sm text-muted-foreground">Open this form from your university's page or from your invite link.</p>
      <Button variant="outline" onClick={() => window.location.assign('/')}>Sign in</Button>
    </main>
  );
}
