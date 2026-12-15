import { NextResponse } from "next/server";

// Lê o texto de um pedido (email, conversa, WhatsApp, notas de uma chamada) e devolve os campos da lead.
// A chave ANTHROPIC_API_KEY fica só no servidor (variável de ambiente no Vercel).
export const runtime = "nodejs";
export const maxDuration = 60;

const ESQUEMA = {
  type: "object",
  properties: {
    cliente_nome: { type: "string", description: "Empresa de quem faz o pedido (da assinatura, do domínio do email ou do texto), nunca a Foodstory; se for um particular, o nome da pessoa" },
    contacto_nome: { type: "string", description: "Nome completo de quem escreve o pedido, tal como aparece na assinatura ou no remetente (Nome Apelido)" },
    contacto_email: { type: "string" },
    contacto_telefone: { type: "string", description: "Telefone ou telemóvel de quem escreve, muitas vezes na assinatura" },
    tipo_servico: { type: "string", description: "Ex.: cocktail, jantar, almoço, coffee break, casamento, catering" },
    n_pax: { type: "number", description: "Nº de convidados; se houver intervalo, o valor mais alto" },
    data_evento: { type: "string", description: "AAAA-MM-DD, só se a data estiver clara" },
    local: { type: "string", description: "Local ou espaço do evento" },
    descricao: { type: "string", description: "Resumo curto do pedido em 1 a 3 frases" },
    avisos: { type: "array", items: { type: "string" }, description: "Dúvidas ou campos ambíguos" },
  },
  required: ["descricao"],
};

function instrucoes(hoje: string) {
  return `És um assistente comercial de uma empresa de catering e eventos em Portugal (Foodstory, Vandelli, Regium). Recebes o texto de um pedido de um potencial cliente: um email, uma conversa de WhatsApp ou notas de uma chamada.
Extrai os dados e responde SEMPRE chamando a ferramenta registar_lead (nunca respondas só com texto).
Regras:
- Hoje é ${hoje}. Datas relativas (ex.: "dia 12 de agosto") passam a AAAA-MM-DD, assumindo o próximo ano em que essa data ainda não passou.
- O cliente é quem pede, nunca a Foodstory nem os seus funcionários (domínio food-story.pt). Se o email foi reencaminhado por alguém da Foodstory, o cliente é o autor da mensagem original.
- O NOME de quem escreve procura-se por esta ordem: (1) a assinatura no fim da mensagem (depois de "Cumprimentos", "Obrigado", "Melhores cumprimentos", "Best regards"…), (2) o nome do remetente no cabeçalho, (3) uma apresentação no texto ("O meu nome é…", "Daqui fala…"). Se o remetente aparecer como "Apelido, Nome", escreve "Nome Apelido". Nunca deixes o nome vazio se houver um na assinatura.
- A assinatura costuma ter também o cargo, a empresa e o telefone: usa-os para cliente_nome e contacto_telefone. O cargo pode ir na descrição.
- O remetente do cabeçalho pode ser uma caixa geral (ex.: "geral", "info", "reservas"); nesse caso o nome da pessoa está na assinatura.
- Não inventes valores. Se um campo não aparecer, omite-o.
- Se houver dúvida (ex.: data ambígua, vários contactos), regista-a em "avisos".
- Responde em português de Portugal.`;
}

async function ehUtilizadorAutorizado(token: string): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return false;
  const cab = { apikey: anon, Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const u = await fetch(`${url}/auth/v1/user`, { headers: cab });
  if (!u.ok) return false;
  for (const g of ["Comercial", "Direção"]) {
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
    return NextResponse.json({ erro: "Sem permissão (só Comercial e Direção)." }, { status: 403 });
  }

  let corpo: { texto?: string; assunto?: string; remetente?: string };
  try {
    corpo = await req.json();
  } catch {
    return NextResponse.json({ erro: "Pedido inválido." }, { status: 400 });
  }
  const texto = String(corpo.texto ?? "").trim().slice(0, 20000);
  if (texto.length < 5) return NextResponse.json({ erro: "Sem texto para ler." }, { status: 400 });
  const extra = [corpo.remetente ? `Remetente: ${corpo.remetente}` : "", corpo.assunto ? `Assunto: ${corpo.assunto}` : ""].filter(Boolean).join("\n");

  const hoje = new Date().toISOString().slice(0, 10);
  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
      max_tokens: 1500,
      system: instrucoes(hoje),
      tools: [{ name: "registar_lead", description: "Regista os dados lidos do pedido.", input_schema: ESQUEMA }],
      tool_choice: { type: "auto" },
      messages: [{ role: "user", content: `${extra ? extra + "\n\n" : ""}Texto do pedido:\n${texto}\n\nRegista a lead.` }],
    }),
  });

  if (!resp.ok) {
    const t = await resp.text();
    return NextResponse.json({ erro: `Falha na leitura (${resp.status}). ${t.slice(0, 300)}` }, { status: 502 });
  }
  const dados = await resp.json();
  const uso = (dados.content ?? []).find((c: any) => c.type === "tool_use");
  if (uso) return NextResponse.json({ lead: uso.input });
  const t = (dados.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n");
  const m = t.match(/\{[\s\S]*\}/);
  if (m) {
    try {
      return NextResponse.json({ lead: JSON.parse(m[0]) });
    } catch {
      /* continua */
    }
  }
  return NextResponse.json({ erro: "A IA não devolveu dados em formato utilizável." }, { status: 502 });
}
