import { PageSkeleton } from "@/components/skeleton";

export default function HistoryLoading() {
  return <PageSkeleton label="Loading build history" panels={1} />;
}
