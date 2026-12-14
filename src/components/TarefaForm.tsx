"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { DEPARTAMENTOS, ESTADOS, PRIORIDADES } from "@/lib/tarefas";

type Opcao = { id: number; label: string };

const campo = "w-full h-10 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm";
const rotulo = "block text-xs mb-1 text-[#6B6B6B]";

// Formulário de nova tarefa. Dentro de um evento (pipelineIdFixo) fica logo associada a ele;
// na página de Tarefas escolhe-se "Geral" ou um evento específico.
export default function TarefaForm({
  utilizadores,
  meuId,
  pipelineIdFixo,
  ligacao,
  onCriada,
  onCancelar,
}: {
  utilizadores: { id: number; nome: string }[];
  meuId: number | null;
  pipelineIdFixo?: number;
  ligacao?: { lead_id?: number | null; cliente_id?: number | null; contacto_id?: number | null };
  onCriada: () => void;
  onCancelar?: () => void;
}) {
  const [titulo, setTitulo] = useState("");
  const [notas, setNotas] = useState("");
  const [prazo, setPrazo] = useState("");
  const [responsavel, setResponsavel] = useState("");
  const [departamento, setDepartamento] = useState("");
  const [estado, setEstado] = useState("Por fazer");
  const [prioridade, setPrioridade] = useState("Normal");
  const [erro, setErro] = useState("");
  const [aGuardar, setAGuardar] = useState(false);

  const [tipoEvento, setTipoEvento] = useState<"geral" | "evento">("geral");
  const [pesquisa, setPesquisa] = useState("");
  const [resultados, setResultados] = useState<Opcao[]>([]);
  const [evento, setEvento] = useState<Opcao | null>(null);

  async function procurar(q: string) {
    setPesquisa(q);
    if (!supabase || q.trim().length < 2) {
      setResultados([]);
      return;
    }
    const { data: cl } = await supabase.from("clientes").select("id").ilike("nome", `%${q.trim()}%`).limit(30);
    const ids = (cl ?? []).map((c: any) => c.id);
    if (ids.length === 0) {
      setResultados([]);
      return;
    }
    const lista = ids.join(",");
    const { data } = await supabase
      .from("pipeline")
      .select("id, data, cliente_final:clientes!pipeline_cliente_final_id_fkey(nome)")
      .or(`cliente_final_id.in.(${lista}),cliente_direto_id.in.(${lista})`)
      .order("data", { ascending: false })
      .limit(20);
    setResultados(
      (data ?? []).map((e: any) => ({
        id: e.id,
        label: `${e.cliente_final?.nome ?? "Evento"} · ${String(e.data).slice(0, 10).split("-").reverse().join("/")}`,
      }))
    );
  }

  async function criar(ev: React.FormEvent) {
    ev.preventDefault();
    setErro("");
    if (!supabase) return;
    if (!titulo.trim()) return setErro("Escreve o texto da tarefa.");
    if (!responsavel) return setErro("Escolhe a quem (pessoa ou departamento) atribuis a tarefa.");
    const paraDepartamento = responsavel.startsWith("d:");
    if (!pipelineIdFixo && !ligacao && tipoEvento === "evento" && !evento) return setErro("Escolhe o evento, ou muda para Geral.");
    setAGuardar(true);
    const { error } = await supabase.from("tarefas").insert({
      titulo: titulo.trim(),
      descricao: notas.trim() || null,
      prazo: prazo || null,
      pipeline_id: pipelineIdFixo ?? (tipoEvento === "evento" ? evento!.id : null),
      responsavel_id: paraDepartamento ? null : Number(responsavel.slice(2)),
      departamento: paraDepartamento ? responsavel.slice(2) : departamento || null,
      estado,
      prioridade,
      criado_por: meuId,
      concluido_em: estado === "Concluída" ? new Date().toISOString() : null,
      origem: "Manual",
      ...(ligacao ?? {}),
    });
    setAGuardar(false);
    if (error) return setErro(error.message);
    onCriada();
  }

  return (
    <form onSubmit={criar} className="space-y-3">
      {!pipelineIdFixo && !ligacao && (
        <div>
          <label className={rotulo}>Evento</label>
          <div className="flex gap-2 mb-2">
            {(["geral", "evento"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTipoEvento(t)}
                className={`h-8 rounded-lg border px-3 text-xs ${
                  tipoEvento === t ? "border-brand-400 bg-brand-50 text-brand-600" : "border-[#E4E4E0] bg-white text-[#6B6B6B]"
                }`}
              >
                {t === "geral" ? "Geral / sem evento" : "Evento específico"}
              </button>
            ))}
          </div>
          {tipoEvento === "evento" &&
            (evento ? (
              <div className="flex items-center gap-2 text-sm">
                <span className="rounded-lg bg-[#F6F6F4] px-3 py-2">{evento.label}</span>
                <button type="button" className="text-xs text-brand-500 hover:underline" onClick={() => setEvento(null)}>
                  Mudar
                </button>
              </div>
            ) : (
              <div className="relative">
                <input className={campo} placeholder="Pesquisa pelo nome do cliente" value={pesquisa} onChange={(e) => procurar(e.target.value)} />
                {resultados.length > 0 && (
                  <ul className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-[#E4E4E0] bg-white shadow-lg text-sm">
                    {resultados.map((r) => (
                      <li key={r.id}>
                        <button type="button" className="w-full text-left px-3 py-2 hover:bg-[#FAFAF8]" onClick={() => { setEvento(r); setResultados([]); }}>
                          {r.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
        </div>
      )}

      <div>
        <label className={rotulo}>Tarefa *</label>
        <input className={campo} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="O que é preciso fazer" />
      </div>
      <div>
        <label className={rotulo}>Notas da tarefa</label>
        <textarea className="w-full rounded-lg border border-[#E4E4E0] px-3 py-2 text-sm" rows={3} value={notas} onChange={(e) => setNotas(e.target.value)} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={rotulo}>Atribuir a *</label>
          <select className={campo} value={responsavel} onChange={(e) => setResponsavel(e.target.value)}>
            <option value="">Escolhe…</option>
            <optgroup label="Departamento (todas as pessoas do grupo)">
              {DEPARTAMENTOS.map((d) => <option key={d} value={`d:${d}`}>Departamento {d}</option>)}
            </optgroup>
            <optgroup label="Pessoa">
              {utilizadores.map((u) => <option key={u.id} value={`u:${u.id}`}>{u.nome}</option>)}
            </optgroup>
          </select>
        </div>
        <div>
          <label className={rotulo}>Departamento</label>
          <select className={campo} value={responsavel.startsWith("d:") ? responsavel.slice(2) : departamento} disabled={responsavel.startsWith("d:")} onChange={(e) => setDepartamento(e.target.value)}>
            <option value="">—</option>
            {DEPARTAMENTOS.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <div>
          <label className={rotulo}>Data de conclusão</label>
          <input type="date" className={campo} value={prazo} onChange={(e) => setPrazo(e.target.value)} />
        </div>
        <div>
          <label className={rotulo}>Prioridade</label>
          <select className={campo} value={prioridade} onChange={(e) => setPrioridade(e.target.value)}>
            {PRIORIDADES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div>
          <label className={rotulo}>Estado</label>
          <select className={campo} value={estado} onChange={(e) => setEstado(e.target.value)}>
            {ESTADOS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>

      {erro && <p className="text-xs text-red-600">{erro}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={aGuardar} className="h-9 rounded-lg bg-brand-500 text-white text-xs font-medium px-4 hover:bg-brand-600 disabled:opacity-60">
          {aGuardar ? "A guardar…" : "Criar tarefa"}
        </button>
        {onCancelar && (
          <button type="button" onClick={onCancelar} className="h-9 rounded-lg border border-[#E4E4E0] text-xs px-4">
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
