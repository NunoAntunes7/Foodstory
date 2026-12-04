"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { lerQtd, lerTudo, norm, urlsAssinadas } from "@/lib/inventario";
import { CATEGORIAS_MATERIAL, COR_ESTADO_LISTA, FONTES, armazemNaFonte, diaPt, empresaDaFonte, fmtQ, fonteDoEvento, inicioSemana } from "@/lib/material";
import { gruposDe } from "@/lib/grupos";

type Art = { id: number; codigo: string; nome: string; categoria_id: number; subgrupo_id: number | null; thumb_path: string | null; unidade: string | null; unidade_alt: string | null; qtd_por_alt: number | null; ativo: boolean };
type Ev = { id: number; data: string; fonte: string; status: string; cliente: string; pax: number | null; tipo: string | null; local: string | null; listaId: number | null; estadoLista: string };
type Emprestimo = { quantidade: number; estado: string; empresa_origem_id: number };
type Cel = { itemId: number; qtd: number; recebido: number }; // recebido = aprovado de outras empresas

const inp = "h-8 rounded border border-[#E4E4E0] bg-white px-1 text-sm text-right";

function somarDias(dia: string, n: number) {
  const d = new Date(`${dia}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const hojeISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const DIAS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

export default function MaterialSemanaPage() {
  const router = useRouter();
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState("");
  const [meuId, setMeuId] = useState<number | null>(null);
  const [grupos, setGrupos] = useState<string[]>([]);
  const [fontes, setFontes] = useState<string[]>(["Foodstory"]);
  const [dia, setDia] = useState<string>(hojeISO());
  const [incluirNaoGanhos, setIncluirNaoGanhos] = useState(false);
  const [empresas, setEmpresas] = useState<{ id: number; nome: string }[]>([]);
  const [categorias, setCategorias] = useState<{ id: number; nome: string }[]>([]);
  const [artigos, setArtigos] = useState<Art[]>([]);
  const [stockEmp, setStockEmp] = useState<Record<number, Record<string, number>>>({}); // artigo -> fonte -> qtd
  const [eventos, setEventos] = useState<Ev[]>([]);
  const [celulas, setCelulas] = useState<Record<string, Cel>>({}); // `${pipelineId}:${artigoId}`
  const [saidas, setSaidas] = useState<{ dia: string; artigo_id: number; qtd: number }[]>([]); // empréstimos desta empresa a outras
  const [rascunho, setRascunho] = useState<Record<string, string>>({});
  const [catSel, setCatSel] = useState<string>(CATEGORIAS_MATERIAL[0]);
  const [pesquisa, setPesquisa] = useState("");
  const [soComQtd, setSoComQtd] = useState(false);
  const [soEmFalta, setSoEmFalta] = useState(false);
  const [urls, setUrls] = useState<Record<string, string>>({});

  const podeEditar = grupos.includes("Operações") || grupos.includes("Direção");
  const rotulo = fontes.join(" + ");
  const fontesKey = fontes.join("|");
  const { ini, fim } = useMemo(() => inicioSemana(dia), [dia]);

  // Parâmetros ?dia=&empresa= (vindos da lista de um evento) e empresa habitual do utilizador.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("dia")) setDia(p.get("dia")!);
    if (p.get("fonte") || p.get("empresa")) setFontes((p.get("fonte") ?? p.get("empresa"))!.split(",").filter((f) => FONTES.includes(f)));
    else
      (async () => {
        if (!supabase) return;
        const { data: s } = await supabase.auth.getSession();
        if (!s.session) return;
        const { data } = await supabase.from("utilizadores").select("empresa").eq("auth_user_id", s.session.user.id).maybeSingle();
        if ((data as any)?.empresa && FONTES.includes((data as any).empresa)) setFontes([(data as any).empresa]);
      })();
  }, []);

  const carregar = useCallback(async () => {
    if (!supabase) return;
    const { data: sessao } = await supabase.auth.getSession();
    if (!sessao.session) return router.push("/login");
    try {
      const { data: eu } = await supabase.from("utilizadores").select("id, grupos, grupo").eq("auth_user_id", sessao.session.user.id).maybeSingle();
      setMeuId((eu as any)?.id ?? null);
      setGrupos(gruposDe(eu as any));

      const [emps, cats, arts, armazens, st] = await Promise.all([
        lerTudo<{ id: number; nome: string }>("inv_empresas", "id, nome", "id"),
        lerTudo<{ id: number; nome: string }>("inv_categorias", "id, nome", "id"),
        lerTudo<Art>("inv_artigos", "id, codigo, nome, categoria_id, subgrupo_id, thumb_path, unidade, unidade_alt, qtd_por_alt, ativo", "id"),
        lerTudo<{ id: number; empresa_id: number; nome: string; ativo: boolean }>("inv_armazens", "id, empresa_id, nome, ativo", "id"),
        lerTudo<{ artigo_id: number; armazem_id: number; quantidade: number }>("inv_stock", "artigo_id, armazem_id, quantidade", "artigo_id"),
      ]);
      setEmpresas(emps);
      setCategorias(cats);
      setArtigos(arts);
      const arm = new Map(armazens.filter((x) => x.ativo).map((x) => [x.id, x]));
      const m: Record<number, Record<string, number>> = {};
      st.forEach((r) => {
        const x = arm.get(r.armazem_id);
        const en = emps.find((y) => y.id === x?.empresa_id)?.nome;
        if (!x || !en) return;
        fontes.forEach((f) => {
          if (armazemNaFonte(f, en, x.nome)) (m[r.artigo_id] ??= {})[f] = (m[r.artigo_id]?.[f] ?? 0) + Number(r.quantidade);
        });
      });
      setStockEmp(m);

      // Eventos da semana das fontes escolhidas (o CCB é um filtro à parte dentro da Foodstory).
      const empresasSel = Array.from(new Set(fontes.map(empresaDaFonte)));
      let q = supabase
        .from("pipeline")
        .select("id, data, empresa, status, n_pax, tipo_servico, espaco, cat_espaco:categorias_espaco(nome), cliente_final:clientes!pipeline_cliente_final_id_fkey(nome)")
        .in("empresa", empresasSel).gte("data", ini).lte("data", fim).order("data");
      if (!incluirNaoGanhos) q = q.eq("status", "Ganho");
      const { data: evsTodos, error: ee } = await q;
      if (ee) throw new Error(ee.message);
      const evs = (evsTodos ?? []).filter((x: any) => fontes.includes(fonteDoEvento(x.empresa, x.cat_espaco?.nome)));
      const ids = evs.map((x: any) => x.id as number);

      const cel: Record<string, Cel> = {};
      const listaPorEvento = new Map<number, number>();
      const estadoPorEvento = new Map<number, string>();
      if (ids.length) {
        const { data: listas, error: el } = await supabase
          .from("lista_material")
          .select("id, pipeline_id, estado, lista_material_itens(id, artigo_id, quantidade, lista_material_emprestimos(quantidade, estado, empresa_origem_id))")
          .in("pipeline_id", ids);
        if (el) throw new Error(el.message);
        const idsEmpSel = new Set(emps.filter((e) => empresasSel.includes(e.nome)).map((e) => e.id));
        (listas ?? []).forEach((l: any) => {
          listaPorEvento.set(l.pipeline_id, l.id);
          estadoPorEvento.set(l.pipeline_id, l.estado ?? "Inicial");
          (l.lista_material_itens ?? []).forEach((i: any) => {
            // só conta como "recebido de fora" o que vem de empresas que não estão na seleção
            const recebido = ((i.lista_material_emprestimos ?? []) as Emprestimo[])
              .filter((x) => x.estado === "Aprovado" && !idsEmpSel.has(x.empresa_origem_id))
              .reduce((t, x) => t + Number(x.quantidade), 0);
            cel[`${l.pipeline_id}:${i.artigo_id}`] = { itemId: i.id, qtd: Number(i.quantidade), recebido };
          });
        });
      }
      setCelulas(cel);
      setEventos(
        evs.map((x: any) => ({
          id: x.id, data: String(x.data).slice(0, 10), fonte: fonteDoEvento(x.empresa, x.cat_espaco?.nome), status: x.status, pax: x.n_pax,
          tipo: x.tipo_servico ?? null, local: x.espaco ?? null, cliente: x.cliente_final?.nome ?? "Evento",
          listaId: listaPorEvento.get(x.id) ?? null, estadoLista: estadoPorEvento.get(x.id) ?? "Inicial",
        }))
      );

      // Stock das fontes escolhidas emprestado (aprovado) a eventos que não estão na seleção, nesta semana.
      const origens = emps.filter((x) => fontes.includes(x.nome));
      const fora: { dia: string; artigo_id: number; qtd: number }[] = [];
      if (origens.length) {
        const { data: emp2 } = await supabase
          .from("lista_material_emprestimos")
          .select("quantidade, lista_material_itens(artigo_id, lista_material(pipeline:pipeline(data, empresa, cat_espaco:categorias_espaco(nome))))")
          .in("empresa_origem_id", origens.map((x) => x.id)).eq("estado", "Aprovado");
        (emp2 ?? []).forEach((x: any) => {
          const p = x.lista_material_itens?.lista_material?.pipeline;
          if (!p) return;
          const d = String(p.data).slice(0, 10);
          if (!fontes.includes(fonteDoEvento(p.empresa, p.cat_espaco?.nome)) && d >= ini && d <= fim)
            fora.push({ dia: d, artigo_id: x.lista_material_itens.artigo_id, qtd: Number(x.quantidade) });
        });
      }
      setSaidas(fora);
      setErro("");
    } catch (x: any) {
      setErro(x.message + " (os ficheiros lista_material.sql e utilizadores_grupos.sql já foram corridos?)");
    }
    setCarregado(true);
  }, [fontesKey, ini, fim, incluirNaoGanhos, router]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const qtdDe = (ev: Ev, a: Art): number => {
    const k = `${ev.id}:${a.id}`;
    if (k in rascunho) return lerQtd(String(rascunho[k]), a);
    return celulas[k]?.qtd ?? 0;
  };

  // Para cada artigo: total da semana, pior dia e stock livre (stock - pior dia).
  const calc = useCallback(
    (a: Art) => {
      const stock = fontes.reduce((t, f) => t + (stockEmp[a.id]?.[f] ?? 0), 0);
      const porDia = new Map<string, number>();
      let total = 0;
      eventos.forEach((ev) => {
        const q = qtdDe(ev, a);
        if (!q) return;
        const recebido = celulas[`${ev.id}:${a.id}`]?.recebido ?? 0;
        total += q;
        porDia.set(ev.data, (porDia.get(ev.data) ?? 0) + Math.max(0, q - recebido));
      });
      saidas.filter((s) => s.artigo_id === a.id).forEach((s) => porDia.set(s.dia, (porDia.get(s.dia) ?? 0) + s.qtd));
      let pior = 0;
      let diaPior = "";
      porDia.forEach((v, d) => {
        if (v > pior) {
          pior = v;
          diaPior = d;
        }
      });
      return { stock, total, pior, diaPior, livre: stock - pior };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [eventos, celulas, rascunho, saidas, stockEmp, fontesKey]
  );

  // Células com valor diferente do que está gravado.
  const alteradas = useMemo(() => {
    const out: { ev: Ev; artigoId: number; qtd: number }[] = [];
    Object.entries(rascunho).forEach(([k, txt]) => {
      const [eid, aid] = k.split(":").map(Number);
      const ev = eventos.find((x) => x.id === eid);
      const a = artigos.find((x) => x.id === aid);
      if (!ev || !a) return;
      const novo = lerQtd(String(txt), a);
      if (novo !== (celulas[k]?.qtd ?? 0)) out.push({ ev, artigoId: aid, qtd: novo });
    });
    return out;
  }, [rascunho, eventos, artigos, celulas]);

  const [aGravar, setAGravar] = useState(false);
  // Barra de deslocação horizontal também por cima da tabela, sincronizada com a de baixo.
  const topoRef = useRef<HTMLDivElement>(null);
  const corpoRef = useRef<HTMLDivElement>(null);
  const [larguraTabela, setLarguraTabela] = useState(0);
  const sincronizando = useRef(false);
  useEffect(() => {
    const el = corpoRef.current;
    if (!el) return;
    const medir = () => setLarguraTabela(el.scrollWidth);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  });
  function sincronizar(origem: "topo" | "corpo") {
    if (sincronizando.current) { sincronizando.current = false; return; }
    const de = origem === "topo" ? topoRef.current : corpoRef.current;
    const para = origem === "topo" ? corpoRef.current : topoRef.current;
    if (de && para && para.scrollLeft !== de.scrollLeft) { sincronizando.current = true; para.scrollLeft = de.scrollLeft; }
  }
  const [histAberto, setHistAberto] = useState(false);
  const [histLinhas, setHistLinhas] = useState<any[] | null>(null);
  const [histErro, setHistErro] = useState("");
  const ehDirecao = grupos.includes("Direção");

  // Histórico de alterações das listas dos eventos desta semana (só Direção).
  async function abrirHistorico() {
    if (!supabase) return;
    setHistAberto(true);
    setHistLinhas(null);
    setHistErro("");
    const listaIds = eventos.map((e) => e.listaId).filter((x): x is number => !!x);
    const itemIds = Object.values(celulas).map((c) => c.itemId).filter((x) => x > 0);
    if (listaIds.length === 0) return setHistLinhas([]);
    const filtros = [
      `and(tabela.eq.lista_material,registo_id.in.(${listaIds.join(",")}))`,
      `and(tabela.eq.lista_material_itens,alteracoes->>lista_id.in.(${listaIds.join(",")}))`,
    ];
    if (itemIds.length) filtros.push(`and(tabela.eq.lista_material_itens,registo_id.in.(${itemIds.join(",")}))`);
    const { data, error } = await supabase.from("audit_log").select("*").or(filtros.join(",")).order("criado_em", { ascending: false }).limit(300);
    if (error) setHistErro(error.message);
    else setHistLinhas(data ?? []);
  }

  // Traduz uma linha do registo para texto: evento, artigo e o que mudou.
  function descreverHist(l: any): { evento: string; texto: string } {
    const nomeArt = (id: number) => artigos.find((a) => a.id === id)?.nome ?? `artigo ${id}`;
    if (l.tabela === "lista_material") {
      const ev = eventos.find((e) => String(e.listaId) === l.registo_id);
      const est = l.alteracoes?.estado;
      return { evento: ev?.cliente ?? "Evento", texto: est ? `Estado da lista: ${est.de} → ${est.para}` : l.operacao === "INSERT" ? "Lista criada" : "Lista alterada" };
    }
    // item
    let evId: number | null = null;
    let artigoId: number | null = null;
    for (const [k, c] of Object.entries(celulas)) {
      if (String(c.itemId) === l.registo_id) { [evId, artigoId] = k.split(":").map(Number); }
    }
    const a = l.alteracoes ?? {};
    if (!artigoId && a.artigo_id) artigoId = Number(a.artigo_id);
    const listaId = a.lista_id ? Number(a.lista_id) : null;
    const ev = eventos.find((e) => e.id === evId) ?? eventos.find((e) => e.listaId === listaId);
    const nome = artigoId ? nomeArt(artigoId) : `item ${l.registo_id}`;
    const q = l.operacao === "UPDATE" ? a.quantidade : null;
    const texto =
      l.operacao === "INSERT" ? `${nome}: reservou ${a.quantidade}`
      : l.operacao === "DELETE" ? `${nome}: retirou (eram ${a.quantidade})`
      : q ? `${nome}: ${q.de} → ${q.para}` : `${nome}: alterado`;
    return { evento: ev?.cliente ?? "Evento", texto };
  }
  const [aviso, setAviso] = useState("");

  useEffect(() => {
    if (alteradas.length === 0) return;
    const av = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", av);
    return () => window.removeEventListener("beforeunload", av);
  }, [alteradas.length]);

  // Grava todas as alterações de uma vez (ficam no registo de alterações).
  async function gravarTudo() {
    if (!supabase || !podeEditar || alteradas.length === 0) return;
    setAGravar(true);
    try {
      const porEvento = new Map<number, { ev: Ev; itens: { artigoId: number; qtd: number }[] }>();
      alteradas.forEach((x) => {
        const g = porEvento.get(x.ev.id) ?? { ev: x.ev, itens: [] };
        g.itens.push({ artigoId: x.artigoId, qtd: x.qtd });
        porEvento.set(x.ev.id, g);
      });
      for (const { ev, itens } of porEvento.values()) {
        const retirar = itens.filter((i) => i.qtd <= 0).map((i) => celulas[`${ev.id}:${i.artigoId}`]?.itemId).filter((x): x is number => !!x);
        const guardar = itens.filter((i) => i.qtd > 0);
        if (retirar.length) {
          const { error } = await supabase.from("lista_material_itens").delete().in("id", retirar);
          if (error) throw new Error(error.code === "23503" ? `${ev.cliente}: há linhas com pedidos de stock a outra empresa; resolve-os na lista do evento.` : error.message);
        }
        if (guardar.length) {
          let lid = ev.listaId;
          if (!lid) {
            const { data, error } = await supabase.from("lista_material").insert({ pipeline_id: ev.id, criado_por: meuId }).select("id").single();
            if (error) throw new Error(error.message);
            lid = (data as any).id as number;
          }
          const { error } = await supabase.from("lista_material_itens").upsert(
            guardar.map((i) => ({ lista_id: lid, artigo_id: i.artigoId, quantidade: i.qtd })), { onConflict: "lista_id,artigo_id" }
          );
          if (error) throw new Error(error.message);
          if (ev.estadoLista === "Inicial") await supabase.from("lista_material").update({ estado: "Em planeamento" }).eq("id", lid);
        }
      }
      const n = alteradas.length;
      setRascunho({});
      setErro("");
      setAviso(`${n} ${n === 1 ? "alteração gravada" : "alterações gravadas"}.`);
      await carregar();
    } catch (e: any) {
      setErro(e.message ?? "Erro ao gravar.");
    }
    setAGravar(false);
  }

  function descartarTudo() {
    if (!window.confirm("Descartar as alterações por gravar?")) return;
    setRascunho({});
  }

  const linhas = useMemo(() => {
    const q = norm(pesquisa);
    const cat = categorias.find((c) => c.nome === catSel);
    const catsMaterial = new Set(categorias.filter((c) => CATEGORIAS_MATERIAL.includes(c.nome)).map((c) => c.id));
    return artigos
      // «Só em falta» mostra as linhas em falta de todas as categorias
      .filter((a) => a.ativo && ((soEmFalta || soComQtd) ? catsMaterial.has(a.categoria_id) : a.categoria_id === cat?.id) && (!q || norm(`${a.nome} ${a.codigo}`).includes(q)))
      .filter((a) => !soComQtd || soEmFalta || eventos.some((ev) => qtdDe(ev, a) > 0))
      .filter((a) => !soEmFalta || eventos.some((ev) => `${ev.id}:${a.id}` in rascunho) || (eventos.some((ev) => qtdDe(ev, a) > 0) && calc(a).livre < 0))
      .sort((x, y) => ((soEmFalta || soComQtd) ? x.categoria_id - y.categoria_id : 0) || x.nome.localeCompare(y.nome))
      .slice(0, 300);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artigos, categorias, catSel, pesquisa, soComQtd, soEmFalta, eventos, celulas, rascunho, saidas, stockEmp, fontesKey]);

  useEffect(() => {
    const caminhos = linhas.map((a) => a.thumb_path).filter((p): p is string => !!p && !urls[p]);
    if (caminhos.length) urlsAssinadas(caminhos).then((m) => setUrls((u) => ({ ...u, ...m })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linhas]);

  // Quantas linhas (de toda a semana) ficam em falta, para o aviso do topo.
  const emFalta = useMemo(
    () => artigos.filter((a) => a.ativo && eventos.some((ev) => qtdDe(ev, a) > 0) && calc(a).livre < 0).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [artigos, eventos, calc]
  );

  if (!carregado) return <main className="max-w-full mx-auto px-4 py-8"><p className="text-sm text-[#6B6B6B]">A carregar…</p></main>;

  return (
    <main className="px-4 py-6 max-w-[1600px] mx-auto">
      <a href="/material" className="text-xs text-[#6B6B6B] hover:underline">← Lista de Material</a>
      <h1 className="text-2xl font-medium">Mapa semanal de material</h1>
      <p className="text-sm text-[#6B6B6B] mb-3">
        Eventos da semana das fontes escolhidas (Foodstory, CCB, Vandelli, Regium; podes juntar várias), com o stock existente. Ao alocar quantidades a cada evento, o stock livre desce na hora.
      </p>

      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div className="flex gap-1" title="Escolhe uma ou mais: o stock somado é o das fontes escolhidas">
          {FONTES.map((f) => {
            const ativa = fontes.includes(f);
            return (
              <button
                key={f}
                onClick={() => setFontes((atuais) => (ativa ? (atuais.length > 1 ? atuais.filter((x) => x !== f) : atuais) : [...atuais, f]))}
                className={`h-9 rounded-lg border px-3 text-sm font-medium ${ativa ? "border-brand-500 bg-brand-500 text-white" : "border-[#E4E4E0] bg-white text-[#4A4A4A]"}`}
              >
                {f}
              </button>
            );
          })}
        </div>
        <button className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm" onClick={() => setDia(somarDias(ini, -7))}>←</button>
        <span className="text-sm font-medium">{diaPt(ini)} a {diaPt(fim)}</span>
        <button className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm" onClick={() => setDia(somarDias(ini, 7))}>→</button>
        <button className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm" onClick={() => setDia(hojeISO())}>Esta semana</button>
        {ehDirecao && (
          <button className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm hover:border-brand-400" onClick={abrirHistorico}>Histórico da semana</button>
        )}
        <label className="text-xs text-[#6B6B6B] flex items-center gap-1 ml-2">
          <input type="checkbox" checked={incluirNaoGanhos} onChange={(e) => setIncluirNaoGanhos(e.target.checked)} />
          Incluir eventos ainda não adjudicados
        </label>
      </div>

      {podeEditar && alteradas.length > 0 && (
        <div className="sticky top-0 z-50 flex items-center gap-3 flex-wrap rounded-xl border border-yellow-300 bg-yellow-50 px-4 py-2 mb-3">
          <span className="text-sm text-yellow-900 flex-1">{alteradas.length} {alteradas.length === 1 ? "alteração por gravar" : "alterações por gravar"}.</span>
          <button onClick={descartarTudo} className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm">Descartar</button>
          <button onClick={gravarTudo} disabled={aGravar} className="h-9 rounded-lg bg-brand-500 text-white text-sm font-medium px-4 hover:bg-brand-600 disabled:opacity-60">
            {aGravar ? "A gravar…" : "Gravar alterações"}
          </button>
        </div>
      )}
      {aviso && alteradas.length === 0 && !erro && <p className="text-sm text-green-700 mb-3">{aviso}</p>}
      {!podeEditar && <p className="text-xs rounded-lg bg-[#F6F6F4] px-3 py-2 mb-3">Só Operações e Direção podem alterar as quantidades.</p>}
      {erro && <p className="text-sm text-red-600 mb-3">{erro}</p>}
      {eventos.length === 0 && (
        <p className="text-sm text-[#6B6B6B] mb-3">Sem eventos {incluirNaoGanhos ? "" : "adjudicados "}de {rotulo} nesta semana.</p>
      )}
      {(emFalta > 0 || soEmFalta) && (
        <div className="rounded-xl border border-red-200 bg-red-50 text-red-800 text-sm px-4 py-3 mb-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <span>{emFalta} {emFalta === 1 ? "artigo ultrapassa" : "artigos ultrapassam"} o stock de {rotulo} em algum dia desta semana (em todas as categorias).</span>
            <button onClick={() => setSoEmFalta((v) => !v)} className="h-8 rounded-lg bg-red-600 text-white text-xs font-medium px-3 hover:bg-red-700">
              {soEmFalta ? "Voltar a ver todas as linhas" : "Ver só estas linhas"}
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 mb-3">
        {CATEGORIAS_MATERIAL.map((c) => (
          <button key={c} onClick={() => { setCatSel(c); setSoEmFalta(false); }} className={`h-8 rounded-lg border px-3 text-xs ${c === catSel ? "border-brand-400 bg-brand-50 text-brand-600" : "border-[#E4E4E0] bg-white text-[#6B6B6B]"}`}>
            {c}
          </button>
        ))}
        <input className="h-8 rounded-lg border border-[#E4E4E0] px-2 text-sm w-56 ml-2" placeholder="Pesquisar artigo" value={pesquisa} onChange={(e) => setPesquisa(e.target.value)} />
        <button
          onClick={() => setSoComQtd((v) => !v)}
          className={`h-8 rounded-lg border px-3 text-xs font-medium ${soComQtd ? "border-brand-500 bg-brand-500 text-white" : "border-[#E4E4E0] bg-white text-[#4A4A4A]"}`}
          title="Mostra, de todas as categorias, as linhas com quantidade em qualquer evento"
        >
          {soComQtd ? "A mostrar só linhas com quantidade (clica para ver tudo)" : "Mostrar só linhas com quantidade"}
        </button>
      </div>

      <div
        ref={topoRef}
        onScroll={() => sincronizar("topo")}
        className="overflow-x-auto overflow-y-hidden rounded-t-xl border border-b-0 border-[#E4E4E0] bg-white"
        style={{ height: 16 }}
        aria-hidden
      >
        <div style={{ width: larguraTabela, height: 1 }} />
      </div>
      <div ref={corpoRef} onScroll={() => sincronizar("corpo")} className="rounded-b-xl border border-[#E4E4E0] bg-white overflow-auto max-h-[70vh]">
        <table className="text-sm border-separate border-spacing-0">
          <thead>
            <tr>
              <th className="sticky top-0 left-0 z-40 bg-[#FAFAF8] text-left text-xs text-[#6B6B6B] p-2 w-[280px] min-w-[280px] max-w-[280px] border-b border-[#E4E4E0]">Descrição</th>
              <th className="sticky top-0 z-40 bg-[#FAFAF8] text-xs p-2 w-[45px] min-w-[45px] max-w-[45px] border-b border-l border-[#E4E4E0] text-center text-[10px] leading-tight font-medium" style={{ left: 280 }}>Total semana</th>
              <th className="sticky top-0 z-40 bg-[#FAFAF8] text-xs p-2 w-[45px] min-w-[45px] max-w-[45px] border-b border-[#E4E4E0] text-center text-[10px] leading-tight font-medium" style={{ left: 325 }}>Stock {rotulo}</th>
              <th className="sticky top-0 z-40 bg-[#FAFAF8] text-xs p-2 w-[45px] min-w-[45px] max-w-[45px] border-b border-r-2 border-[#C9C9C4] text-center text-[10px] leading-tight font-medium" style={{ left: 370 }} title="Stock menos o pior dia da semana">Livre</th>
              {eventos.map((ev) => (
                <th key={ev.id} className="sticky top-0 z-20 bg-[#FAFAF8] text-xs p-2 min-w-[130px] max-w-[160px] border-b border-l border-[#E4E4E0] align-top text-left">
                  <a href={`/pipeline/${ev.id}/material`} className="text-brand-500 hover:underline block truncate" title={`${ev.cliente} — abrir a lista do evento`}>{ev.cliente}</a>
                  <span className="block text-[#6B6B6B] font-normal">{DIAS[(new Date(`${ev.data}T12:00:00`).getDay() + 6) % 7]} {diaPt(ev.data).slice(0, 5)} · {ev.pax ?? "—"} pax</span>
                  <span className={`inline-block rounded px-1.5 py-[1px] text-[10px] font-medium mt-0.5 ${COR_ESTADO_LISTA[ev.estadoLista] ?? ""}`}>{ev.estadoLista}</span>
                  {fontes.length > 1 && <span className="block text-[10px] font-medium text-brand-500">{ev.fonte}</span>}
                  {ev.tipo && <span className="block font-medium truncate" title={ev.tipo}>{ev.tipo}</span>}
                  {ev.local && <span className="block text-[#6B6B6B] font-normal truncate" title={ev.local}>{ev.local}</span>}
                  {ev.status !== "Ganho" && <span className="block text-[10px] text-yellow-700">{ev.status}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map((a) => {
              const c = calc(a);
              return (
                <tr key={a.id}>
                  <td className="sticky left-0 z-10 bg-white p-1.5 w-[280px] min-w-[280px] max-w-[280px] border-b border-[#EFEFEC]">
                    <div className="flex items-center gap-2">
                      <div className="w-9 h-9 rounded bg-[#EFEFEC] overflow-hidden shrink-0 flex items-center justify-center">
                        {a.thumb_path && urls[a.thumb_path] ? <img src={urls[a.thumb_path]} alt="" className="w-full h-full object-cover" /> : <span className="text-[9px] text-[#A3A3A3]">—</span>}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate max-w-[220px]" title={a.nome}>{a.nome}</p>
                        {(soComQtd || soEmFalta) && <p className="text-[10px] text-brand-500">{categorias.find((c) => c.id === a.categoria_id)?.nome}</p>}
                        <p className="text-[10px] text-[#6B6B6B]">{a.codigo}{a.unidade ? ` · ${a.unidade}` : ""}{a.unidade_alt ? ` · 1 ${a.unidade_alt} = ${a.qtd_por_alt}` : ""}</p>
                      </div>
                    </div>
                  </td>
                  <td className="sticky z-10 bg-white p-1 w-[45px] min-w-[45px] max-w-[45px] text-center border-b border-l border-[#EFEFEC]" style={{ left: 280 }}>{c.total ? fmtQ(c.total) : ""}</td>
                  <td className="sticky z-10 bg-white p-1 w-[45px] min-w-[45px] max-w-[45px] text-center border-b border-[#EFEFEC] text-[#6B6B6B]" style={{ left: 325 }}>{fmtQ(c.stock)}</td>
                  <td
                    className={`sticky z-10 bg-white p-1 w-[45px] min-w-[45px] max-w-[45px] text-center font-medium border-b border-r-2 border-[#C9C9C4] ${c.livre < 0 ? "text-red-600" : ""}`}
                    style={{ left: 370 }}
                    title={c.diaPior ? `Pior dia: ${diaPt(c.diaPior)} (${fmtQ(c.pior)} em uso)` : ""}
                  >
                    {fmtQ(c.livre)}
                  </td>
                  {eventos.map((ev) => {
                    const k = `${ev.id}:${a.id}`;
                    const q = qtdDe(ev, a);
                    return (
                      <td key={ev.id} className="p-1 border-b border-l border-[#EFEFEC] text-right">
                        <input
                          disabled={!podeEditar}
                          inputMode="text"
                          title={a.unidade_alt ? `Podes escrever, por exemplo, «2 ${a.unidade_alt}» (1 ${a.unidade_alt} = ${a.qtd_por_alt})` : undefined}
                          className={`${inp} w-full ${q > 0 && c.livre < 0 ? "border-red-300 bg-red-50" : ""}`}
                          value={k in rascunho ? rascunho[k] : q ? String(q) : ""}
                          onChange={(e) => setRascunho({ ...rascunho, [k]: e.target.value })}
                        />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {linhas.length === 0 && <tr><td colSpan={eventos.length + 4} className="p-6 text-center text-[#6B6B6B]">Sem artigos.</td></tr>}
          </tbody>
        </table>
      </div>
      {histAberto && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center bg-black/40 p-4 overflow-auto" onClick={() => setHistAberto(false)}>
          <div className="w-full max-w-2xl rounded-xl bg-white p-5 my-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-medium">Histórico de alterações · {diaPt(ini)} a {diaPt(fim)}</h2>
              <button onClick={() => setHistAberto(false)} className="h-8 w-8 rounded hover:bg-[#EFEFEC]" aria-label="Fechar">×</button>
            </div>
            {histErro && <p className="text-sm text-red-600">{histErro}</p>}
            {!histLinhas && !histErro && <p className="text-sm text-[#6B6B6B]">A carregar…</p>}
            {histLinhas && histLinhas.length === 0 && <p className="text-sm text-[#6B6B6B]">Sem alterações registadas nas listas desta semana.</p>}
            <ul className="space-y-2">
              {(histLinhas ?? []).map((l) => {
                const d = descreverHist(l);
                return (
                  <li key={l.id} className="border-l-2 border-brand-400 pl-3">
                    <p className="text-xs text-[#6B6B6B]">
                      {new Date(l.criado_em).toLocaleString("pt-PT")} · <span className="font-medium text-[#1A1A1A]">{l.utilizador_nome ?? "—"}</span> · {d.evento}
                    </p>
                    <p className="text-sm">{d.texto}</p>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
      <p className="text-xs text-[#6B6B6B] mt-2">
        «Livre» = stock de {rotulo} menos o pior dia da semana (o material volta ao armazém no fim de cada evento). Valores a vermelho = não chega.
        Pedidos de stock a outra empresa fazem-se na lista de cada evento (clica no nome do evento).
      </p>
    </main>
  );
}
