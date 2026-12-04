"use client";

import { gruposDe } from "@/lib/grupos";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { abrirEmNovoSeparador } from "@/lib/tabs";

type Status = "Ganho" | "Boa possibilidade" | "Em análise";

type Item = {
  chave: string;
  tipo: "evento" | "tarefa";
  dia: string; // YYYY-MM-DD
  titulo: string;
  detalhe: string;
  pessoas: string[];
  status?: Status;
  link?: string;
  concluida?: boolean;
  pax?: number;
  empresa?: string;
};

type Alerta = { id: number; titulo: string; prazo: string | null; responsavel: string; evento: string; dataEvento: string; pipelineId: number };

const MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
];
const DIAS_SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

const COR_STATUS: Record<Status, string> = {
  "Ganho": "bg-green-100 text-green-800",
  "Boa possibilidade": "bg-orange-100 text-orange-800",
  "Em análise": "bg-blue-100 text-blue-800"
};
const COR_TAREFA = "bg-[#EDEDF4] text-[#4A4A4A]";
const GRUPOS = ["Operações", "Comercial", "Financeira", "Direção"];
const STATUS_EVENTO: Status[] = ["Ganho", "Boa possibilidade", "Em análise"];

function chaveDia(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const COR_EMPRESA: Record<string, string> = { Vandelli: "#E2EFDA", Regium: "#FFE699", CCB: "#DDEBF7" };

// Como no Pipeline: Vandelli e Regium têm cor própria; Foodstory fica com a cor do status.
function corDe(i: Item) {
  if (i.tipo === "tarefa") return COR_TAREFA;
  if (i.empresa && COR_EMPRESA[i.empresa]) return "text-[#1A1A1A]";
  return COR_STATUS[i.status as Status];
}
function estiloDe(i: Item) {
  return i.tipo === "evento" && i.empresa && COR_EMPRESA[i.empresa] ? { backgroundColor: COR_EMPRESA[i.empresa] } : undefined;
}

function simbolo(i: Item) {
  return i.tipo === "tarefa" ? "○" : "●";
}

export default function CalendarioPage() {
  const router = useRouter();
  const hoje = new Date();
  const [ano, setAno] = useState(hoje.getFullYear());
  const [mes, setMes] = useState(hoje.getMonth()); // 0-11
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState("");
  const [itens, setItens] = useState<Item[]>([]);
  const [diaSel, setDiaSel] = useState<string>(chaveDia(hoje));
  const [statusAtivos, setStatusAtivos] = useState<Status[]>(["Ganho", "Boa possibilidade"]);
  const [mostrarEventos, setMostrarEventos] = useState(true);
  const [mostrarTarefas, setMostrarTarefas] = useState(true);
  const [pessoa, setPessoa] = useState("Todos");
  const [grupo, setGrupo] = useState("Todos");
  const [utilizadores, setUtilizadores] = useState<{ nome: string; grupos: string[] }[]>([]);

  const [alertas, setAlertas] = useState<Alerta[]>([]);

  // Tarefas por concluir em eventos dos próximos 7 dias (independente do mês em vista).
  useEffect(() => {
    async function carregarAlertas() {
      if (!supabase) return;
      const h = new Date();
      const de = chaveDia(h);
      const ate = chaveDia(new Date(h.getFullYear(), h.getMonth(), h.getDate() + 7));
      const { data } = await supabase
        .from("tarefas")
        .select(
          `id, titulo, prazo, estado, pipeline_id,
           responsavel:utilizadores!tarefas_responsavel_id_fkey(nome),
           pipeline!inner(data, status, cliente_final:clientes!pipeline_cliente_final_id_fkey(nome))`
        )
        .not("estado", "in", '("Concluída","Cancelada")')
        .gte("pipeline.data", de)
        .lte("pipeline.data", ate)
        .neq("pipeline.status", "Perdido");
      const lista: Alerta[] = ((data as any[]) ?? []).map((t) => ({
        id: t.id,
        titulo: t.titulo,
        prazo: t.prazo,
        responsavel: t.responsavel?.nome ?? "",
        evento: t.pipeline?.cliente_final?.nome ?? "—",
        dataEvento: String(t.pipeline?.data ?? "").slice(0, 10),
        pipelineId: t.pipeline_id,
      }));
      lista.sort((a, b) => a.dataEvento.localeCompare(b.dataEvento));
      setAlertas(lista);
    }
    carregarAlertas();
  }, []);

  useEffect(() => {
    async function carregarUtilizadores() {
      if (!supabase) return;
      const { data } = await supabase.from("utilizadores").select("nome, grupos, grupo").order("nome");
      setUtilizadores(((data as any[]) ?? []).map((u) => ({ nome: u.nome, grupos: gruposDe(u) })));
    }
    carregarUtilizadores();
  }, []);

  // Grelha de 6 semanas começando à segunda-feira.
  const dias = useMemo(() => {
    const primeiro = new Date(ano, mes, 1);
    const desvio = (primeiro.getDay() + 6) % 7;
    const inicio = new Date(ano, mes, 1 - desvio);
    return Array.from({ length: 42 }, (_, i) => new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + i));
  }, [ano, mes]);

  useEffect(() => {
    async function carregar() {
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

      const inicio = chaveDia(dias[0]);
      const fimDate = dias[dias.length - 1];
      const depois = chaveDia(new Date(fimDate.getFullYear(), fimDate.getMonth(), fimDate.getDate() + 1));

      // Eventos do Pipeline (sem Perdidos), paginados para nunca perder linhas em silêncio.
      const eventos: any[] = [];
      const TAMANHO_PAGINA = 1000;
      for (let pagina = 0; ; pagina++) {
        const desde = pagina * TAMANHO_PAGINA;
        const { data: lote, error } = await supabase
          .from("pipeline")
          .select(
            `id, data, status, n_pax, empresa, categorias_espaco(nome), tipo_servico, espaco,
             cliente_final:clientes!pipeline_cliente_final_id_fkey(nome),
             pipeline_comerciais(utilizadores(nome))`
          )
          .neq("status", "Perdido")
          .gte("data", inicio)
          .lt("data", depois)
          .order("data", { ascending: true })
          .range(desde, desde + TAMANHO_PAGINA - 1);
        if (error) {
          setErro(error.message);
          setCarregado(true);
          return;
        }
        eventos.push(...(lote ?? []));
        if (!lote || lote.length < TAMANHO_PAGINA) break;
      }

      // Tarefas com prazo no período.
      const { data: tarefas, error: erroTarefas } = await supabase
        .from("tarefas")
        .select(
          `id, titulo, prazo, estado, pipeline_id, departamento,
           responsavel:utilizadores!tarefas_responsavel_id_fkey(nome)`
        )
        .neq("estado", "Cancelada")
        .gte("prazo", inicio)
        .lt("prazo", depois);
      if (erroTarefas) {
        setErro(erroTarefas.message);
        setCarregado(true);
        return;
      }

      const lista: Item[] = [];
      for (const e of eventos) {
        const comerciais: string[] = (e.pipeline_comerciais ?? [])
          .map((pc: any) => pc.utilizadores?.nome)
          .filter(Boolean);
        lista.push({
          chave: `e${e.id}`,
          tipo: "evento",
          dia: String(e.data).slice(0, 10),
          titulo: e.cliente_final?.nome ?? "—",
          detalhe: [e.tipo_servico, e.espaco, e.n_pax ? `${e.n_pax} pax` : null].filter(Boolean).join(" · "),
          pessoas: comerciais,
          status: e.status,
          pax: Number(e.n_pax ?? 0),
          empresa: String(e.categorias_espaco?.nome ?? "").trim().toUpperCase() === "CCB" ? "CCB" : e.empresa ?? undefined,
          link: `/pipeline/${e.id}/editar`
        });
      }
      for (const t of tarefas ?? []) {
        const resp = (t as any).responsavel?.nome;
        lista.push({
          chave: `t${t.id}`,
          tipo: "tarefa",
          dia: String(t.prazo).slice(0, 10),
          titulo: t.titulo,
          detalhe: resp ? `Para ${resp}` : (t as any).departamento ? `Para Departamento ${(t as any).departamento}` : "",
          pessoas: resp ? [resp] : [],
          link: t.pipeline_id ? `/pipeline/${t.pipeline_id}/editar` : undefined,
          concluida: t.estado === "Concluída"
        });
      }
      setItens(lista);
      setCarregado(true);
    }
    setCarregado(false);
    setErro("");
    carregar();
  }, [router, dias]);

  const noGrupo = (g: string) => (u: { grupos: string[] }) =>
    g === "Todos" ? true : g === "Sem grupo" ? u.grupos.length === 0 : u.grupos.includes(g);

  // Pessoas do grupo escolhido (ou todas).
  const pessoasDisponiveis = useMemo(
    () => ["Todos", ...utilizadores.filter(noGrupo(grupo)).map((u) => u.nome)],
    [utilizadores, grupo]
  );

  const nomesDoGrupo = useMemo(
    () => new Set(utilizadores.filter(noGrupo(grupo)).map((u) => u.nome)),
    [utilizadores, grupo]
  );

  const visiveis = useMemo(
    () =>
      itens.filter((i) => {
        if (i.tipo === "evento" && (!mostrarEventos || !statusAtivos.includes(i.status as Status))) return false;
        if (i.tipo === "tarefa" && !mostrarTarefas) return false;
        if (grupo !== "Todos" && !i.pessoas.some((p) => nomesDoGrupo.has(p))) return false;
        if (pessoa !== "Todos" && !i.pessoas.includes(pessoa)) return false;
        return true;
      }),
    [itens, mostrarEventos, mostrarTarefas, statusAtivos, pessoa, grupo, nomesDoGrupo]
  );

  const porDia = useMemo(() => {
    const mapa: Record<string, Item[]> = {};
    for (const i of visiveis) (mapa[i.dia] ??= []).push(i);
    return mapa;
  }, [visiveis]);

  const doMes = visiveis.filter((i) => Number(i.dia.slice(5, 7)) === mes + 1 && Number(i.dia.slice(0, 4)) === ano);
  const eventosMes = doMes.filter((i) => i.tipo === "evento");
  const nEventos = eventosMes.length;
  const nPessoas = eventosMes.reduce((t, i) => t + (i.pax ?? 0), 0);
  const alertasVisiveis = alertas.filter(
    (a) => (pessoa === "Todos" || a.responsavel === pessoa) && (grupo === "Todos" || nomesDoGrupo.has(a.responsavel))
  );
  const nTarefas = doMes.filter((i) => i.tipo === "tarefa" && !i.concluida).length;

  function mudarMes(delta: number) {
    const novo = new Date(ano, mes + delta, 1);
    setAno(novo.getFullYear());
    setMes(novo.getMonth());
  }

  function irParaHoje() {
    const h = new Date();
    setAno(h.getFullYear());
    setMes(h.getMonth());
    setDiaSel(chaveDia(h));
  }

  function abrir(link: string, ev: React.MouseEvent) {
    // Por defeito abre num novo separador, para manter o calendário aberto.
    if (ev.altKey || !abrirEmNovoSeparador(link)) router.push(link);
  }

  function alternarStatus(s: Status) {
    setStatusAtivos((atuais) => (atuais.includes(s) ? atuais.filter((x) => x !== s) : [...atuais, s]));
  }

  const hojeChave = chaveDia(hoje);
  const itensDia = porDia[diaSel] ?? [];

  return (
    <main className="max-w-6xl mx-auto px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-medium">Calendário</h1>
          <p className="text-sm text-[#6B6B6B]">Eventos e tarefas por dia.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => mudarMes(-1)} className="h-9 w-9 rounded-lg border border-[#E4E4E0] bg-white hover:border-brand-400" aria-label="Mês anterior">
            ←
          </button>
          <div className="w-40 text-center font-medium">
            {MESES[mes]} {ano}
          </div>
          <button onClick={() => mudarMes(1)} className="h-9 w-9 rounded-lg border border-[#E4E4E0] bg-white hover:border-brand-400" aria-label="Mês seguinte">
            →
          </button>
          <button onClick={irParaHoje} className="h-9 px-3 rounded-lg border border-[#E4E4E0] bg-white text-sm hover:border-brand-400">
            Hoje
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-4 text-sm">
        <button
          onClick={() => setMostrarEventos((v) => !v)}
          className={`h-8 px-3 rounded-full border ${mostrarEventos ? "bg-white border-brand-400" : "bg-transparent border-[#E4E4E0] text-[#A3A3A3]"}`}
        >
          ● Eventos
        </button>
        {STATUS_EVENTO.map((s) => (
          <button
            key={s}
            onClick={() => alternarStatus(s)}
            disabled={!mostrarEventos}
            className={`h-8 px-3 rounded-full ${statusAtivos.includes(s) && mostrarEventos ? COR_STATUS[s] : "bg-transparent border border-[#E4E4E0] text-[#A3A3A3]"}`}
          >
            {s}
          </button>
        ))}
        <button
          onClick={() => setMostrarTarefas((v) => !v)}
          className={`h-8 px-3 rounded-full border ${mostrarTarefas ? "bg-white border-brand-400" : "bg-transparent border-[#E4E4E0] text-[#A3A3A3]"}`}
        >
          ○ Tarefas
        </button>
        <span className="h-8 px-3 rounded-full border border-dashed border-[#E4E4E0] text-[#A3A3A3] flex items-center" title="Por definir">
          ◇ Provas de menu · em breve
        </span>
        <span className="h-8 px-3 rounded-full border border-dashed border-[#E4E4E0] text-[#A3A3A3] flex items-center" title="Por definir">
          ▨ Propostas · em breve
        </span>
        <select
          value={grupo}
          onChange={(e) => {
            setGrupo(e.target.value);
            setPessoa("Todos");
          }}
          className="h-8 rounded-lg border border-[#E4E4E0] bg-white px-2 ml-auto"
          aria-label="Grupo"
        >
          <option value="Todos">Todos os grupos</option>
          {GRUPOS.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
          <option value="Sem grupo">Sem grupo</option>
        </select>
        <select
          value={pessoa}
          onChange={(e) => setPessoa(e.target.value)}
          className="h-8 rounded-lg border border-[#E4E4E0] bg-white px-2"
          aria-label="Pessoa"
        >
          {pessoasDisponiveis.map((p) => (
            <option key={p} value={p}>
              {p === "Todos" ? "Toda a equipa" : p}
            </option>
          ))}
        </select>
      </div>

      {erro && <p className="text-sm text-red-600 mb-3">{erro}</p>}

      {alertasVisiveis.length > 0 && (
        <div className="rounded-xl border border-orange-300 bg-orange-50 p-4 mb-4">
          <p className="text-sm font-medium text-orange-900 mb-2">
            ⚠ {alertasVisiveis.length} {alertasVisiveis.length === 1 ? "tarefa por concluir" : "tarefas por concluir"} em eventos dos próximos 7 dias
          </p>
          <ul className="space-y-1">
            {alertasVisiveis.map((a) => (
              <li key={a.id}>
                <button
                  onClick={(ev) => abrir(`/pipeline/${a.pipelineId}/editar`, ev)}
                  className="w-full text-left text-sm text-orange-900 hover:underline"
                >
                  <span className="font-medium">{new Date(`${a.dataEvento}T12:00:00`).toLocaleDateString("pt-PT", { day: "2-digit", month: "2-digit" })}</span>
                  {" · "}{a.evento}{" · "}{a.titulo}
                  {a.responsavel && <span className="opacity-80"> ({a.responsavel})</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mb-4">
        <p className="text-xs text-[#6B6B6B] mb-2">Resumo de {MESES[mes]} {ano}</p>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="rounded-xl bg-white border border-[#E4E4E0] p-3">
            <p className="text-xs text-[#6B6B6B]">Eventos</p>
            <p className="text-xl font-medium">{nEventos}</p>
          </div>
          <div className="rounded-xl bg-white border border-[#E4E4E0] p-3">
            <p className="text-xs text-[#6B6B6B]">Pessoas (N Pax)</p>
            <p className="text-xl font-medium">{nPessoas.toLocaleString("pt-PT")}</p>
          </div>
          <div className="rounded-xl border border-dashed border-[#E4E4E0] p-3" title="Por definir">
            <p className="text-xs text-[#A3A3A3]">Clientes</p>
            <p className="text-sm text-[#A3A3A3] mt-1">em breve</p>
          </div>
          <div className="rounded-xl border border-dashed border-[#E4E4E0] p-3" title="Por definir">
            <p className="text-xs text-[#A3A3A3]">Crianças</p>
            <p className="text-sm text-[#A3A3A3] mt-1">em breve</p>
          </div>
          <div className="rounded-xl bg-white border border-[#E4E4E0] p-3">
            <p className="text-xs text-[#6B6B6B]">Tarefas pendentes</p>
            <p className="text-xl font-medium">{nTarefas}</p>
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-[1fr_300px] gap-4">
        <div className="rounded-xl bg-white border border-[#E4E4E0] overflow-hidden">
          <div className="grid grid-cols-7 border-b border-[#E4E4E0] bg-[#FAFAF8]">
            {DIAS_SEMANA.map((d) => (
              <div key={d} className="px-2 py-2 text-xs text-[#6B6B6B] uppercase">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {dias.map((d) => {
              const k = chaveDia(d);
              const doDia = porDia[k] ?? [];
              const foraDoMes = d.getMonth() !== mes;
              const selecionado = k === diaSel;
              return (
                <button
                  key={k}
                  onClick={() => setDiaSel(k)}
                  className={`min-h-[92px] border-b border-r border-[#EFEFEC] p-1.5 text-left align-top transition-colors hover:bg-[#FAFAF8] ${
                    selecionado ? "bg-brand-50" : ""
                  } ${foraDoMes ? "opacity-50" : ""}`}
                >
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${
                      k === hojeChave ? "bg-brand-500 text-white" : "text-[#4A4A4A]"
                    }`}
                  >
                    {d.getDate()}
                  </span>
                  <div className="mt-1 space-y-0.5">
                    {doDia.slice(0, 3).map((i) => (
                      <div
                        key={i.chave}
                        style={estiloDe(i)} className={`truncate rounded px-1 text-[11px] leading-5 ${corDe(i)} ${i.concluida ? "line-through opacity-60" : ""}`}
                      >
                        {simbolo(i)} {i.titulo}
                      </div>
                    ))}
                    {doDia.length > 3 && <div className="text-[11px] text-[#6B6B6B] px-1">+{doDia.length - 3}</div>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <aside className="rounded-xl bg-white border border-[#E4E4E0] p-4 h-fit">
          <p className="text-sm font-medium mb-3">
            {new Date(`${diaSel}T12:00:00`).toLocaleDateString("pt-PT", { weekday: "long", day: "numeric", month: "long" })}
          </p>
          {itensDia.length === 0 ? (
            <p className="text-sm text-[#6B6B6B]">Sem registos neste dia.</p>
          ) : (
            <ul className="space-y-2">
              {itensDia.map((i) => (
                <li key={i.chave}>
                  <button
                    disabled={!i.link}
                    onClick={(ev) => i.link && abrir(i.link, ev)}
                    title={i.link ? "Abre num novo separador" : undefined}
                    style={estiloDe(i)} className={`w-full rounded-lg p-2 text-left text-sm ${corDe(i)} ${i.link ? "hover:opacity-80" : "cursor-default"} ${i.concluida ? "line-through opacity-60" : ""}`}
                  >
                    <p className="font-medium">
                      {simbolo(i)} {i.titulo}
                    </p>
                    {i.tipo === "evento" && <p className="text-xs">{i.status}</p>}
                    {i.detalhe && <p className="text-xs opacity-80">{i.detalhe}</p>}
                    {i.tipo === "evento" && i.pessoas.length > 0 && <p className="text-xs opacity-80">{i.pessoas.join(" / ")}</p>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </main>
  );
}
