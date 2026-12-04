"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { formatarQtd, lerQtd, lerTudo, norm, urlsAssinadas } from "@/lib/inventario";
import {
  CATEGORIAS_MATERIAL, COR_ESTADO_LISTA, ESTADOS_LISTA, aprovado, armazemNaFonte, consumoEmpresa, diaPt, fonteDoEvento, FONTES, fmtQ, inicioSemana, pendente,
  type Emprestimo, type EventoSemana, type Item,
} from "@/lib/material";
import { gruposDe } from "@/lib/grupos";
import HistoricoRegisto from "@/components/HistoricoRegisto";
import MaterialDocumento, { type GrupoMaterial } from "@/components/MaterialDocumento";
import CsPdfPreview from "@/components/CsPdfPreview";
import { ehTelemovel } from "@/lib/csPdf";

type Art = { id: number; codigo: string; nome: string; categoria_id: number; subgrupo_id: number | null; thumb_path: string | null; unidade: string | null; unidade_alt: string | null; qtd_por_alt: number | null; ativo: boolean };
type Cat = { id: number; nome: string };
type Emp = { id: number; nome: string };
type Evento = { id: number; data: string; empresa: string | null; tipo: string; local: string; fonte: string; n_pax: number | null; status: string; cliente: string };

const inp = "h-9 rounded-lg border border-[#E4E4E0] bg-white px-2 text-sm";

