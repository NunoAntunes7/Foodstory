"use client";

import { useParams } from "next/navigation";
import ListaMaterial from "@/components/ListaMaterial";

export default function MaterialPage() {
  const params = useParams();
  return <ListaMaterial pipelineId={Number(params.id)} />;
}
