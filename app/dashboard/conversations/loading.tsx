export default function ConversationsLoading() {
  return (
    <div className="flex animate-pulse gap-6 md:h-[calc(100dvh-4rem)] md:max-w-5xl">
      <div className="w-full min-w-0 md:w-72 md:shrink-0">
        <div className="mb-4 h-7 w-40 rounded bg-line" />
        <div className="space-y-2">
          <div className="h-16 rounded-md bg-line" />
          <div className="h-16 rounded-md bg-line" />
          <div className="h-16 rounded-md bg-line" />
        </div>
      </div>
      <div className="hidden flex-1 rounded-lg bg-line md:block" />
    </div>
  );
}
