import { PageSkeleton } from "@/components/skeleton";

export default function FilesLoading() {
  return <PageSkeleton label="Loading project files" panels={2} />;
}
