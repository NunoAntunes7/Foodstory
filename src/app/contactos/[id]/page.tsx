"use client";

import { useParams } from "next/navigation";
import EmpresaForm from "@/components/EmpresaForm";

export default function EmpresaPage() {
  const params = useParams();
  return <EmpresaForm empresaId={Number(params.id)} />;
}
