"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import CsDocumento from "@/components/CsDocumento";
import CsPdfPreview from "@/components/CsPdfPreview";
import { ehTelemovel } from "@/lib/csPdf";
import { supabase } from "@/lib/supabaseClient";
import { abrirEmNovoSeparador } from "@/lib/tabs";
import { listarAnexos, type Anexo } from "@/lib/csAnexos";
import { ESTADOS_CS, normalizarConteudo, type CsCabecalho, type CsConteudo } from "@/lib/cs";

type Linha = {
  chave: string;
  pipelineId: number;
  csId: number | null;
  numero: string;
  versao: number | null;
  estado: string; // estado da CS ou "Sem CS"
  atualizadoEm: string | null;
  atualizadoPor: string;
  data: string;
  cliente_direto: string;
  cliente_final: string;
  segmento: string;
  cat_espaco: string;
  espaco: string;
  tipo_servico: string;
  n_pax: number;
  empresa: string;
  comerciais: string;
};

const SEM_CS = "Sem CS";
const COR_ESTADO: Record<string, string> = {
  "Em preparação": "bg-blue-100 text-blue-800",
  "Aguarda confirmação": "bg-orange-100 text-orange-800",
  "Concluída": "bg-green-100 text-green-800",
  [SEM_CS]: "bg-[#EFEFEC] text-[#6B6B6B]",
};
const COR_EMPRESA: Record<string, string> = { Vandelli: "#E2EFDA", Regium: "#FFE699" };
const COR_CCB = "#DDEBF7";
const ehCcb = (c: string) => c.trim().toUpperCase() === "CCB";
const sel = "h-9 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm";

function norm(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}
function quando(v: string) {
  const d = new Date(v);
  return `${d.toLocaleDateString("pt-PT")} ${d.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" })}`;
}

const PIPE = `id, data, n_pax, espaco, tipo_servico, empresa,
  cliente_direto:clientes!pipeline_cliente_direto_id_fkey(nome),
  cliente_final:clientes!pipeline_cliente_final_id_fkey(nome),
  segmentos(nome), categorias_espaco(nome),
  pipeline_comerciais(utilizadores(nome))`;

function dadosPipeline(p: any) {
  return {
    pipelineId: p.id,
    data: String(p.data).slice(0, 10),
    cliente_direto: p.cliente_direto?.nome ?? "—",
    cliente_final: p.cliente_final?.nome ?? "—",
    segmento: p.segmentos?.nome ?? "—",
    cat_espaco: p.categorias_espaco?.nome ?? "—",
    espaco: p.espaco ?? "—",
    tipo_servico: p.tipo_servico ?? "—",
    n_pax: Number(p.n_pax ?? 0),
    empresa: p.empresa ?? "—",
    comerciais: (p.pipeline_comerciais ?? []).map((x: any) => x.utilizadores?.nome).filter(Boolean).join(" / ") || "—",
  };
}

