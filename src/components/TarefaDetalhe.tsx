"use client";

import HistoricoRegisto from "@/components/HistoricoRegisto";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { DEPARTAMENTOS, ESTADOS, PRIORIDADES, dataPt, lerDestino, valorDestino, type Tarefa } from "@/lib/tarefas";

type Nota = { id: number; texto: string; criado_em: string; autor: string };
type Log = { id: number; data_hora: string; tipo: string; campo: string | null; anterior: string | null; novo: string | null; utilizador: string };

const campo = "w-full h-9 rounded-lg border border-[#E4E4E0] bg-white px-2 text-sm";
const rotulo = "block text-xs mb-1 text-[#6B6B6B]";

function quando(v: string) {
  const d = new Date(v);
  return `${d.toLocaleDateString("pt-PT")} ${d.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" })}`;
}

function valor(campoNome: string | null, v: string | null) {
  if (!v) return "—";
  return campoNome === "Data de conclusão" ? dataPt(v) : v;
}

export default function TarefaDetalhe({
  t,
  utilizadores,
  meuId,
  onFechar,
  onAlterada,
}: {
  t: Tarefa;
  utilizadores: { id: number; nome: string }[];
  meuId: number | null;
  onFechar: () => void;
  onAlterada: (id: number, parcial: Partial<Tarefa>) => void;
}) {
  const [notas, setNotas] = useState<Nota[]>([]);
  const [log, setLog] = useState<Log[]>([]);
  const [nova, setNova] = useState("");
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    if (!supabase) return;
    const [{ data: n }, { data: l }] = await Promise.all([
      supabase.from("tarefa_notas").select("id, texto, criado_em, autor:utilizadores(nome)").eq("tarefa_id", t.id).order("criado_em"),
      supabase
        .from("tarefa_log")
        .select("id, data_hora, tipo, campo, valor_anterior, valor_novo, utilizador:utilizadores(nome)")
        .eq("tarefa_id", t.id)
        .order("data_hora", { ascending: false }),
    ]);
    setNotas((n ?? []).map((x: any) => ({ id: x.id, texto: x.texto, criado_em: x.criado_em, autor: x.autor?.nome ?? "—" })));
    setLog(
      (l ?? []).map((x: any) => ({
        id: x.id, data_hora: x.data_hora, tipo: x.tipo, campo: x.campo,
        anterior: x.valor_anterior, novo: x.valor_novo, utilizador: x.utilizador?.nome ?? "—",
      }))
    );
  }, [t.id]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function alterar(coluna: string, valorNovo: any, parcial: Partial<Tarefa>) {
    if (!supabase) return;
    setErro("");
    const extra =
      coluna === "estado"
        ? { concluido_em: valorNovo === "Concluída" ? new Date().toISOString() : null, concluido_por: valorNovo === "Concluída" ? meuId : null }
        : {};
    const { error } = await supabase.from("tarefas").update({ [coluna]: valorNovo, ...extra }).eq("id", t.id);
    if (error) return setErro(error.message);
    onAlterada(t.id, parcial);
    carregar();
  }

  async function adicionarNota(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !nova.trim()) return;
    const { error } = await supabase.from("tarefa_notas").insert({ tarefa_id: t.id, autor_id: meuId, texto: nova.trim() });
    if (error) return setErro(error.message);
    setNova("");
    setErro("");
    carregar();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 overflow-auto" onClick={onFechar}>
      <div className="w-full max-w-2xl rounded-xl bg-white p-5 my-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 mb-1">
          <h2 className="text-base font-medium">{t.titulo}</h2>
          <HistoricoRegisto tabela="tarefas" registoId={t.id} className="ml-auto h-8 rounded-lg border border-[#E4E4E0] px-3 text-xs hover:border-brand-400" />
          <button onClick={onFechar} className="h-8 w-8 rounded hover:bg-[#EFEFEC]" aria-label="Fechar">×</button>
        </div>
        <p className="text-xs text-[#6B6B6B] mb-4">
          {t.evento_label ?? "Geral"} · criada por {t.criado_por_nome} em {dataPt(t.criado_em)} · o título não pode ser alterado
        </p>

        <div className="grid grid-cols-2 gap-3 mb-5">
          <div>
            <label className={rotulo}>Estado</label>
            <select className={campo} value={t.estado === "Cancelada" ? "" : t.estado} onChange={(e) => alterar("estado", e.target.value, { estado: e.target.value })}>
              {t.estado === "Cancelada" && <option value="">Cancelada</option>}
              {ESTADOS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className={rotulo}>Prioridade</label>
            <select className={campo} value={t.prioridade} onChange={(e) => alterar("prioridade", e.target.value, { prioridade: e.target.value })}>
              {PRIORIDADES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <div>
            <label className={rotulo}>Atribuída a</label>
            <select
              className={campo}
              value={valorDestino(t)}
              onChange={async (e) => {
                if (!supabase || !e.target.value) return;
                const { coluna, parcial } = lerDestino(e.target.value, utilizadores, t.departamento);
                const { error } = await supabase.from("tarefas").update(coluna).eq("id", t.id);
                if (error) return setErro(error.message);
                onAlterada(t.id, parcial);
                carregar();
              }}
            >
              <optgroup label="Departamento">
                {DEPARTAMENTOS.map((d) => <option key={d} value={`d:${d}`}>Departamento {d}</option>)}
              </optgroup>
              <optgroup label="Pessoa">
                {utilizadores.map((u) => <option key={u.id} value={`u:${u.id}`}>{u.nome}</option>)}
              </optgroup>
            </select>
            {!t.responsavel_id && meuId && (
              <button type="button" className="mt-1 text-xs text-brand-500 hover:underline" onClick={async () => {
                if (!supabase) return;
                const { coluna, parcial } = lerDestino(`u:${meuId}`, utilizadores, t.departamento);
                const { error } = await supabase.from("tarefas").update(coluna).eq("id", t.id);
                if (error) return setErro(error.message);
                onAlterada(t.id, parcial);
                carregar();
              }}>Assumir esta tarefa</button>
            )}
          </div>
          <div>
            <label className={rotulo}>Departamento</label>
            <select className={campo} value={t.departamento ?? ""} onChange={(e) => alterar("departamento", e.target.value || null, { departamento: e.target.value || null })}>
              <option value="">—</option>
              {DEPARTAMENTOS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div>
            <label className={rotulo}>Data de conclusão</label>
            <input type="date" className={campo} value={t.prazo ?? ""} onChange={(e) => alterar("prazo", e.target.value || null, { prazo: e.target.value || null })} />
          </div>
        </div>

        {erro && <p className="text-xs text-red-600 mb-3">{erro}</p>}

        <h3 className="text-sm font-medium mb-2">Notas</h3>
        <div className="space-y-2 mb-3">
          {t.descricao && (
            <div className="rounded-lg bg-[#F6F6F4] p-3 text-sm">
              <p className="whitespace-pre-wrap">{t.descricao}</p>
              <p className="text-[11px] text-[#6B6B6B] mt-1">{t.criado_por_nome} · {dataPt(t.criado_em)} · nota inicial</p>
            </div>
          )}
          {notas.map((n) => (
            <div key={n.id} className="rounded-lg bg-[#F6F6F4] p-3 text-sm">
              <p className="whitespace-pre-wrap">{n.texto}</p>
              <p className="text-[11px] text-[#6B6B6B] mt-1">{n.autor} · {quando(n.criado_em)}</p>
            </div>
          ))}
          {!t.descricao && notas.length === 0 && <p className="text-xs text-[#6B6B6B]">Ainda sem notas.</p>}
        </div>
        <form onSubmit={adicionarNota} className="mb-5">
          <textarea
            rows={2}
            value={nova}
            onChange={(e) => setNova(e.target.value)}
            placeholder="Escrever nota (fica registada e não pode ser apagada)"
            className="w-full rounded-lg border border-[#E4E4E0] px-3 py-2 text-sm"
          />
          <button type="submit" disabled={!nova.trim()} className="mt-2 h-8 rounded-lg bg-brand-500 text-white text-xs font-medium px-3 hover:bg-brand-600 disabled:opacity-50">
            Adicionar nota
          </button>
        </form>

        <h3 className="text-sm font-medium mb-2">Histórico</h3>
        <ul className="space-y-1 max-h-56 overflow-auto text-xs text-[#4A4A4A]">
          {log.filter((l) => l.tipo !== "Nota").map((l) => (
            <li key={l.id}>
              <span className="text-[#6B6B6B]">{quando(l.data_hora)}</span> · <span className="font-medium">{l.utilizador}</span>{" "}
              {l.tipo === "Criação"
                ? "criou a tarefa"
                : l.tipo === "Eliminação"
                ? "eliminou a tarefa"
                : `alterou ${l.campo}: ${valor(l.campo, l.anterior)} → ${valor(l.campo, l.novo)}`}
            </li>
          ))}
          {log.filter((l) => l.tipo === "Nota").map((l) => (
            <li key={`n${l.id}`}>
              <span className="text-[#6B6B6B]">{quando(l.data_hora)}</span> · <span className="font-medium">{l.utilizador}</span> adicionou uma nota
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
