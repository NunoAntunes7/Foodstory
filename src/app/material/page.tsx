"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { abrirEmNovoSeparador } from "@/lib/tabs";
import { ehTelemovel } from "@/lib/csPdf";
import { lerTudo, urlsAssinadas } from "@/lib/inventario";
import { COR_ESTADO_LISTA, ESTADOS_LISTA, fonteDoEvento } from "@/lib/material";
import MaterialDocumento, { type GrupoMaterial } from "@/components/MaterialDocumento";
import CsPdfPreview from "@/components/CsPdfPreview";

type Linha = {
  pipelineId: number;
  data: string;
  estado: string; // "Sem CS", "Sem Lista" ou o estado da lista
  listaId: number | null;
  nArtigos: number;
  cliente_direto: string;
  cliente_final: string;
  empresa: string;
  fonte: string;
  cat_espaco: string;
  espaco: string;
  tipo_servico: string;
  n_pax: number;
  comerciais: string;
};
type ParaImprimir = { cliente: string; pax: number | null; local: string; data: string; tipologia: string; fonte: string; grupos: GrupoMaterial[] };

const SEM_CS = "Sem CS";
const SEM_LISTA = "Sem Lista";
const COR_ESTADO: Record<string, string> = {
  ...COR_ESTADO_LISTA,
  [SEM_CS]: "bg-[#EFEFEC] text-[#6B6B6B]",
  [SEM_LISTA]: "bg-orange-100 text-orange-800",
};
const COR_EMPRESA: Record<string, string> = { Vandelli: "#E2EFDA", Regium: "#FFE699", CCB: "#DDEBF7" };
const sel = "h-9 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

const PIPE = `id, data, n_pax, espaco, tipo_servico, empresa,
  cliente_direto:clientes!pipeline_cliente_direto_id_fkey(nome),
  cliente_final:clientes!pipeline_cliente_final_id_fkey(nome),
  categorias_espaco(nome),
  pipeline_comerciais(utilizadores(nome))`;

