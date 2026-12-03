"use client";

import { gruposDe } from "@/lib/grupos";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";

type Linha = {
  id: number;
  criado_em: string;
  utilizador_id: number | null;
  utilizador_nome: string | null;
  tabela: string;
  registo_id: string | null;
  operacao: "INSERT" | "UPDATE" | "DELETE";
  alteracoes: Record<string, any>;
};

const POR_PAGINA = 100;
const sel = "h-9 rounded-lg border border-[#E4E4E0] bg-white px-2 text-sm";
const OP: Record<string, { texto: string; cor: string }> = {
  INSERT: { texto: "Criado", cor: "bg-green-50 text-green-700" },
  UPDATE: { texto: "Alterado", cor: "bg-amber-50 text-amber-700" },
  DELETE: { texto: "Eliminado", cor: "bg-red-50 text-red-700" },
};

function valor(v: any): string {
  if (v === null || v === undefined) return "(vazio)";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

export default function AuditoriaPage() {
  const router = useRouter();
  const [carregado, setCarregado] = useState(false);
  const [direcao, setDirecao] = useState(false);
  const [erro, setErro] = useState("");
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(0);
  const [tabelas, setTabelas] = useState<string[]>([]);
  const [utilizadores, setUtilizadores] = useState<{ id: number; nome: string }[]>([]);
  const [fTabela, setFTabela] = useState("");
  const [fUser, setFUser] = useState("");
  const [fOp, setFOp] = useState("");
  const [fDe, setFDe] = useState("");
  const [fAte, setFAte] = useState("");
  const [fRegisto, setFRegisto] = useState("");
  const [aberta, setAberta] = useState<number | null>(null);

  const carregar = useCallback(async () => {
    if (!supabase) return;
    let q = supabase.from("audit_log").select("*", { count: "exact" }).order("criado_em", { ascending: false });
    if (fTabela) q = q.eq("tabela", fTabela);
    if (fUser) q = q.eq("utilizador_id", Number(fUser));
    if (fOp) q = q.eq("operacao", fOp);
    if (fRegisto.trim()) q = q.eq("registo_id", fRegisto.trim());
    if (fDe) q = q.gte("criado_em", new Date(`${fDe}T00:00:00`).toISOString());
    if (fAte) q = q.lte("criado_em", new Date(`${fAte}T23:59:59`).toISOString());
    const { data, count, error } = await q.range(pagina * POR_PAGINA, pagina * POR_PAGINA + POR_PAGINA - 1);
    if (error) {
      setErro(error.message + " (o ficheiro auditoria.sql já foi corrido no Supabase?)");
      return;
    }
    setErro("");
    setLinhas((data as Linha[]) ?? []);
    setTotal(count ?? 0);
  }, [fTabela, fUser, fOp, fDe, fAte, fRegisto, pagina]);

  useEffect(() => {
    async function iniciar() {
      if (!supabase) return;
      const { data: sessao } = await supabase.auth.getSession();
      if (!sessao.session) return router.push("/login");
      const { data: eu } = await supabase.from("utilizadores").select("grupos, grupo").eq("auth_user_id", sessao.session.user.id).maybeSingle();
      const ok = gruposDe(eu as any).includes("Direção");
      setDirecao(ok);
      if (ok) {
        const { data: u } = await supabase.from("utilizadores").select("id, nome").order("nome");
        setUtilizadores(u ?? []);
        const { data: t } = await supabase.rpc("audit_tabelas");
        setTabelas((t as string[]) ?? []);
      }
      setCarregado(true);
    }
    iniciar();
  }, [router]);

  useEffect(() => {
    if (!direcao) return;
    carregar();
    // O separador fica aberto enquanto se trabalha noutros: atualiza sozinho.
    const intervalo = setInterval(carregar, 20000);
    const aoVoltar = () => {
      if (document.visibilityState === "visible") carregar();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener("focus", aoVoltar);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", aoVoltar);
      window.removeEventListener("focus", aoVoltar);
    };
  }, [direcao, carregar]);

  function filtrar(fn: () => void) {
    fn();
    setPagina(0);
  }

  if (!carregado) return <main className="max-w-6xl mx-auto px-4 py-8"><p className="text-sm text-[#6B6B6B]">A carregar…</p></main>;
  if (!direcao)
    return (
      <main className="max-w-3xl mx-auto px-4 py-8">
        <h1 className="text-xl font-medium mb-2">Registo de alterações</h1>
        <p className="text-sm text-[#6B6B6B]">Esta área está disponível apenas para a Direção.</p>
      </main>
    );

  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  return (
    <main className="max-w-6xl mx-auto px-4 py-6">
      <h1 className="text-2xl font-medium">Registo de alterações</h1>
      <p className="text-sm text-[#6B6B6B] mb-4">Quem alterou o quê e quando, em todos os dados da aplicação. Não pode ser editado nem apagado.</p>

      <div className="flex flex-wrap gap-2 mb-3">
        <select className={sel} value={fTabela} onChange={(e) => filtrar(() => setFTabela(e.target.value))}>
          <option value="">Tabela: todas</option>
          {tabelas.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select className={sel} value={fUser} onChange={(e) => filtrar(() => setFUser(e.target.value))}>
          <option value="">Utilizador: todos</option>
          {utilizadores.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
        </select>
        <select className={sel} value={fOp} onChange={(e) => filtrar(() => setFOp(e.target.value))}>
          <option value="">Ação: todas</option>
          <option value="INSERT">Criado</option>
          <option value="UPDATE">Alterado</option>
          <option value="DELETE">Eliminado</option>
        </select>
        <input className={`${sel} w-28`} placeholder="Nº registo" value={fRegisto} onChange={(e) => filtrar(() => setFRegisto(e.target.value))} />
        <label className="text-xs text-[#6B6B6B] flex items-center gap-1">De <input type="date" className={sel} value={fDe} onChange={(e) => filtrar(() => setFDe(e.target.value))} /></label>
        <label className="text-xs text-[#6B6B6B] flex items-center gap-1">Até <input type="date" className={sel} value={fAte} onChange={(e) => filtrar(() => setFAte(e.target.value))} /></label>
        <button onClick={carregar} className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm hover:border-brand-400">Atualizar</button>
        <span className="text-xs text-[#6B6B6B] ml-auto self-center">{total} registos</span>
      </div>

      {erro && <p className="text-sm text-red-600 mb-3">{erro}</p>}

      <div className="rounded-xl border border-[#E4E4E0] bg-white overflow-auto">
        <table className="w-full text-sm">
          <thead className="bg-[#FAFAF8] text-xs text-[#6B6B6B] text-left">
            <tr><th className="p-2">Data/hora</th><th className="p-2">Utilizador</th><th className="p-2">Ação</th><th className="p-2">Tabela</th><th className="p-2">Registo</th><th className="p-2">O que mudou</th></tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const campos = Object.entries(l.alteracoes ?? {});
              const mostrar = aberta === l.id ? campos : campos.slice(0, 2);
              return (
                <tr key={l.id} className="border-t border-[#EFEFEC] align-top cursor-pointer hover:bg-[#FAFAF8]" onClick={() => setAberta(aberta === l.id ? null : l.id)}>
                  <td className="p-2 whitespace-nowrap text-xs">{new Date(l.criado_em).toLocaleString("pt-PT")}</td>
                  <td className="p-2">{l.utilizador_nome ?? "—"}</td>
                  <td className="p-2"><span className={`text-xs rounded px-2 py-0.5 ${OP[l.operacao].cor}`}>{OP[l.operacao].texto}</span></td>
                  <td className="p-2 text-xs">{l.tabela}</td>
                  <td className="p-2 text-xs">{l.registo_id ?? "—"}</td>
                  <td className="p-2 text-xs">
                    {mostrar.map(([campo, v]) => (
                      <div key={campo} className="break-words">
                        <span className="font-medium">{campo}</span>:{" "}
                        {l.operacao === "UPDATE" ? (
                          <><span className="text-[#6B6B6B]">{valor(v?.de)}</span> → {valor(v?.para)}</>
                        ) : (
                          <span className="text-[#6B6B6B]">{valor(v)}</span>
                        )}
                      </div>
                    ))}
                    {campos.length > mostrar.length && <span className="text-[#6B6B6B]">+{campos.length - mostrar.length} campos (clicar para ver)</span>}
                  </td>
                </tr>
              );
            })}
            {linhas.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-[#6B6B6B]">Sem alterações registadas.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between mt-3 text-sm">
        <button disabled={pagina === 0} onClick={() => setPagina(pagina - 1)} className="h-9 rounded-lg border border-[#E4E4E0] px-3 disabled:opacity-40">← Anterior</button>
        <span className="text-xs text-[#6B6B6B]">Página {pagina + 1} de {paginas}</span>
        <button disabled={pagina + 1 >= paginas} onClick={() => setPagina(pagina + 1)} className="h-9 rounded-lg border border-[#E4E4E0] px-3 disabled:opacity-40">Seguinte →</button>
      </div>
    </main>
  );
}
