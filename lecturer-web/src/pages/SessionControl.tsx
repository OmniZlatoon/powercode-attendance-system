import { useEffect, useState } from 'react';

type HealthResponse = {
  status: string;
  service: string;
};

export default function SessionControl() {
  const [apiStatus, setApiStatus] = useState<'checking' | 'ready' | 'unavailable'>(
    'checking',
  );

  useEffect(() => {
    const controller = new AbortController();

    fetch('/api/health', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) {
          throw new Error(`Health endpoint returned ${response.status}`);
        }
        return (await response.json()) as HealthResponse;
      })
      .then(result => {
        setApiStatus(result.status === 'ok' ? 'ready' : 'unavailable');
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          console.error('Backend health check failed', error);
          setApiStatus('unavailable');
        }
      });

    return () => controller.abort();
  }, []);

  const statusLabel = {
    checking: 'Checking backend',
    ready: 'Backend connected',
    unavailable: 'Backend unavailable',
  }[apiStatus];

  return (
    <main className="min-h-screen bg-neutral-100 px-5 py-10 text-neutral-950 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-col gap-6 border-b border-neutral-300 pb-8 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold tracking-[0.2em] text-neutral-500">
              POWERCODE ATTENDANCE
            </p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight">
              Lecturer dashboard
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-neutral-600">
              Development environment is initialized. Session and review
              workflows will connect to the authoritative API as they are built.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 self-start rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm sm:self-auto">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                apiStatus === 'ready'
                  ? 'bg-green-600'
                  : apiStatus === 'checking'
                    ? 'bg-amber-500'
                    : 'bg-red-600'
              }`}
            />
            {statusLabel}
          </div>
        </header>

        <section className="mt-8 grid gap-5 md:grid-cols-2">
          <article className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm">
            <p className="text-sm font-medium text-neutral-500">Workspace</p>
            <h2 className="mt-2 text-xl font-semibold">Lecturer web</h2>
            <p className="mt-2 text-sm leading-6 text-neutral-600">
              React, TypeScript, Tailwind CSS, and QR rendering dependencies are
              ready for feature development.
            </p>
          </article>
          <article className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm">
            <p className="text-sm font-medium text-neutral-500">API endpoint</p>
            <h2 className="mt-2 font-mono text-lg font-semibold">/api/health</h2>
            <p className="mt-2 text-sm leading-6 text-neutral-600">
              Vite proxies API requests to the local backend during development.
            </p>
          </article>
        </section>
      </div>
    </main>
  );
}
