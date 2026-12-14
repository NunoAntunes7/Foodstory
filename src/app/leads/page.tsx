"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { abrirEmNovoSeparador } from "@/lib/tabs";
import { COR_ESTADO_LEAD, ESTADOS_LEAD, ORIGENS_LEAD } from "@/lib/leads";
import { eur, lerFunil, FUNIL_POR_OMISSAO } from "@/lib/funil";

type Linha = {
  id: number; estado: string; origem: string; cliente_nome: string | null; contacto_nome: string | null; tipo_servico: string | null;
  n_pax: number | null; valor_estimado: number | null; data_evento: string | null; criado_em: string; pipeline_id: number | null; responsavel: string;
};
const sel = "h-9 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm";
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export default function LeadsPage() {
  const router = useRouter();
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState("");
  const [fEstado, setFEstado] = useState("Abertas");
  const [fOrigem, setFOrigem] = useState("Todas");
  const [fResp, setFResp] = useState("Todos");
  const [q, setQ] = useState("");
  const [probs, setProbs] = useState<Record<string, number>>(FUNIL_POR_OMISSAO.lead);
  useEffect(() => { lerFunil().then((f) => setProbs(f.lead)); }, []);

  async function carregar() {
    if (!supabase) { setErro("Supabase não está configurado."); setCarregado(true); return; }
    const { data: s } = await supabase.auth.getSession();
    if (!s.session) { router.push("/login"); return; }
    const todas: any[] = [];
    for (let p = 0; ; p++) {
      const { data, error } = await supabase.from("leads")
        .select("id, estado, origem, cliente_nome, contacto_nome, tipo_servico, n_pax, valor_estimado, data_evento, criado_em, pipeline_id, utilizadores!leads_responsavel_id_fkey(nome)")
        .order("criado_em", { ascending: false }).range(p * 1000, p * 1000 + 999);
      if (error) { setErro(error.message + " (o ficheiro leads.sql já foi corrido?)"); setCarregado(true); return; }
      todas.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    setLinhas(todas.map((l) => ({ ...l, responsavel: l.utilizadores?.nome ?? "—" })));
    setCarregado(true);
  }
  useEffect(() => { carregar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const responsaveis = useMemo(() => ["Todos", ...Array.from(new Set(linhas.map((l) => l.responsavel))).filter((x) => x !== "—").sort()], [linhas]);
  const visiveis = useMemo(() => linhas.filter((l) => {
    if (fEstado === "Abertas" ? !["Nova", "Em contacto"].includes(l.estado) : fEstado !== "Todas" && l.estado !== fEstado) return false;
    if (fOrigem !== "Todas" && l.origem !== fOrigem) return false;
    if (fResp !== "Todos" && l.responsavel !== fResp) return false;
    if (q.trim() && !norm(`${l.cliente_nome ?? ""} ${l.contacto_nome ?? ""} ${l.tipo_servico ?? ""}`).includes(norm(q))) return false;
    return true;
  }), [linhas, fEstado, fOrigem, fResp, q]);
  const totalValor = visiveis.reduce((a, l) => a + (l.valor_estimado ?? 0), 0);
  const totalPonderado = visiveis.reduce((a, l) => a + (l.valor_estimado ?? 0) * (probs[l.estado] ?? 0), 0);
  const contar = (e: string) => linhas.filter((l) => l.estado === e).length;

  async function mudarEstado(l: Linha, estado: string) {
    if (!supabase) return;
    if (estado === "Perdida" || estado === "Convertida") { abrir(l); return; }
    const { error } = await supabase.from("leads").update({ estado, atualizado_em: new Date().toISOString() }).eq("id", l.id);
    if (error) { setErro(error.message); return; }
    setLinhas((ls) => ls.map((x) => (x.id === l.id ? { ...x, estado } : x)));
  }
  function abrir(l: Linha, ev?: React.MouseEvent) {
    const caminho = `/leads/${l.id}`;
    if (ev && (ev.ctrlKey || ev.metaKey || ev.shiftKey) && abrirEmNovoSeparador(caminho)) return;
    router.push(caminho);
  }
  const data = (d: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");

  return (
    <main className="max-w-[1400px] mx-auto px-4 py-8">
      <div className="mb-6 flex items-start justify-between flex-wrap gap-3">
        <div>
          <Link href="/" className="text-xs text-[#6B6B6B] hover:underline">← Início</Link>
          <h1 className="text-xl font-medium mt-1">Leads</h1>
          <p className="text-sm text-[#6B6B6B]">Pedidos por tratar, de qualquer canal: email, telefone, conversa ou WhatsApp.</p>
        </div>
        <Link href="/leads/nova" className="h-9 rounded-lg bg-brand-500 text-white text-sm font-medium px-4 flex items-center hover:bg-brand-600">+ Nova lead</Link>
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <input className={`${sel} w-56`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cliente, contacto ou serviço" />
        <select className={sel} value={fEstado} onChange={(e) => setFEstado(e.target.value)}>
          <option value="Abertas">Estado: abertas ({contar("Nova") + contar("Em contacto")})</option>
          <option value="Todas">Estado: todas ({linhas.length})</option>
          {ESTADOS_LEAD.map((s) => <option key={s} value={s}>{s} ({contar(s)})</option>)}
        </select>
        <select className={sel} value={fOrigem} onChange={(e) => setFOrigem(e.target.value)}>
          <option value="Todas">Origem: todas</option>
          {ORIGENS_LEAD.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className={sel} value={fResp} onChange={(e) => setFResp(e.target.value)}>
          {responsaveis.map((c) => <option key={c} value={c}>{c === "Todos" ? "Responsável: todos" : c}</option>)}
        </select>
      </div>

      {totalValor > 0 && <p className="text-sm text-[#6B6B6B] mb-3">Valor estimado: <strong>{eur(totalValor)}</strong> · ponderado pela fase: <strong>{eur(totalPonderado)}</strong></p>}
      {erro && <p className="text-sm text-red-600 mb-3">{erro}</p>}

      <div className="rounded-xl border border-[#E4E4E0] bg-white overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-[#6B6B6B] border-b border-[#E4E4E0]">
              {["Recebida", "Estado", "Origem", "Cliente", "Contacto", "Serviço", "N Pax", "Valor est.", "Data evento", "Responsável", ""].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {!carregado && <tr><td colSpan={11} className="px-4 py-8 text-center text-[#6B6B6B]">A carregar…</td></tr>}
            {carregado && visiveis.map((l) => (
              <tr key={l.id} title="Ctrl+clique abre num novo separador" onClick={(ev) => abrir(l, ev)} className="border-b border-[#EFEFEC] last:border-0 cursor-pointer hover:bg-[#FAFAF8]">
                <td className="px-4 py-3 whitespace-nowrap">{data(l.criado_em)}</td>
                <td className="px-4 py-3" onClick={(ev) => ev.stopPropagation()}>
                  {l.estado === "Convertida" || l.estado === "Perdida" ? (
                    <span className={`rounded-full px-2 py-1 text-xs font-medium whitespace-nowrap ${COR_ESTADO_LEAD[l.estado]}`}>{l.estado}</span>
                  ) : (
                    <select value={l.estado} onChange={(e) => mudarEstado(l, e.target.value)} className={`rounded-full px-2 py-1 text-xs font-medium border-0 ${COR_ESTADO_LEAD[l.estado]}`}>
                      {ESTADOS_LEAD.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  )}
                </td>
                <td className="px-4 py-3 text-[#6B6B6B]">{l.origem}</td>
                <td className="px-4 py-3">{l.cliente_nome ?? "—"}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{l.contacto_nome ?? "—"}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{l.tipo_servico ?? "—"}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{l.n_pax ?? "—"}</td>
                <td className="px-4 py-3 text-[#6B6B6B] whitespace-nowrap">{l.valor_estimado != null ? eur(l.valor_estimado) : "—"}</td>
                <td className="px-4 py-3 text-[#6B6B6B] whitespace-nowrap">{data(l.data_evento)}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{l.responsavel}</td>
                <td className="px-4 py-3 whitespace-nowrap" onClick={(ev) => ev.stopPropagation()}>
                  {l.estado === "Convertida" && l.pipeline_id ? (
                    <a href={`/pipeline/${l.pipeline_id}/editar`} className="text-xs text-brand-500 hover:underline">Ver evento</a>
                  ) : l.estado !== "Perdida" ? (
                    <a href={`/pipeline/novo?lead=${l.id}`} className="text-xs text-brand-500 hover:underline">Converter em evento</a>
                  ) : null}
                </td>
              </tr>
            ))}
            {carregado && visiveis.length === 0 && <tr><td colSpan={11} className="px-4 py-8 text-center text-[#6B6B6B]">Sem leads para os filtros escolhidos.</td></tr>}
          </tbody>
        </table>
      </div>
    </main>
  );
}
