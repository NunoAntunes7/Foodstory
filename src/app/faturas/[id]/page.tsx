"use client";

import { useParams } from "next/navigation";
import FaturaRevisao from "@/components/FaturaRevisao";

export default function FaturaPage() {
  const params = useParams();
  return <FaturaRevisao faturaId={Number(params.id)} />;
}
