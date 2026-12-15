"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Script from "next/script";
import { supabase } from "@/lib/supabaseClient";

// Painel do suplemento do Outlook: lê o email aberto e regista-o como lead.
const input = "w-full h-9 rounded-md border border-[#D8D8D2] px-2 text-[13px] bg-white";
const label = "block text-[11px] mb-0.5 text-[#6B6B6B]";

type Campos = { cliente_nome: string; contacto_nome: string; contacto_email: string; contacto_telefone: string; tipo_servico: string; n_pax: string; data_evento: string; local: string; descricao: string };
const VAZIO: Campos = { cliente_nome: "", contacto_nome: "", contacto_email: "", contacto_telefone: "", tipo_servico: "", n_pax: "", data_evento: "", local: "", descricao: "" };
const INTERNO = /@(food-story|foodstory|vandelli|regium)\./i;

const office = () => (window as any).Office;
function lerCorpo(item: any): Promise<string> {
  return new Promise((res) => {
    try { item.body.getAsync("text", (r: any) => res(r?.status === "succeeded" ? String(r.value ?? "") : "")); } catch { res(""); }
  });
}

export default function PainelOutlook() {
  const [officeOk, setOfficeOk] = useState(false);
  const [foraDoOutlook, setForaDoOutlook] = useState(false);
  const [sessao, setSessao] = useState<boolean | null>(null);
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [erroLogin, setErroLogin] = useState("");
  const [meuId, setMeuId] = useState<number | null>(null);
  const [utilizadores, setUtilizadores] = useState<{ id: number; nome: string }[]>([]);
  const [respId, setRespId] = useState<string>("");

  const [assunto, setAssunto] = useState("");
  const [remetente, setRemetente] = useState("");
  const [texto, setTexto] = useState("");
  const [emailId, setEmailId] = useState("");
  const [c, setC] = useState<Campos>(VAZIO);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [existente, setExistente] = useState<number | null>(null);
  const [criada, setCriada] = useState<number | null>(null);
  const [aLer, setALer] = useState(false);
  const [aGuardar, setAGuardar] = useState(false);
  const [erro, setErro] = useState("");
  const origem = typeof window !== "undefined" ? window.location.origin : "";
  const emailIdRef = useRef("");

  // Sessão do portal (guardada neste painel).
  useEffect(() => {
    if (!supabase) { setSessao(false); return; }
    const sb = supabase;
    sb.auth.getSession().then(async ({ data }) => {
      setSessao(!!data.session);
      if (data.session) {
        const { data: eu } = await sb.from("utilizadores").select("id").eq("auth_user_id", data.session.user.id).maybeSingle();
        setMeuId((eu as any)?.id ?? null);
      }
    }).catch(() => setSessao(false));
  }, []);

  useEffect(() => {
    if (!supabase || !sessao) return;
    supabase.from("utilizadores").select("id, nome").order("nome").then(({ data }) => setUtilizadores((data as any[]) ?? []));
  }, [sessao]);
  useEffect(() => { if (meuId && !respId) setRespId(String(meuId)); }, [meuId, respId]);

  async function entrar(ev: React.FormEvent) {
    ev.preventDefault();
    if (!supabase) return;
    setErroLogin("");
    const { data, error } = await supabase.auth.signInWithPassword({ email, password: pass });
    if (error) { setErroLogin(error.message === "Invalid login credentials" ? "Email ou password incorretos." : error.message); return; }
    setPass("");
    setSessao(true);
    const { data: eu } = await supabase.from("utilizadores").select("id").eq("auth_user_id", data.user.id).maybeSingle();
    setMeuId((eu as any)?.id ?? null);
  }

  // Lê o email aberto no Outlook.
  const carregarEmail = useCallback(async () => {
    const item = office()?.context?.mailbox?.item;
    if (!item) return;
    setCriada(null); setExistente(null); setErro(""); setAvisos([]);
    const de = item.from;
    const deEmail = String(de?.emailAddress ?? "");
    const deNome = String(de?.displayName ?? "");
    const corpo = (await lerCorpo(item)).replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
    const id = String(item.internetMessageId ?? item.itemId ?? "");
    emailIdRef.current = id;
    setAssunto(String(item.subject ?? "")); setRemetente(deNome ? `${deNome} <${deEmail}>` : deEmail); setTexto(corpo); setEmailId(id);
    const externo = deEmail && !INTERNO.test(deEmail);
    // Só pré-preenche o nome se parecer um nome de pessoa; caixas gerais (geral, info…) ficam para a IA ler da assinatura.
    const pareceNome = /\s/.test(deNome.trim()) && !/@/.test(deNome) && !/^(geral|info|reservas|comercial|eventos|admin|suporte)\b/i.test(deNome.trim());
    const nomeNorm = deNome.includes(",") ? deNome.split(",").reverse().map((x) => x.trim()).join(" ") : deNome;
    setC({ ...VAZIO, contacto_nome: externo && pareceNome ? nomeNorm : "", contacto_email: externo ? deEmail : "" });
    if (supabase && id) {
      const { data } = await supabase.from("leads").select("id").eq("email_id", id).maybeSingle();
      if (data && emailIdRef.current === id) setExistente((data as any).id);
    }
  }, []);

  useEffect(() => {
    if (!officeOk || !sessao) return;
    carregarEmail();
    try { office().context.mailbox.addHandlerAsync(office().EventType.ItemChanged, () => carregarEmail()); } catch { /* sem fixar painel */ }
  }, [officeOk, sessao, carregarEmail]);

  async function lerComIA() {
    if (!supabase) return;
    setALer(true); setErro(""); setAvisos([]);
    try {
      const { data: s } = await supabase.auth.getSession();
      const resp = await fetch("/api/leads/ler", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.session?.access_token ?? ""}` },
        body: JSON.stringify({ texto, assunto, remetente }),
      });
      const corpo = await resp.json().catch(() => ({}));
      if (!resp.ok || !corpo.lead) throw new Error(corpo.erro ?? `Falha na leitura (${resp.status})`);
      const d = corpo.lead;
      setC((f) => ({
        cliente_nome: f.cliente_nome || d.cliente_nome || "", contacto_nome: f.contacto_nome || d.contacto_nome || "",
        contacto_email: f.contacto_email || d.contacto_email || "", contacto_telefone: f.contacto_telefone || d.contacto_telefone || "",
        tipo_servico: f.tipo_servico || d.tipo_servico || "", n_pax: f.n_pax || (d.n_pax != null ? String(d.n_pax) : ""),
        data_evento: f.data_evento || d.data_evento || "", local: f.local || d.local || "", descricao: f.descricao || d.descricao || "",
      }));
      setAvisos(Array.isArray(d.avisos) ? d.avisos : []);
    } catch (e: any) { setErro(e.message ?? "Erro a ler o email."); }
    setALer(false);
  }

  async function registar() {
    if (!supabase) return;
    setAGuardar(true); setErro("");
    const n = (v: string) => (v.trim() === "" ? null : v.trim());
    const pax = c.n_pax.trim() === "" ? null : Number(c.n_pax.replace(",", "."));
    if (pax !== null && isNaN(pax)) { setErro("N Pax tem de ser um número."); setAGuardar(false); return; }
    let clienteId: number | null = null;
    if (c.cliente_nome.trim()) {
      const { data } = await supabase.from("clientes").select("id").ilike("nome", c.cliente_nome.trim().replace(/[%_]/g, "")).limit(1);
      clienteId = (data as any[])?.[0]?.id ?? null;
    }
    const { data, error } = await supabase.from("leads").insert({
      estado: "Nova", origem: "Email", cliente_nome: n(c.cliente_nome), contacto_nome: n(c.contacto_nome), contacto_email: n(c.contacto_email),
      contacto_telefone: n(c.contacto_telefone), tipo_servico: n(c.tipo_servico), n_pax: pax, data_evento: n(c.data_evento), local: n(c.local),
      descricao: n(c.descricao), texto_original: `Assunto: ${assunto}\nDe: ${remetente}\n\n${texto}`.slice(0, 20000),
      email_id: emailId || null, cliente_id: clienteId, responsavel_id: respId ? Number(respId) : meuId, criado_por: meuId,
    }).select("id").single();
    setAGuardar(false);
    if (error) {
      setErro(error.code === "23505" ? "Este email já foi registado como lead." : error.message);
      return;
    }
    setCriada((data as any).id);
  }

  const set = (k: keyof Campos, v: string) => setC((f) => ({ ...f, [k]: v }));
  const abrir = (id: number) => `${origem}/leads/${id}`;

  return (
    <main className="min-h-screen bg-[#FAFAF8] p-3 text-[#1A1A1A]">
      <Script src="https://appsforoffice.microsoft.com/lib/1/hosted/office.js" strategy="afterInteractive"
        onLoad={() => office().onReady((info: any) => { if (info?.host) setOfficeOk(true); else setForaDoOutlook(true); })} />
      <h1 className="text-sm font-semibold mb-2">FoodStory · Registar lead</h1>

      {foraDoOutlook && <p className="text-xs text-orange-700">Esta página só funciona dentro do Outlook, como suplemento.</p>}
      {!foraDoOutlook && sessao === null && <p className="text-xs text-[#6B6B6B]">A carregar…</p>}

      {sessao === false && (
        <form onSubmit={entrar} className="space-y-2">
          <p className="text-xs text-[#6B6B6B]">Inicia sessão com a tua conta do FoodStory Portal.</p>
          <div><label className={label}>Email</label><input type="email" className={input} value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div><label className={label}>Password</label><input type="password" className={input} value={pass} onChange={(e) => setPass(e.target.value)} /></div>
          {erroLogin && <p className="text-xs text-red-600">{erroLogin}</p>}
          <button type="submit" className="h-9 w-full rounded-md bg-[#1F5A3A] text-white text-sm font-medium">Entrar</button>
        </form>
      )}

      {sessao && officeOk && (
        <div className="space-y-3">
          <div className="rounded-md bg-white border border-[#E4E4E0] p-2 text-[11px]">
            <div className="font-medium truncate">{assunto || "(sem assunto)"}</div>
            <div className="text-[#6B6B6B] truncate">{remetente}</div>
          </div>

          {existente && (
            <p className="rounded-md bg-orange-50 border border-orange-200 text-orange-800 text-xs p-2">
              Este email já foi registado: <a className="underline" href={abrir(existente)} target="_blank" rel="noreferrer">abrir lead #{existente}</a>.
            </p>
          )}

          {criada ? (
            <div className="rounded-md bg-green-50 border border-green-200 text-green-800 text-xs p-3 space-y-2">
              <p>Lead #{criada} registada.</p>
              <a className="underline" href={abrir(criada)} target="_blank" rel="noreferrer">Abrir no portal</a>
            </div>
          ) : (
            <>
              <button type="button" onClick={lerComIA} disabled={aLer || texto.length < 5} className="h-9 w-full rounded-md border border-[#1F5A3A] text-[#1F5A3A] text-sm disabled:opacity-50">
                {aLer ? "A ler o email…" : "Preencher com IA"}
              </button>
              {avisos.length > 0 && <ul className="text-[11px] text-orange-700 list-disc pl-4">{avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>}
              <div className="grid grid-cols-2 gap-2">
                <div className="col-span-2"><label className={label}>Cliente (empresa)</label><input className={input} value={c.cliente_nome} onChange={(e) => set("cliente_nome", e.target.value)} /></div>
                <div><label className={label}>Contacto</label><input className={input} value={c.contacto_nome} onChange={(e) => set("contacto_nome", e.target.value)} /></div>
                <div><label className={label}>Telemóvel</label><input className={input} value={c.contacto_telefone} onChange={(e) => set("contacto_telefone", e.target.value)} /></div>
                <div className="col-span-2"><label className={label}>Email</label><input className={input} value={c.contacto_email} onChange={(e) => set("contacto_email", e.target.value)} /></div>
                <div><label className={label}>Serviço</label><input className={input} value={c.tipo_servico} onChange={(e) => set("tipo_servico", e.target.value)} /></div>
                <div><label className={label}>N Pax</label><input inputMode="decimal" className={input} value={c.n_pax} onChange={(e) => set("n_pax", e.target.value)} /></div>
                <div><label className={label}>Data do evento</label><input type="date" className={input} value={c.data_evento} onChange={(e) => set("data_evento", e.target.value)} /></div>
                <div><label className={label}>Local</label><input className={input} value={c.local} onChange={(e) => set("local", e.target.value)} /></div>
                <div className="col-span-2">
                  <label className={label}>Comercial responsável</label>
                  <select className={input} value={respId} onChange={(e) => setRespId(e.target.value)}>
                    <option value="">Sem responsável</option>
                    {utilizadores.map((u) => <option key={u.id} value={u.id}>{u.nome}{u.id === meuId ? " (eu)" : ""}</option>)}
                  </select>
                </div>
                <div className="col-span-2"><label className={label}>Descrição</label><textarea className="w-full min-h-[60px] rounded-md border border-[#D8D8D2] p-2 text-[13px]" value={c.descricao} onChange={(e) => set("descricao", e.target.value)} /></div>
              </div>
              {erro && <p className="text-xs text-red-600">{erro}</p>}
              <button type="button" onClick={registar} disabled={aGuardar || !!existente} className="h-10 w-full rounded-md bg-[#1F5A3A] text-white text-sm font-medium disabled:opacity-50">
                {aGuardar ? "A registar…" : "Registar lead"}
              </button>
              <p className="text-[10px] text-[#6B6B6B]">O email completo fica guardado na lead para consulta. Confirma os campos antes de registar.</p>
            </>
          )}
        </div>
      )}
    </main>
  );
}
