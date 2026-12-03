"use client";

import { filtroDepartamentos, gruposDe } from "@/lib/grupos";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { DEPARTAMENTOS, ESTADOS, PRIORIDADES, SELECT_TAREFA, aberta, mapearTarefa, type Tarefa } from "@/lib/tarefas";
import TarefaForm from "@/components/TarefaForm";
import TarefaCard from "@/components/TarefaCard";

type Aba = "recebidas" | "enviadas" | "todas";

const sel = "h-9 rounded-lg border border-[#E4E4E0] bg-white px-2 text-sm";

export default function TarefasPage() {
  const router = useRouter();
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState("");
  const [meuId, setMeuId] = useState<number | null>(null);
  const [ehDirecao, setEhDirecao] = useState(false);
  const [meusGrupos, setMeusGrupos] = useState<string[]>([]);
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [utilizadores, setUtilizadores] = useState<{ id: number; nome: string }[]>([]);
  const [aba, setAba] = useState<Aba>("recebidas");
  const [aCriar, setACriar] = useState(false);

  const [fEstado, setFEstado] = useState("Abertas");
  const [fPrioridade, setFPrioridade] = useState("Todas");
  const [fDepartamento, setFDepartamento] = useState("Todos");
  const [fPessoa, setFPessoa] = useState("Todas");

  const carregar = useCallback(
    async (todas: boolean, id: number, grupos: string[]) => {
      if (!supabase) return;
      const lista: any[] = [];
      for (let pagina = 0; ; pagina++) {
        let q = supabase.from("tarefas").select(SELECT_TAREFA).order("criado_em", { ascending: false });
        if (!todas) {
          // as minhas, as que criei, e as atribuídas ao meu departamento que ainda ninguém assumiu
          const dep = filtroDepartamentos(grupos);
          q = q.or(`responsavel_id.eq.${id},criado_por.eq.${id}${dep}`);
        }
        const { data, error } = await q.range(pagina * 1000, pagina * 1000 + 999);
        if (error) {
          setErro(error.message);
          return;
        }
        lista.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      setTarefas(lista.map(mapearTarefa));
    },
    []
  );

  useEffect(() => {
    async function iniciar() {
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
      const { data: eu } = await supabase
        .from("utilizadores")
        .select("id")
        .eq("auth_user_id", sessao.session.user.id)
        .maybeSingle();
      if (!eu) {
        setErro("Não foi possível identificar o teu utilizador.");
        setCarregado(true);
        return;
      }
      setMeuId((eu as any).id);
      // O grupo só existe depois de correr grupos_utilizadores.sql; sem ele ninguém é Direção.
      const { data: g } = await supabase.from("utilizadores").select("grupos, grupo").eq("id", (eu as any).id).maybeSingle();
      const grupos = gruposDe(g as any);
      const direcao = grupos.includes("Direção");
      setEhDirecao(direcao);
      setMeusGrupos(grupos);

      const { data: utils } = await supabase.from("utilizadores").select("id, nome").eq("estado_conta", "Ativo").order("nome");
      setUtilizadores(utils ?? []);
      await carregar(direcao, (eu as any).id, grupos);
      setCarregado(true);
    }
    iniciar();
  }, [router, carregar]);

  // Recebida = atribuída a mim, ou ao meu departamento e ainda por assumir.
  const recebida = useCallback(
    (t: Tarefa) => t.responsavel_id === meuId || (t.responsavel_id === null && !!t.departamento && meusGrupos.includes(t.departamento)),
    [meuId, meusGrupos]
  );

  const baseAba = useMemo(() => {
    if (aba === "recebidas") return tarefas.filter(recebida);
    if (aba === "enviadas") return tarefas.filter((t) => t.criado_por_id === meuId);
    return tarefas;
  }, [tarefas, aba, meuId, recebida]);

  const lista = useMemo(
    () =>
      baseAba
        .filter((t) => {
          if (fEstado === "Abertas" ? !aberta(t) : fEstado !== "Todas" && t.estado !== fEstado) return false;
          if (fPrioridade !== "Todas" && t.prioridade !== fPrioridade) return false;
          if (fDepartamento !== "Todos" && t.departamento !== fDepartamento) return false;
          if (aba === "todas" && fPessoa !== "Todas" && t.responsavel_nome !== fPessoa && t.criado_por_nome !== fPessoa) return false;
          return true;
        })
        .sort((a, b) => {
          const peso: Record<string, number> = { Urgente: 0, Elevada: 1, Normal: 2 };
          return (peso[a.prioridade] ?? 2) - (peso[b.prioridade] ?? 2) || (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999");
        }),
    [baseAba, fEstado, fPrioridade, fDepartamento, fPessoa, aba]
  );

  const contar = (f: (t: Tarefa) => boolean) => tarefas.filter((t) => aberta(t) && f(t)).length;

  function alterada(id: number, p: Partial<Tarefa>) {
    setTarefas((prev) => prev.map((t) => (t.id === id ? { ...t, ...p } : t)));
  }

  const abas: { chave: Aba; texto: string; n: number }[] = [
    { chave: "recebidas", texto: "Recebidas", n: contar(recebida) },
    { chave: "enviadas", texto: "Enviadas", n: contar((t) => t.criado_por_id === meuId) },
    ...(ehDirecao ? [{ chave: "todas" as Aba, texto: "Todas", n: contar(() => true) }] : []),
  ];

  if (!carregado) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-8">
        <p className="text-sm text-[#6B6B6B]">A carregar…</p>
      </main>
    );
  }

  return (
    <main className="max-w-4xl mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <Link href="/" className="text-xs text-[#6B6B6B] hover:underline">← Início</Link>
          <h1 className="text-xl font-medium mt-1">Tarefas</h1>
        </div>
        <button
          onClick={() => setACriar((v) => !v)}
          className="rounded-lg bg-brand-500 text-white text-sm font-medium px-4 h-9 hover:bg-brand-600"
        >
          {aCriar ? "Fechar" : "+ Nova tarefa"}
        </button>
      </div>

      {erro && <p className="text-sm text-red-600 mb-4">{erro}</p>}

      {aCriar && meuId && (
        <div className="rounded-xl border border-[#E4E4E0] bg-white p-5 mb-6">
          <TarefaForm
            utilizadores={utilizadores}
            meuId={meuId}
            onCriada={() => {
              setACriar(false);
              carregar(ehDirecao, meuId, meusGrupos);
            }}
            onCancelar={() => setACriar(false)}
          />
        </div>
      )}

      <div className="flex gap-1 mb-3">
        {abas.map((a) => (
          <button
            key={a.chave}
            onClick={() => setAba(a.chave)}
            className={`h-9 rounded-lg border px-3 text-xs font-medium ${
              aba === a.chave ? "border-brand-400 bg-brand-50 text-brand-600" : "border-[#E4E4E0] bg-white text-[#6B6B6B]"
            }`}
          >
            {a.texto} ({a.n})
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        <select className={sel} value={fEstado} onChange={(e) => setFEstado(e.target.value)}>
          <option value="Abertas">Estado: abertas</option>
          <option value="Todas">Estado: todos</option>
          {ESTADOS.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className={sel} value={fPrioridade} onChange={(e) => setFPrioridade(e.target.value)}>
          <option value="Todas">Prioridade: todas</option>
          {PRIORIDADES.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <select className={sel} value={fDepartamento} onChange={(e) => setFDepartamento(e.target.value)}>
          <option value="Todos">Departamento: todos</option>
          {DEPARTAMENTOS.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        {aba === "todas" && (
          <select className={sel} value={fPessoa} onChange={(e) => setFPessoa(e.target.value)}>
            <option value="Todas">Pessoa: todas</option>
            {utilizadores.map((u) => <option key={u.id} value={u.nome}>{u.nome}</option>)}
          </select>
        )}
      </div>

      <div className="space-y-3">
        {lista.length === 0 && <p className="text-sm text-[#6B6B6B] text-center py-8">Sem tarefas para mostrar.</p>}
        {lista.map((t) => (
          <TarefaCard key={t.id} t={t} utilizadores={utilizadores} meuId={meuId} mostrarEvento onAlterada={alterada} />
        ))}
      </div>
    </main>
  );
}
