import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = 'Data belum bisa dimuat',
  message = 'Ada gangguan koneksi atau data. Coba lagi sebentar.',
  onRetry,
}: ErrorStateProps) {
  return (
    <div className="rounded-lg border border-loss/25 bg-card p-6" role="alert">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-loss/10 text-loss">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{message}</p>
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-md border bg-background px-3 text-sm font-medium transition hover:bg-muted"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Coba lagi
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
