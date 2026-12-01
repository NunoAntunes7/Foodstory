"use client";

import { useParams } from "next/navigation";
import CsForm from "@/components/CsForm";

export default function CsPage() {
  const params = useParams();
  return <CsForm pipelineId={Number(params.id)} />;
}
