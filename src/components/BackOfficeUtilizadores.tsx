"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { GRUPOS, gruposDe } from "@/lib/grupos";

type U = { id: number; nome: string; email: string; telemovel: string | null; empresa: string | null; estado_conta: string; grupos: string[] };

const inp = "h-9 rounded-lg border border-[#E7E6F0] bg-white px-2 text-sm w-full";
const EMPRESAS = ["Foodstory", "Vandelli", "Regium"];

export default function BackOfficeUtilizadores() {
  const [lista, setLista] = useState<U[]>([]);
  const [euDirecao, setEuDirecao] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [rascunho, setRascunho] = useState<Record<number, Partial<U>>>({});

  const carregar = useCallback(async () => {
    if (!supabase) return;
    const { data: s } = await supabase.auth.getSession();
    const { data: eu } = await supabase.from("utilizadores").select("grupos, grupo").eq("auth_user_id", s.session?.user.id ?? "").maybeSingle();
    setEuDirecao(gruposDe(eu as any).includes("Direção"));
    const { data, error } = await supabase
      .from("utilizadores").select("id, nome, email, telemovel, empresa, estado_conta, grupos, grupo").order("nome");
    if (error) return setErro(error.message + " (o ficheiro utilizadores_grupos.sql já foi corrido?)");
    setLista(((data as any[]) ?? []).map((u) => ({ ...u, grupos: gruposDe(u) })));
    setRascunho({});
    setErro("");
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const valor = <K extends keyof U>(u: U, k: K): U[K] => (rascunho[u.id]?.[k] ?? u[k]) as U[K];
  const mudar = (u: U, p: Partial<U>) => setRascunho((r) => ({ ...r, [u.id]: { ...r[u.id], ...p } }));

  async function guardar(u: U) {
    if (!supabase) return;
    const r = rascunho[u.id];
    if (!r) return;
    const dados: any = {};
    if (r.telemovel !== undefined) dados.telemovel = (r.telemovel ?? "").trim() || null;
    if (r.email !== undefined) dados.email = (r.email ?? "").trim();
    if (r.empresa !== undefined) dados.empresa = r.empresa || null;
    if (r.grupos !== undefined) dados.grupos = r.grupos;
    if (dados.email === "") return setErro("O email não pode ficar vazio.");
    const { error } = await supabase.from("utilizadores").update(dados).eq("id", u.id);
    if (error) return setErro(error.code === "23505" ? "Esse email já está a ser usado por outro utilizador." : error.message);
    setAviso(`${u.nome} guardado.`);
    carregar();
  }

  return (
    <div className="rounded-xl border border-[#E7E6F0] bg-white p-4">
      <p className="text-xs text-[#6B6B76] mb-3">
        Cada pessoa pode ter vários grupos (ex.: Operações e Direção). Os grupos determinam as tarefas de departamento que recebe e o que pode alterar.
        O email aqui é o contacto da pessoa; o email de acesso à conta gere-se no Supabase (Authentication).
        {!euDirecao && " Só a Direção pode alterar grupos e empresa."}
      </p>
      {erro && <p className="text-sm text-red-600 mb-2">{erro}</p>}
      {aviso && !erro && <p className="text-sm text-green-700 mb-2">{aviso}</p>}
      <div className="overflow-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-[#6B6B76] text-left">
            <tr><th className="p-2">Nome</th><th className="p-2">Email</th><th className="p-2">Telemóvel</th><th className="p-2">Empresa</th><th className="p-2">Grupos</th><th className="p-2"></th></tr>
          </thead>
          <tbody>
            {lista.map((u) => (
              <tr key={u.id} className="border-t border-[#F1F0F7] align-top">
                <td className="p-2 font-medium whitespace-nowrap">{u.nome}</td>
                <td className="p-2 min-w-[200px]"><input className={inp} value={valor(u, "email")} onChange={(e) => mudar(u, { email: e.target.value })} /></td>
                <td className="p-2 min-w-[130px]"><input className={inp} inputMode="tel" placeholder="+351 …" value={valor(u, "telemovel") ?? ""} onChange={(e) => mudar(u, { telemovel: e.target.value })} /></td>
                <td className="p-2">
                  <select className={inp} disabled={!euDirecao} value={valor(u, "empresa") ?? ""} onChange={(e) => mudar(u, { empresa: e.target.value })}>
                    <option value="">—</option>
                    {EMPRESAS.map((e) => <option key={e}>{e}</option>)}
                  </select>
                </td>
                <td className="p-2">
                  <div className="flex flex-wrap gap-x-3 gap-y-1">
                    {GRUPOS.map((g) => (
                      <label key={g} className="text-xs flex items-center gap-1 whitespace-nowrap">
                        <input
                          type="checkbox" disabled={!euDirecao} checked={valor(u, "grupos").includes(g)}
                          onChange={(e) => mudar(u, { grupos: e.target.checked ? [...valor(u, "grupos"), g] : valor(u, "grupos").filter((x) => x !== g) })}
                        />
                        {g}
                      </label>
                    ))}
                  </div>
                </td>
                <td className="p-2">
                  {rascunho[u.id] && <button onClick={() => guardar(u)} className="h-8 rounded-lg bg-brand-500 text-white text-xs font-medium px-3 hover:bg-brand-600">Guardar</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
