"use client";

import { useParams } from "next/navigation";
import { OpportunityDetailPage } from "@/features/opportunity";

export default function OpportunityDetailsRoute() {
  const params = useParams<{ id: string }>();
  return <OpportunityDetailPage id={params.id} />;
}
