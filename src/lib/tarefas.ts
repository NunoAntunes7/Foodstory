export const ESTADOS = ["Por fazer", "Em curso", "A aguardar", "Bloqueada", "Concluída"] as const;
export const PRIORIDADES = ["Normal", "Elevada", "Urgente"] as const;
export const DEPARTAMENTOS = ["Comercial", "Operações", "Direção"] as const;

export type Tarefa = {
  id: number;
  titulo: string;
  descricao: string | null;
  prazo: string | null;
  estado: string;
  prioridade: string;
  departamento: string | null;
  criado_em: string;
  responsavel_id: number;
  responsavel_nome: string;
  criado_por_id: number | null;
  criado_por_nome: string;
  pipeline_id: number | null;
  evento_label: string | null;
};

export const SELECT_TAREFA = `id, titulo, descricao, prazo, estado, prioridade, departamento, criado_em, pipeline_id,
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
    responsavel_id: t.responsavel?.id,
    responsavel_nome: t.responsavel?.nome ?? "—",
    criado_por_id: t.criador?.id ?? null,
    criado_por_nome: t.criador?.nome ?? "—",
    pipeline_id: t.pipeline_id,
    evento_label: t.pipeline ? `${t.pipeline.cliente_direto?.nome ?? "Evento"} · ${dataPt(t.pipeline.data)}` : null,
  };
}

export const aberta = (t: { estado: string }) => t.estado !== "Concluída" && t.estado !== "Cancelada";