export default function ListaMaterialEventosPage() {
  const router = useRouter();
  const anoAtual = new Date().getFullYear();
  const meses = useMemo(() => Array.from({ length: 12 }, (_, i) => `${anoAtual}-${String(i + 1).padStart(2, "0")}`).reverse(), [anoAtual]);
  const [mes, setMes] = useState(meses.includes(new Date().toISOString().slice(0, 7)) ? new Date().toISOString().slice(0, 7) : meses[0]);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState("");
  const [fEstado, setFEstado] = useState("Todos");
  const [fEmpresa, setFEmpresa] = useState("Todas");
  const [fComercial, setFComercial] = useState("Todos");
  const [fCliente, setFCliente] = useState("");
  const [doc, setDoc] = useState<ParaImprimir | null>(null);
  const [movel, setMovel] = useState(false);
  const [aPreparar, setAPreparar] = useState<number | null>(null);

  useEffect(() => {
    async function carregar() {
      setCarregado(false);
      setErro("");
      if (!supabase) { setErro("Supabase não está configurado."); setCarregado(true); return; }
      const { data: sessao } = await supabase.auth.getSession();
      if (!sessao.session) { router.push("/login"); return; }
      let inicio: string, fim: string;
      if (mes === "ano") { inicio = `${anoAtual}-01-01`; fim = `${anoAtual + 1}-01-01`; }
      else {
        inicio = `${mes}-01`;
        const [a, m] = mes.split("-").map(Number);
        fim = m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`;
      }
      try {
        const eventos: any[] = [];
        for (let p = 0; ; p++) {
          const { data, error } = await supabase.from("pipeline").select(PIPE).eq("status", "Ganho").gte("data", inicio).lt("data", fim)
            .order("data", { ascending: true }).range(p * 1000, p * 1000 + 999);
          if (error) throw new Error(error.message);
          eventos.push(...(data ?? []));
          if (!data || data.length < 1000) break;
        }
        const ids = eventos.map((e) => e.id as number);
        const listas = new Map<number, { id: number; estado: string; n: number }>();
        const comCs = new Set<number>();
        // em blocos, para não estourar o tamanho do pedido
        for (let i = 0; i < ids.length; i += 150) {
          const bloco = ids.slice(i, i + 150);
          const [{ data: l, error: el }, { data: c, error: ec }] = await Promise.all([
            supabase.from("lista_material").select("id, pipeline_id, estado, lista_material_itens(count)").in("pipeline_id", bloco),
            supabase.from("cs").select("pipeline_id").in("pipeline_id", bloco),
          ]);
          if (el) throw new Error(el.message + " (os ficheiros lista_material.sql e lista_material_estado.sql já foram corridos?)");
          if (ec) throw new Error(ec.message);
          (l ?? []).forEach((x: any) => listas.set(x.pipeline_id, { id: x.id, estado: x.estado ?? "Inicial", n: x.lista_material_itens?.[0]?.count ?? 0 }));
          (c ?? []).forEach((x: any) => comCs.add(x.pipeline_id));
        }
        setLinhas(
          eventos.map((p): Linha => {
            const lista = listas.get(p.id);
            return {
              pipelineId: p.id,
              data: String(p.data).slice(0, 10),
              estado: lista ? lista.estado : comCs.has(p.id) ? SEM_LISTA : SEM_CS,
              listaId: lista?.id ?? null,
              nArtigos: lista?.n ?? 0,
              cliente_direto: p.cliente_direto?.nome ?? "—",
              cliente_final: p.cliente_final?.nome ?? "—",
              empresa: p.empresa ?? "—",
              fonte: fonteDoEvento(p.empresa, p.categorias_espaco?.nome),
              cat_espaco: p.categorias_espaco?.nome ?? "—",
              espaco: p.espaco ?? "—",
              tipo_servico: p.tipo_servico ?? "—",
              n_pax: Number(p.n_pax ?? 0),
              comerciais: (p.pipeline_comerciais ?? []).map((x: any) => x.utilizadores?.nome).filter(Boolean).join(" / ") || "—",
            };
          })
        );
      } catch (e: any) {
        setErro(e.message);
      }
      setCarregado(true);
    }
    carregar();
    setFComercial("Todos");
  }, [router, mes, anoAtual]);

  const comerciais = useMemo(() => ["Todos", ...Array.from(new Set(linhas.flatMap((l) => l.comerciais.split(" / ")))).filter((c) => c && c !== "—").sort()], [linhas]);
  const empresas = useMemo(() => ["Todas", ...Array.from(new Set(linhas.map((l) => l.empresa))).filter((c) => c !== "—").sort()], [linhas]);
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
  const contar = (e: string) => linhas.filter((l) => l.estado === e).length;

  function abrir(l: Linha, ev: React.MouseEvent) {
    const caminho = `/pipeline/${l.pipelineId}/material`;
    if ((ev.ctrlKey || ev.metaKey || ev.shiftKey) && abrirEmNovoSeparador(caminho)) return;
    router.push(caminho);
  }

  // Prepara a lista de material do evento (só artigos com quantidade) e imprime.
  async function imprimir(l: Linha) {
    if (!supabase || !l.listaId) return;
    setAPreparar(l.pipelineId);
    setErro("");
    try {
      const { data: its, error } = await supabase.from("lista_material_itens").select("artigo_id, quantidade").eq("lista_id", l.listaId).gt("quantidade", 0);
      if (error) throw new Error(error.message);
      if (!its || its.length === 0) throw new Error("Esta lista ainda não tem material com quantidade.");
      const [arts, cats] = await Promise.all([
        lerTudo<any>("inv_artigos", "id, nome, codigo, categoria_id, thumb_path, unidade_alt, qtd_por_alt", "id"),
        lerTudo<any>("inv_categorias", "id, nome, ordem", "ordem"),
      ]);
      const art = new Map(arts.map((a) => [a.id, a]));
      const caminhos = its.map((i: any) => art.get(i.artigo_id)?.thumb_path).filter(Boolean) as string[];
      const urls = await urlsAssinadas(Array.from(new Set(caminhos)));
      const porCat = new Map<string, GrupoMaterial>();
      its.forEach((i: any) => {
        const a = art.get(i.artigo_id);
        if (!a) return;
        const cat = cats.find((c: any) => c.id === a.categoria_id)?.nome ?? "—";
        const g: GrupoMaterial = porCat.get(cat) ?? { categoria: cat, linhas: [] as GrupoMaterial["linhas"] };
        g.linhas.push({
          nome: a.nome, codigo: a.codigo, qtd: Number(i.quantidade), foto: a.thumb_path ? urls[a.thumb_path] ?? null : null,
          unidade_alt: a.unidade_alt ?? null, qtd_por_alt: a.qtd_por_alt ?? null,
        });
        porCat.set(cat, g);
      });
      const ordemCats = cats.map((c: any) => c.nome);
      const grupos = Array.from(porCat.values())
        .map((g) => ({ ...g, linhas: g.linhas.sort((x, y) => x.nome.localeCompare(y.nome)) }))
        .sort((a, b) => ordemCats.indexOf(a.categoria) - ordemCats.indexOf(b.categoria));
      setMovel(ehTelemovel());
      setDoc({ cliente: l.cliente_final, pax: l.n_pax, local: l.espaco === "—" ? "" : l.espaco, data: l.data, tipologia: l.tipo_servico === "—" ? "" : l.tipo_servico, fonte: l.fonte, grupos });
    } catch (e: any) {
      setErro(e.message);
    }
    setAPreparar(null);
  }

  useEffect(() => {
    if (!doc || movel) return;
    let cancelado = false;
    (async () => {
      const imgs = Array.from(document.querySelectorAll<HTMLImageElement>(".cs-print img"));
      await Promise.race([
        Promise.all(imgs.map((i) => (i.complete ? Promise.resolve() : new Promise((r) => { i.onload = r; i.onerror = r; })))),
        new Promise((r) => setTimeout(r, 8000)),
      ]);
      if (cancelado) return;
      window.print();
      setDoc(null);
    })();
    return () => { cancelado = true; };
  }, [doc, movel]);

  const nSem = linhas.filter((l) => l.estado === SEM_LISTA || l.estado === SEM_CS).length;

  return (
    <>
      <main className="max-w-[1600px] mx-auto px-4 py-8 print:hidden">
        <div className="mb-6 flex items-start justify-between flex-wrap gap-3">
          <div>
            <Link href="/" className="text-xs text-[#6B6B6B] hover:underline">← Início</Link>
            <h1 className="text-xl font-medium mt-1">Listas de Material</h1>
            <p className="text-sm text-[#6B6B6B]">
              Eventos ganhos, por data do evento. {nSem > 0 && `${nSem} evento(s) ainda sem lista de material neste período.`}
            </p>
          </div>
          <Link href="/material/semana" className="h-9 rounded-lg border border-[#E4E4E0] bg-white text-sm px-4 flex items-center hover:border-brand-400">Mapa semanal</Link>
        </div>

        <div className="flex flex-wrap items-center gap-2 mb-4">
          <select className={sel} value={mes} onChange={(e) => setMes(e.target.value)}>
            <option value="ano">Ano {anoAtual} (todos os meses)</option>
            {meses.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <input className={`${sel} w-56`} value={fCliente} onChange={(e) => setFCliente(e.target.value)} placeholder="Cliente (direto ou final)" />
          <select className={sel} value={fEstado} onChange={(e) => setFEstado(e.target.value)}>
            <option value="Todos">Estado: todos ({linhas.length})</option>
            <option value={SEM_CS}>{SEM_CS} ({contar(SEM_CS)})</option>
            <option value={SEM_LISTA}>{SEM_LISTA} ({contar(SEM_LISTA)})</option>
            {ESTADOS_LISTA.map((s) => <option key={s} value={s}>{s} ({contar(s)})</option>)}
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
                <th className="px-4 py-3 font-medium">Estado da lista</th>
                <th className="px-4 py-3 font-medium">Artigos</th>
                <th className="px-4 py-3 font-medium">Cliente direto</th>
                <th className="px-4 py-3 font-medium">Cliente final</th>
                <th className="px-4 py-3 font-medium">Empresa</th>
                <th className="px-4 py-3 font-medium">Cat Espaço</th>
                <th className="px-4 py-3 font-medium">Espaço</th>
                <th className="px-4 py-3 font-medium">Tipo serviço</th>
                <th className="px-4 py-3 font-medium">N Pax</th>
                <th className="px-4 py-3 font-medium">Comercial</th>
                <th className="px-4 py-3 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {!carregado && <tr><td colSpan={12} className="px-4 py-8 text-center text-[#6B6B6B]">A carregar…</td></tr>}
              {carregado && visiveis.map((l) => (
                <tr
                  key={l.pipelineId}
                  title="Ctrl+clique abre num novo separador"
                  onClick={(ev) => abrir(l, ev)}
                  style={COR_EMPRESA[l.fonte] ? { backgroundColor: COR_EMPRESA[l.fonte] } : undefined}
                  className="border-b border-[#EFEFEC] last:border-0 cursor-pointer hover:brightness-95 transition"
                >
                  <td className="px-4 py-3 whitespace-nowrap">{l.data.split("-").reverse().join("/")}</td>
                  <td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs font-medium whitespace-nowrap ${COR_ESTADO[l.estado] ?? ""}`}>{l.estado}</span></td>
                  <td className="px-4 py-3 text-[#6B6B6B]">{l.listaId ? l.nArtigos : "—"}</td>
                  <td className="px-4 py-3">{l.cliente_direto}</td>
                  <td className="px-4 py-3 text-[#6B6B6B]">{l.cliente_final}</td>
                  <td className="px-4 py-3 text-[#6B6B6B]">{l.empresa}{l.fonte === "CCB" ? " · CCB" : ""}</td>
                  <td className="px-4 py-3 text-[#6B6B6B]">{l.cat_espaco}</td>
                  <td className="px-4 py-3 text-[#6B6B6B]">{l.espaco}</td>
                  <td className="px-4 py-3 text-[#6B6B6B]">{l.tipo_servico}</td>
                  <td className="px-4 py-3 text-[#6B6B6B]">{l.n_pax}</td>
                  <td className="px-4 py-3 text-[#6B6B6B]">{l.comerciais}</td>
                  <td className="px-4 py-3 whitespace-nowrap" onClick={(ev) => ev.stopPropagation()}>
                    {l.listaId && l.nArtigos > 0 ? (
                      <button onClick={() => imprimir(l)} disabled={aPreparar === l.pipelineId} className="text-xs text-brand-500 hover:underline disabled:opacity-50">
                        {aPreparar === l.pipelineId ? "A preparar…" : "Imprimir / PDF"}
                      </button>
                    ) : (
                      <button onClick={(ev) => abrir(l, ev)} className="text-xs text-brand-500 hover:underline">{l.listaId ? "Abrir lista" : "Criar lista"}</button>
                    )}
                  </td>
                </tr>
              ))}
              {carregado && visiveis.length === 0 && <tr><td colSpan={12} className="px-4 py-8 text-center text-[#6B6B6B]">Sem eventos para os filtros escolhidos.</td></tr>}
            </tbody>
          </table>
        </div>
      </main>

      {doc && !movel && (
        <div className="hidden print:block cs-print">
          <MaterialDocumento cliente={doc.cliente} pax={doc.pax} local={doc.local} data={doc.data} tipologia={doc.tipologia} empresa={doc.fonte} grupos={doc.grupos} />
        </div>
      )}
      {doc && movel && (
        <CsPdfPreview
          doc={{ numero: "", versao: 0, estado: "", cabecalho: null as any, conteudo: null as any }}
          anexos={[]}
          titulo={`Lista de Material · ${doc.cliente}`}
          nomeFicheiro={`Lista_Material_${doc.cliente.replace(/[^\w-]+/g, "-")}_${doc.data}.pdf`}
          documento={<MaterialDocumento cliente={doc.cliente} pax={doc.pax} local={doc.local} data={doc.data} tipologia={doc.tipologia} empresa={doc.fonte} grupos={doc.grupos} />}
          onFechar={() => setDoc(null)}
        />
      )}
    </>
  );
}
