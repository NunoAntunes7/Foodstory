"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { FUNIL_POR_OMISSAO } from "@/lib/funil";

type Fase = { tipo: string; nome: string; pct: string; ordem: number };

// Probabilidade de sucesso por fase do funil. Só a Direção altera.
export default function BackOfficeFunil() {
  const [fases, setFases] = useState<Fase[]>([]);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  async function carregar() {
    if (!supabase) return;
    const { data, error } = await supabase.from("funil_fases").select("tipo, nome, probabilidade, ordem").order("tipo").order("ordem");
    if (error) { setErro(error.message + " (o ficheiro crm.sql já foi corrido?)"); return; }
    setFases((data as any[]).map((f) => ({ tipo: f.tipo, nome: f.nome, pct: String(Math.round(Number(f.probabilidade) * 1000) / 10), ordem: f.ordem })));
  }
  useEffect(() => { carregar(); }, []);

  async function guardar(f: Fase) {
    if (!supabase) return;
    const n = Number(f.pct.replace(",", "."));
    if (isNaN(n) || n < 0 || n > 100) { setErro("A probabilidade tem de estar entre 0 e 100."); return; }
    const { error } = await supabase.from("funil_fases").update({ probabilidade: n / 100 }).eq("tipo", f.tipo).eq("nome", f.nome);
    if (error) { setErro("Só a Direção pode alterar. " + error.message); return; }
    setErro(""); setAviso(`«${f.nome}» guardada: ${n}%`);
  }
  const grupo = (tipo: string, titulo: string) => (
    <div className="rounded-xl border border-[#E4E4E0] bg-white p-4">
      <h2 className="text-sm font-medium mb-3">{titulo}</h2>
      <ul className="divide-y divide-[#EFEFEC]">
        {fases.filter((f) => f.tipo === tipo).map((f) => (
          <li key={f.nome} className="flex items-center gap-3 py-2 text-sm">
            <span className="flex-1">{f.nome}</span>
            <input className="w-20 h-9 rounded-lg border border-[#E4E4E0] px-2 text-right" inputMode="decimal" value={f.pct}
              onChange={(e) => setFases((fs) => fs.map((x) => (x.tipo === f.tipo && x.nome === f.nome ? { ...x, pct: e.target.value } : x)))}
              onBlur={() => guardar(f)} />
            <span className="text-[#6B6B6B]">%</span>
          </li>
        ))}
      </ul>
    </div>
  );
  return (
    <div className="space-y-4">
      <p className="text-sm text-[#6B6B6B]">Probabilidade de sucesso de cada fase. O valor ponderado do Pipeline e das leads usa estas percentagens.</p>
      {erro && <p className="text-sm text-red-600">{erro}</p>}
      {aviso && !erro && <p className="text-sm text-green-700">{aviso}</p>}
      {grupo("pipeline", "Eventos do Pipeline")}
      {grupo("lead", "Leads")}
      <p className="text-[11px] text-[#6B6B6B]">Por omissão: {Object.entries(FUNIL_POR_OMISSAO.pipeline).map(([k, v]) => `${k} ${v * 100}%`).join(", ")}.</p>
    </div>
  );
}
