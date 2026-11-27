export default function DashboardLoading() {
  return (
    <div aria-busy="true" aria-label="Loading dashboard" className="space-y-6">
      <div className="space-y-3 border-b border-border pb-6">
        <div className="skeleton h-3 w-36" />
        <div className="skeleton h-10 w-4/5 max-w-2xl" />
        <div className="skeleton h-4 w-2/3 max-w-xl" />
      </div>
      <div className="skeleton h-24 w-full" />
      <div className="grid gap-4 xl:grid-cols-12">
        <div className="skeleton h-72 w-full xl:col-span-8" />
        <div className="space-y-4 xl:col-span-4">
          <div className="skeleton h-44 w-full" />
          <div className="skeleton h-44 w-full" />
        </div>
      </div>
    </div>
  );
}
