"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import HistoricoRegisto from "@/components/HistoricoRegisto";
import Combobox, { normalizar } from "@/components/Combobox";
import Interacoes from "@/components/Interacoes";
import TarefasLigadas from "@/components/TarefasLigadas";
import { ESTADOS_LEAD, ORIGENS_LEAD } from "@/lib/leads";
import { eur, lerFunil, FUNIL_POR_OMISSAO } from "@/lib/funil";

const input = "w-full h-10 rounded-lg border border-[#E4E4E0] px-3 text-sm";
const label = "block text-xs mb-1 text-[#6B6B6B]";

type Form = {
  estado: string; origem: string; cliente_nome: string; contacto_nome: string; contacto_email: string; contacto_telefone: string;
  tipo_servico: string; n_pax: string; data_evento: string; local: string; descricao: string; texto_original: string;
  responsavel_id: string; motivo_perda: string; valor_estimado: string;
};
const VAZIO: Form = {
  estado: "Nova", origem: "Email", cliente_nome: "", contacto_nome: "", contacto_email: "", contacto_telefone: "",
  tipo_servico: "", n_pax: "", data_evento: "", local: "", descricao: "", texto_original: "", responsavel_id: "", motivo_perda: "", valor_estimado: "",
};

export default function LeadForm({ leadId }: { leadId?: number }) {
  const router = useRouter();
  const edicao = typeof leadId === "number";
  const [form, setForm] = useState<Form>(VAZIO);
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState<string[]>([]);
  const [aLer, setALer] = useState(false);
  const [aGuardar, setAGuardar] = useState(false);
  const [utilizadores, setUtilizadores] = useState<{ id: number; nome: string }[]>([]);
  const [meuId, setMeuId] = useState<number | null>(null);
  const [pipelineId, setPipelineId] = useState<number | null>(null);
  const [clientes, setClientes] = useState<{ id: number; nome: string }[]>([]);
  const [pessoas, setPessoas] = useState<{ id: number; nome: string; email: string | null; telefone: string | null }[]>([]);
  const [contactoId, setContactoId] = useState<number | null>(null);
  const [probs, setProbs] = useState<Record<string, number>>(FUNIL_POR_OMISSAO.lead);

  useEffect(() => {
    async function carregar() {
      if (!supabase) { setErro("Supabase não está configurado."); setCarregado(true); return; }
      const { data: s } = await supabase.auth.getSession();
      if (!s.session) { router.push("/login"); return; }
      const [{ data: eu }, { data: utils }] = await Promise.all([
        supabase.from("utilizadores").select("id").eq("auth_user_id", s.session.user.id).maybeSingle(),
        supabase.from("utilizadores").select("id, nome").order("nome"),
      ]);
      setUtilizadores((utils as any[]) ?? []);
      lerFunil().then((fu) => setProbs(fu.lead));
      const cl: { id: number; nome: string }[] = [];
      for (let pg = 0; ; pg++) {
        const { data: d } = await supabase.from("clientes").select("id, nome").order("nome").range(pg * 1000, pg * 1000 + 999);
        cl.push(...((d as any[]) ?? []));
        if (!d || d.length < 1000) break;
      }
      setClientes(cl);
      const meu = (eu as any)?.id ?? null;
      setMeuId(meu);
      if (edicao) {
        const { data, error } = await supabase.from("leads").select("*").eq("id", leadId).single();
        if (error || !data) { setErro(error?.message ?? "Lead não encontrada."); setCarregado(true); return; }
        const l: any = data;
        setPipelineId(l.pipeline_id);
        setForm({
          estado: l.estado, origem: l.origem, cliente_nome: l.cliente_nome ?? "", contacto_nome: l.contacto_nome ?? "",
          contacto_email: l.contacto_email ?? "", contacto_telefone: l.contacto_telefone ?? "", tipo_servico: l.tipo_servico ?? "",
          n_pax: l.n_pax != null ? String(l.n_pax) : "", data_evento: l.data_evento ?? "", local: l.local ?? "", descricao: l.descricao ?? "",
          texto_original: l.texto_original ?? "", responsavel_id: l.responsavel_id ? String(l.responsavel_id) : "", motivo_perda: l.motivo_perda ?? "",
          valor_estimado: l.valor_estimado != null ? String(l.valor_estimado) : "",
        });
        setContactoId(l.contacto_id ?? null);
      } else {
        const cid = Number(new URLSearchParams(window.location.search).get("cliente"));
        const empresa = cid ? cl.find((c) => c.id === cid) : null;
        setForm({ ...VAZIO, responsavel_id: meu ? String(meu) : "", cliente_nome: empresa?.nome ?? "" });
      }
      setCarregado(true);
    }
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leadId]);

  const clienteId = useMemo(() => {
    const n = normalizar(form.cliente_nome);
    return n ? clientes.find((c) => normalizar(c.nome) === n)?.id ?? null : null;
  }, [form.cliente_nome, clientes]);
  useEffect(() => {
    if (!supabase || !clienteId) { setPessoas([]); return; }
    supabase.from("contactos").select("id, nome, email, telefone").eq("cliente_id", clienteId).eq("ativo", true).order("nome")
      .then(({ data }) => setPessoas((data as any[]) ?? []));
  }, [clienteId]);

  const set = (k: keyof Form, v: string) => { setForm((f) => ({ ...f, [k]: v })); setErro(""); };

  async function lerComIA() {
    if (!supabase) return;
    setALer(true); setErro(""); setAviso([]);
    try {
      const { data: s } = await supabase.auth.getSession();
      const resp = await fetch("/api/leads/ler", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.session?.access_token ?? ""}` },
        body: JSON.stringify({ texto: form.texto_original }),
      });
      const corpo = await resp.json().catch(() => ({}));
      if (!resp.ok || !corpo.lead) throw new Error(corpo.erro ?? `Falha na leitura (${resp.status})`);
      const d = corpo.lead;
      // Só preenche o que está vazio, para nunca apagar o que já escreveste.
      setForm((f) => ({
        ...f,
        cliente_nome: f.cliente_nome || d.cliente_nome || "",
        contacto_nome: f.contacto_nome || d.contacto_nome || "",
        contacto_email: f.contacto_email || d.contacto_email || "",
        contacto_telefone: f.contacto_telefone || d.contacto_telefone || "",
        tipo_servico: f.tipo_servico || d.tipo_servico || "",
        n_pax: f.n_pax || (d.n_pax != null ? String(d.n_pax) : ""),
        data_evento: f.data_evento || d.data_evento || "",
        local: f.local || d.local || "",
        descricao: f.descricao || d.descricao || "",
      }));
      setAviso(Array.isArray(d.avisos) ? d.avisos : []);
    } catch (e: any) {
      setErro(e.message ?? "Erro a ler o texto.");
    }
    setALer(false);
  }

  async function guardar(ev: React.FormEvent) {
    ev.preventDefault();
    if (!supabase) return;
    if (!form.cliente_nome.trim() && !form.contacto_nome.trim() && !form.descricao.trim() && !form.texto_original.trim()) {
      setErro("Preenche pelo menos o cliente, o contacto ou uma descrição do pedido.");
      return;
    }
    if (form.estado === "Perdida" && !form.motivo_perda.trim()) { setErro("Indica o motivo de a lead ter sido perdida."); return; }
    setAGuardar(true);
    const n = (v: string) => (v.trim() === "" ? null : v.trim());
    const dados: any = {
      estado: form.estado, origem: form.origem, cliente_nome: n(form.cliente_nome), contacto_nome: n(form.contacto_nome),
      contacto_email: n(form.contacto_email), contacto_telefone: n(form.contacto_telefone), tipo_servico: n(form.tipo_servico),
      n_pax: form.n_pax.trim() === "" ? null : Number(form.n_pax.replace(",", ".")), data_evento: n(form.data_evento),
      local: n(form.local), descricao: n(form.descricao), texto_original: n(form.texto_original),
      cliente_id: clienteId, contacto_id: contactoId, valor_estimado: form.valor_estimado.trim() === "" ? null : Number(form.valor_estimado.replace(",", ".")),
      responsavel_id: form.responsavel_id ? Number(form.responsavel_id) : null, motivo_perda: form.estado === "Perdida" ? n(form.motivo_perda) : null,
      atualizado_em: new Date().toISOString(),
    };
    if (dados.valor_estimado !== null && isNaN(dados.valor_estimado)) { setErro("O valor estimado tem de ser um número."); setAGuardar(false); return; }
    if (dados.n_pax !== null && isNaN(dados.n_pax)) { setErro("N Pax tem de ser um número."); setAGuardar(false); return; }
    const r = edicao
      ? await supabase.from("leads").update(dados).eq("id", leadId)
      : await supabase.from("leads").insert({ ...dados, criado_por: meuId });
    if (r.error) { setErro(r.error.message); setAGuardar(false); return; }
    router.push("/leads");
  }

  if (!carregado) return <main className="max-w-3xl mx-auto px-4 py-8"><p className="text-sm text-[#6B6B6B]">A carregar…</p></main>;

  const convertida = form.estado === "Convertida";
  return (
    <main className="max-w-3xl mx-auto px-4 py-8">
      <a href="/leads" className="text-xs text-[#6B6B6B] hover:underline">← Leads</a>
      <div className="flex items-center justify-between gap-3 flex-wrap mt-1 mb-6">
        <h1 className="text-xl font-medium">{edicao ? `Lead #${leadId}` : "Nova lead"}</h1>
        <div className="flex gap-2 flex-wrap">
          {edicao && <HistoricoRegisto tabela="leads" registoId={leadId as number} />}
          {edicao && pipelineId && (
            <a href={`/pipeline/${pipelineId}/editar`} className="h-9 rounded-lg border border-[#E4E4E0] bg-white text-sm px-4 flex items-center hover:border-brand-400">Ver evento #{pipelineId}</a>
          )}
          {edicao && !convertida && form.estado !== "Perdida" && (
            <a href={`/pipeline/novo?lead=${leadId}`} className="h-9 rounded-lg bg-brand-500 text-white text-sm font-medium px-4 flex items-center hover:bg-brand-600">Converter em evento</a>
          )}
        </div>
      </div>

      <form onSubmit={guardar} className="space-y-6">
        <section className="rounded-xl border border-[#E4E4E0] bg-white p-5">
          <label className={label}>Texto do pedido (cola aqui o email, a conversa de WhatsApp ou as notas da chamada)</label>
          <textarea className="w-full min-h-[140px] rounded-lg border border-[#E4E4E0] p-3 text-sm" value={form.texto_original} onChange={(e) => set("texto_original", e.target.value)} placeholder="Opcional. Depois carrega em «Ler com IA» para preencher os campos." />
          <div className="mt-3 flex items-center gap-3 flex-wrap">
            <button type="button" disabled={aLer || form.texto_original.trim().length < 5} onClick={lerComIA} className="h-9 rounded-lg border border-brand-400 text-brand-600 text-sm px-4 disabled:opacity-50">
              {aLer ? "A ler…" : "Ler com IA"}
            </button>
            <span className="text-[11px] text-[#6B6B6B]">Só preenche os campos que estiverem vazios. Confirma sempre antes de guardar.</span>
          </div>
          {aviso.length > 0 && <ul className="mt-3 text-xs text-orange-700 list-disc pl-5">{aviso.map((a, i) => <li key={i}>{a}</li>)}</ul>}
        </section>

        <section className="rounded-xl border border-[#E4E4E0] bg-white p-5">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={label}>Estado</label>
              <select className={input} value={form.estado} onChange={(e) => set("estado", e.target.value)}>
                {ESTADOS_LEAD.filter((s) => s !== "Convertida" || convertida).map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className={label}>Origem</label>
              <select className={input} value={form.origem} onChange={(e) => set("origem", e.target.value)}>
                {ORIGENS_LEAD.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className={label}>Cliente (empresa ou pessoa)</label>
              <Combobox value={form.cliente_nome} onChange={(v) => set("cliente_nome", v)} opcoes={clientes.map((c) => c.nome)} permitirNovo />
              <p className="mt-1 text-[11px] text-[#6B6B6B]">{clienteId ? <>Ligada à <a className="underline" href={`/contactos/${clienteId}`}>empresa existente</a>.</> : form.cliente_nome.trim() ? "Empresa nova: cria-se em Contactos quando converteres em evento." : ""}</p>
            </div>
            {pessoas.length > 0 && (
              <div>
                <label className={label}>Pessoa da empresa</label>
                <select className={input} value={contactoId ?? ""} onChange={(e) => {
                  const p = pessoas.find((x) => x.id === Number(e.target.value));
                  setContactoId(p ? p.id : null);
                  if (p) setForm((f) => ({ ...f, contacto_nome: p.nome, contacto_email: p.email ?? f.contacto_email, contacto_telefone: p.telefone ?? f.contacto_telefone }));
                }}>
                  <option value="">Outra pessoa</option>
                  {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
              </div>
            )}
            <div><label className={label}>Contacto</label><input className={input} value={form.contacto_nome} onChange={(e) => set("contacto_nome", e.target.value)} /></div>
            <div><label className={label}>Email</label><input type="email" className={input} value={form.contacto_email} onChange={(e) => set("contacto_email", e.target.value)} /></div>
            <div><label className={label}>Valor estimado (€)</label><input inputMode="decimal" className={input} value={form.valor_estimado} onChange={(e) => set("valor_estimado", e.target.value)} />
              {form.valor_estimado.trim() && !isNaN(Number(form.valor_estimado.replace(",", "."))) && probs[form.estado] != null && <p className="mt-1 text-[11px] text-[#6B6B6B]">Ponderado ({Math.round(probs[form.estado] * 100)}%): {eur(Number(form.valor_estimado.replace(",", ".")) * probs[form.estado])}</p>}</div>
            <div><label className={label}>Telemóvel</label><input className={input} value={form.contacto_telefone} onChange={(e) => set("contacto_telefone", e.target.value)} /></div>
            <div><label className={label}>Tipo de serviço</label><input className={input} value={form.tipo_servico} onChange={(e) => set("tipo_servico", e.target.value)} /></div>
            <div><label className={label}>N Pax</label><input inputMode="decimal" className={input} value={form.n_pax} onChange={(e) => set("n_pax", e.target.value)} /></div>
            <div><label className={label}>Data do evento</label><input type="date" className={input} value={form.data_evento} onChange={(e) => set("data_evento", e.target.value)} /></div>
            <div><label className={label}>Local</label><input className={input} value={form.local} onChange={(e) => set("local", e.target.value)} /></div>
            <div className="col-span-2">
              <label className={label}>Comercial responsável</label>
              <select className={input} value={form.responsavel_id} onChange={(e) => set("responsavel_id", e.target.value)}>
                <option value="">Sem responsável</option>
                {utilizadores.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
              </select>
            </div>
            <div className="col-span-2">
              <label className={label}>Descrição do pedido</label>
              <textarea className="w-full min-h-[90px] rounded-lg border border-[#E4E4E0] p-3 text-sm" value={form.descricao} onChange={(e) => set("descricao", e.target.value)} />
            </div>
            {form.estado === "Perdida" && (
              <div className="col-span-2"><label className={label}>Motivo da perda *</label><input className={input} value={form.motivo_perda} onChange={(e) => set("motivo_perda", e.target.value)} /></div>
            )}
          </div>
        </section>

        {erro && <p className="text-sm text-red-600">{erro}</p>}
        <div className="flex gap-3">
          <button type="submit" disabled={aGuardar} className="rounded-lg bg-brand-500 text-white text-sm font-medium px-5 h-10 hover:bg-brand-600 disabled:opacity-60">{aGuardar ? "A guardar…" : "Guardar"}</button>
          <a href="/leads" className="rounded-lg border border-[#E4E4E0] text-sm font-medium px-5 h-10 flex items-center hover:border-brand-400">Cancelar</a>
        </div>
      </form>

      {edicao && (
        <div className="mt-6 space-y-6">
          <Interacoes leadId={leadId} clienteId={clienteId} contactos={pessoas.map((p) => ({ id: p.id, nome: p.nome }))} />
          <TarefasLigadas leadId={leadId} />
        </div>
      )}
    </main>
  );
}
