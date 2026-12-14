"use client";

import HistoricoRegisto from "@/components/HistoricoRegisto";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import type { Status } from "@/lib/mockData";
import TarefasEvento from "@/components/TarefasEvento";
import Interacoes from "@/components/Interacoes";
import Combobox, { normalizar } from "@/components/Combobox";
import { avaliar, formatarNumero } from "@/lib/calc";

const EMPRESAS = ["Foodstory", "Vandelli", "Regium"];

const TODOS_STATUS: Status[] = ["Ganho", "Boa possibilidade", "Em análise", "Perdido"];

type Catalogo = { id: number; nome: string };

type CamposTexto =
  | "data" | "n_fatura" | "cs_versao" | "cliente_direto" | "cliente_final"
  | "espaco" | "tipo_servico" | "source" | "operacao" | "empresa";

type CamposNumero =
  | "n_pax" | "fb" | "fatura" | "comissao_paga" | "comissao_recebida" | "sup"
  | "custo_producao_fb" | "custo_producao_pes_sala" | "custo_producao_pes_logistica"
  | "custo_producao_pes_cozinha" | "custo_producao_pes_copa" | "custo_producao_t_logistica"
  | "custo_producao_t_cozinha"
  | "custo_decoracao" | "custo_seguranca" | "custo_animacao" | "custo_aluguer_espacos"
  | "custo_staff" | "custo_taxa_logistica" | "custo_limpeza" | "custo_outros"
  | "producao_decoracao" | "producao_seguranca" | "producao_animacao"
  | "producao_aluguer_espacos" | "producao_limpeza" | "producao_outros";

type FormState = Record<CamposTexto, string> & Record<CamposNumero, string> & {
  status: Status;
  segmento_id: string;
  cat_espaco_id: string;
  comerciais: number[];
};

const ESTADO_INICIAL: FormState = {
  status: "Em análise",
  data: new Date().toISOString().slice(0, 10),
  n_fatura: "", cs_versao: "", cliente_direto: "", cliente_final: "",
  espaco: "", tipo_servico: "", source: "", operacao: "", empresa: "",
  segmento_id: "", cat_espaco_id: "", comerciais: [],
  n_pax: "", fb: "", fatura: "", comissao_paga: "", comissao_recebida: "", sup: "",
  custo_producao_fb: "", custo_producao_pes_sala: "", custo_producao_pes_logistica: "",
  custo_producao_pes_cozinha: "", custo_producao_pes_copa: "", custo_producao_t_logistica: "",
  custo_producao_t_cozinha: "",
  custo_decoracao: "", custo_seguranca: "", custo_animacao: "", custo_aluguer_espacos: "",
  custo_staff: "", custo_taxa_logistica: "", custo_limpeza: "", custo_outros: "",
  producao_decoracao: "", producao_seguranca: "", producao_animacao: "",
  producao_aluguer_espacos: "", producao_limpeza: "", producao_outros: "",
};

function inputClass(invalido?: boolean) {
  return `w-full h-10 rounded-lg border px-3 text-sm ${invalido ? "border-red-400" : "border-[#E4E4E0]"}`;
}

