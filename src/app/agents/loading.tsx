import { PageSkeleton } from "@/components/skeleton";

export default function AgentsLoading() {
  return <PageSkeleton label="Loading roster" panels={2} />;
}
