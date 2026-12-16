"use client";

import { useParams } from "next/navigation";
import { ApplicationDetailPage } from "@/features/opportunity";

export default function OpportunityApplicationDetailRoute() {
  const params = useParams<{ id: string }>();
  return <ApplicationDetailPage id={params.id} />;
}
