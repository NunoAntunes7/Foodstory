"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import StatusBadge from "@/components/StatusBadge";
import KpiCard from "@/components/KpiCard";
import { supabase } from "@/lib/supabaseClient";
import { abrirEmNovoSeparador } from "@/lib/tabs";
import { statusProbabilidade, type Status } from "@/lib/mockData";
import { lerFunil } from "@/lib/funil";

const TODOS_STATUS: Status[] = ["Ganho", "Boa possibilidade", "Em análise", "Perdido"];
const COR_EMPRESA: Record<string, string> = { Vandelli: "#E2EFDA", Regium: "#FFE699" };
const COR_CCB = "#DDEBF7";
const ehCcb = (c: string) => c.trim().toUpperCase() === "CCB";

type PipelineEvento = {
  id: number;
  n_evento: number | null;
  status: Status;
  data: string;
  cliente_direto: string;
  cliente_final: string;
  segmento: string;
  empresa: string;
  cat_espaco: string;
  fb: number;
  espaco: string;
  tipo_servico: string;
  comercial: string;
  operacao: string;
  n_pax: number;
  proveito: number;
  fatura: number;
};

function norm(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function formatEUR(v: number) {
  return v.toLocaleString("pt-PT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
}

export default function PipelinePage() {
  const router = useRouter();
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState("");
  const [eventos, setEventos] = useState<PipelineEvento[]>([]);
  const [prob, setProb] = useState<Record<string, number>>(statusProbabilidade);
  useEffect(() => { lerFunil().then((f) => setProb({ ...statusProbabilidade, ...f.pipeline })); }, []);

  const anoAtual = new Date().getFullYear();
  const mesesDisponiveis = useMemo(
    () => Array.from({ length: 12 }, (_, i) => `${anoAtual}-${String(i + 1).padStart(2, "0")}`).reverse(),
    [anoAtual]
  );

  const mesAtualStr = new Date().toISOString().slice(0, 7);
  const [mes, setMes] = useState(mesesDisponiveis.includes(mesAtualStr) ? mesAtualStr : mesesDisponiveis[0]);
  const [statusAtivos, setStatusAtivos] = useState<Status[]>(["Ganho", "Boa possibilidade", "Em análise"]);
  const [comercial, setComercial] = useState("Todos");
  const [cliente, setCliente] = useState("");
  const [empresa, setEmpresa] = useState("Todas");
  const [catEspaco, setCatEspaco] = useState("Todas");

  useEffect(() => {
    async function load() {
      if (!supabase) {
        setErro("Supabase não está configurado (falta NEXT_PUBLIC_SUPABASE_URL / ANON_KEY).");
        setCarregado(true);
        return;
      }

      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        router.push("/login");
        return;
      }

      if (!mes) {
        setCarregado(true);
        return;
      }

      // Filtro por mês feito no servidor (não trazemos o ano todo de cada vez —
      // evita o limite por defeito de linhas por pedido da API do Supabase).
      // "ano" = o ano inteiro (útil para pesquisar um cliente em todos os meses).
      let inicio: string;
      let proximoMes: string;
      if (mes === "ano") {
        inicio = `${anoAtual}-01-01`;
        proximoMes = `${anoAtual + 1}-01-01`;
      } else {
        inicio = `${mes}-01`;
        const [anoStr, mesStr] = mes.split("-");
        const anoNum = Number(anoStr);
        const mesNum = Number(mesStr);
        proximoMes = mesNum === 12 ? `${anoNum + 1}-01-01` : `${anoNum}-${String(mesNum + 1).padStart(2, "0")}-01`;
      }

      // O Supabase limita cada pedido a um máximo de linhas (normalmente 1000),
      // independentemente do .limit() pedido — paginamos com .range() para nunca
      // perder eventos em silêncio, mesmo em meses muito cheios.
      const data: any[] = [];
      const TAMANHO_PAGINA = 1000;
      for (let pagina = 0; ; pagina++) {
        const desde = pagina * TAMANHO_PAGINA;
        const { data: lote, error } = await supabase
          .from("pipeline")
          .select(
            `id, n_evento, n_evento_legado, status, data, n_pax, proveito, fatura, fb, empresa, tipo_servico, espaco, operacao,
             categorias_espaco(nome),
             cliente_direto:clientes!pipeline_cliente_direto_id_fkey(nome),
             cliente_final:clientes!pipeline_cliente_final_id_fkey(nome),
             segmentos(nome),
             pipeline_comerciais(utilizadores(nome))`
          )
          .gte("data", inicio)
          .lt("data", proximoMes)
          .order("data", { ascending: true })
          .order("id", { ascending: true })
          .range(desde, desde + TAMANHO_PAGINA - 1);

        if (error) {
          setErro(error.message);
          setCarregado(true);
          return;
        }
        data.push(...(lote ?? []));
        if (!lote || lote.length < TAMANHO_PAGINA) break;
      }

      const mapeados: PipelineEvento[] = (data ?? []).map((r: any) => ({
        id: r.id,
        n_evento: r.n_evento_legado ?? r.n_evento,
        status: r.status,
        data: r.data,
        cliente_direto: r.cliente_direto?.nome ?? "—",
        cliente_final: r.cliente_final?.nome ?? "—",
        segmento: r.segmentos?.nome ?? "—",
        empresa: r.empresa ?? "—",
        cat_espaco: r.categorias_espaco?.nome ?? "—",
        fb: Number(r.fb ?? 0),
        espaco: r.espaco ?? "—",
        tipo_servico: r.tipo_servico ?? "—",
        comercial: (r.pipeline_comerciais ?? []).map((pc: any) => pc.utilizadores?.nome).filter(Boolean).join(" / ") || "—",
        operacao: r.operacao ?? "—",
        n_pax: r.n_pax ?? 0,
        proveito: Number(r.proveito ?? 0),
        fatura: Number(r.fatura ?? 0),
      }));

      setEventos(mapeados);
      setCarregado(true);
    }
    setCarregado(false);
    setEmpresa("Todas");
    setCatEspaco("Todas");
    setCliente("");
    setComercial("Todos"); // o filtro de comercial é por mês; ao mudar de mês, repõe para não esconder dados sem se perceber porquê
    load();
  }, [router, mes]);

  const comerciais = useMemo(
    () => ["Todos", ...Array.from(new Set(eventos.flatMap((e) => e.comercial.split(" / ")))).filter((c) => c && c !== "—")],
    [eventos]
  );

  const empresas = useMemo(
    () => ["Todas", ...Array.from(new Set(eventos.map((e) => e.empresa))).filter((c) => c !== "—").sort()],
    [eventos]
  );
  const catsEspaco = useMemo(
    () => ["Todas", ...Array.from(new Set(eventos.map((e) => e.cat_espaco))).filter((c) => c !== "—").sort()],
    [eventos]
  );

  const eventosFiltrados = useMemo(() => {
    // O mês já foi filtrado no servidor (ver query acima); aqui só falta status e comercial.
    return eventos.filter((e) => {
      if (!statusAtivos.includes(e.status)) return false;
      if (cliente.trim()) {
        const q = norm(cliente);
        if (!norm(e.cliente_direto).includes(q) && !norm(e.cliente_final).includes(q)) return false;
      }
      if (empresa !== "Todas" && e.empresa !== empresa) return false;
      if (catEspaco !== "Todas" && e.cat_espaco !== catEspaco) return false;
      if (comercial !== "Todos" && !e.comercial.split(" / ").includes(comercial)) return false;
      return true;
    });
  }, [eventos, statusAtivos, comercial, empresa, catEspaco, cliente]);

  const kpis = useMemo(() => {
    const totais = { total: 0, ponderado: 0, ganho: 0, boa: 0, analise: 0 };
    for (const e of eventosFiltrados) {
      totais.total += e.proveito;
      totais.ponderado += e.proveito * (prob[e.status] ?? 0);
      if (e.status === "Ganho") totais.ganho += e.proveito;
      if (e.status === "Boa possibilidade") totais.boa += e.proveito;
      if (e.status === "Em análise") totais.analise += e.proveito;
    }
    return totais;
  }, [eventosFiltrados, prob]);

  function toggleStatus(s: Status) {
    setStatusAtivos((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  }

  if (!carregado) {
    return (
      <main className="max-w-[1600px] mx-auto px-4 py-8">
        <p className="text-sm text-[#6B6B6B]">A carregar…</p>
      </main>
    );
  }

  if (erro) {
    return (
      <main className="max-w-[1600px] mx-auto px-4 py-8">
        <p className="text-sm text-status-perdido">Erro a carregar o Pipeline: {erro}</p>
      </main>
    );
  }

  return (
    <main className="max-w-[1600px] mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <Link href="/" className="text-xs text-[#6B6B6B] hover:underline">← Início</Link>
          <h1 className="text-xl font-medium mt-1">Pipeline</h1>
        </div>
        <Link href="/pipeline/novo" className="rounded-lg bg-brand-500 text-white text-sm font-medium px-4 h-9 flex items-center hover:bg-brand-600 transition-colors">
          + Novo evento
        </Link>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
        <KpiCard label="Pipeline total" value={formatEUR(kpis.total)} />
        <KpiCard label="Ponderado" value={formatEUR(kpis.ponderado)} />
        <KpiCard label="Ganho" value={formatEUR(kpis.ganho)} tone="ganho" />
        <KpiCard label="Boa possibilidade" value={formatEUR(kpis.boa)} tone="boa" />
        <KpiCard label="Em análise" value={formatEUR(kpis.analise)} tone="analise" />
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <select value={mes} onChange={(e) => setMes(e.target.value)} className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm">
          {mesesDisponiveis.length === 0 && <option value="">Sem eventos</option>}
          <option value="ano">Ano {anoAtual} (todos os meses)</option>
          {mesesDisponiveis.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>

        <select value={comercial} onChange={(e) => setComercial(e.target.value)} className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm">
          {comerciais.map((c) => (
            <option key={c} value={c}>{c === "Todos" ? "Comercial: Todos" : c}</option>
          ))}
        </select>

        <input
          value={cliente}
          onChange={(e) => setCliente(e.target.value)}
          placeholder="Cliente (direto ou final)"
          className="h-9 w-56 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm"
          aria-label="Filtrar por cliente"
        />

        <select value={empresa} onChange={(e) => setEmpresa(e.target.value)} className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm">
          {empresas.map((c) => (
            <option key={c} value={c}>{c === "Todas" ? "Empresa: Todas" : c}</option>
          ))}
        </select>

        <select value={catEspaco} onChange={(e) => setCatEspaco(e.target.value)} className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm">
          {catsEspaco.map((c) => (
            <option key={c} value={c}>{c === "Todas" ? "Cat Espaço: Todas" : c}</option>
          ))}
        </select>

        <div className="flex items-center gap-1 ml-1">
          {TODOS_STATUS.map((s) => (
            <button
              key={s}
              onClick={() => toggleStatus(s)}
              className={`h-9 rounded-lg border px-3 text-xs font-medium transition-colors ${
                statusAtivos.includes(s) ? "border-brand-400 bg-brand-50 text-brand-600" : "border-[#E4E4E0] bg-white text-[#6B6B6B]"
              }`}
            >
              {s}
            </button>
          ))}
        </div>

      </div>

      <div className="rounded-xl border border-[#E4E4E0] bg-white overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-[#6B6B6B] border-b border-[#E4E4E0]">
              <th className="px-4 py-3 font-medium">N Evento</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Data</th>
              <th className="px-4 py-3 font-medium">Cliente direto</th>
              <th className="px-4 py-3 font-medium">Cliente final</th>
              <th className="px-4 py-3 font-medium">Empresa</th>
              <th className="px-4 py-3 font-medium">Segmento</th>
              <th className="px-4 py-3 font-medium">Cat Espaço</th>
              <th className="px-4 py-3 font-medium">Espaço</th>
              <th className="px-4 py-3 font-medium">Tipo serviço</th>
              <th className="px-4 py-3 font-medium">Comercial</th>
              <th className="px-4 py-3 font-medium">Operação</th>
              <th className="px-4 py-3 font-medium">N Pax</th>
              <th className="px-4 py-3 font-medium">Proveito</th>
              <th className="px-4 py-3 font-medium">F&amp;B</th>
            </tr>
          </thead>
          <tbody>
            {eventosFiltrados.map((e) => (
              <tr
                key={e.id}
                title="Ctrl+clique abre num novo separador"
                onClick={(ev) => {
                  const caminho = `/pipeline/${e.id}/editar`;
                  if ((ev.ctrlKey || ev.metaKey || ev.shiftKey) && abrirEmNovoSeparador(caminho)) return;
                  router.push(caminho);
                }}
                style={ehCcb(e.cat_espaco) ? { backgroundColor: COR_CCB } : COR_EMPRESA[e.empresa] ? { backgroundColor: COR_EMPRESA[e.empresa] } : undefined}
                className="border-b border-[#EFEFEC] last:border-0 cursor-pointer hover:brightness-95 transition"
              >
                <td className="px-4 py-3 text-[#6B6B6B]">{e.n_evento ?? "—"}</td>
                <td className="px-4 py-3"><StatusBadge status={e.status} /></td>
                <td className="px-4 py-3 text-[#6B6B6B]">{new Date(e.data).toLocaleDateString("pt-PT")}</td>
                <td className="px-4 py-3">{e.cliente_direto}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{e.cliente_final}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{e.empresa}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{e.segmento}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{e.cat_espaco}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{e.espaco}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{e.tipo_servico}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{e.comercial}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{e.operacao}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{e.n_pax}</td>
                <td className="px-4 py-3 font-medium">{formatEUR(e.proveito)}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{formatEUR(e.fb)}</td>
              </tr>
            ))}
            {eventosFiltrados.length === 0 && (
              <tr>
                <td colSpan={14} className="px-4 py-8 text-center text-[#6B6B6B]">
                  Sem eventos para os filtros escolhidos.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
