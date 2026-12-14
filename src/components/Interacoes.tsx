"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";

export const TIPOS_INTERACAO = ["Reunião", "Chamada", "Email", "WhatsApp", "Visita", "Outro"] as const;
type Linha = { id: number; tipo: string; data: string; resumo: string; autor: string; pessoa: string | null };

function agora() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

// Histórico de interações (reuniões, chamadas, emails…). Mostra as da lead, do evento ou da empresa.
export default function Interacoes({
  leadId, pipelineId, clienteId, contactos = [], titulo = "Interações",
}: {
  leadId?: number; pipelineId?: number; clienteId?: number | null;
  contactos?: { id: number; nome: string }[]; titulo?: string;
}) {
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [aAdicionar, setAAdicionar] = useState(false);
  const [tipo, setTipo] = useState<string>("Chamada");
  const [data, setData] = useState(agora());
  const [resumo, setResumo] = useState("");
  const [contacto, setContacto] = useState("");
  const [erro, setErro] = useState("");
  const [meuId, setMeuId] = useState<number | null>(null);

  async function carregar() {
    if (!supabase) return;
    let q: any = supabase.from("interacoes")
      .select("id, tipo, data, resumo, autor:utilizadores!interacoes_criado_por_fkey(nome), pessoa:contactos(nome)")
      .order("data", { ascending: false }).limit(200);
    if (leadId) q = q.eq("lead_id", leadId);
    else if (pipelineId) q = q.eq("pipeline_id", pipelineId);
    else if (clienteId) q = q.eq("cliente_id", clienteId);
    else { setCarregado(true); return; }
    const { data: d, error } = await q;
    if (error) { setErro(error.message + " (o ficheiro crm.sql já foi corrido?)"); setCarregado(true); return; }
    setLinhas((d ?? []).map((x: any) => ({ id: x.id, tipo: x.tipo, data: x.data, resumo: x.resumo, autor: x.autor?.nome ?? "—", pessoa: x.pessoa?.nome ?? null })));
    setCarregado(true);
  }
  useEffect(() => {
    (async () => {
      if (!supabase) return;
      const { data: s } = await supabase.auth.getSession();
      if (s.session) {
        const { data: eu } = await supabase.from("utilizadores").select("id").eq("auth_user_id", s.session.user.id).maybeSingle();
        setMeuId((eu as any)?.id ?? null);
      }
    })();
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leadId, pipelineId, clienteId]);

  async function guardar(ev: React.FormEvent) {
    ev.preventDefault();
    if (!supabase) return;
    if (!resumo.trim()) { setErro("Escreve o resumo da interação."); return; }
    const { error } = await supabase.from("interacoes").insert({
      tipo, data: new Date(data).toISOString(), resumo: resumo.trim(),
      lead_id: leadId ?? null, pipeline_id: pipelineId ?? null, cliente_id: clienteId ?? null,
      contacto_id: contacto ? Number(contacto) : null, criado_por: meuId,
    });
    if (error) { setErro(error.message); return; }
    setResumo(""); setContacto(""); setErro(""); setAAdicionar(false); setData(agora());
    carregar();
  }

  const fmt = (d: string) => new Date(d).toLocaleString("pt-PT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const campo = "h-9 rounded-lg border border-[#E4E4E0] px-2 text-sm";
  return (
    <section className="rounded-xl border border-[#E4E4E0] bg-white p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-medium">{titulo}</h2>
        <button type="button" onClick={() => setAAdicionar((v) => !v)} className="text-xs text-brand-500 hover:underline">{aAdicionar ? "Cancelar" : "+ Registar interação"}</button>
      </div>
      {aAdicionar && (
        <form onSubmit={guardar} className="mb-4 border-b border-[#EFEFEC] pb-4 space-y-2">
          <div className="flex flex-wrap gap-2">
            <select className={campo} value={tipo} onChange={(e) => setTipo(e.target.value)}>{TIPOS_INTERACAO.map((t) => <option key={t}>{t}</option>)}</select>
            <input type="datetime-local" className={campo} value={data} onChange={(e) => setData(e.target.value)} />
            {contactos.length > 0 && (
              <select className={campo} value={contacto} onChange={(e) => setContacto(e.target.value)}>
                <option value="">Com quem (opcional)</option>
                {contactos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            )}
          </div>
          <textarea className="w-full min-h-[70px] rounded-lg border border-[#E4E4E0] p-3 text-sm" placeholder="O que foi falado ou combinado" value={resumo} onChange={(e) => setResumo(e.target.value)} />
          <button type="submit" className="h-9 rounded-lg bg-brand-500 text-white text-sm font-medium px-4 hover:bg-brand-600">Guardar interação</button>
        </form>
      )}
      {erro && <p className="text-xs text-red-600 mb-2">{erro}</p>}
      {!carregado && <p className="text-xs text-[#6B6B6B]">A carregar…</p>}
      {carregado && linhas.length === 0 && <p className="text-xs text-[#6B6B6B]">Sem interações registadas.</p>}
      <ul className="space-y-3">
        {linhas.map((l) => (
          <li key={l.id} className="text-sm">
            <div className="flex items-center gap-2 text-xs text-[#6B6B6B]">
              <span className="rounded-full bg-[#EFEFEC] px-2 py-0.5 text-[#1A1A1A]">{l.tipo}</span>
              <span>{fmt(l.data)}</span><span>· {l.autor}</span>{l.pessoa && <span>· com {l.pessoa}</span>}
            </div>
            <p className="mt-1 whitespace-pre-wrap">{l.resumo}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
