export const GRUPOS = ["Operações", "Comercial", "Financeira", "Direção"] as const;

// Um utilizador pode pertencer a vários grupos (ex.: Operações e Direção).
export function gruposDe(row: { grupos?: string[] | null; grupo?: string | null } | null | undefined): string[] {
  if (!row) return [];
  if (row.grupos && row.grupos.length > 0) return row.grupos;
  return row.grupo ? [row.grupo] : [];
}

// Filtro PostgREST: tarefas por assumir de qualquer um dos meus departamentos.
export function filtroDepartamentos(grupos: string[]): string {
  if (grupos.length === 0) return "";
  return `,and(responsavel_id.is.null,departamento.in.(${grupos.map((g) => `"${g}"`).join(",")}))`;
}
