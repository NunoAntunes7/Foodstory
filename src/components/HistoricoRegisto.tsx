"use client";

import { gruposDe } from "@/lib/grupos";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";

type Extra = { tabela: string; prefixo?: string; registo?: string; rotulo: string };
type Linha = { id: number; criado_em: string; utilizador_nome: string | null; tabela: string; registo_id: string | null; operacao: string; alteracoes: Record<string, any> };

function v(x: any) {
  if (x === null || x === undefined || x === "") return "(vazio)";
  return typeof x === "object" ? JSON.stringify(x) : String(x);
}

// Botão «Histórico» que mostra, só à Direção, as alterações de um registo.
export default function HistoricoRegisto({
  tabela, registoId, extras = [], className = "", filtros = [], descrever,
}: {
  tabela: string;
  registoId: number | string;
  extras?: Extra[]; // outras tabelas ligadas (ex.: stock do artigo)
  className?: string;
  filtros?: string[]; // condições PostgREST adicionais, ex.: "and(tabela.eq.x,registo_id.in.(1,2))"
  descrever?: (l: Linha) => string | null; // texto à medida para algumas linhas
}) {
  const [direcao, setDirecao] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    (async () => {
      if (!supabase) return;
      const { data: s } = await supabase.auth.getSession();
      if (!s.session) return;
      const { data } = await supabase.from("utilizadores").select("grupos, grupo").eq("auth_user_id", s.session.user.id).maybeSingle();
      setDirecao(gruposDe(data as any).includes("Direção"));
    })();
  }, []);

  async function abrir() {
    setAberto(true);
    setLinhas(null);
    if (!supabase) return;
    const filtrosBase = [`and(tabela.eq.${tabela},registo_id.eq.${registoId})`];
    extras.forEach((e) => {
      if (e.prefixo) filtrosBase.push(`and(tabela.eq.${e.tabela},registo_id.like.${e.prefixo}*)`);
      else if (e.registo) filtrosBase.push(`and(tabela.eq.${e.tabela},registo_id.eq.${e.registo})`);
    });
    const todos = [...filtrosBase, ...filtros];
    const { data, error } = await supabase.from("audit_log").select("*").or(todos.join(",")).order("criado_em", { ascending: false }).limit(200);
    if (error) setErro(error.message);
    else setLinhas((data as Linha[]) ?? []);
  }

  if (!direcao) return null;
  const rotuloDe = (t: string) => extras.find((e) => e.tabela === t)?.rotulo;

  return (
    <>
      <button type="button" onClick={abrir} className={className || "h-9 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm hover:border-brand-400"}>
        Histórico
      </button>
      {aberto && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center bg-black/40 p-4 overflow-auto" onClick={() => setAberto(false)}>
          <div className="w-full max-w-xl rounded-xl bg-white p-5 my-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-medium">Histórico de alterações</h2>
              <button onClick={() => setAberto(false)} className="h-8 w-8 rounded hover:bg-[#EFEFEC]" aria-label="Fechar">×</button>
            </div>
            {erro && <p className="text-sm text-red-600">{erro}</p>}
            {!linhas && !erro && <p className="text-sm text-[#6B6B6B]">A carregar…</p>}
            {linhas && linhas.length === 0 && <p className="text-sm text-[#6B6B6B]">Sem alterações registadas para este registo.</p>}
            <ul className="space-y-3">
              {(linhas ?? []).map((l) => {
                const campos = Object.entries(l.alteracoes ?? {});
                const extra = l.tabela !== tabela ? rotuloDe(l.tabela) : null;
                return (
                  <li key={l.id} className="border-l-2 border-brand-400 pl-3">
                    <p className="text-xs text-[#6B6B6B]">
                      {new Date(l.criado_em).toLocaleString("pt-PT")} · <span className="font-medium text-[#1F1F1F]">{l.utilizador_nome ?? "—"}</span>
                      {" · "}{l.operacao === "INSERT" ? "criou" : l.operacao === "DELETE" ? "eliminou" : "alterou"}
                      {extra ? ` (${extra})` : ""}
                    </p>
                    {descrever && descrever(l) ? (
                      <p className="text-sm">{descrever(l)}</p>
                    ) : l.operacao === "UPDATE" ? (
                      campos.map(([c, d]) => (
                        <p key={c} className="text-sm break-words">
                          <span className="font-medium">{c.replace(/_/g, " ")}:</span>{" "}
                          <span className="text-[#6B6B6B]">{v(d?.de)}</span> → {v(d?.para)}
                        </p>
                      ))
                    ) : (
                      <p className="text-xs text-[#6B6B6B]">{campos.length} campos {l.operacao === "INSERT" ? "preenchidos" : "removidos"}.</p>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
