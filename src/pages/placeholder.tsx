export function NotFoundPage() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6 text-center">
      <div>
        <h1 className="text-3xl font-bold">404</h1>
        <p className="mt-2 text-muted-foreground">Halaman tidak ditemukan.</p>
        <a href="/dashboard" className="mt-4 inline-block font-medium text-primary underline">
          Kembali ke Dashboard
        </a>
      </div>
    </div>
  );
}
