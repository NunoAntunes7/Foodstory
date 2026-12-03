"use client";

import HistoricoRegisto from "@/components/HistoricoRegisto";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import CsDocumento from "@/components/CsDocumento";
import CsPdfPreview from "@/components/CsPdfPreview";
import { ehTelemovel } from "@/lib/csPdf";
import TarefasEvento from "@/components/TarefasEvento";
import CsAnexos from "@/components/CsAnexos";
import { listarAnexos, type Anexo } from "@/lib/csAnexos";
import {
  ESTADOS_CS, FUNCOES_PESSOAL, conteudoInicial, normalizarConteudo,
  type CsCabecalho, type CsConteudo, type Momento, type Pessoal,
} from "@/lib/cs";

type VersaoResumo = {
  id: number; versao: number; estado: string; criado_em: string; autor: string; nota: string | null;
  cabecalho: CsCabecalho; conteudo: CsConteudo;
};

const campo = "w-full h-10 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm";
const area = "w-full rounded-lg border border-[#E4E4E0] bg-white px-3 py-2 text-sm";
const rotulo = "block text-xs mb-1 text-[#6B6B6B]";

function quando(v: string) {
  const d = new Date(v);
  return `${d.toLocaleDateString("pt-PT")} ${d.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" })}`;
}

export default function CsForm({ pipelineId }: { pipelineId: number }) {
  const router = useRouter();
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [aGuardar, setAGuardar] = useState(false);

  const [meuId, setMeuId] = useState<number | null>(null);
  const [cabecalho, setCabecalho] = useState<CsCabecalho | null>(null);
  const [csId, setCsId] = useState<number | null>(null);
  const [numero, setNumero] = useState("");
  const [versao, setVersao] = useState(0);
  const [estado, setEstado] = useState<string>("Em preparação");
  const [conteudo, setConteudo] = useState<CsConteudo>(conteudoInicial("", ""));
  const [guardado, setGuardado] = useState("");
  const [nota, setNota] = useState("");
  const [versoes, setVersoes] = useState<VersaoResumo[]>([]);
  const [momentosLista, setMomentosLista] = useState<string[]>([]);
  const [paraImprimir, setParaImprimir] = useState<VersaoResumo | null>(null);
  const [preview, setPreview] = useState<VersaoResumo | null>(null);
  const [anexosPrint, setAnexosPrint] = useState<Anexo[]>([]);

  // Vai buscar os anexos atuais e só depois abre a impressão.
  async function pedirImpressao(v: VersaoResumo) {
    setAnexosPrint(await listarAnexos(pipelineId));
    if (ehTelemovel()) setPreview(v);
    else setParaImprimir(v);
  }

  const assinatura = (c: CsConteudo, e: string) => JSON.stringify({ c, e });

  const carregar = useCallback(async () => {
    if (!supabase) {
      setErro("Supabase não está configurado.");
      setCarregado(true);
      return;
    }
    const { data: sessao } = await supabase.auth.getSession();
    if (!sessao.session) {
      router.push("/login");
      return;
    }
    const { data: eu } = await supabase.from("utilizadores").select("id").eq("auth_user_id", sessao.session.user.id).maybeSingle();
    setMeuId((eu as any)?.id ?? null);

    const { data: p, error: ep } = await supabase
      .from("pipeline")
      .select(
        `id, data, espaco, tipo_servico, n_pax, empresa,
         cliente_direto:clientes!pipeline_cliente_direto_id_fkey(nome),
         cliente_final:clientes!pipeline_cliente_final_id_fkey(nome),
         segmentos(nome), categorias_espaco(nome),
         pipeline_comerciais(utilizadores(nome))`
      )
      .eq("id", pipelineId)
      .single();
    if (ep || !p) {
      setErro(ep?.message ?? "Evento não encontrado.");
      setCarregado(true);
      return;
    }
    const e: any = p;
    const cab: CsCabecalho = {
      data: String(e.data).slice(0, 10),
      cliente_direto: e.cliente_direto?.nome ?? "",
      cliente_final: e.cliente_final?.nome ?? "",
      segmento: e.segmentos?.nome ?? "",
      cat_espaco: e.categorias_espaco?.nome ?? "",
      espaco: e.espaco ?? "",
      tipo_servico: e.tipo_servico ?? "",
      n_pax: Number(e.n_pax ?? 0),
      comerciais: (e.pipeline_comerciais ?? []).map((x: any) => x.utilizadores?.nome).filter(Boolean).join(" / "),
      empresa: e.empresa ?? "",
    };
    setCabecalho(cab);

    const { data: lista } = await supabase
      .from("opcoes_selecao").select("nome").eq("campo", "momento_servico").eq("ativo", true).order("id");
    setMomentosLista((lista ?? []).map((x: any) => x.nome));

    const { data: cs } = await supabase.from("cs").select("*").eq("pipeline_id", pipelineId).maybeSingle();
    if (cs) {
      const row: any = cs;
      const c = normalizarConteudo(row.conteudo, cab.cliente_final, cab.data);
      setCsId(row.id);
      setNumero(row.numero);
      setVersao(row.versao);
      setEstado(row.estado);
      setConteudo(c);
      setGuardado(assinatura(c, row.estado));
      const { data: vs } = await supabase
        .from("cs_versoes")
        .select("id, versao, estado, criado_em, nota, cabecalho, conteudo, autor:utilizadores(nome)")
        .eq("cs_id", row.id)
        .order("versao", { ascending: false });
      setVersoes(
        (vs ?? []).map((v: any) => ({
          id: v.id, versao: v.versao, estado: v.estado, criado_em: v.criado_em, autor: v.autor?.nome ?? "—",
          nota: v.nota, cabecalho: v.cabecalho, conteudo: normalizarConteudo(v.conteudo, cab.cliente_final, cab.data),
        }))
      );
    } else {
      setConteudo(conteudoInicial(cab.cliente_final, cab.data));
    }
    setCarregado(true);
  }, [pipelineId, router]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // Imprimir uma versão: renderiza e abre a janela de impressão (Guardar como PDF).
  useEffect(() => {
    if (!paraImprimir) return;
    let cancelado = false;
    async function imprimir() {
      // espera que as imagens dos anexos estejam carregadas
      const imgs = Array.from(document.querySelectorAll<HTMLImageElement>(".cs-print img"));
      await Promise.race([
        Promise.all(imgs.map((i) => (i.complete ? Promise.resolve() : new Promise((r) => { i.onload = r; i.onerror = r; })))),
        new Promise((r) => setTimeout(r, 8000)),
      ]);
      if (cancelado) return;
      window.print();
      setParaImprimir(null);
    }
    const t = setTimeout(imprimir, 150);
    return () => {
      cancelado = true;
      clearTimeout(t);
    };
  }, [paraImprimir]);

  function set<K extends keyof CsConteudo>(k: K, v: CsConteudo[K]) {
    setConteudo((c) => ({ ...c, [k]: v }));
    setAviso("");
  }
  function mudarPessoal(i: number, p: Partial<Pessoal>) {
    set("pessoal", conteudo.pessoal.map((x, j) => (j === i ? { ...x, ...p } : x)));
  }
  function mudarMomento(i: number, m: Partial<Momento>) {
    set("momentos", conteudo.momentos.map((x, j) => (j === i ? { ...x, ...m } : x)));
  }

  async function guardar() {
    if (!supabase || !cabecalho) return;
    setErro("");
    if (csId && assinatura(conteudo, estado) === guardado) {
      setAviso("Sem alterações desde a última versão.");
      return;
    }
    setAGuardar(true);
    try {
      let id = csId;
      let num = numero;
      let ver = versao + 1;
      if (!id) {
        const { data: criada, error } = await supabase
          .from("cs")
          .insert({ pipeline_id: pipelineId, estado, conteudo, versao: 1, criado_por: meuId, atualizado_por: meuId })
          .select("id, numero")
          .single();
        if (error) throw error;
        id = (criada as any).id;
        num = (criada as any).numero;
        ver = 1;
      } else {
        const { error } = await supabase
          .from("cs")
          .update({ estado, conteudo, versao: ver, atualizado_em: new Date().toISOString(), atualizado_por: meuId })
          .eq("id", id);
        if (error) throw error;
      }
      const { error: ev } = await supabase.from("cs_versoes").insert({
        cs_id: id, versao: ver, estado, cabecalho, conteudo, nota: nota.trim() || null, criado_por: meuId,
      });
      if (ev) throw ev;

      await supabase.from("pipeline").update({ cs_versao: `${num} V${ver}` }).eq("id", pipelineId);

      // Tarefa "Criar CS": Em curso enquanto se prepara, Concluída quando a CS fica concluída.
      if (estado === "Concluída") {
        await supabase.from("tarefas").update({ estado: "Concluída", concluido_em: new Date().toISOString(), concluido_por: meuId })
          .eq("pipeline_id", pipelineId).like("titulo", "Criar CS%").neq("estado", "Concluída");
        // CS concluída: tarefa "Criar Lista de Material" para o departamento de Operações (uma só por evento).
        try {
          const { data: ja } = await supabase.from("tarefas").select("id").eq("pipeline_id", pipelineId).like("titulo", "Criar Lista de Material%").limit(1);
          if (!ja || ja.length === 0) {
            const dataEv = String(cabecalho.data ?? "").slice(0, 10);
            const d = new Date(`${dataEv}T12:00:00`);
            d.setDate(d.getDate() - 7);
            const hoje = new Date().toISOString().slice(0, 10);
            const prazo = dataEv ? (d.toISOString().slice(0, 10) < hoje ? hoje : d.toISOString().slice(0, 10)) : null;
            await supabase.from("tarefas").insert({
              titulo: `Criar Lista de Material – ${cabecalho.cliente_final} (${dataEv.split("-").reverse().join("/")})`,
              descricao: "CS concluída. Criar a lista de material do evento a partir do inventário.",
              pipeline_id: pipelineId, responsavel_id: null, departamento: "Operações", prioridade: "Elevada",
              estado: "Por fazer", prazo, criado_por: meuId, origem: "Automática",
            });
          }
        } catch {
          /* a tarefa não deve impedir a gravação da CS */
        }
      } else {
        await supabase.from("tarefas").update({ estado: "Em curso" })
          .eq("pipeline_id", pipelineId).like("titulo", "Criar CS%").eq("estado", "Por fazer");
      }

      setNota("");
      setAviso(`Guardada como versão ${ver}.`);
      await carregar();
    } catch (e: any) {
      setErro(e.message ?? "Erro a guardar a CS.");
    } finally {
      setAGuardar(false);
    }
  }

  if (!carregado) {
    return <main className="max-w-4xl mx-auto px-4 py-8"><p className="text-sm text-[#6B6B6B]">A carregar…</p></main>;
  }
  if (!cabecalho) {
    return <main className="max-w-4xl mx-auto px-4 py-8"><p className="text-sm text-red-600">{erro}</p></main>;
  }

  const linhaInfo = (r: string, v: string) => (
    <div>
      <p className="text-xs text-[#6B6B6B]">{r}</p>
      <p className="text-sm font-medium">{v || "—"}</p>
    </div>
  );

  const docParaImprimir = paraImprimir
    ? { numero, versao: paraImprimir.versao, estado: paraImprimir.estado, cabecalho: paraImprimir.cabecalho, conteudo: paraImprimir.conteudo }
    : { numero: numero || "###/####", versao: versao || 1, estado, cabecalho, conteudo };

  return (
    <>
      <main className="max-w-4xl mx-auto px-4 py-8 print:hidden">
        <div className="flex items-start justify-between flex-wrap gap-3 mb-6">
          <div>
            <a href={`/pipeline/${pipelineId}/editar`} className="text-xs text-[#6B6B6B] hover:underline">← Evento</a>
            <h1 className="text-xl font-medium mt-1">
              Comunicação de Serviço {numero && <span className="text-[#6B6B6B]">· {numero} · V{versao}</span>}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <a href={`/pipeline/${pipelineId}/material`} className="h-10 rounded-lg border border-[#E4E4E0] bg-white px-4 text-sm flex items-center hover:border-brand-400">
              Lista de Material
            </a>
            {csId && <HistoricoRegisto tabela="cs" registoId={csId} className="h-10 rounded-lg border border-[#E4E4E0] bg-white px-4 text-sm hover:border-brand-400" />}
            <select className="h-10 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm" value={estado} onChange={(e) => { setEstado(e.target.value); setAviso(""); }}>
              {ESTADOS_CS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <button type="button" onClick={() => pedirImpressao({ id: 0, versao: versao || 1, estado, criado_em: "", autor: "", nota: null, cabecalho, conteudo })} className="h-10 rounded-lg border border-[#E4E4E0] bg-white px-4 text-sm hover:border-brand-400">
              Imprimir / PDF
            </button>
          </div>
        </div>

        <section className="rounded-xl border border-[#E4E4E0] bg-white p-5 mb-4">
          <h2 className="text-sm font-medium mb-3">Dados do evento (vêm do Pipeline)</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
            {linhaInfo("Data", cabecalho.data.split("-").reverse().join("/"))}
            {linhaInfo("Cliente direto", cabecalho.cliente_direto)}
            {linhaInfo("Cliente final", cabecalho.cliente_final)}
            {linhaInfo("Segmento", cabecalho.segmento)}
            {linhaInfo("Categoria de espaço", cabecalho.cat_espaco)}
            {linhaInfo("Espaço", cabecalho.espaco)}
            {linhaInfo("Tipo de serviço", cabecalho.tipo_servico)}
            {linhaInfo("Nº Pax", String(cabecalho.n_pax))}
            {linhaInfo("Resp. comercial", cabecalho.comerciais)}
          </div>
          <label className={rotulo}>Nome do evento</label>
          <input className={campo} value={conteudo.nome_evento} onChange={(e) => set("nome_evento", e.target.value)} />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3">
            <div><label className={rotulo}>Hora do evento</label><input className={campo} value={conteudo.hora_evento} onChange={(e) => set("hora_evento", e.target.value)} placeholder="19h00" /></div>
            <div className="col-span-2 sm:col-span-3"><label className={rotulo}>Morada</label><input className={campo} value={conteudo.morada} onChange={(e) => set("morada", e.target.value)} /></div>
            <div><label className={rotulo}>Data de montagem</label><input type="date" className={campo} value={conteudo.data_montagem} onChange={(e) => set("data_montagem", e.target.value)} /></div>
            <div><label className={rotulo}>Hora de montagem</label><input className={campo} value={conteudo.hora_montagem} onChange={(e) => set("hora_montagem", e.target.value)} placeholder="A confirmar" /></div>
            <div><label className={rotulo}>Data de desmontagem</label><input type="date" className={campo} value={conteudo.data_desmontagem} onChange={(e) => set("data_desmontagem", e.target.value)} /></div>
            <div><label className={rotulo}>Hora de desmontagem</label><input className={campo} value={conteudo.hora_desmontagem} onChange={(e) => set("hora_desmontagem", e.target.value)} placeholder="Após o fim do evento" /></div>
          </div>
        </section>

        <section className="rounded-xl border border-[#E4E4E0] bg-white p-5 mb-4">
          <h2 className="text-sm font-medium mb-3">Participantes</h2>
          <div className="grid grid-cols-3 gap-3">
            <div><label className={rotulo}>Convidados adultos</label><input type="number" min="0" className={campo} value={conteudo.convidados_adultos} onChange={(e) => set("convidados_adultos", e.target.value)} /></div>
            <div><label className={rotulo}>Crianças</label><input type="number" min="0" className={campo} value={conteudo.criancas} onChange={(e) => set("criancas", e.target.value)} /></div>
            <div><label className={rotulo}>Staff do cliente</label><input type="number" min="0" className={campo} value={conteudo.staff_cliente} onChange={(e) => set("staff_cliente", e.target.value)} /></div>
          </div>
        </section>

        <section className="rounded-xl border border-[#E4E4E0] bg-white p-5 mb-4 space-y-4">
          <h2 className="text-sm font-medium">Conteúdo</h2>
          {([
            ["descricao", "Descrição do evento", 3],
            ["cronograma", "Cronograma do evento", 5],
            ["fb", "F&B", 8],
            ["pacote_bebidas", "Pacote de bebidas", 4],
            ["restricoes", "Restrições alimentares", 3],
            ["refeicoes_staff_cliente", "Refeições staff cliente", 3],
            ["refeicoes_staff_foodstory", "Refeições staff FoodStory", 3],
            ["material", "Material, mobiliário e decoração", 5],
            ["fardamento", "Fardamento (preenchido por defeito com o modelo padrão)", 12],
            ["avs", "Av's, animação, limpeza e outros serviços", 3],
            ["observacoes", "Observações e outras notas", 4],
          ] as [keyof CsConteudo, string, number][]).map(([k, r, linhas]) => (
            <div key={k}>
              <label className={rotulo}>{r}</label>
              <textarea rows={linhas} className={area} value={conteudo[k] as string} onChange={(e) => set(k, e.target.value as any)} />
            </div>
          ))}
        </section>

        <CsAnexos pipelineId={pipelineId} meuId={meuId} />

        <section className="rounded-xl border border-[#E4E4E0] bg-white p-5 mb-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-medium">Pessoal de sala incluído na proposta</h2>
            <button type="button" className="text-xs text-brand-500 hover:underline" onClick={() => set("pessoal", [...conteudo.pessoal, { funcao: FUNCOES_PESSOAL[0], numero: "", entrada: "", saida: "" }])}>
              + Adicionar grupo
            </button>
          </div>
          {conteudo.pessoal.length === 0 && <p className="text-xs text-[#6B6B6B]">Sem grupos. Podes juntar vários, com horários diferentes.</p>}
          <div className="space-y-2">
            {conteudo.pessoal.map((p, i) => (
              <div key={i} className="grid grid-cols-[1fr_80px_110px_110px_auto] gap-2 items-end">
                <div><label className={rotulo}>Função</label>
                  <select className={campo} value={p.funcao} onChange={(e) => mudarPessoal(i, { funcao: e.target.value })}>
                    {FUNCOES_PESSOAL.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select></div>
                <div><label className={rotulo}>Nº</label><input type="number" min="0" className={campo} value={p.numero} onChange={(e) => mudarPessoal(i, { numero: e.target.value })} /></div>
                <div><label className={rotulo}>Entrada</label><input type="time" className={campo} value={p.entrada} onChange={(e) => mudarPessoal(i, { entrada: e.target.value })} /></div>
                <div><label className={rotulo}>Saída</label><input type="time" className={campo} value={p.saida} onChange={(e) => mudarPessoal(i, { saida: e.target.value })} /></div>
                <button type="button" className="h-10 px-2 text-red-600 text-sm" onClick={() => set("pessoal", conteudo.pessoal.filter((_, j) => j !== i))} aria-label="Remover">×</button>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-[#E4E4E0] bg-white p-5 mb-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-medium">Momentos de serviço</h2>
            <button type="button" className="text-xs text-brand-500 hover:underline"
              onClick={() => set("momentos", [...conteudo.momentos, { momento: momentosLista[0] ?? "", inicio: "", fim: "", zona: "", bebidas: "", descricao: "", instrucoes: "" }])}>
              + Adicionar momento
            </button>
          </div>
          {conteudo.momentos.length === 0 && <p className="text-xs text-[#6B6B6B]">Sem momentos. A lista de momentos gere-se no Back Office.</p>}
          <div className="space-y-4">
            {conteudo.momentos.map((m, i) => (
              <div key={i} className="rounded-lg border border-[#EFEFEC] p-3">
                <div className="grid grid-cols-[1fr_110px_110px_auto] gap-2 items-end mb-2">
                  <div><label className={rotulo}>Momento</label>
                    <select className={campo} value={m.momento} onChange={(e) => mudarMomento(i, { momento: e.target.value })}>
                      {!momentosLista.includes(m.momento) && m.momento && <option value={m.momento}>{m.momento}</option>}
                      {momentosLista.map((x) => <option key={x} value={x}>{x}</option>)}
                    </select></div>
                  <div><label className={rotulo}>Hora de início</label><input type="time" className={campo} value={m.inicio} onChange={(e) => mudarMomento(i, { inicio: e.target.value })} /></div>
                  <div><label className={rotulo}>Hora de fim</label><input type="time" className={campo} value={m.fim} onChange={(e) => mudarMomento(i, { fim: e.target.value })} /></div>
                  <button type="button" className="h-10 px-2 text-red-600 text-sm" onClick={() => set("momentos", conteudo.momentos.filter((_, j) => j !== i))} aria-label="Remover momento">×</button>
                </div>
                <div className="grid sm:grid-cols-2 gap-2">
                  <div><label className={rotulo}>Zona</label><textarea rows={2} className={area} value={m.zona} onChange={(e) => mudarMomento(i, { zona: e.target.value })} /></div>
                  <div><label className={rotulo}>Bebidas</label><textarea rows={2} className={area} value={m.bebidas} onChange={(e) => mudarMomento(i, { bebidas: e.target.value })} /></div>
                  <div><label className={rotulo}>Descrição</label><textarea rows={3} className={area} value={m.descricao} onChange={(e) => mudarMomento(i, { descricao: e.target.value })} /></div>
                  <div><label className={rotulo}>Instruções operacionais</label><textarea rows={3} className={area} value={m.instrucoes} onChange={(e) => mudarMomento(i, { instrucoes: e.target.value })} /></div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {erro && <p className="text-sm text-red-600 mb-2">{erro}</p>}
        {aviso && !erro && <p className="text-sm text-green-700 mb-2">{aviso}</p>}
        <div className="flex flex-wrap items-center gap-3 mb-8">
          <input className="h-10 flex-1 min-w-[220px] rounded-lg border border-[#E4E4E0] px-3 text-sm" placeholder="Nota da alteração (opcional, fica no histórico)" value={nota} onChange={(e) => setNota(e.target.value)} />
          <button type="button" onClick={guardar} disabled={aGuardar} className="h-10 rounded-lg bg-brand-500 text-white text-sm font-medium px-5 hover:bg-brand-600 disabled:opacity-60">
            {aGuardar ? "A guardar…" : csId ? "Guardar nova versão" : "Criar CS"}
          </button>
        </div>

        <div className="mb-6">
          <TarefasEvento pipelineId={pipelineId} meuUtilizadorId={meuId} titulo="Tarefas desta CS / evento" />
        </div>

        {versoes.length > 0 && (
          <section className="rounded-xl border border-[#E4E4E0] bg-white p-5">
            <h2 className="text-sm font-medium mb-3">Histórico de versões</h2>
            <ul className="divide-y divide-[#EFEFEC] text-sm">
              {versoes.map((v) => (
                <li key={v.id} className="py-2 flex items-center gap-3">
                  <span className="font-medium w-10">V{v.versao}</span>
                  <span className="flex-1 min-w-0">
                    <span className="text-[#6B6B6B]">{quando(v.criado_em)} · {v.autor} · {v.estado}</span>
                    {v.nota && <span className="block text-xs">{v.nota}</span>}
                  </span>
                  <button type="button" className="text-xs text-brand-500 hover:underline" onClick={() => pedirImpressao(v)}>
                    Imprimir / PDF
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      <div className="hidden print:block cs-print">
        <CsDocumento {...docParaImprimir} anexos={anexosPrint} />
      </div>
      {preview && (
        <CsPdfPreview
          doc={{ numero: numero || "###-####", versao: preview.versao, estado: preview.estado, cabecalho: preview.cabecalho, conteudo: preview.conteudo }}
          anexos={anexosPrint}
          onFechar={() => setPreview(null)}
        />
      )}
    </>
  );
}
