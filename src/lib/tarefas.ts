export const ESTADOS = ["Por fazer", "Em curso", "A aguardar", "Bloqueada", "Concluída"] as const;
export const PRIORIDADES = ["Normal", "Elevada", "Urgente"] as const;
export const DEPARTAMENTOS = ["Comercial", "Operações", "Financeira", "Direção"] as const;

export type Tarefa = {
  id: number;
  titulo: string;
  descricao: string | null;
  prazo: string | null;
  estado: string;
  prioridade: string;
  departamento: string | null;
  criado_em: string;
  responsavel_id: number | null; // null = atribuída a um departamento (qualquer pessoa do grupo pode assumir)
  responsavel_nome: string;
  criado_por_id: number | null;
  criado_por_nome: string;
  pipeline_id: number | null;
  lead_id: number | null;
  evento_label: string | null;
};

export const SELECT_TAREFA = `id, titulo, descricao, prazo, estado, prioridade, departamento, criado_em, pipeline_id, lead_id,
  responsavel:utilizadores!tarefas_responsavel_id_fkey(id, nome),
  criador:utilizadores!tarefas_criado_por_fkey(id, nome),
  pipeline:pipeline_id(id, data, cliente_direto:clientes!pipeline_cliente_direto_id_fkey(nome))`;

export function dataPt(v: string | null | undefined) {
  if (!v) return "—";
  return String(v).slice(0, 10).split("-").reverse().join("/");
}

export function mapearTarefa(t: any): Tarefa {
  return {
    id: t.id,
    titulo: t.titulo,
    descricao: t.descricao,
    prazo: t.prazo ? String(t.prazo).slice(0, 10) : null,
    estado: t.estado,
    prioridade: t.prioridade ?? "Normal",
    departamento: t.departamento ?? null,
    criado_em: t.criado_em,
    responsavel_id: t.responsavel?.id ?? null,
    responsavel_nome: t.responsavel?.nome ?? (t.departamento ? `Departamento ${t.departamento}` : "—"),
    criado_por_id: t.criador?.id ?? null,
    criado_por_nome: t.criador?.nome ?? "—",
    pipeline_id: t.pipeline_id,
    lead_id: t.lead_id ?? null,
    evento_label: t.pipeline ? `${t.pipeline.cliente_direto?.nome ?? "Evento"} · ${dataPt(t.pipeline.data)}` : null,
  };
}

export const aberta = (t: { estado: string }) => t.estado !== "Concluída" && t.estado !== "Cancelada";

// Valor do seletor "Atribuir a": "u:<id>" = pessoa, "d:<departamento>" = departamento.
export const valorDestino = (t: { responsavel_id: number | null; departamento: string | null }) =>
  t.responsavel_id ? `u:${t.responsavel_id}` : t.departamento ? `d:${t.departamento}` : "";

export function lerDestino(valor: string, utilizadores: { id: number; nome: string }[], departamentoAtual: string | null) {
  if (valor.startsWith("d:")) {
    const d = valor.slice(2);
    return {
      coluna: { responsavel_id: null, departamento: d },
      parcial: { responsavel_id: null, departamento: d, responsavel_nome: `Departamento ${d}` },
    };
  }
  const id = Number(valor.slice(2));
  return {
    coluna: { responsavel_id: id },
    parcial: { responsavel_id: id, responsavel_nome: utilizadores.find((u) => u.id === id)?.nome ?? "—", departamento: departamentoAtual },
  };
}
