"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import HistoricoRegisto from "@/components/HistoricoRegisto";
import Combobox from "@/components/Combobox";
import Interacoes from "@/components/Interacoes";
import TarefasLigadas from "@/components/TarefasLigadas";
import { COR_ESTADO_LEAD } from "@/lib/leads";
import { eur } from "@/lib/funil";

const input = "w-full h-10 rounded-lg border border-[#E4E4E0] px-3 text-sm";
const label = "block text-xs mb-1 text-[#6B6B6B]";
const dataPt = (d: string | null) => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "—");

type Pessoa = { id: number; nome: string; cargo: string | null; decisor: boolean; email: string | null; telefone: string | null; ativo: boolean };

export default function EmpresaForm({ empresaId }: { empresaId?: number }) {
  const router = useRouter();
  const edicao = typeof empresaId === "number";
  const [f, setF] = useState({ nome: "", nif: "", setor: "", localidade: "", morada: "", telefone: "", email: "", website: "", etiquetas: "", notas: "" });
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [aGuardar, setAGuardar] = useState(false);
  const [setores, setSetores] = useState<string[]>([]);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [eventos, setEventos] = useState<any[]>([]);
  const [np, setNp] = useState({ nome: "", cargo: "", decisor: false, email: "", telefone: "" });
  const [aAddPessoa, setAAddPessoa] = useState(false);

  async function carregarPessoas() {
    if (!supabase || !edicao) return;
    const { data, error } = await supabase.from("contactos").select("id, nome, cargo, decisor, email, telefone, ativo").eq("cliente_id", empresaId).order("nome");
    if (error) { setErro(error.message + " (o ficheiro crm.sql já foi corrido?)"); return; }
    setPessoas((data as Pessoa[]) ?? []);
  }

  useEffect(() => {
    async function carregar() {
      if (!supabase) { setErro("Supabase não está configurado."); setCarregado(true); return; }
      const { data: s } = await supabase.auth.getSession();
      if (!s.session) { router.push("/login"); return; }
      const { data: st } = await supabase.from("clientes").select("setor").not("setor", "is", null).limit(5000);
      setSetores(Array.from(new Set((st ?? []).map((x: any) => x.setor))).filter(Boolean).sort() as string[]);
      if (edicao) {
        const { data, error } = await supabase.from("clientes").select("*").eq("id", empresaId).single();
        if (error || !data) { setErro(error?.message ?? "Empresa não encontrada."); setCarregado(true); return; }
        const c: any = data;
        setF({ nome: c.nome ?? "", nif: c.nif ?? "", setor: c.setor ?? "", localidade: c.localidade ?? "", morada: c.morada ?? "", telefone: c.telefone ?? "",
          email: c.email ?? "", website: c.website ?? "", etiquetas: (c.etiquetas ?? []).join(", "), notas: c.notas ?? "" });
        await carregarPessoas();
        const [{ data: ls }, { data: ev }] = await Promise.all([
          supabase.from("leads").select("id, estado, tipo_servico, data_evento, valor_estimado, criado_em").eq("cliente_id", empresaId).order("criado_em", { ascending: false }),
          supabase.from("pipeline").select("id, data, status, tipo_servico, fb, proveito").or(`cliente_direto_id.eq.${empresaId},cliente_final_id.eq.${empresaId}`).order("data", { ascending: false }).limit(50),
        ]);
        setLeads(ls ?? []); setEventos(ev ?? []);
      }
      setCarregado(true);
    }
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresaId]);

  const set = (k: keyof typeof f, v: string) => { setF((x) => ({ ...x, [k]: v })); setErro(""); setAviso(""); };

  async function guardar(ev: React.FormEvent) {
    ev.preventDefault();
    if (!supabase) return;
    if (!f.nome.trim()) { setErro("O nome é obrigatório."); return; }
    setAGuardar(true);
    const n = (v: string) => (v.trim() === "" ? null : v.trim());
    const dados: any = {
      nome: f.nome.trim(), nif: n(f.nif), setor: n(f.setor), localidade: n(f.localidade), morada: n(f.morada), telefone: n(f.telefone),
      email: n(f.email), website: n(f.website), notas: n(f.notas),
      etiquetas: f.etiquetas.split(",").map((t) => t.trim()).filter(Boolean),
    };
    if (edicao) {
      const { error } = await supabase.from("clientes").update(dados).eq("id", empresaId);
      setAGuardar(false);
      if (error) { setErro(error.message); return; }
      setAviso("Guardado.");
    } else {
      const { data, error } = await supabase.from("clientes").insert({ ...dados, origem: "Criado na App", estado_sincronizacao: "Pendente" }).select("id").single();
      setAGuardar(false);
      if (error) { setErro(error.message); return; }
      router.push(`/contactos/${(data as any).id}`);
    }
  }

  async function adicionarPessoa(ev: React.FormEvent) {
    ev.preventDefault();
    if (!supabase || !edicao) return;
    if (!np.nome.trim()) { setErro("Escreve o nome da pessoa."); return; }
    const { error } = await supabase.from("contactos").insert({
      cliente_id: empresaId, nome: np.nome.trim(), cargo: np.cargo.trim() || null, decisor: np.decisor, email: np.email.trim() || null, telefone: np.telefone.trim() || null,
    });
    if (error) { setErro(error.message); return; }
    setNp({ nome: "", cargo: "", decisor: false, email: "", telefone: "" }); setAAddPessoa(false); setErro("");
    carregarPessoas();
  }
  async function atualizarPessoa(p: Pessoa, patch: Partial<Pessoa>) {
    if (!supabase) return;
    const { error } = await supabase.from("contactos").update(patch).eq("id", p.id);
    if (error) { setErro(error.message); return; }
    setPessoas((ps) => ps.map((x) => (x.id === p.id ? { ...x, ...patch } : x)));
  }
  const contactosParaInteracoes = useMemo(() => pessoas.filter((p) => p.ativo).map((p) => ({ id: p.id, nome: p.nome })), [pessoas]);

  if (!carregado) return <main className="max-w-4xl mx-auto px-4 py-8"><p className="text-sm text-[#6B6B6B]">A carregar…</p></main>;
  return (
    <main className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div>
        <a href="/contactos" className="text-xs text-[#6B6B6B] hover:underline">← Contactos</a>
        <div className="flex items-center justify-between gap-3 flex-wrap mt-1">
          <h1 className="text-xl font-medium">{edicao ? f.nome || `Empresa #${empresaId}` : "Nova empresa"}</h1>
          <div className="flex gap-2">
            {edicao && <HistoricoRegisto tabela="clientes" registoId={empresaId as number} />}
            {edicao && <a href={`/leads/nova?cliente=${empresaId}`} className="h-9 rounded-lg border border-[#E4E4E0] bg-white text-sm px-4 flex items-center hover:border-brand-400">+ Nova lead</a>}
          </div>
        </div>
      </div>

      <form onSubmit={guardar} className="rounded-xl border border-[#E4E4E0] bg-white p-5 space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2"><label className={label}>Nome *</label><input className={input} value={f.nome} onChange={(e) => set("nome", e.target.value)} /></div>
          <div><label className={label}>NIF</label><input className={input} value={f.nif} onChange={(e) => set("nif", e.target.value)} /></div>
          <div><label className={label}>Setor</label><Combobox value={f.setor} onChange={(v) => set("setor", v)} opcoes={setores} permitirNovo /></div>
          <div><label className={label}>Localidade</label><input className={input} value={f.localidade} onChange={(e) => set("localidade", e.target.value)} /></div>
          <div><label className={label}>Morada</label><input className={input} value={f.morada} onChange={(e) => set("morada", e.target.value)} /></div>
          <div><label className={label}>Telefone</label><input className={input} value={f.telefone} onChange={(e) => set("telefone", e.target.value)} /></div>
          <div><label className={label}>Email</label><input type="email" className={input} value={f.email} onChange={(e) => set("email", e.target.value)} /></div>
          <div><label className={label}>Website</label><input className={input} value={f.website} onChange={(e) => set("website", e.target.value)} /></div>
          <div><label className={label}>Etiquetas (separadas por vírgula)</label><input className={input} value={f.etiquetas} onChange={(e) => set("etiquetas", e.target.value)} placeholder="Ex.: casamentos, VIP, agência" /></div>
          <div className="col-span-2"><label className={label}>Notas</label><textarea className="w-full min-h-[70px] rounded-lg border border-[#E4E4E0] p-3 text-sm" value={f.notas} onChange={(e) => set("notas", e.target.value)} /></div>
        </div>
        {erro && <p className="text-sm text-red-600">{erro}</p>}
        {aviso && !erro && <p className="text-sm text-green-700">{aviso}</p>}
        <div className="flex gap-3">
          <button type="submit" disabled={aGuardar} className="rounded-lg bg-brand-500 text-white text-sm font-medium px-5 h-10 hover:bg-brand-600 disabled:opacity-60">{aGuardar ? "A guardar…" : "Guardar"}</button>
          <a href="/contactos" className="rounded-lg border border-[#E4E4E0] text-sm font-medium px-5 h-10 flex items-center hover:border-brand-400">Voltar</a>
        </div>
      </form>

      {edicao && (
        <>
          <section className="rounded-xl border border-[#E4E4E0] bg-white p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-medium">Pessoas de contacto</h2>
              <button type="button" onClick={() => setAAddPessoa((v) => !v)} className="text-xs text-brand-500 hover:underline">{aAddPessoa ? "Cancelar" : "+ Nova pessoa"}</button>
            </div>
            {aAddPessoa && (
              <form onSubmit={adicionarPessoa} className="mb-4 border-b border-[#EFEFEC] pb-4 grid grid-cols-2 gap-3">
                <input className={input} placeholder="Nome *" value={np.nome} onChange={(e) => setNp({ ...np, nome: e.target.value })} />
                <input className={input} placeholder="Cargo" value={np.cargo} onChange={(e) => setNp({ ...np, cargo: e.target.value })} />
                <input className={input} placeholder="Email" value={np.email} onChange={(e) => setNp({ ...np, email: e.target.value })} />
                <input className={input} placeholder="Telemóvel" value={np.telefone} onChange={(e) => setNp({ ...np, telefone: e.target.value })} />
                <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={np.decisor} onChange={(e) => setNp({ ...np, decisor: e.target.checked })} /> Decisor</label>
                <div><button type="submit" className="h-9 rounded-lg bg-brand-500 text-white text-sm font-medium px-4 hover:bg-brand-600">Guardar pessoa</button></div>
              </form>
            )}
            {pessoas.length === 0 && <p className="text-xs text-[#6B6B6B]">Sem pessoas registadas.</p>}
            <ul className="divide-y divide-[#EFEFEC]">
              {pessoas.map((p) => (
                <li key={p.id} className={`py-2 text-sm flex items-center gap-3 flex-wrap ${p.ativo ? "" : "opacity-50"}`}>
                  <div className="flex-1 min-w-[180px]">
                    <div className="font-medium">{p.nome} {p.decisor && <span className="ml-1 rounded-full bg-brand-50 text-brand-600 text-[10px] px-2 py-0.5">Decisor</span>}</div>
                    <div className="text-xs text-[#6B6B6B]">{[p.cargo, p.email, p.telefone].filter(Boolean).join(" · ") || "—"}</div>
                  </div>
                  <button type="button" onClick={() => atualizarPessoa(p, { decisor: !p.decisor })} className="text-xs text-[#6B6B6B] hover:underline">{p.decisor ? "Retirar decisor" : "Marcar decisor"}</button>
                  <button type="button" onClick={() => atualizarPessoa(p, { ativo: !p.ativo })} className="text-xs text-[#6B6B6B] hover:underline">{p.ativo ? "Desativar" : "Ativar"}</button>
                </li>
              ))}
            </ul>
          </section>

          <Interacoes clienteId={empresaId} contactos={contactosParaInteracoes} />
          <TarefasLigadas clienteId={empresaId} />

          <section className="rounded-xl border border-[#E4E4E0] bg-white p-5">
            <h2 className="text-sm font-medium mb-3">Leads</h2>
            {leads.length === 0 ? <p className="text-xs text-[#6B6B6B]">Sem leads.</p> : (
              <ul className="divide-y divide-[#EFEFEC] text-sm">
                {leads.map((l) => (
                  <li key={l.id} className="py-2 flex items-center gap-3">
                    <a className="text-brand-500 hover:underline" href={`/leads/${l.id}`}>Lead #{l.id}</a>
                    <span className={`rounded-full px-2 py-0.5 text-xs ${COR_ESTADO_LEAD[l.estado] ?? ""}`}>{l.estado}</span>
                    <span className="text-[#6B6B6B]">{[l.tipo_servico, dataPt(l.data_evento)].filter((x) => x && x !== "—").join(" · ")}</span>
                    <span className="ml-auto text-[#6B6B6B]">{eur(l.valor_estimado)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-[#E4E4E0] bg-white p-5">
            <h2 className="text-sm font-medium mb-3">Eventos no Pipeline</h2>
            {eventos.length === 0 ? <p className="text-xs text-[#6B6B6B]">Sem eventos.</p> : (
              <ul className="divide-y divide-[#EFEFEC] text-sm">
                {eventos.map((e) => (
                  <li key={e.id} className="py-2 flex items-center gap-3">
                    <a className="text-brand-500 hover:underline" href={`/pipeline/${e.id}/editar`}>{dataPt(e.data)}</a>
                    <span className="text-[#6B6B6B]">{e.status}</span>
                    <span className="text-[#6B6B6B]">{e.tipo_servico ?? ""}</span>
                    <span className="ml-auto text-[#6B6B6B]">{eur(e.proveito)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}
