export function PageSkeleton({
  label = "Loading workspace",
  panels = 3,
}: {
  label?: string;
  panels?: number;
}) {
  return (
    <div aria-busy="true" aria-label={label} className="space-y-6">
      <div className="space-y-3 border-b border-border pb-6">
        <div className="skeleton h-3 w-28" />
        <div className="skeleton h-9 w-3/4 max-w-xl" />
        <div className="skeleton h-4 w-2/3 max-w-md" />
      </div>
      <div className="skeleton h-20 w-full" />
      <div className="grid gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-8">
          {Array.from({ length: panels }).map((_, index) => (
            <div key={index} className="panel p-4">
              <div className="skeleton h-3 w-24" />
              <div className="mt-4 space-y-2">
                <div className="skeleton h-4 w-full" />
                <div className="skeleton h-4 w-5/6" />
                <div className="skeleton h-4 w-2/3" />
              </div>
            </div>
          ))}
        </div>
        <div className="skeleton h-56 w-full xl:col-span-4" />
      </div>
    </div>
  );
}
