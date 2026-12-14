import { supabase } from "@/lib/supabaseClient";

// Probabilidades por omissão (usadas se a tabela funil_fases ainda não existir).
export const FUNIL_POR_OMISSAO = {
  pipeline: { "Em análise": 0.1, "Boa possibilidade": 0.8, Ganho: 1, Perdido: 0 } as Record<string, number>,
  lead: { Nova: 0.05, "Em contacto": 0.1 } as Record<string, number>,
};

export async function lerFunil() {
  const r = { pipeline: { ...FUNIL_POR_OMISSAO.pipeline }, lead: { ...FUNIL_POR_OMISSAO.lead } };
  if (!supabase) return r;
  const { data, error } = await supabase.from("funil_fases").select("tipo, nome, probabilidade");
  if (error || !data) return r;
  for (const f of data as any[]) {
    if (f.tipo === "pipeline" || f.tipo === "lead") (r as any)[f.tipo][f.nome] = Number(f.probabilidade);
  }
  return r;
}

export const eur = (v: number | null | undefined) =>
  v == null ? "—" : v.toLocaleString("pt-PT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
