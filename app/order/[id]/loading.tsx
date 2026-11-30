export default function OrderLoading() {
  return (
    <main className="min-h-screen min-h-[100dvh] bg-paper px-4 py-6 sm:py-10" aria-busy="true">
      <div className="mx-auto w-full max-w-md animate-pulse">
        <div className="mb-5 flex items-center gap-3">
          <div className="h-12 w-12 rounded-full bg-line" />
          <div>
            <div className="mb-2 h-3 w-16 rounded bg-line" />
            <div className="h-5 w-40 rounded bg-line" />
          </div>
        </div>
        <div className="card h-40 p-5" />
        <div className="card mt-4 h-28 p-5" />
      </div>
      <span className="sr-only">Loading your order</span>
    </main>
  );
}