export default function ListaMaterial({ pipelineId }: { pipelineId: number }) {
  const router = useRouter();
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState("");
  const [meuId, setMeuId] = useState<number | null>(null);
  const [grupos, setGrupos] = useState<string[]>([]);
  const [evento, setEvento] = useState<Evento | null>(null);
  const [empresas, setEmpresas] = useState<Emp[]>([]);
  const [categorias, setCategorias] = useState<Cat[]>([]);
  const [artigos, setArtigos] = useState<Art[]>([]);
  const [stockF, setStockF] = useState<Record<number, Record<string, number>>>({}); // artigo -> fonte -> qtd
  const [stock, setStock] = useState<Record<number, Record<number, number>>>({}); // artigo -> empresa -> qtd
  const [estadoLista, setEstadoLista] = useState<string>("Inicial");
  const [listaId, setListaId] = useState<number | null>(null);
  const [itensBD, setItens] = useState<Item[]>([]);
  // Alterações por gravar: artigo -> quantidade (0 = retirar). Só vão para a base de dados ao carregar em «Gravar».
  const [draft, setDraft] = useState<Record<number, number>>({});
  const [aGravar, setAGravar] = useState(false);
  const [versaoInputs, setVersaoInputs] = useState(0);
  const [semana, setSemana] = useState<EventoSemana[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [catSel, setCatSel] = useState<string>(CATEGORIAS_MATERIAL[0]);
  const [pesquisa, setPesquisa] = useState("");
  const [qtdNova, setQtdNova] = useState<Record<number, string>>({});
  const [aviso, setAviso] = useState("");
  const [imprimir, setImprimir] = useState(false); // abre a impressão (PC)
  const [previaPdf, setPreviaPdf] = useState(false); // pré-visualização com Partilhar (telemóvel)
  const [pedir, setPedir] = useState<{ itemId: number; origem: string; qtd: string } | null>(null);

  const podeEditar = grupos.includes("Operações") || grupos.includes("Direção");
  const ehDirecao = grupos.includes("Direção");
  const empresaEvento = empresas.find((e) => e.nome === evento?.empresa) ?? null;

  const carregar = useCallback(async () => {
    if (!supabase) return;
    const { data: sessao } = await supabase.auth.getSession();
    if (!sessao.session) return router.push("/login");
    try {
      const { data: eu } = await supabase.from("utilizadores").select("id, grupos, grupo").eq("auth_user_id", sessao.session.user.id).maybeSingle();
      setMeuId((eu as any)?.id ?? null);
      setGrupos(gruposDe(eu as any));

      const { data: ev, error: eev } = await supabase
        .from("pipeline")
        .select("id, data, empresa, n_pax, status, tipo_servico, espaco, cat_espaco:categorias_espaco(nome), cliente_final:clientes!pipeline_cliente_final_id_fkey(nome)")
        .eq("id", pipelineId).single();
      if (eev || !ev) throw new Error(eev?.message ?? "Evento não encontrado.");
      const e: any = ev;
      const dia = String(e.data).slice(0, 10);
      setEvento({ id: e.id, data: dia, empresa: e.empresa, tipo: e.tipo_servico ?? "", local: e.espaco ?? "", fonte: fonteDoEvento(e.empresa, e.cat_espaco?.nome), n_pax: e.n_pax, status: e.status, cliente: e.cliente_final?.nome ?? "Evento" });

      const [emps, cats, arts, armazens, st] = await Promise.all([
        lerTudo<Emp>("inv_empresas", "id, nome", "id"),
        lerTudo<Cat>("inv_categorias", "id, nome", "id"),
        lerTudo<Art>("inv_artigos", "id, codigo, nome, categoria_id, subgrupo_id, thumb_path, unidade, unidade_alt, qtd_por_alt, ativo", "id"),
        lerTudo<{ id: number; empresa_id: number; nome: string; ativo: boolean }>("inv_armazens", "id, empresa_id, nome, ativo", "id"),
        lerTudo<{ artigo_id: number; armazem_id: number; quantidade: number }>("inv_stock", "artigo_id, armazem_id, quantidade", "artigo_id"),
      ]);
      setEmpresas(emps);
      setCategorias(cats);
      setArtigos(arts);
      const empDoArmazem = new Map(armazens.filter((a) => a.ativo).map((a) => [a.id, a.empresa_id]));
      const m: Record<number, Record<number, number>> = {};
      st.forEach((r) => {
        const emp = empDoArmazem.get(r.armazem_id);
        if (emp) ((m[r.artigo_id] ??= {})[emp] = (m[r.artigo_id]?.[emp] ?? 0) + Number(r.quantidade));
      });
      setStock(m);
      const mf: Record<number, Record<string, number>> = {};
      const arm = new Map(armazens.filter((a) => a.ativo).map((a) => [a.id, a]));
      st.forEach((r) => {
        const a = arm.get(r.armazem_id);
        const en = emps.find((x) => x.id === a?.empresa_id)?.nome;
        if (!a || !en) return;
        FONTES.forEach((f) => {
          if (armazemNaFonte(f, en, a.nome)) (mf[r.artigo_id] ??= {})[f] = (mf[r.artigo_id]?.[f] ?? 0) + Number(r.quantidade);
        });
      });
      setStockF(mf);

      const sel = "id, pipeline_id, estado, lista_material_itens(id, lista_id, artigo_id, quantidade, nota, lista_material_emprestimos(id, item_id, empresa_origem_id, quantidade, estado, pedido_em))";
      const mapItem = (i: any): Item => ({
        id: i.id, lista_id: i.lista_id, artigo_id: i.artigo_id, quantidade: Number(i.quantidade), nota: i.nota,
        emprestimos: (i.lista_material_emprestimos ?? []).map((x: any) => ({ ...x, quantidade: Number(x.quantidade) })) as Emprestimo[],
      });

      const { data: minha } = await supabase.from("lista_material").select(sel).eq("pipeline_id", pipelineId).maybeSingle();
      setListaId((minha as any)?.id ?? null);
      setEstadoLista((minha as any)?.estado ?? "Inicial");
      setItens(((minha as any)?.lista_material_itens ?? []).map(mapItem));

      // Outros eventos da mesma semana (segunda a domingo) que já têm lista.
      const { ini, fim } = inicioSemana(dia);
      const { data: evs } = await supabase
        .from("pipeline")
        .select("id, data, empresa, cat_espaco:categorias_espaco(nome), cliente_final:clientes!pipeline_cliente_final_id_fkey(nome)")
        .gte("data", ini).lte("data", fim).neq("id", pipelineId);
      const evMap = new Map((evs ?? []).map((x: any) => [x.id as number, x]));
      const ids = Array.from(evMap.keys());
      const outros: EventoSemana[] = [];
      if (ids.length) {
        const { data: listas } = await supabase.from("lista_material").select(sel).in("pipeline_id", ids);
        (listas ?? []).forEach((l: any) => {
          const x: any = evMap.get(l.pipeline_id);
          outros.push({
            pipeline_id: l.pipeline_id, dia: String(x.data).slice(0, 10),
            fonte: fonteDoEvento(x.empresa, x.cat_espaco?.nome),
            cliente: x.cliente_final?.nome ?? "Evento", itens: (l.lista_material_itens ?? []).map(mapItem),
          });
        });
      }
      setSemana(outros);
      setErro("");
    } catch (x: any) {
      setErro(x.message + " (o ficheiro lista_material.sql já foi corrido no Supabase?)");
    }
    setCarregado(true);
  }, [pipelineId, router]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const artPorId = useMemo(() => new Map(artigos.map((a) => [a.id, a])), [artigos]);
  const itens: Item[] = useMemo(() => {
    const base = itensBD
      .filter((i) => !(i.artigo_id in draft && draft[i.artigo_id] === 0))
      .map((i) => (i.artigo_id in draft ? { ...i, quantidade: draft[i.artigo_id] } : i));
    const novos = Object.entries(draft)
      .filter(([id, q]) => q > 0 && !itensBD.some((i) => i.artigo_id === Number(id)))
      .map(([id, q]) => ({ id: -Number(id), lista_id: 0, artigo_id: Number(id), quantidade: q, nota: null, emprestimos: [] } as Item));
    return [...base, ...novos];
  }, [itensBD, draft]);
  const nPorGravar = Object.keys(draft).length;

  // Aviso ao sair com alterações por gravar.
  useEffect(() => {
    if (nPorGravar === 0) return;
    const aviso = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [nPorGravar]);

  const catNome = (a: Art) => categorias.find((c) => c.id === a.categoria_id)?.nome ?? "";

  // Reservas de outros eventos para um artigo, na empresa do evento.
  const reservasOutros = useCallback(
    (artigoId: number) => {
      const E = evento?.fonte;
      const dia: { cliente: string; dia: string; qtd: number }[] = [];
      const sem: { cliente: string; dia: string; qtd: number }[] = [];
      if (!E || !evento) return { dia, sem, totalDia: 0, totalSemana: 0 };
      semana.forEach((ev) => {
        ev.itens.filter((i) => i.artigo_id === artigoId).forEach((i) => {
          const q = consumoEmpresa(ev, i, E, (id) => empresas.find((x) => x.id === id)?.nome ?? "");
          if (q <= 0) return;
          (ev.dia === evento.data ? dia : sem).push({ cliente: ev.cliente, dia: ev.dia, qtd: q });
        });
      });
      const soma = (l: { qtd: number }[]) => l.reduce((s, x) => s + x.qtd, 0);
      return { dia, sem, totalDia: soma(dia), totalSemana: soma(sem) };
    },
    [semana, empresas, evento]
  );

  const stockEmpresa = (artigoId: number, empresaId?: number) => (empresaId ? stock[artigoId]?.[empresaId] ?? 0 : 0);
  // stock da "fonte" do evento: Foodstory (sem CCB), CCB, Vandelli ou Regium
  const stockFonte = (artigoId: number) => (evento ? stockF[artigoId]?.[evento.fonte] ?? 0 : 0);

  async function garantirLista(): Promise<number | null> {
    if (listaId) return listaId;
    if (!supabase) return null;
    const { data, error } = await supabase.from("lista_material").insert({ pipeline_id: pipelineId, criado_por: meuId }).select("id").single();
    if (error) {
      setErro(error.message);
      return null;
    }
    setListaId((data as any).id);
    return (data as any).id;
  }

  // Muda o estado da lista e acompanha a tarefa "Criar Lista de Material".
  async function mudarEstadoLista(novo: string) {
    if (!supabase) return;
    const lid = await garantirLista();
    if (!lid) return;
    const { error } = await supabase.from("lista_material").update({ estado: novo }).eq("id", lid);
    if (error) return setErro(error.message);
    setEstadoLista(novo);
    setErro("");
    if (novo === "Concluída") {
      await supabase.from("tarefas").update({ estado: "Concluída", concluido_em: new Date().toISOString(), concluido_por: meuId })
        .eq("pipeline_id", pipelineId).like("titulo", "Criar Lista de Material%").neq("estado", "Concluída");
    } else if (novo === "Em planeamento") {
      await supabase.from("tarefas").update({ estado: "Em curso", concluido_em: null, concluido_por: null })
        .eq("pipeline_id", pipelineId).like("titulo", "Criar Lista de Material%").in("estado", ["Por fazer", "Concluída"]);
    }
  }

  function definirQtd(artigoId: number, q: number) {
    const guardado = itensBD.find((i) => i.artigo_id === artigoId);
    setDraft((d) => {
      const { [artigoId]: _, ...resto } = d;
      if (guardado ? q === guardado.quantidade : q === 0) return resto; // igual ao que está gravado
      return { ...resto, [artigoId]: q };
    });
  }

  function adicionar(a: Art) {
    const q = lerQtd(String(qtdNova[a.id] ?? ""), a);
    if (!q || q <= 0) return setErro(`Indica a quantidade de «${a.nome}».`);
    definirQtd(a.id, q);
    setQtdNova((x) => ({ ...x, [a.id]: "" }));
    setErro("");
  }

  function mudarQtd(i: Item, valor: string) {
    const q = lerQtd(valor, artPorId.get(i.artigo_id));
    if (!q || q <= 0 || q === i.quantidade) return setVersaoInputs((v) => v + 1); // valor inválido: volta ao anterior
    definirQtd(i.artigo_id, q);
  }

  function remover(i: Item) {
    const a = artPorId.get(i.artigo_id);
    if (!window.confirm(`Retirar «${a?.nome}» da lista? (só fica gravado quando carregares em Gravar)`)) return;
    definirQtd(i.artigo_id, 0);
  }

  function descartar() {
    if (nPorGravar > 0 && !window.confirm("Descartar as alterações por gravar?")) return;
    setDraft({});
    setVersaoInputs((v) => v + 1);
  }

  // Grava todas as alterações de uma vez (ficam no registo de alterações).
  async function gravar() {
    if (!supabase || nPorGravar === 0) return;
    setAGravar(true);
    try {
      const lid = await garantirLista();
      if (!lid) throw new Error("Não foi possível criar a lista.");
      const retirar: number[] = [];
      const guardar: { lista_id: number; artigo_id: number; quantidade: number }[] = [];
      Object.entries(draft).forEach(([id, q]) => {
        const artigoId = Number(id);
        const existente = itensBD.find((i) => i.artigo_id === artigoId);
        if (q === 0) {
          if (existente) retirar.push(existente.id);
        } else guardar.push({ lista_id: lid, artigo_id: artigoId, quantidade: q });
      });
      if (retirar.length) {
        const { error } = await supabase.from("lista_material_itens").delete().in("id", retirar);
        if (error) throw new Error(error.code === "23503" ? "Há artigos com pedidos de stock a outra empresa; resolve-os antes de os retirar." : error.message);
      }
      if (guardar.length) {
        const { error } = await supabase.from("lista_material_itens").upsert(guardar, { onConflict: "lista_id,artigo_id" });
        if (error) throw new Error(error.message);
      }
      if (estadoLista === "Inicial" && guardar.length > 0) await mudarEstadoLista("Em planeamento");
      setDraft({});
      setVersaoInputs((v) => v + 1);
      setErro("");
      setAviso(`${nPorGravar} ${nPorGravar === 1 ? "alteração gravada" : "alterações gravadas"}.`);
      await carregar();
    } catch (e: any) {
      setErro(e.message ?? "Erro ao gravar.");
    }
    setAGravar(false);
  }

  async function pedirEmprestimo() {
    if (!supabase || !pedir || !evento) return;
    const q = Number(pedir.qtd.replace(",", "."));
    if (!pedir.origem || !q || q <= 0) return setErro("Escolhe a empresa e a quantidade a pedir.");
    const { error } = await supabase.from("lista_material_emprestimos").insert({
      item_id: pedir.itemId, empresa_origem_id: Number(pedir.origem), quantidade: q, pedido_por: meuId, estado: "Pendente",
    });
    if (error) return setErro(error.message);
    // Tarefa para a Direção aprovar (uma por evento enquanto houver pedidos por decidir).
    const titulo = `Aprovar empréstimo de material – ${evento.cliente} (${diaPt(evento.data)})`;
    const { data: ja } = await supabase.from("tarefas").select("id").eq("pipeline_id", pipelineId).like("titulo", "Aprovar empréstimo%").neq("estado", "Concluída").limit(1);
    if (!ja || ja.length === 0) {
      await supabase.from("tarefas").insert({
        titulo, descricao: "Há pedidos de stock de outra empresa para aprovar na Lista de Material do evento.",
        pipeline_id: pipelineId, responsavel_id: null, departamento: "Direção", prioridade: "Elevada",
        estado: "Por fazer", criado_por: meuId, origem: "Automática",
      });
    }
    setPedir(null);
    setErro("");
    carregar();
  }

  async function decidir(e: Emprestimo, estado: "Aprovado" | "Recusado") {
    if (!supabase) return;
    const { error } = await supabase.from("lista_material_emprestimos").update({ estado }).eq("id", e.id);
    if (error) return setErro(error.message);
    // Sem mais pedidos por decidir: fecha a tarefa da Direção.
    const { data: ids } = await supabase.from("lista_material_itens").select("id").eq("lista_id", listaId ?? 0);
    const { data: pend, error: ep } = await supabase
      .from("lista_material_emprestimos").select("id").eq("estado", "Pendente").in("item_id", (ids ?? []).map((x: any) => x.id));
    if (!ep && (!pend || pend.length === 0)) {
      await supabase.from("tarefas").update({ estado: "Concluída", concluido_em: new Date().toISOString(), concluido_por: meuId })
        .eq("pipeline_id", pipelineId).like("titulo", "Aprovar empréstimo%").neq("estado", "Concluída");
    }
    carregar();
  }

  async function apagarPedido(e: Emprestimo) {
    if (!supabase) return;
    await supabase.from("lista_material_emprestimos").delete().eq("id", e.id);
    carregar();
  }

  const candidatos = useMemo(() => {
    const q = norm(pesquisa);
    const cat = categorias.find((c) => c.nome === catSel);
    const naLista = new Set(itens.map((i) => i.artigo_id));
    return artigos
      .filter((a) => a.ativo && a.categoria_id === cat?.id && !naLista.has(a.id) && (!q || norm(`${a.nome} ${a.codigo}`).includes(q)))
      .sort((x, y) => x.nome.localeCompare(y.nome))
      .slice(0, 60);
  }, [artigos, categorias, catSel, pesquisa, itens]);

  const itensPorCat = useMemo(() => {
    const m = new Map<string, Item[]>();
    itens.forEach((i) => {
      const a = artPorId.get(i.artigo_id);
      const c = a ? catNome(a) : "—";
      m.set(c, [...(m.get(c) ?? []), i]);
    });
    m.forEach((l, k) => m.set(k, l.sort((a, b) => (artPorId.get(a.artigo_id)?.nome ?? "").localeCompare(artPorId.get(b.artigo_id)?.nome ?? ""))));
    return Array.from(m.entries()).sort((a, b) => CATEGORIAS_MATERIAL.indexOf(a[0]) - CATEGORIAS_MATERIAL.indexOf(b[0]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itens, artPorId, categorias]);

  // Só artigos com quantidade, por categoria, para o documento impresso.
  const gruposImpressao: GrupoMaterial[] = useMemo(
    () =>
      itensPorCat.map(([cat, lista]) => ({
        categoria: cat,
        linhas: lista
          .filter((i) => i.quantidade > 0)
          .map((i) => {
            const a = artPorId.get(i.artigo_id);
            return {
              nome: a?.nome ?? "—", codigo: a?.codigo ?? "", qtd: i.quantidade,
              foto: a?.thumb_path ? urls[a.thumb_path] ?? null : null,
              unidade_alt: a?.unidade_alt ?? null, qtd_por_alt: a?.qtd_por_alt ?? null,
            };
          }),
      })).filter((g) => g.linhas.length > 0),
    [itensPorCat, artPorId, urls]
  );

  function pedirImpressao() {
    if (ehTelemovel()) setPreviaPdf(true);
    else setImprimir(true);
  }

  useEffect(() => {
    if (!imprimir) return;
    let cancelado = false;
    (async () => {
      const imgs = Array.from(document.querySelectorAll<HTMLImageElement>(".cs-print img"));
      await Promise.race([
        Promise.all(imgs.map((i) => (i.complete ? Promise.resolve() : new Promise((r) => { i.onload = r; i.onerror = r; })))),
        new Promise((r) => setTimeout(r, 8000)),
      ]);
      if (cancelado) return;
      window.print();
      setImprimir(false);
    })();
    return () => { cancelado = true; };
  }, [imprimir]);

  // miniaturas das linhas visíveis
  useEffect(() => {
    const caminhos = [...itens.map((i) => artPorId.get(i.artigo_id)?.thumb_path), ...candidatos.map((a) => a.thumb_path)].filter((p): p is string => !!p && !urls[p]);
    if (caminhos.length) urlsAssinadas(Array.from(new Set(caminhos))).then((m) => setUrls((u) => ({ ...u, ...m })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itens, candidatos, artPorId]);

  const nFaltas = itens.filter((i) => {
    const disp = stockFonte(i.artigo_id) - reservasOutros(i.artigo_id).totalDia;
    return Math.max(0, i.quantidade - aprovado(i)) > disp;
  }).length;

  if (!carregado) return <main className="max-w-5xl mx-auto px-4 py-8"><p className="text-sm text-[#6B6B6B]">A carregar…</p></main>;
  if (!evento) return <main className="max-w-5xl mx-auto px-4 py-8"><p className="text-sm text-red-600">{erro}</p></main>;

  const thumb = (a?: Art) => (
    <div className="w-12 h-12 rounded bg-[#EFEFEC] flex items-center justify-center overflow-hidden shrink-0">
      {a?.thumb_path && urls[a.thumb_path] ? <img src={urls[a.thumb_path]} alt="" className="w-full h-full object-cover" /> : <span className="text-[10px] text-[#A3A3A3]">—</span>}
    </div>
  );

  return (
    <>
    <main className="max-w-5xl mx-auto px-4 py-6 print:hidden">
      <a href={`/pipeline/${pipelineId}/editar`} className="text-xs text-[#6B6B6B] hover:underline">← Evento</a>
      <div className="flex items-start justify-between flex-wrap gap-3 mt-1 mb-1">
        <h1 className="text-xl font-medium">Lista de Material · {evento.cliente}</h1>
        <a href={`/material/semana?dia=${evento.data}&fonte=${encodeURIComponent(evento.fonte)}`} className="h-9 rounded-lg border border-[#E4E4E0] bg-white text-sm px-3 flex items-center hover:border-brand-400">
          Ver semana
        </a>
        <select
          value={estadoLista}
          disabled={!podeEditar}
          onChange={(e) => mudarEstadoLista(e.target.value)}
          className={`h-9 rounded-lg border border-[#E4E4E0] px-3 text-sm font-medium ${COR_ESTADO_LISTA[estadoLista] ?? ""}`}
          title="Estado da lista de material"
        >
          {ESTADOS_LISTA.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button
          onClick={pedirImpressao}
          disabled={gruposImpressao.length === 0 || nPorGravar > 0}
          className="h-9 rounded-lg bg-brand-500 text-white text-sm font-medium px-4 hover:bg-brand-600 disabled:opacity-50"
          title={nPorGravar > 0 ? "Grava as alterações antes de imprimir" : gruposImpressao.length === 0 ? "Reserva material para poder imprimir" : "Imprimir ou guardar em PDF só os artigos com quantidade"}
        >
          Imprimir lista
        </button>
        {listaId && (
          <HistoricoRegisto
            tabela="lista_material"
            registoId={listaId}
            filtros={[
              `and(tabela.eq.lista_material_itens,alteracoes->>lista_id.in.(${listaId}))`,
              ...(itensBD.length ? [`and(tabela.eq.lista_material_itens,registo_id.in.(${itensBD.map((i) => i.id).join(",")}))`] : []),
            ]}
            descrever={(l) => {
              if (l.tabela !== "lista_material_itens") return null;
              const a: any = l.alteracoes ?? {};
              const guardado = itensBD.find((i) => String(i.id) === l.registo_id);
              const artigoId = guardado?.artigo_id ?? (a.artigo_id ? Number(a.artigo_id) : null);
              const nome = artigoId ? artPorId.get(artigoId)?.nome ?? `artigo ${artigoId}` : `item ${l.registo_id}`;
              if (l.operacao === "INSERT") return `${nome}: reservou ${a.quantidade}`;
              if (l.operacao === "DELETE") return `${nome}: retirou (eram ${a.quantidade})`;
              return a.quantidade ? `${nome}: ${a.quantidade.de} → ${a.quantidade.para}` : `${nome}: alterado`;
            }}
          />
        )}
      </div>
      <p className="text-sm text-[#6B6B6B] mb-4">
        {diaPt(evento.data)} · {evento.n_pax ?? "—"} pax · {evento.empresa ?? "sem empresa"} · stock de{" "}
        <b>{evento.fonte || "—"}</b>. Semana {diaPt(inicioSemana(evento.data).ini)} a {diaPt(inicioSemana(evento.data).fim)}.
      </p>
      {podeEditar && nPorGravar > 0 && (
        <div className="sticky top-0 z-30 flex items-center gap-3 flex-wrap rounded-xl border border-yellow-300 bg-yellow-50 px-4 py-2 mb-3">
          <span className="text-sm text-yellow-900 flex-1">{nPorGravar} {nPorGravar === 1 ? "alteração por gravar" : "alterações por gravar"}.</span>
          <button onClick={descartar} className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm">Descartar</button>
          <button onClick={gravar} disabled={aGravar} className="h-9 rounded-lg bg-brand-500 text-white text-sm font-medium px-4 hover:bg-brand-600 disabled:opacity-60">
            {aGravar ? "A gravar…" : "Gravar alterações"}
          </button>
        </div>
      )}
      {aviso && nPorGravar === 0 && !erro && <p className="text-sm text-green-700 mb-3">{aviso}</p>}
      {!empresaEvento && <p className="text-sm text-red-600 mb-3">Este evento não tem Empresa definida; sem ela não se consegue comparar com o stock.</p>}
      {!podeEditar && <p className="text-xs rounded-lg bg-[#F6F6F4] px-3 py-2 mb-3">Só Operações e Direção podem alterar esta lista.</p>}
      {erro && <p className="text-sm text-red-600 mb-3">{erro}</p>}

      {nFaltas > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 text-red-800 text-sm px-4 py-3 mb-4">
          Atenção: {nFaltas} {nFaltas === 1 ? "artigo não tem" : "artigos não têm"} stock suficiente para este evento. A reserva fica registada na mesma.
        </div>
      )}

      {itensPorCat.map(([cat, lista]) => (
        <section key={cat} className="rounded-xl border border-[#E4E4E0] bg-white p-4 mb-4">
          <h2 className="text-sm font-medium mb-2">{cat} <span className="text-xs text-[#6B6B6B] font-normal">({lista.length})</span></h2>
          <div className="divide-y divide-[#EFEFEC]">
            {lista.map((i) => {
              const a = artPorId.get(i.artigo_id);
              const E = empresaEvento?.id;
              const st = stockFonte(i.artigo_id);
              const r = reservasOutros(i.artigo_id);
              const disp = st - r.totalDia;
              const precisa = Math.max(0, i.quantidade - aprovado(i));
              const falta = Math.max(0, precisa - disp);
              const outras = empresas.filter((x) => x.id !== E && stockEmpresa(i.artigo_id, x.id) > 0);
              return (
                <div key={i.id} className="py-3">
                  <div className="flex gap-3 items-start flex-wrap">
                    {thumb(a)}
                    <div className="flex-1 min-w-[12rem]">
                      <p className="text-sm font-medium">{a?.nome}</p>
                      <p className="text-xs text-[#6B6B6B]">{a?.codigo}{a?.unidade ? ` · ${a.unidade}` : ""}</p>
                      <p className="text-xs mt-1">
                        Stock {evento.fonte}: <b>{formatarQtd(st, a)}</b> · reservado outros eventos (dia): <b>{fmtQ(r.totalDia)}</b> · disponível: <b className={disp < 0 ? "text-red-600" : ""}>{formatarQtd(disp, a)}</b>
                        {r.totalSemana > 0 && <> · reservado noutros dias da semana: <b>{fmtQ(r.totalSemana)}</b></>}
                      </p>
                      {[...r.dia, ...r.sem].length > 0 && (
                        <p className="text-[11px] text-[#6B6B6B] mt-0.5">
                          {[...r.dia, ...r.sem].map((x) => `${x.cliente} ${diaPt(x.dia)}: ${fmtQ(x.qtd)}`).join(" · ")}
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <label className="text-[11px] text-[#6B6B6B] block">Quantidade</label>
                      <input
                        key={`${i.id}-${i.quantidade}-${versaoInputs}`} defaultValue={i.quantidade} disabled={!podeEditar} inputMode="text" title={a?.unidade_alt ? `Podes escrever, por exemplo, «2 ${a.unidade_alt}» (1 ${a.unidade_alt} = ${a.qtd_por_alt})` : undefined}
                        onBlur={(e) => mudarQtd(i, e.target.value)} className={`${inp} w-24 text-right`}
                      />
                    </div>
                    {podeEditar && <button onClick={() => remover(i)} className="text-xs text-red-600 hover:underline mt-5">Retirar</button>}
                  </div>

                  <div className="mt-2 pl-[60px] space-y-1">
                    {falta > 0 ? (
                      <p className="text-xs text-red-700 bg-red-50 rounded px-2 py-1 inline-block">
                        Não há material suficiente: pedido {formatarQtd(i.quantidade, a)}, disponível {formatarQtd(Math.max(0, disp) + aprovado(i), a)}. Faltam {formatarQtd(falta, a)}.
                      </p>
                    ) : (
                      <p className="text-xs text-green-700">Stock suficiente.</p>
                    )}
                    {i.emprestimos.map((e) => (
                      <div key={e.id} className="flex items-center gap-2 text-xs">
                        <span className={`rounded px-2 py-0.5 ${e.estado === "Aprovado" ? "bg-green-100 text-green-800" : e.estado === "Recusado" ? "bg-[#EFEFEC] text-[#6B6B6B]" : "bg-yellow-100 text-yellow-800"}`}>
                          {e.estado}
                        </span>
                        <span>{fmtQ(e.quantidade)} de {empresas.find((x) => x.id === e.empresa_origem_id)?.nome}</span>
                        {e.estado === "Pendente" && ehDirecao && (
                          <>
                            <button onClick={() => decidir(e, "Aprovado")} className="text-green-700 font-medium hover:underline">Aprovar</button>
                            <button onClick={() => decidir(e, "Recusado")} className="text-red-600 hover:underline">Recusar</button>
                          </>
                        )}
                        {e.estado === "Pendente" && podeEditar && <button onClick={() => apagarPedido(e)} className="text-[#6B6B6B] hover:underline">Cancelar pedido</button>}
                        {e.estado === "Pendente" && !ehDirecao && <span className="text-[#6B6B6B]">a aguardar aprovação da Direção</span>}
                      </div>
                    ))}
                    {falta > pendente(i) && podeEditar && outras.length > 0 && i.id > 0 && i.quantidade === (itensBD.find((x) => x.id === i.id)?.quantidade ?? -1) && (
                      pedir?.itemId === i.id ? (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <select className={inp} value={pedir.origem} onChange={(e) => setPedir({ ...pedir, origem: e.target.value })}>
                            <option value="">Empresa…</option>
                            {outras.map((x) => <option key={x.id} value={x.id}>{x.nome} ({fmtQ(stockEmpresa(i.artigo_id, x.id))} em stock)</option>)}
                          </select>
                          <input className={`${inp} w-24`} inputMode="decimal" value={pedir.qtd} onChange={(e) => setPedir({ ...pedir, qtd: e.target.value })} />
                          <button onClick={pedirEmprestimo} className="h-9 rounded-lg bg-brand-500 text-white px-3 font-medium">Pedir à Direção</button>
                          <button onClick={() => setPedir(null)} className="text-[#6B6B6B] hover:underline">Cancelar</button>
                        </div>
                      ) : (
                        <button onClick={() => setPedir({ itemId: i.id, origem: "", qtd: String(falta - pendente(i)) })} className="text-xs text-brand-500 hover:underline">
                          Pedir stock a outra empresa
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
      {itens.length === 0 && <p className="text-sm text-[#6B6B6B] mb-4">A lista ainda está vazia.</p>}

      {podeEditar && (
        <section className="rounded-xl border border-[#E4E4E0] bg-white p-4">
          <h2 className="text-sm font-medium mb-2">Adicionar material</h2>
          <div className="flex flex-wrap gap-2 mb-3">
            {CATEGORIAS_MATERIAL.map((c) => (
              <button key={c} onClick={() => setCatSel(c)} className={`h-8 rounded-lg border px-3 text-xs ${c === catSel ? "border-brand-400 bg-brand-50 text-brand-600" : "border-[#E4E4E0] bg-white text-[#6B6B6B]"}`}>
                {c}
              </button>
            ))}
          </div>
          <input className={`${inp} w-72 mb-2`} placeholder="Pesquisar artigo" value={pesquisa} onChange={(e) => setPesquisa(e.target.value)} />
          <div className="divide-y divide-[#EFEFEC] max-h-[50vh] overflow-auto">
            {candidatos.map((a) => {
              const disp = stockFonte(a.id) - reservasOutros(a.id).totalDia;
              return (
                <div key={a.id} className="flex items-center gap-3 py-2">
                  {thumb(a)}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm">{a.nome}</p>
                    <p className="text-xs text-[#6B6B6B]">{a.codigo} · stock {evento.fonte}: {formatarQtd(stockFonte(a.id), a)} · disponível no dia: {formatarQtd(disp, a)}</p>
                  </div>
                  <input className={`${inp} w-20 text-right`} inputMode="text" placeholder={a.unidade_alt ? `Qtd ou ex. 2 ${a.unidade_alt}` : "Qtd"} value={qtdNova[a.id] ?? ""} onChange={(e) => setQtdNova({ ...qtdNova, [a.id]: e.target.value })} />
                  <button onClick={() => adicionar(a)} className="h-9 rounded-lg bg-brand-500 text-white text-sm font-medium px-3 hover:bg-brand-600">Reservar</button>
                </div>
              );
            })}
            {candidatos.length === 0 && <p className="text-sm text-[#6B6B6B] py-3">Sem artigos nesta categoria (ou já estão todos na lista).</p>}
          </div>
        </section>
      )}
    </main>

      <div className="hidden print:block cs-print">
        <MaterialDocumento
          cliente={evento.cliente} pax={evento.n_pax} local={evento.local} data={evento.data}
          tipologia={evento.tipo} empresa={evento.fonte} grupos={gruposImpressao}
        />
      </div>
      {previaPdf && (
        <CsPdfPreview
          doc={{ numero: "", versao: 0, estado: "", cabecalho: null as any, conteudo: null as any }}
          anexos={[]}
          titulo={`Lista de Material · ${evento.cliente}`}
          nomeFicheiro={`Lista_Material_${evento.cliente.replace(/[^\w-]+/g, "-")}_${evento.data}.pdf`}
          documento={
            <MaterialDocumento
              cliente={evento.cliente} pax={evento.n_pax} local={evento.local} data={evento.data}
              tipologia={evento.tipo} empresa={evento.fonte} grupos={gruposImpressao}
            />
          }
          onFechar={() => setPreviaPdf(false)}
        />
      )}
    </>
  );
}
