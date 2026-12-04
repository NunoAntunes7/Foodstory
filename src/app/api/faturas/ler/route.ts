import { NextResponse } from "next/server";

// Lê uma fatura (páginas em imagem) com a IA de visão da Anthropic e devolve os campos organizados.
// A chave ANTHROPIC_API_KEY fica só no servidor (variável de ambiente no Vercel).
export const runtime = "nodejs";
export const maxDuration = 60;

const ESQUEMA = {
  type: "object",
  properties: {
    tipo_documento: { type: "string", description: "Fatura, Fatura-recibo, Nota de crédito, Guia, etc." },
    fornecedor_nome: { type: "string" },
    fornecedor_nif: { type: "string", description: "Só dígitos, sem o prefixo PT" },
    numero_documento: { type: "string", description: "Nº do documento (ex.: FC2SED26/018212)" },
    data_documento: { type: "string", description: "AAAA-MM-DD" },
    data_vencimento: { type: "string", description: "AAAA-MM-DD ou vazio" },
    atcud: { type: "string" },
    referencia: { type: "string", description: "Nº de encomenda / pedido, se existir" },
    cliente_nome: { type: "string", description: "Nome a quem a fatura é faturada" },
    cliente_nif: { type: "string", description: "Só dígitos" },
    moeda: { type: "string" },
    linhas: {
      type: "array",
      items: {
        type: "object",
        properties: {
          artigo_codigo: { type: "string" },
          descricao: { type: "string" },
          quantidade: { type: "number" },
          unidade: { type: "string", description: "CX, UN, KG, L…" },
          preco_unitario: { type: "number", description: "Preço unitário sem IVA, como está no documento" },
          desconto_pct: { type: "number" },
          total_linha: { type: "number", description: "Total da linha sem IVA" },
          taxa_iva: { type: "number", description: "Ex.: 23" },
          lote: { type: "string" },
          validade: { type: "string", description: "AAAA-MM-DD ou vazio" },
        },
        required: ["descricao"],
      },
    },
    iva: {
      type: "array",
      items: {
        type: "object",
        properties: { taxa: { type: "number" }, base: { type: "number" }, montante: { type: "number" } },
        required: ["taxa"],
      },
    },
    total_sem_iva: { type: "number" },
    total_iva: { type: "number" },
    total_com_iva: { type: "number" },
    observacoes: { type: "string" },
    avisos: { type: "array", items: { type: "string" }, description: "Dúvidas de leitura: partes ilegíveis, valores que não batem certo" },
  },
  required: ["fornecedor_nome", "numero_documento", "linhas"],
};

const INSTRUCOES = `És um assistente de contabilidade em Portugal. Recebes imagens (páginas) de UMA fatura ou documento de fornecedor, que pode estar fotografada, torta ou com sombras.
Extrai os dados exatamente como estão no documento e responde SEMPRE chamando a ferramenta registar_fatura (nunca respondas só com texto).
Regras:
- Valores monetários e quantidades como números com ponto decimal (ex.: "27,565" -> 27.565; "1.234,50" -> 1234.5).
- Datas no formato AAAA-MM-DD.
- O fornecedor é quem EMITE a fatura (cabeçalho com logótipo e NIF do emitente); o cliente é a quem é faturada.
- NIF só com dígitos, sem "PT".
- Uma entrada em "linhas" por artigo. Lote e data de validade que apareçam por baixo da descrição pertencem a essa linha.
- "quantidade" e "unidade" separadas (ex.: "3,00 CX" -> 3 e "CX"). Não converter unidades.
- O preço unitário e o total da linha são sem IVA; taxa_iva em percentagem (23).
- Se um campo não existir ou for ilegível, omite-o. Não inventes valores; se algo não bater certo (por exemplo soma das linhas diferente do total), regista isso em "avisos".`;

async function ehUtilizadorAutorizado(token: string): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return false;
  const cab = { apikey: anon, Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const u = await fetch(`${url}/auth/v1/user`, { headers: cab });
  if (!u.ok) return false;
  for (const g of ["Financeira", "Direção"]) {
    const r = await fetch(`${url}/rest/v1/rpc/no_grupo`, { method: "POST", headers: cab, body: JSON.stringify({ g }) });
    if (r.ok && (await r.json()) === true) return true;
  }
  return false;
}

export async function POST(req: Request) {
  const chave = process.env.ANTHROPIC_API_KEY;
  if (!chave) {
    return NextResponse.json({ erro: "A leitura por IA ainda não está ativa: falta a variável ANTHROPIC_API_KEY no Vercel." }, { status: 503 });
  }
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token || !(await ehUtilizadorAutorizado(token))) {
    return NextResponse.json({ erro: "Sem permissão (só Financeira e Direção)." }, { status: 403 });
  }

  let corpo: { paginas?: string[] };
  try {
    corpo = await req.json();
  } catch {
    return NextResponse.json({ erro: "Pedido inválido." }, { status: 400 });
  }
  const paginas = (corpo.paginas ?? []).filter((p) => typeof p === "string" && p.length > 100).slice(0, 4);
  if (paginas.length === 0) return NextResponse.json({ erro: "Sem imagens para ler." }, { status: 400 });

  const conteudo: any[] = paginas.map((b64) => ({
    type: "image",
    source: { type: "base64", media_type: "image/jpeg", data: b64.replace(/^data:image\/jpeg;base64,/, "") },
  }));
  conteudo.push({ type: "text", text: "Lê esta fatura e regista os dados." });

  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
      max_tokens: 4096,
      system: INSTRUCOES,
      tools: [{ name: "registar_fatura", description: "Regista os dados lidos da fatura.", input_schema: ESQUEMA }],
      // Alguns modelos não aceitam forçar a ferramenta; por isso pede-se no texto e aceita-se "auto".
      tool_choice: { type: "auto" },
      messages: [{ role: "user", content: conteudo }],
    }),
  });

  if (!resp.ok) {
    const texto = await resp.text();
    return NextResponse.json({ erro: `Falha na leitura (${resp.status}). ${texto.slice(0, 300)}` }, { status: 502 });
  }
  const dados = await resp.json();
  const uso = (dados.content ?? []).find((c: any) => c.type === "tool_use");
  if (uso) return NextResponse.json({ fatura: uso.input });
  // Plano B: se respondeu em texto, tenta extrair o JSON.
  const texto = (dados.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n");
  const m = texto.match(/\{[\s\S]*\}/);
  if (m) {
    try {
      return NextResponse.json({ fatura: JSON.parse(m[0]) });
    } catch {
      /* continua */
    }
  }
  return NextResponse.json({ erro: "A IA não devolveu dados da fatura em formato utilizável." }, { status: 502 });
}