export default function CsListaPage() {
  const router = useRouter();
  const anoAtual = new Date().getFullYear();
  const meses = useMemo(
    () => Array.from({ length: 12 }, (_, i) => `${anoAtual}-${String(i + 1).padStart(2, "0")}`).reverse(),
    [anoAtual]
  );
  const [mes, setMes] = useState(meses.includes(new Date().toISOString().slice(0, 7)) ? new Date().toISOString().slice(0, 7) : meses[0]);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState("");

  const [fEstado, setFEstado] = useState("Todos");
  const [fEmpresa, setFEmpresa] = useState("Todas");
  const [fComercial, setFComercial] = useState("Todos");
  const [fCliente, setFCliente] = useState("");

  const [doc, setDoc] = useState<{ numero: string; versao: number; estado: string; cabecalho: CsCabecalho; conteudo: CsConteudo } | null>(null);
  const [anexosDoc, setAnexosDoc] = useState<Anexo[]>([]);
  const [movel, setMovel] = useState(false);

  useEffect(() => {
    async function carregar() {
      setCarregado(false);
      setErro("");
      if (!supabase) {
        setErro("Supabase não está configurado.");
        setCarregado(true);
        return;
      }
      const { data: sessao } = await supabase.auth.getSession();
      if (!sessao.session) {
        router.push("/login");
        return;
      }
      let inicio: string, fim: string;
      if (mes === "ano") {
        inicio = `${anoAtual}-01-01`;
        fim = `${anoAtual + 1}-01-01`;
      } else {
        inicio = `${mes}-01`;
        const [a, m] = mes.split("-").map(Number);
        fim = m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`;
      }

      const { data: css, error: e1 } = await supabase
        .from("cs")
        .select(`id, numero, versao, estado, atualizado_em, pipeline_id, atualizado:utilizadores!cs_atualizado_por_fkey(nome), pipeline!inner(${PIPE})`)
        .gte("pipeline.data", inicio)
        .lt("pipeline.data", fim)
        .range(0, 999);
      if (e1) {
        setErro(e1.message);
        setCarregado(true);
        return;
      }
      const comCs: Linha[] = (css ?? []).map((r: any) => ({
        chave: `cs${r.id}`,
        csId: r.id,
        numero: r.numero,
        versao: r.versao,
        estado: r.estado,
        atualizadoEm: r.atualizado_em,
        atualizadoPor: r.atualizado?.nome ?? "—",
        ...dadosPipeline(r.pipeline),
      }));
      const comCsIds = new Set(comCs.map((l) => l.pipelineId));

      // Eventos Ganho que ainda não têm CS.
      const semCs: Linha[] = [];
      for (let pagina = 0; ; pagina++) {
        const { data: lote, error: e2 } = await supabase
          .from("pipeline")
          .select(PIPE)
          .eq("status", "Ganho")
          .gte("data", inicio)
          .lt("data", fim)
          .order("data", { ascending: true })
          .range(pagina * 1000, pagina * 1000 + 999);
        if (e2) {
          setErro(e2.message);
          break;
        }
        for (const p of lote ?? []) {
          if (!comCsIds.has((p as any).id)) {
            semCs.push({
              chave: `p${(p as any).id}`, csId: null, numero: "", versao: null, estado: SEM_CS,
              atualizadoEm: null, atualizadoPor: "", ...dadosPipeline(p),
            });
          }
        }
        if (!lote || lote.length < 1000) break;
      }

      setLinhas([...comCs, ...semCs].sort((a, b) => a.data.localeCompare(b.data) || a.pipelineId - b.pipelineId));
      setCarregado(true);
    }
    carregar();
    setFComercial("Todos");
  }, [router, mes, anoAtual]);

  const comerciais = useMemo(
    () => ["Todos", ...Array.from(new Set(linhas.flatMap((l) => l.comerciais.split(" / ")))).filter((c) => c && c !== "—").sort()],
    [linhas]
  );
  const empresas = useMemo(
    () => ["Todas", ...Array.from(new Set(linhas.map((l) => l.empresa))).filter((c) => c !== "—").sort()],
    [linhas]
  );

  const visiveis = useMemo(
    () =>
      linhas.filter((l) => {
        if (fEstado !== "Todos" && l.estado !== fEstado) return false;
        if (fEmpresa !== "Todas" && l.empresa !== fEmpresa) return false;
        if (fComercial !== "Todos" && !l.comerciais.split(" / ").includes(fComercial)) return false;
        if (fCliente.trim()) {
          const q = norm(fCliente);
          if (!norm(l.cliente_direto).includes(q) && !norm(l.cliente_final).includes(q)) return false;
        }
        return true;
      }),
    [linhas, fEstado, fEmpresa, fComercial, fCliente]
  );

  function abrir(l: Linha, ev: React.MouseEvent) {
    const caminho = `/pipeline/${l.pipelineId}/cs`;
    if ((ev.ctrlKey || ev.metaKey || ev.shiftKey) && abrirEmNovoSeparador(caminho)) return;
    router.push(caminho);
  }

  // Imprime a última versão guardada da CS.
  async function imprimir(l: Linha) {
    if (!supabase || !l.csId) return;
    const { data, error } = await supabase
      .from("cs_versoes")
      .select("versao, estado, cabecalho, conteudo")
      .eq("cs_id", l.csId)
      .order("versao", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) {
      setErro(error?.message ?? "Não encontrei versões desta CS.");
      return;
    }
    const v: any = data;
    setAnexosDoc(await listarAnexos(l.pipelineId));
    setMovel(ehTelemovel());
    setDoc({
      numero: l.numero,
      versao: v.versao,
      estado: v.estado,
      cabecalho: v.cabecalho,
      conteudo: normalizarConteudo(v.conteudo, l.cliente_final, l.data),
    });
  }

  useEffect(() => {
    if (!doc || movel) return;
    let cancelado = false;
    async function imprimir() {
      const imgs = Array.from(document.querySelectorAll<HTMLImageElement>(".cs-print img"));
      await Promise.race([
        Promise.all(imgs.map((i) => (i.complete ? Promise.resolve() : new Promise((r) => { i.onload = r; i.onerror = r; })))),
        new Promise((r) => setTimeout(r, 8000)),
      ]);
      if (cancelado) return;
      window.print();
      setDoc(null);
    }
    const t = setTimeout(imprimir, 150);
    return () => {
      cancelado = true;
      clearTimeout(t);
    };
  }, [doc, movel]);

  const nSem = linhas.filter((l) => l.estado === SEM_CS).length;

  return (
    <>
      <main className="max-w-[1600px] mx-auto px-4 py-8 print:hidden">
        <div className="mb-6">
          <Link href="/" className="text-xs text-[#6B6B6B] hover:underline">← Início</Link>
          <h1 className="text-xl font-medium mt-1">Comunicações de Serviço</h1>
          <p className="text-sm text-[#6B6B6B]">
            Por data do evento. {nSem > 0 && `${nSem} evento(s) Ganho ainda sem CS neste período.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 mb-4">
          <select className={sel} value={mes} onChange={(e) => setMes(e.target.value)}>
            <option value="ano">Ano {anoAtual} (todos os meses)</option>
            {meses.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <input className={`${sel} w-56`} value={fCliente} onChange={(e) => setFCliente(e.target.value)} placeholder="Cliente (direto ou final)" />
          <select className={sel} value={fEstado} onChange={(e) => setFEstado(e.target.value)}>
            <option value="Todos">Estado CS: todos</option>
            {ESTADOS_CS.map((s) => <option key={s} value={s}>{s}</option>)}
            <option value={SEM_CS}>{SEM_CS}</option>
          </select>
          <select className={sel} value={fEmpresa} onChange={(e) => setFEmpresa(e.target.value)}>
            {empresas.map((c) => <option key={c} value={c}>{c === "Todas" ? "Empresa: Todas" : c}</option>)}
          </select>
          <select className={sel} value={fComercial} onChange={(e) => setFComercial(e.target.value)}>
            {comerciais.map((c) => <option key={c} value={c}>{c === "Todos" ? "Comercial: Todos" : c}</option>)}
          </select>
        </div>

        {erro && <p className="text-sm text-red-600 mb-3">{erro}</p>}

        <div className="rounded-xl border border-[#E4E4E0] bg-white overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-[#6B6B6B] border-b border-[#E4E4E0]">
                <th className="px-4 py-3 font-medium">Data</th>
                <th className="px-4 py-3 font-medium">CS</th>
                <th className="px-4 py-3 font-medium">Estado CS</th>
                <th className="px-4 py-3 font-medium">Última versão</th>
                <th className="px-4 py-3 font-medium">Cliente direto</th>
                <th className="px-4 py-3 font-medium">Cliente final</th>
                <th className="px-4 py-3 font-medium">Empresa</th>
                <th className="px-4 py-3 font-medium">Segmento</th>
                <th className="px-4 py-3 font-medium">Cat Espaço</th>
                <th className="px-4 py-3 font-medium">Espaço</th>
                <th className="px-4 py-3 font-medium">Tipo serviço</th>
                <th className="px-4 py-3 font-medium">N Pax</th>
                <th className="px-4 py-3 font-medium">Comercial</th>
                <th className="px-4 py-3 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {!carregado && (
                <tr><td colSpan={14} className="px-4 py-8 text-center text-[#6B6B6B]">A carregar…</td></tr>
              )}
              {carregado && visiveis.map((l) => (
                <tr
                  key={l.chave}
                  title="Ctrl+clique abre num novo separador"
                  onClick={(ev) => abrir(l, ev)}
                  style={ehCcb(l.cat_espaco) ? { backgroundColor: COR_CCB } : COR_EMPRESA[l.empresa] ? { backgroundColor: COR_EMPRESA[l.empresa] } : undefined}
                  className="border-b border-[#EFEFEC] last:border-0 cursor-pointer hover:brightness-95 transition"
                >
                  <td className="px-4 py-3 whitespace-nowrap">{l.data.split("-").reverse().join("/")}</td>
                  <td className="px-4 py-3 text-[#6B6B6B] whitespace-nowrap">{l.numero || "—"}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-1 text-xs font-medium whitespace-nowrap ${COR_ESTADO[l.estado] ?? ""}`}>{l.estado}</span>
                  </td>
                  <td className="px-4 py-3 text-[#6B6B6B] whitespace-nowrap">
                    {l.versao ? (
                      <>
                        <span className="font-medium text-[#1A1A1A]">V{l.versao}</span>
                        <span className="block text-xs">{l.atualizadoEm ? quando(l.atualizadoEm) : ""} · {l.atualizadoPor}</span>
                      </>
                    ) : "—"}
                  </td>
                  <td className="px-4 py-3">{l.cliente_direto}</td>
                  <td className="px-4 py-3 text-[#6B6B6B]">{l.cliente_final}</td>
                  <td className="px-4 py-3 text-[#6B6B6B]">{l.empresa}</td>
                  <td className="px-4 py-3 text-[#6B6B6B]">{l.segmento}</td>
                  <td className="px-4 py-3 text-[#6B6B6B]">{l.cat_espaco}</td>
                  <td className="px-4 py-3 text-[#6B6B6B]">{l.espaco}</td>
                  <td className="px-4 py-3 text-[#6B6B6B]">{l.tipo_servico}</td>
                  <td className="px-4 py-3 text-[#6B6B6B]">{l.n_pax}</td>
                  <td className="px-4 py-3 text-[#6B6B6B]">{l.comerciais}</td>
                  <td className="px-4 py-3 whitespace-nowrap" onClick={(ev) => ev.stopPropagation()}>
                    {l.csId ? (
                      <button onClick={() => imprimir(l)} className="text-xs text-brand-500 hover:underline">Imprimir / PDF</button>
                    ) : (
                      <button onClick={(ev) => abrir(l, ev)} className="text-xs text-brand-500 hover:underline">Criar CS</button>
                    )}
                  </td>
                </tr>
              ))}
              {carregado && visiveis.length === 0 && (
                <tr><td colSpan={14} className="px-4 py-8 text-center text-[#6B6B6B]">Sem CS para os filtros escolhidos.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </main>

      {doc && !movel && (
        <div className="hidden print:block cs-print">
          <CsDocumento {...doc} anexos={anexosDoc} />
        </div>
      )}
      {doc && movel && <CsPdfPreview doc={doc} anexos={anexosDoc} onFechar={() => setDoc(null)} />}
    </>
  );
}
