export const ESTADOS_LEAD = ["Nova", "Em contacto", "Convertida", "Perdida"] as const;
export const ORIGENS_LEAD = ["Email", "Telefone", "Conversa", "WhatsApp", "Outro"] as const;

export const COR_ESTADO_LEAD: Record<string, string> = {
  Nova: "bg-blue-100 text-blue-800",
  "Em contacto": "bg-orange-100 text-orange-800",
  Convertida: "bg-green-100 text-green-800",
  Perdida: "bg-[#EFEFEC] text-[#6B6B6B]",
};

export type Lead = {
  id: number;
  estado: string;
  origem: string;
  cliente_nome: string | null;
  contacto_nome: string | null;
  contacto_email: string | null;
  contacto_telefone: string | null;
  tipo_servico: string | null;
  n_pax: number | null;
  data_evento: string | null;
  local: string | null;
  descricao: string | null;
  texto_original: string | null;
  email_id: string | null;
  responsavel_id: number | null;
  pipeline_id: number | null;
  motivo_perda: string | null;
  criado_em: string;
};
