"use client";

import { useParams } from "next/navigation";
import LeadForm from "@/components/LeadForm";

export default function LeadPage() {
  const params = useParams();
  return <LeadForm leadId={Number(params.id)} />;
}
