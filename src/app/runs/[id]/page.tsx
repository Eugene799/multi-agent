import { redirect } from "next/navigation";

import { isUuid } from "@/server/http";

/** The old run detail route now lives at /build/[id]. */
export default async function LegacyRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) redirect("/runs");
  redirect(`/build/${id}`);
}