function eur(v: number | null): string {
  return v == null ? "-" : v.toLocaleString("pt-PT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
}
function pct(v: number | null): string {
  return v == null ? "-" : (v * 100).toLocaleString("pt-PT", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " %";
}

function Grupo({ titulo, abertoInicial, children }: { titulo: string; abertoInicial?: boolean; children: React.ReactNode }) {
  const [aberto, setAberto] = useState(!!abertoInicial);
  return (
    <section className="rounded-xl border border-[#E4E4E0] bg-white">
      <button type="button" onClick={() => setAberto(!aberto)} className="w-full flex items-center justify-between p-5 text-left">
        <h2 className="text-sm font-medium">{titulo}</h2>
        <span className="text-[#6B6B6B] text-xs">{aberto ? "▲" : "▼"}</span>
      </button>
      <div className={aberto ? "px-5 pb-5" : "hidden"}>{children}</div>
    </section>
  );
}
function labelClass(obrigatorio?: boolean) {
  return `block text-xs mb-1 ${obrigatorio ? "text-[#3A3A44] font-medium" : "text-[#6B6B6B]"}`;
}

async function resolveOuCriar(table: "clientes" | "sources", nome: string): Promise<number | null> {
  if (!supabase) return null;
  const nomeTrim = nome.trim();
  if (!nomeTrim) return null;
  const { data: existente } = await supabase.from(table).select("id").eq("nome", nomeTrim).maybeSingle();
  if (existente) return (existente as any).id;
  const payload: any = table === "clientes"
    ? { nome: nomeTrim, origem: "Criado na App", estado_sincronizacao: "Pendente" }
    : { nome: nomeTrim };
  const { data: criado, error } = await supabase.from(table).insert(payload).select("id").single();
  if (error) throw error;
  return (criado as any).id;
}

export default function PipelineForm({ eventoId }: { eventoId?: number }) {
  const router = useRouter();
  const modoEdicao = typeof eventoId === "number";

  const [carregado, setCarregado] = useState(false);
  const [statusOriginal, setStatusOriginal] = useState<string | null>(null);
  const originalRef = useRef<{ row: any; comerciais: number[] } | null>(null);
  const [aGuardar, setAGuardar] = useState(false);
  const [erro, setErro] = useState("");
  const [form, setForm] = useState<FormState>(ESTADO_INICIAL);

  const [segmentos, setSegmentos] = useState<Catalogo[]>([]);
  const [catEspacos, setCatEspacos] = useState<Catalogo[]>([]);
  const [utilizadores, setUtilizadores] = useState<Catalogo[]>([]);
  const [clientesSugestoes, setClientesSugestoes] = useState<string[]>([]);
  const [espacosSugestoes, setEspacosSugestoes] = useState<string[]>([]);
  const [sourcesSugestoes, setSourcesSugestoes] = useState<string[]>([]);
  const [tiposServicoSugestoes, setTiposServicoSugestoes] = useState<string[]>([]);
  const [operacaoSugestoes, setOperacaoSugestoes] = useState<string[]>([]);
  const [meuUtilizadorId, setMeuUtilizadorId] = useState<number | null>(null);
  const [leadOrigem, setLeadOrigem] = useState<number | null>(null);

  useEffect(() => {
    async function carregar() {
      if (!supabase) {
        setErro("Supabase não está configurado (falta NEXT_PUBLIC_SUPABASE_URL / ANON_KEY).");
        setCarregado(true);
        return;
      }

      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        router.push("/login");
        return;
      }

      const { data: euUtilizador } = await supabase
        .from("utilizadores")
        .select("id")
        .eq("auth_user_id", sessionData.session.user.id)
        .maybeSingle();
      if (euUtilizador) setMeuUtilizadorId((euUtilizador as any).id);

      const [
        { data: segs }, { data: cats }, { data: utils },
        { data: clientesRows }, { data: espacosRows }, { data: sourcesRows },
        { data: tiposRows }, { data: operacaoRows },
      ] = await Promise.all([
        supabase.from("segmentos").select("id, nome").eq("ativo", true).order("nome"),
        supabase.from("categorias_espaco").select("id, nome").eq("ativo", true).order("nome"),
        supabase.from("utilizadores").select("id, nome").order("nome"),
        supabase.from("clientes").select("nome").order("nome").limit(3000),
        supabase.from("opcoes_selecao").select("nome").eq("campo", "espaco").eq("ativo", true).order("nome").limit(5000),
        supabase.from("sources").select("nome").eq("ativo", true).order("nome"),
        supabase.from("opcoes_selecao").select("nome").eq("campo", "tipo_servico").eq("ativo", true).order("nome").limit(5000),
        supabase.from("opcoes_selecao").select("nome").eq("campo", "operacao").eq("ativo", true).order("nome").limit(5000),
      ]);

      setSegmentos(segs ?? []);
      setCatEspacos(cats ?? []);
      setUtilizadores(utils ?? []);
      setClientesSugestoes(Array.from(new Set((clientesRows ?? []).map((c: any) => c.nome))).sort());
      setEspacosSugestoes(Array.from(new Set((espacosRows ?? []).map((e: any) => e.nome))).filter(Boolean).sort());
      setSourcesSugestoes(Array.from(new Set((sourcesRows ?? []).map((s: any) => s.nome))).sort());
      setTiposServicoSugestoes(Array.from(new Set((tiposRows ?? []).map((t: any) => t.nome))).filter(Boolean).sort());
      setOperacaoSugestoes(Array.from(new Set((operacaoRows ?? []).map((o: any) => o.nome))).filter(Boolean).sort());

      if (modoEdicao) {
        const { data: evento, error: erroEvento } = await supabase
          .from("pipeline")
          .select(
            `*, cliente_direto:clientes!pipeline_cliente_direto_id_fkey(nome), cliente_final:clientes!pipeline_cliente_final_id_fkey(nome),
             sources(nome), pipeline_comerciais(utilizador_id)`
          )
          .eq("id", eventoId)
          .single();

        if (erroEvento || !evento) {
          setErro(erroEvento?.message ?? "Evento não encontrado.");
          setCarregado(true);
          return;
        }

        const e: any = evento;
        setStatusOriginal(e.status);
        originalRef.current = { row: e, comerciais: (e.pipeline_comerciais ?? []).map((pc: any) => pc.utilizador_id) };
        setForm({
          status: e.status,
          data: e.data,
          n_fatura: e.n_fatura ?? "", cs_versao: e.cs_versao ?? "",
          cliente_direto: e.cliente_direto?.nome ?? "", cliente_final: e.cliente_final?.nome ?? "",
          espaco: e.espaco ?? "", tipo_servico: e.tipo_servico ?? "",
          source: e.sources?.nome ?? "", operacao: e.operacao ?? "", empresa: e.empresa ?? "",
          segmento_id: e.segmento_id ? String(e.segmento_id) : "",
          cat_espaco_id: e.cat_espaco_id ? String(e.cat_espaco_id) : "",
          comerciais: (e.pipeline_comerciais ?? []).map((pc: any) => pc.utilizador_id),
          n_pax: e.n_pax != null ? String(e.n_pax) : "",
          fb: e.fb != null ? String(e.fb) : "",
          fatura: e.fatura != null ? String(e.fatura) : "",
          comissao_paga: e.comissao_paga != null ? String(e.comissao_paga) : "",
          comissao_recebida: e.comissao_recebida != null ? String(e.comissao_recebida) : "",
          sup: e.sup != null ? String(e.sup) : "",
          custo_producao_fb: e.custo_producao_fb != null ? String(e.custo_producao_fb) : "",
          custo_producao_pes_sala: e.custo_producao_pes_sala != null ? String(e.custo_producao_pes_sala) : "",
          custo_producao_pes_logistica: e.custo_producao_pes_logistica != null ? String(e.custo_producao_pes_logistica) : "",
          custo_producao_pes_cozinha: e.custo_producao_pes_cozinha != null ? String(e.custo_producao_pes_cozinha) : "",
          custo_producao_pes_copa: e.custo_producao_pes_copa != null ? String(e.custo_producao_pes_copa) : "",
          custo_producao_t_logistica: e.custo_producao_t_logistica != null ? String(e.custo_producao_t_logistica) : "",
          custo_producao_t_cozinha: e.custo_producao_t_cozinha != null ? String(e.custo_producao_t_cozinha) : "",
          custo_decoracao: e.custo_decoracao != null ? String(e.custo_decoracao) : "",
          custo_seguranca: e.custo_seguranca != null ? String(e.custo_seguranca) : "",
          custo_animacao: e.custo_animacao != null ? String(e.custo_animacao) : "",
          custo_aluguer_espacos: e.custo_aluguer_espacos != null ? String(e.custo_aluguer_espacos) : "",
          custo_staff: e.custo_staff != null ? String(e.custo_staff) : "",
          custo_taxa_logistica: e.custo_taxa_logistica != null ? String(e.custo_taxa_logistica) : "",
          custo_limpeza: e.custo_limpeza != null ? String(e.custo_limpeza) : "",
          custo_outros: e.custo_outros != null ? String(e.custo_outros) : "",
          producao_decoracao: e.producao_decoracao != null ? String(e.producao_decoracao) : "",
          producao_seguranca: e.producao_seguranca != null ? String(e.producao_seguranca) : "",
          producao_animacao: e.producao_animacao != null ? String(e.producao_animacao) : "",
          producao_aluguer_espacos: e.producao_aluguer_espacos != null ? String(e.producao_aluguer_espacos) : "",
          producao_limpeza: e.producao_limpeza != null ? String(e.producao_limpeza) : "",
          producao_outros: e.producao_outros != null ? String(e.producao_outros) : "",
        });
      }

      // Novo evento a partir de uma lead: pré-preenche com os dados da lead.
      if (!modoEdicao) {
        const leadId = Number(new URLSearchParams(window.location.search).get("lead"));
        if (leadId) {
          const { data: l } = await supabase.from("leads").select("*").eq("id", leadId).maybeSingle();
          if (l) {
            const x: any = l;
            setLeadOrigem(leadId);
            setForm((f) => ({
              ...f,
              cliente_direto: x.cliente_nome ?? "",
              cliente_final: x.cliente_nome ?? "",
              n_pax: x.n_pax != null ? String(x.n_pax) : "",
              data: x.data_evento ?? f.data,
              tipo_servico: x.tipo_servico ?? "",
              espaco: x.local ?? "",
              comerciais: x.responsavel_id ? [x.responsavel_id] : f.comerciais,
            }));
          }
        }
      }

      setCarregado(true);
    }
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, eventoId]);

  function set<K extends keyof FormState>(campo: K, valor: FormState[K]) {
    setForm((f) => ({ ...f, [campo]: valor }));
    setErro("");
  }

  function toggleComercial(id: number) {
    setForm((f) => ({
      ...f,
      comerciais: f.comerciais.includes(id) ? f.comerciais.filter((c) => c !== id) : [...f.comerciais, id],
    }));
  }

  function num(v: string, pax = form.n_pax): number {
    if (!v) return 0;
    const p = avaliar(pax, {}) ?? 0;
    return avaliar(v, { pax: p }) ?? 0;
  }

  // Ao escolher a categoria de espaço, sugere a empresa (se ainda não houver uma).
  function escolherCatEspaco(id: string) {
    const nome = catEspacos.find((c) => String(c.id) === id)?.nome ?? "";
    setForm((f) => ({
      ...f,
      cat_espaco_id: id,
      empresa: f.empresa || (nome === "Vandelli" ? "Vandelli" : nome === "Regium" ? "Regium" : id ? "Foodstory" : ""),
    }));
    setErro("");
  }

  const [tentou, setTentou] = useState(false);
  const ganho = form.status === "Ganho";
  const deriv = calcularCamposDerivados(form);

  // Campos obrigatórios: ao criar, e mais alguns quando o estado é Ganho.
  function emFalta(f: FormState): string[] {
    const r: [string, boolean][] = [
      ["data", !f.data], ["cliente_direto", !f.cliente_direto.trim()], ["cliente_final", !f.cliente_final.trim()],
      ["segmento_id", !f.segmento_id], ["cat_espaco_id", !f.cat_espaco_id], ["tipo_servico", !f.tipo_servico.trim()],
      ["source", !f.source.trim() || !sourcesSugestoes.some((x) => normalizar(x) === normalizar(f.source))],
      ["empresa", !f.empresa], ["comerciais", f.comerciais.length === 0], ["n_pax", !f.n_pax],
    ];
    if (f.status === "Ganho") r.push(["espaco", !f.espaco.trim()], ["fb", !f.fb]);
    return r.filter(([, x]) => x).map(([k]) => k);
  }
  const faltam = tentou ? emFalta(form) : [];
  const inv = (k: string) => faltam.includes(k);

  function campoValor(campo: CamposNumero, invalido?: boolean) {
    const v = form[campo];
    const mau = v !== "" && avaliar(v, { pax: avaliar(form.n_pax) ?? 0 }) === null;
    return (
      <input
        inputMode="decimal"
        className={inputClass(invalido || mau)}
        value={v}
        onChange={(e) => set(campo, e.target.value)}
        onBlur={() => {
          const r = avaliar(v, { pax: avaliar(form.n_pax) ?? 0 });
          if (r !== null && String(r) !== v) set(campo, formatarNumero(r));
        }}
      />
    );
  }

  // Replica as fórmulas de cálculo do Excel (colunas P, Q, T, V, AC, AE, AO-AU),
  // confirmadas por inspeção direta às folhas mensais. Corre no momento de guardar,
  // para que os eventos criados/editados na app fiquem com os mesmos totais que o Excel.
  function calcularCamposDerivados(f: FormState) {
    const fb = num(f.fb);
    const comissaoPaga = num(f.comissao_paga);
    const sup = num(f.sup);
    const sup2 = 0; // coluna Z ("SUP") ainda não está no formulário — fica reservada para depois
    const comissaoRecebida = num(f.comissao_recebida);
    const fatura = f.fatura ? num(f.fatura) : 0;
    const nPax = f.n_pax ? num(f.n_pax) : 0;

    const custoStaff = num(f.custo_staff);
    // AC — "Produção" (bloco de custos por categoria, sem o staff que já entra à parte)
    const producaoCalc =
      num(f.custo_decoracao) + num(f.custo_seguranca) + num(f.custo_animacao) +
      num(f.custo_aluguer_espacos) + num(f.custo_taxa_logistica) + num(f.custo_limpeza) + num(f.custo_outros);

    // AM — soma do bloco de produção detalhado (BF:BK)
    const producaoTotalBF_BK =
      num(f.producao_decoracao) + num(f.producao_seguranca) + num(f.producao_animacao) +
      num(f.producao_aluguer_espacos) + num(f.producao_limpeza) + num(f.producao_outros);

    // AF:AL — custos de produção/pessoal detalhados
    const custosProducaoPessoal =
      num(f.custo_producao_fb) + num(f.custo_producao_pes_sala) + num(f.custo_producao_pes_logistica) +
      num(f.custo_producao_pes_cozinha) + num(f.custo_producao_pes_copa) + num(f.custo_producao_t_logistica) +
      num(f.custo_producao_t_cozinha);

    // V — Total = SUM(W:AC)
    const totalReceita = fb + comissaoPaga + sup + sup2 + comissaoRecebida + custoStaff + producaoCalc;
    // P — Proveito = V
    const proveito = totalReceita;
    // Q — V Pax = V / N Pax
    const vPax = nPax ? totalReceita / nPax : null;
    // T — DIF = P - R - X - Z - AA
    const dif = proveito - fatura - comissaoPaga - sup2 - comissaoRecebida;
    // AE — Total custo = SUM(AF:AM)
    const totalCusto = custosProducaoPessoal + producaoTotalBF_BK;
    // AO / AP — Margem
    const margemEur = totalReceita - totalCusto;
    const margemPct = totalReceita !== 0 ? margemEur / totalReceita : null;
    // AQ / AR — Margem F&B
    const baseFb = fb + comissaoPaga;
    const margemFbEur = baseFb - custosProducaoPessoal;
    const margemFbPct = baseFb !== 0 ? margemFbEur / baseFb : null;
    // AS / AT — Margem Produção
    const margemProducaoEur = (sup + sup2 + comissaoRecebida + custoStaff + producaoCalc) - producaoTotalBF_BK;
    const baseProducao = sup + producaoCalc;
    const margemProducaoPct = baseProducao !== 0 ? margemProducaoEur / baseProducao : null;
    // AU — Sala %
    const salaPct = fb !== 0 && num(f.custo_producao_pes_sala) > 0 ? num(f.custo_producao_pes_sala) / fb : null;

    return {
      proveito, v_pax: vPax, dif, total_receita: totalReceita, staff: custoStaff, producao: producaoCalc,
      total_custo: totalCusto, margem_eur: margemEur, margem_pct: margemPct,
      margem_fb_eur: margemFbEur, margem_fb_pct: margemFbPct,
      margem_producao_eur: margemProducaoEur, margem_producao_pct: margemProducaoPct, sala_pct: salaPct,
    };
  }

  async function gerarTarefaCS(pipelineId: number) {
    if (!supabase) return;
    const { data: existente } = await supabase
      .from("tarefas").select("id").eq("pipeline_id", pipelineId).like("titulo", "Criar CS%").limit(1);
    if (existente && existente.length > 0) return;

    // Sempre para a(s) comercial(is) responsável(is) do evento (mesmo sem conta ativa);
    // só se não houver nenhuma é que fica para quem fez a alteração.
    let responsaveis = [...form.comerciais];
    if (responsaveis.length === 0 && meuUtilizadorId) responsaveis = [meuUtilizadorId];
    if (responsaveis.length === 0) return;

    // Prazo: 7 dias antes do evento (ou hoje, se já for mais perto).
    const d = new Date(`${form.data}T12:00:00`);
    d.setDate(d.getDate() - 7);
    const hoje = new Date().toISOString().slice(0, 10);
    const prazo = d.toISOString().slice(0, 10) < hoje ? hoje : d.toISOString().slice(0, 10);

    await supabase.from("tarefas").insert(
      responsaveis.map((id) => ({
        titulo: `Criar CS – ${form.cliente_final.trim()} (${form.data.split("-").reverse().join("/")})`,
        descricao: "Evento adjudicado. Criar a Comunicação de Serviço (CS) do evento.",
        pipeline_id: pipelineId,
        responsavel_id: id,
        departamento: "Comercial",
        prioridade: "Elevada",
        estado: "Por fazer",
        prazo,
        criado_por: meuUtilizadorId,
        origem: "Automática",
      }))
    );
  }

  async function handleSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    setErro("");

    if (!supabase) return;
    setTentou(true);
    const nomes: Record<string, string> = {
      data: "Data", cliente_direto: "Cliente direto", cliente_final: "Cliente final",
      segmento_id: "Segmento", cat_espaco_id: "Cat Espaço", tipo_servico: "Tipo serviço",
      source: "Source (escolhe um valor da lista)", empresa: "Empresa", comerciais: "Comercial", n_pax: "N Pax",
      espaco: "Espaço", fb: "F&B",
    };
    const falta = emFalta(form);
    if (falta.length > 0) {
      setErro(
        `Não é possível guardar${form.status === "Ganho" ? " um evento Ganho" : ""}. Campos em falta: ` +
          falta.map((k) => nomes[k] ?? k).join(", ") + "."
      );
      window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
      return;
    }

    setAGuardar(true);
    try {
      const clienteDiretoId = await resolveOuCriar("clientes", form.cliente_direto);
      const clienteFinalId = await resolveOuCriar("clientes", form.cliente_final);
      const sourceId = await resolveOuCriar("sources", form.source);

      const payload = {
        status: form.status,
        data: form.data,
        n_fatura: form.n_fatura || null,
        cs_versao: form.cs_versao || null,
        cliente_direto_id: clienteDiretoId,
        cliente_final_id: clienteFinalId,
        segmento_id: Number(form.segmento_id),
        cat_espaco_id: Number(form.cat_espaco_id),
        espaco: form.espaco || null,
        tipo_servico: form.tipo_servico || null,
        source_id: sourceId,
        operacao: form.operacao || null,
        empresa: form.empresa,
        n_pax: num(form.n_pax),
        fb: num(form.fb),
        fatura: form.fatura ? num(form.fatura) : null,
        comissao_paga: num(form.comissao_paga),
        comissao_recebida: num(form.comissao_recebida),
        sup: num(form.sup),
        custo_producao_fb: num(form.custo_producao_fb),
        custo_producao_pes_sala: num(form.custo_producao_pes_sala),
        custo_producao_pes_logistica: num(form.custo_producao_pes_logistica),
        custo_producao_pes_cozinha: num(form.custo_producao_pes_cozinha),
        custo_producao_pes_copa: num(form.custo_producao_pes_copa),
        custo_producao_t_logistica: num(form.custo_producao_t_logistica),
        custo_producao_t_cozinha: num(form.custo_producao_t_cozinha),
        custo_decoracao: num(form.custo_decoracao),
        custo_seguranca: num(form.custo_seguranca),
        custo_animacao: num(form.custo_animacao),
        custo_aluguer_espacos: num(form.custo_aluguer_espacos),
        custo_staff: num(form.custo_staff),
        custo_taxa_logistica: num(form.custo_taxa_logistica),
        custo_limpeza: num(form.custo_limpeza),
        custo_outros: num(form.custo_outros),
        producao_decoracao: num(form.producao_decoracao),
        producao_seguranca: num(form.producao_seguranca),
        producao_animacao: num(form.producao_animacao),
        producao_aluguer_espacos: num(form.producao_aluguer_espacos),
        producao_limpeza: num(form.producao_limpeza),
        producao_outros: num(form.producao_outros),
        ...calcularCamposDerivados(form),
      };

      let pipelineId = eventoId;

      if (modoEdicao) {
        // Só grava os campos que mudaram (assim o registo de alterações mostra apenas o que o utilizador alterou).
        const orig = originalRef.current?.row;
        const igual = (a: any, b: any) => {
          if ((a ?? "") === "" && (b ?? "") === "") return true;
          if (a === null || a === undefined || b === null || b === undefined) return false;
          const na = Number(a), nb = Number(b);
          if (typeof a !== "boolean" && typeof b !== "boolean" && a !== "" && b !== "" && !isNaN(na) && !isNaN(nb)) return Math.abs(na - nb) < 0.005;
          return String(a) === String(b);
        };
        const alterado: Record<string, any> = orig
          ? Object.fromEntries(Object.entries(payload).filter(([k, v]) => !igual(v, orig[k])))
          : payload;
        if (Object.keys(alterado).length > 0) {
          const { error } = await supabase.from("pipeline").update(alterado).eq("id", eventoId);
          if (error) throw error;
        }
        const antes = [...(originalRef.current?.comerciais ?? [])].sort().join(",");
        const depois = [...form.comerciais].sort().join(",");
        if (antes !== depois) await supabase.from("pipeline_comerciais").delete().eq("pipeline_id", eventoId);
      } else {
        const { data: criado, error } = await supabase.from("pipeline").insert(payload).select("id").single();
        if (error) throw error;
        pipelineId = (criado as any).id;
        // Liga a lead ao evento criado.
        if (leadOrigem && pipelineId) {
          await supabase.from("leads").update({ estado: "Convertida", pipeline_id: pipelineId, cliente_id: clienteFinalId, atualizado_em: new Date().toISOString() }).eq("id", leadOrigem);
        }
      }

      // Valores novos escolhidos nos campos "S/I" passam a fazer parte das opções.
      const novas = [
        ["tipo_servico", form.tipo_servico], ["espaco", form.espaco], ["operacao", form.operacao],
      ]
        .map(([campo, nome]) => ({ campo, nome: nome.trim() }))
        .filter((o) => o.nome);
      if (novas.length > 0) {
        await supabase.from("opcoes_selecao").upsert(novas, { onConflict: "campo,nome", ignoreDuplicates: true });
      }

      // Passou a Ganho: gera a tarefa "Criar CS" para a(s) comercial(is) responsável(is).
      if (pipelineId && form.status === "Ganho" && statusOriginal !== "Ganho") {
        try {
          await gerarTarefaCS(pipelineId);
        } catch {
          /* a tarefa não deve impedir a gravação do evento */
        }
      }

      const comerciaisMudaram = !modoEdicao || [...(originalRef.current?.comerciais ?? [])].sort().join(",") !== [...form.comerciais].sort().join(",");
      if (pipelineId && comerciaisMudaram) {
        const linhas = form.comerciais.map((utilizadorId) => ({ pipeline_id: pipelineId, utilizador_id: utilizadorId }));
        const { error: erroComerciais } = await supabase.from("pipeline_comerciais").insert(linhas);
        if (erroComerciais) throw erroComerciais;
      }

      router.push("/pipeline");
    } catch (e: any) {
      setErro(e.message ?? "Erro a guardar o evento.");
      setAGuardar(false);
    }
  }

  if (!carregado) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-8">
        <p className="text-sm text-[#6B6B6B]">A carregar…</p>
      </main>
    );
  }

  return (
    <main className="max-w-3xl mx-auto px-4 py-8">
      <div className="mb-6">
        <a href="/pipeline" className="text-xs text-[#6B6B6B] hover:underline">← Pipeline</a>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h1 className="text-xl font-medium mt-1">{modoEdicao ? "Editar evento" : "Novo evento"}</h1>
          {modoEdicao && (
            <HistoricoRegisto tabela="pipeline" registoId={eventoId as number} />
          )}
          {modoEdicao && (
            <a
              href={`/pipeline/${eventoId}/material`}
              className="rounded-lg border border-[#E4E4E0] bg-white text-sm px-4 h-9 flex items-center hover:border-brand-400"
            >
              Lista de Material
            </a>
          )}
          {modoEdicao && (
            <a
              href={`/pipeline/${eventoId}/cs`}
              className="rounded-lg border border-[#E4E4E0] bg-white text-sm px-4 h-9 flex items-center hover:border-brand-400"
            >
              Comunicação de Serviço (CS)
            </a>
          )}
        </div>
      </div>

      {leadOrigem && (
        <p className="mb-4 rounded-lg bg-brand-50 border border-brand-100 text-sm text-brand-600 px-4 py-3">
          Novo evento a partir da <a className="underline" href={`/leads/${leadOrigem}`}>lead #{leadOrigem}</a>. Completa os campos obrigatórios e guarda: a lead passa a «Convertida».
        </p>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <Grupo titulo="Início" abertoInicial>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelClass(true)}>Estado *</label>
              <select className={inputClass()} value={form.status} onChange={(e) => set("status", e.target.value as Status)}>
                {TODOS_STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className={labelClass(true)}>Data *</label>
              <input type="date" className={inputClass(inv("data"))} value={form.data} onChange={(e) => set("data", e.target.value)} />
            </div>
            <div>
              <label className={labelClass(true)}>Cliente direto *</label>
              <Combobox value={form.cliente_direto} onChange={(v) => set("cliente_direto", v)} opcoes={clientesSugestoes} permitirNovo invalido={inv("cliente_direto")} />
            </div>
            <div>
              <label className={labelClass(true)}>Cliente final *</label>
              <Combobox value={form.cliente_final} onChange={(v) => set("cliente_final", v)} opcoes={clientesSugestoes} permitirNovo invalido={inv("cliente_final")} />
            </div>
            <div>
              <label className={labelClass(true)}>Segmento *</label>
              <select className={inputClass(inv("segmento_id"))} value={form.segmento_id} onChange={(e) => set("segmento_id", e.target.value)}>
                <option value="">Escolhe…</option>
                {segmentos.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
              </select>
            </div>
            <div>
              <label className={labelClass(true)}>Cat Espaço *</label>
              <select className={inputClass(inv("cat_espaco_id"))} value={form.cat_espaco_id} onChange={(e) => escolherCatEspaco(e.target.value)}>
                <option value="">Escolhe…</option>
                {catEspacos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
            <div>
              <label className={labelClass(ganho)}>Espaço{ganho ? " *" : ""}</label>
              <Combobox value={form.espaco} onChange={(v) => set("espaco", v)} opcoes={espacosSugestoes} permitirNovo invalido={inv("espaco")} />
            </div>
            <div>
              <label className={labelClass(true)}>Empresa *</label>
              <select className={inputClass(inv("empresa"))} value={form.empresa} onChange={(e) => set("empresa", e.target.value)}>
                <option value="">Escolhe…</option>
                {EMPRESAS.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </div>
            <div>
              <label className={labelClass(true)}>Tipo serviço *</label>
              <Combobox value={form.tipo_servico} onChange={(v) => set("tipo_servico", v)} opcoes={tiposServicoSugestoes} permitirNovo invalido={inv("tipo_servico")} />
            </div>
            <div>
              <label className={labelClass(true)}>Source *</label>
              <Combobox value={form.source} onChange={(v) => set("source", v)} opcoes={sourcesSugestoes} permitirNovo={false} invalido={inv("source")} />
            </div>
            <div>
              <label className={labelClass()}>Operação</label>
              <Combobox value={form.operacao} onChange={(v) => set("operacao", v)} opcoes={operacaoSugestoes} permitirNovo />
            </div>
            <div>
              <label className={labelClass(true)}>N Pax *</label>
              {campoValor("n_pax", inv("n_pax"))}
            </div>
            <div>
              <label className={labelClass(ganho)}>F&amp;B{ganho ? " *" : ""}</label>
              {campoValor("fb", inv("fb"))}
            </div>
          </div>

          <div className="mt-4">
            <label className={labelClass(true)}>Comercial * (podes escolher mais do que um)</label>
            <div className={`flex flex-wrap gap-2 mt-1 ${inv("comerciais") ? "rounded-lg ring-1 ring-red-400 p-1" : ""}`}>
              {utilizadores.map((u) => (
                <button
                  type="button"
                  key={u.id}
                  onClick={() => toggleComercial(u.id)}
                  className={`h-8 rounded-lg border px-3 text-xs transition-colors ${
                    form.comerciais.includes(u.id) ? "border-brand-400 bg-brand-50 text-brand-600" : "border-[#E4E4E0] bg-white text-[#6B6B6B]"
                  }`}
                >
                  {u.nome}
                </button>
              ))}
            </div>
          </div>
        </Grupo>

        <Grupo titulo="Faturação e receitas">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelClass()}>CS (gerado pela app)</label>
              <input className={`${inputClass()} bg-[#F6F6F4]`} value={form.cs_versao} readOnly placeholder="Gerado automaticamente" />
            </div>
            <div>
              <label className={labelClass()}>N Fatura</label>
              <input className={inputClass()} value={form.n_fatura} onChange={(e) => set("n_fatura", e.target.value)} />
            </div>
            <div><label className={labelClass()}>Fatura</label>{campoValor("fatura")}</div>
            <div><label className={labelClass()}>Comissão paga</label>{campoValor("comissao_paga")}</div>
            <div><label className={labelClass()}>Comissão recebida</label>{campoValor("comissao_recebida")}</div>
            <div><label className={labelClass()}>SUP</label>{campoValor("sup")}</div>
          </div>
          <p className="mt-3 text-[11px] text-[#6B6B6B]">Podes escrever contas, como 1967+980+240 ou pax*126.</p>
        </Grupo>

        <Grupo titulo="Custos de produção (pessoal)">
          <div className="grid grid-cols-2 gap-4">
            {[
              ["custo_producao_fb", "F&B"], ["custo_producao_pes_sala", "Pes Sala"],
              ["custo_producao_pes_logistica", "Pes Logística"], ["custo_producao_pes_cozinha", "Pes Cozinha"],
              ["custo_producao_pes_copa", "Pes Copa"], ["custo_producao_t_logistica", "T Logística"],
              ["custo_producao_t_cozinha", "T Cozinha"],
            ].map(([campo, label]) => (
              <div key={campo}><label className={labelClass()}>{label}</label>{campoValor(campo as CamposNumero)}</div>
            ))}
          </div>
        </Grupo>

        <Grupo titulo="Custos por categoria e produção">
          <div className="grid grid-cols-2 gap-4">
            {[
              ["custo_decoracao", "Decoração"], ["custo_seguranca", "Segurança"], ["custo_animacao", "Animação"],
              ["custo_aluguer_espacos", "Aluguer espaços"], ["custo_staff", "Staff"], ["custo_taxa_logistica", "Taxa Logística"],
              ["custo_limpeza", "Limpeza"], ["custo_outros", "Outros"],
              ["producao_decoracao", "Produção — Decoração"], ["producao_seguranca", "Produção — Segurança"],
              ["producao_animacao", "Produção — Animação"], ["producao_aluguer_espacos", "Produção — Aluguer espaços"],
              ["producao_limpeza", "Produção — Limpeza"], ["producao_outros", "Produção — Outros"],
            ].map(([campo, label]) => (
              <div key={campo}><label className={labelClass()}>{label}</label>{campoValor(campo as CamposNumero)}</div>
            ))}
          </div>
        </Grupo>

        <Grupo titulo="Totais e margens (calculados)">
          <div className="grid grid-cols-2 gap-4">
            {[
              ["Proveito", eur(deriv.proveito)], ["V Pax", eur(deriv.v_pax)], ["DIF", eur(deriv.dif)],
              ["Total", eur(deriv.total_receita)], ["Total custo", eur(deriv.total_custo)],
              ["Margem €", eur(deriv.margem_eur)], ["Margem %", pct(deriv.margem_pct)],
              ["Margem F&B €", eur(deriv.margem_fb_eur)], ["Margem F&B %", pct(deriv.margem_fb_pct)],
              ["Margem Produção €", eur(deriv.margem_producao_eur)], ["Margem Produção %", pct(deriv.margem_producao_pct)],
              ["Sala %", pct(deriv.sala_pct)],
            ].map(([label, valor]) => (
              <div key={label}>
                <label className={labelClass()}>{label}</label>
                <div className="h-10 rounded-lg border border-[#E4E4E0] bg-[#F6F6F4] px-3 flex items-center text-sm">{valor}</div>
              </div>
            ))}
          </div>
        </Grupo>

        {erro && <p className="text-sm text-status-perdido">{erro}</p>}

        <div className="flex gap-3">
          <button
            type="submit"
            disabled={aGuardar}
            className="rounded-lg bg-brand-500 text-white text-sm font-medium px-5 h-10 hover:bg-brand-600 transition-colors disabled:opacity-60"
          >
            {aGuardar ? "A guardar…" : "Guardar"}
          </button>
          <a href="/pipeline" className="rounded-lg border border-[#E4E4E0] text-sm font-medium px-5 h-10 flex items-center hover:border-brand-400 transition-colors">
            Cancelar
          </a>
        </div>
      </form>

      {modoEdicao && eventoId && (
        <div className="mt-6 space-y-6">
          <Interacoes pipelineId={eventoId} />
          <TarefasEvento pipelineId={eventoId} meuUtilizadorId={meuUtilizadorId} />
        </div>
      )}
    </main>
  );
}
