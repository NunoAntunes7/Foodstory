"use client";

import { useState } from "react";
import Link from "next/link";
import TarefaDetalhe from "@/components/TarefaDetalhe";
import { supabase } from "@/lib/supabaseClient";
import { abrirEmNovoSeparador } from "@/lib/tabs";
import { ESTADOS, DEPARTAMENTOS, dataPt, lerDestino, valorDestino, type Tarefa } from "@/lib/tarefas";

const COR_PRIORIDADE: Record<string, string> = {
  Normal: "bg-[#EFEFEC] text-[#6B6B6B]",
  Elevada: "bg-orange-100 text-orange-800",
  Urgente: "bg-red-100 text-red-700",
};
const COR_ESTADO: Record<string, string> = {
  "Por fazer": "bg-[#EFEFEC] text-[#4A4A4A]",
  "Em curso": "bg-blue-100 text-blue-800",
  "A aguardar": "bg-yellow-100 text-yellow-800",
  Bloqueada: "bg-red-100 text-red-700",
  "Concluída": "bg-green-100 text-green-800",
  Cancelada: "bg-[#EFEFEC] text-[#A3A3A3]",
};

export default function TarefaCard({
  t,
  utilizadores,
  meuId,
  mostrarEvento,
  onAlterada,
}: {
  t: Tarefa;
  utilizadores: { id: number; nome: string }[];
  meuId: number | null;
  mostrarEvento: boolean;
  onAlterada: (id: number, parcial: Partial<Tarefa>) => void;
}) {
  const [aberto, setAberto] = useState(false);

  async function mudarEstado(estado: string) {
    if (!supabase) return;
    const concluida = estado === "Concluída";
    await supabase
      .from("tarefas")
      .update({
        estado,
        concluido_em: concluida ? new Date().toISOString() : null,
        concluido_por: concluida ? meuId : null,
      })
      .eq("id", t.id);
    onAlterada(t.id, { estado });
  }
  async function mudarPrazo(prazo: string) {
    if (!supabase) return;
    await supabase.from("tarefas").update({ prazo: prazo || null }).eq("id", t.id);
    onAlterada(t.id, { prazo: prazo || null });
  }
  async function reatribuir(valor: string) {
    if (!supabase || !valor) return;
    const { coluna, parcial } = lerDestino(valor, utilizadores, t.departamento);
    await supabase.from("tarefas").update(coluna).eq("id", t.id);
    onAlterada(t.id, parcial);
  }

  const caminho = `/pipeline/${t.pipeline_id}/editar`;
  const fechada = t.estado === "Concluída" || t.estado === "Cancelada";

  return (
    <div className="rounded-xl border border-[#E4E4E0] bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <button onClick={() => setAberto(true)} className={`font-medium text-sm text-left hover:underline ${fechada ? "line-through opacity-60" : ""}`}>{t.titulo}</button>
          {t.descricao && <p className="text-sm text-[#6B6B6B] mt-1 whitespace-pre-wrap">{t.descricao}</p>}
          <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-xs text-[#6B6B6B]">
            {mostrarEvento &&
              (t.evento_label ? (
                <Link
                  href={caminho}
                  title="Ctrl+clique abre num novo separador"
                  onClick={(ev) => {
                    if ((ev.ctrlKey || ev.metaKey || ev.shiftKey) && abrirEmNovoSeparador(caminho)) ev.preventDefault();
                  }}
                  className="text-brand-500 hover:underline"
                >
                  {t.evento_label}
                </Link>
              ) : (
                <span>Geral</span>
              ))}
            <span>De {t.criado_por_nome}</span>
            <span>Para {t.responsavel_nome}</span>
            {t.departamento && <span>{t.departamento}</span>}
            {t.prazo && <span>Conclusão {dataPt(t.prazo)}</span>}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <span className={`rounded-full px-2 py-1 text-xs font-medium ${COR_ESTADO[t.estado] ?? ""}`}>{t.estado}</span>
          {t.prioridade !== "Normal" && (
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${COR_PRIORIDADE[t.prioridade]}`}>{t.prioridade}</span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-[#EFEFEC]">
        <select value={t.estado === "Cancelada" ? "" : t.estado} onChange={(e) => mudarEstado(e.target.value)} className="h-8 rounded-lg border border-[#E4E4E0] px-2 text-xs" title="Estado">
          {t.estado === "Cancelada" && <option value="">Cancelada</option>}
          {ESTADOS.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <input type="date" value={t.prazo ?? ""} onChange={(e) => mudarPrazo(e.target.value)} title="Data de conclusão" className="h-8 rounded-lg border border-[#E4E4E0] px-2 text-xs" />
        <select value={valorDestino(t)} onChange={(e) => reatribuir(e.target.value)} className="h-8 rounded-lg border border-[#E4E4E0] px-2 text-xs" title="Atribuído a">
          <optgroup label="Departamento">
            {DEPARTAMENTOS.map((d) => <option key={d} value={`d:${d}`}>Para Departamento {d}</option>)}
          </optgroup>
          <optgroup label="Pessoa">
            {utilizadores.map((u) => <option key={u.id} value={`u:${u.id}`}>Para {u.nome}</option>)}
          </optgroup>
        </select>
        {!t.responsavel_id && meuId && !fechada && (
          <button onClick={() => reatribuir(`u:${meuId}`)} className="h-8 rounded-lg bg-brand-500 text-white px-3 text-xs font-medium hover:bg-brand-600">
            Assumir
          </button>
        )}
        {t.lead_id && (
          <Link
            href={`/leads/${t.lead_id}`}
            onClick={(ev) => {
              if ((ev.ctrlKey || ev.metaKey || ev.shiftKey) && abrirEmNovoSeparador(`/leads/${t.lead_id}`)) ev.preventDefault();
            }}
            className="h-8 rounded-lg bg-brand-500 text-white px-3 text-xs font-medium flex items-center hover:bg-brand-600"
          >
            Abrir lead
          </Link>
        )}
        {t.pipeline_id && t.titulo.startsWith("Criar CS") && (
          <Link
            href={`/pipeline/${t.pipeline_id}/cs`}
            onClick={(ev) => {
              if ((ev.ctrlKey || ev.metaKey || ev.shiftKey) && abrirEmNovoSeparador(`/pipeline/${t.pipeline_id}/cs`)) ev.preventDefault();
            }}
            className="h-8 rounded-lg bg-brand-500 text-white px-3 text-xs font-medium flex items-center hover:bg-brand-600"
          >
            Abrir CS
          </Link>
        )}
        {t.pipeline_id && (t.titulo.startsWith("Criar Lista de Material") || t.titulo.startsWith("Aprovar empréstimo")) && (
          <Link
            href={`/pipeline/${t.pipeline_id}/material`}
            onClick={(ev) => {
              if ((ev.ctrlKey || ev.metaKey || ev.shiftKey) && abrirEmNovoSeparador(`/pipeline/${t.pipeline_id}/material`)) ev.preventDefault();
            }}
            className="h-8 rounded-lg bg-brand-500 text-white px-3 text-xs font-medium flex items-center hover:bg-brand-600"
          >
            Abrir Lista de Material
          </Link>
        )}
        <button onClick={() => setAberto(true)} className="h-8 rounded-lg border border-[#E4E4E0] px-3 text-xs hover:border-brand-400 ml-auto">
          Detalhe
        </button>
      </div>
      {aberto && (
        <TarefaDetalhe t={t} utilizadores={utilizadores} meuId={meuId} onFechar={() => setAberto(false)} onAlterada={onAlterada} />
      )}
    </div>
  );
}
