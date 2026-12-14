"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { SELECT_TAREFA, mapearTarefa, type Tarefa } from "@/lib/tarefas";
import TarefaForm from "@/components/TarefaForm";
import TarefaCard from "@/components/TarefaCard";

// Tarefas de seguimento ligadas a uma lead ou a uma empresa.
export default function TarefasLigadas({
  leadId, clienteId, titulo = "Tarefas de seguimento",
}: { leadId?: number; clienteId?: number; titulo?: string }) {
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [utilizadores, setUtilizadores] = useState<{ id: number; nome: string }[]>([]);
  const [meuId, setMeuId] = useState<number | null>(null);
  const [carregado, setCarregado] = useState(false);
  const [aCriar, setACriar] = useState(false);
  const [erro, setErro] = useState("");

  async function carregar() {
    if (!supabase) return;
    const { data: s } = await supabase.auth.getSession();
    if (s.session) {
      const { data: eu } = await supabase.from("utilizadores").select("id").eq("auth_user_id", s.session.user.id).maybeSingle();
      setMeuId((eu as any)?.id ?? null);
    }
    const { data: utils } = await supabase.from("utilizadores").select("id, nome").eq("estado_conta", "Ativo").order("nome");
    setUtilizadores(utils ?? []);
    let q: any = supabase.from("tarefas").select(SELECT_TAREFA).order("criado_em", { ascending: false });
    if (leadId) q = q.eq("lead_id", leadId); else if (clienteId) q = q.eq("cliente_id", clienteId); else { setCarregado(true); return; }
    const { data, error } = await q;
    if (error) setErro(error.message + " (o ficheiro crm.sql já foi corrido?)");
    setTarefas((data ?? []).map(mapearTarefa));
    setCarregado(true);
  }
  useEffect(() => { carregar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [leadId, clienteId]);

  return (
    <section className="rounded-xl border border-[#E4E4E0] bg-white p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-medium">{titulo}</h2>
        <button type="button" onClick={() => setACriar((v) => !v)} className="text-xs text-brand-500 hover:underline">{aCriar ? "Cancelar" : "+ Nova tarefa"}</button>
      </div>
      {aCriar && (
        <div className="mb-4 border-b border-[#EFEFEC] pb-4">
          <TarefaForm utilizadores={utilizadores} meuId={meuId} ligacao={{ lead_id: leadId ?? null, cliente_id: clienteId ?? null }}
            onCriada={() => { setACriar(false); carregar(); }} />
        </div>
      )}
      {erro && <p className="text-xs text-red-600 mb-2">{erro}</p>}
      {!carregado && <p className="text-xs text-[#6B6B6B]">A carregar…</p>}
      {carregado && tarefas.length === 0 && !erro && <p className="text-xs text-[#6B6B6B]">Sem tarefas.</p>}
      <div className="space-y-2">
        {tarefas.map((t) => (
          <TarefaCard key={t.id} t={t} utilizadores={utilizadores} meuId={meuId} mostrarEvento={false}
            onAlterada={(id, p) => setTarefas((prev) => prev.map((x) => (x.id === id ? { ...x, ...p } : x)))} />
        ))}
      </div>
    </section>
  );
}
