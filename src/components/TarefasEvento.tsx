"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { SELECT_TAREFA, mapearTarefa, type Tarefa } from "@/lib/tarefas";
import TarefaForm from "@/components/TarefaForm";
import TarefaCard from "@/components/TarefaCard";

export default function TarefasEvento({
  pipelineId,
  meuUtilizadorId,
  titulo = "Tarefas deste evento",
}: {
  pipelineId: number;
  meuUtilizadorId: number | null;
  titulo?: string;
}) {
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [utilizadores, setUtilizadores] = useState<{ id: number; nome: string }[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [aCriar, setACriar] = useState(false);

  async function carregar() {
    if (!supabase) return;
    const { data: utils } = await supabase.from("utilizadores").select("id, nome").eq("estado_conta", "Ativo").order("nome");
    setUtilizadores(utils ?? []);
    const { data } = await supabase
      .from("tarefas")
      .select(SELECT_TAREFA)
      .eq("pipeline_id", pipelineId)
      .order("criado_em", { ascending: false });
    setTarefas((data ?? []).map(mapearTarefa));
    setCarregado(true);
  }

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pipelineId]);

  return (
    <section className="rounded-xl border border-[#E4E4E0] bg-white p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-medium">{titulo}</h2>
        <button type="button" onClick={() => setACriar((v) => !v)} className="text-xs text-brand-500 hover:underline">
          {aCriar ? "Cancelar" : "+ Nova tarefa"}
        </button>
      </div>

      {aCriar && (
        <div className="mb-4 border-b border-[#EFEFEC] pb-4">
          <TarefaForm
            utilizadores={utilizadores}
            meuId={meuUtilizadorId}
            pipelineIdFixo={pipelineId}
            onCriada={() => {
              setACriar(false);
              carregar();
            }}
          />
        </div>
      )}

      {!carregado && <p className="text-xs text-[#6B6B6B]">A carregar…</p>}
      {carregado && tarefas.length === 0 && <p className="text-xs text-[#6B6B6B]">Sem tarefas para este evento.</p>}

      <div className="space-y-2">
        {tarefas.map((t) => (
          <TarefaCard
            key={t.id}
            t={t}
            utilizadores={utilizadores}
            meuId={meuUtilizadorId}
            mostrarEvento={false}
            onAlterada={(id, p) => setTarefas((prev) => prev.map((x) => (x.id === id ? { ...x, ...p } : x)))}
          />
        ))}
      </div>
    </section>
  );
}
