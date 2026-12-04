"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { gruposDe } from "@/lib/grupos";
import HistoricoRegisto from "@/components/HistoricoRegisto";
import {
  BUCKET_FATURAS, COR_ESTADO_FATURA, EMPRESAS_FATURA, nifValido, num, urlsFaturas, verificar,
  type Fatura, type IvaFatura, type LinhaFatura,
} from "@/lib/faturas";

const campo = "h-9 w-full rounded-lg border border-[#E4E4E0] bg-white px-2 text-sm disabled:bg-[#F6F6F4]";
const rot = "block text-xs text-[#6B6B6B] mb-0.5";
const T = (v: any) => (v === null || v === undefined ? "" : String(v));

const linhaVazia = (ordem: number): LinhaFatura => ({ ordem, artigo_codigo: "", descricao: "", quantidade: "", unidade: "", preco_unitario: "", desconto_pct: "", total_linha: "", taxa_iva: "", lote: "", validade: "" });

export default function FaturaRevisao({ faturaId }: { faturaId: number }) {
  const router = useRouter();
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [meuId, setMeuId] = useState<number | null>(null);
  const [grupos, setGrupos] = useState<string[]>([]);
  const [f, setF] = useState<Fatura | null>(null);
  const [h, setH] = useState<Record<string, string>>({});
  const [linhas, setLinhas] = useState<LinhaFatura[]>([]);
  const [iva, setIva] = useState<IvaFatura[]>([]);
  const [original, setOriginal] = useState("");
  const [paginas, setPaginas] = useState<string[]>([]);
  const [ampliada, setAmpliada] = useState<string | null>(null);
  const [aGuardar, setAGuardar] = useState(false);

  const permitido = grupos.includes("Financeira") || grupos.includes("Direção");
  const ehDirecao = grupos.includes("Direção");

  const carregar = useCallback(async () => {
    if (!supabase) return;
    const { data: s } = await supabase.auth.getSession();
    if (!s.session) return router.push("/login");
    const { data: eu } = await supabase.from("utilizadores").select("id, grupos, grupo").eq("auth_user_id", s.session.user.id).maybeSingle();
    setMeuId((eu as any)?.id ?? null);
    setGrupos(gruposDe(eu as any));
    const { data, error } = await supabase.from("faturas").select("*").eq("id", faturaId).single();
    if (error || !data) { setErro(error?.message ?? "Fatura não encontrada."); setCarregado(true); return; }
    const fat = data as Fatura;
    setF(fat);
    const hh = {
      empresa: T(fat.empresa), tipo_documento: T(fat.tipo_documento), fornecedor_nome: T(fat.fornecedor_nome), fornecedor_nif: T(fat.fornecedor_nif),
      numero_documento: T(fat.numero_documento), data_documento: T(fat.data_documento), data_vencimento: T(fat.data_vencimento), atcud: T(fat.atcud),
      referencia: T(fat.referencia), moeda: T(fat.moeda || "EUR"), total_sem_iva: T(fat.total_sem_iva), total_iva: T(fat.total_iva), total_com_iva: T(fat.total_com_iva),
      observacoes: T(fat.observacoes),
    };
    setH(hh);
    const [{ data: l }, { data: v }] = await Promise.all([
      supabase.from("faturas_linhas").select("*").eq("fatura_id", faturaId).order("ordem"),
      supabase.from("faturas_iva").select("*").eq("fatura_id", faturaId).order("taxa"),
    ]);
    const ls: LinhaFatura[] = ((l as any[]) ?? []).map((x) => ({
      id: x.id, ordem: x.ordem, artigo_codigo: T(x.artigo_codigo), descricao: T(x.descricao), quantidade: T(x.quantidade), unidade: T(x.unidade),
      preco_unitario: T(x.preco_unitario), desconto_pct: T(x.desconto_pct), total_linha: T(x.total_linha), taxa_iva: T(x.taxa_iva), lote: T(x.lote), validade: T(x.validade),
    }));
    const vs: IvaFatura[] = ((v as any[]) ?? []).map((x) => ({ id: x.id, taxa: T(x.taxa), base: T(x.base), montante: T(x.montante) }));
    setLinhas(ls);
    setIva(vs);
    setOriginal(JSON.stringify({ hh, ls, vs }));
    setPaginas(await urlsFaturas(fat.ficheiros ?? []));
    setCarregado(true);
  }, [faturaId, router]);
  useEffect(() => { carregar(); }, [carregar]);

  const alterado = useMemo(() => JSON.stringify({ hh: h, ls: linhas, vs: iva }) !== original, [h, linhas, iva, original]);
  const bloqueada = f?.estado === "Exportada" || !permitido;
  const avisos = useMemo(() => (f ? verificar(h as any, linhas, iva) : []), [f, h, linhas, iva]);

  useEffect(() => {
    if (!alterado) return;
    const av = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", av);
    return () => window.removeEventListener("beforeunload", av);
  }, [alterado]);

  const setCampo = (k: string, v: string) => setH((x) => ({ ...x, [k]: v }));
  const mudaLinha = (i: number, p: Partial<LinhaFatura>) => setLinhas((l) => l.map((x, j) => (j === i ? { ...x, ...p } : x)));

  // Grava só o que mudou (assim o registo de alterações mostra o essencial).
  async function guardar(estadoNovo?: string): Promise<boolean> {
    if (!supabase || !f) return false;
    setAGuardar(true);
    setErro("");
    try {
      const orig = JSON.parse(original) as { hh: Record<string, string>; ls: LinhaFatura[]; vs: IvaFatura[] };
      const dados: any = {};
      const texto = ["empresa", "tipo_documento", "fornecedor_nome", "fornecedor_nif", "numero_documento", "atcud", "referencia", "moeda", "observacoes"];
      const datas = ["data_documento", "data_vencimento"];
      const numeros = ["total_sem_iva", "total_iva", "total_com_iva"];
      texto.forEach((k) => { if (h[k] !== orig.hh[k]) dados[k] = h[k].trim() || (k === "moeda" ? "EUR" : null); });
      datas.forEach((k) => { if (h[k] !== orig.hh[k]) dados[k] = h[k] || null; });
      numeros.forEach((k) => { if (h[k] !== orig.hh[k]) dados[k] = num(h[k]); });
      if (dados.fornecedor_nif) dados.fornecedor_nif = String(dados.fornecedor_nif).replace(/\D/g, "") || null;
      if (estadoNovo) {
        dados.estado = estadoNovo;
        if (estadoNovo === "Validada") { dados.validado_por = meuId; dados.validado_em = new Date().toISOString(); }
        if (estadoNovo === "Por validar") { dados.validado_por = null; dados.validado_em = null; dados.exportado_em = null; dados.lote_exportacao = null; }
      }
      if (Object.keys(dados).length) {
        const { error } = await supabase.from("faturas").update(dados).eq("id", faturaId);
        if (error) throw new Error(error.code === "23505" ? "Já existe uma fatura registada com este fornecedor (NIF) e este número de documento." : error.message);
      }
      // linhas
      const origPorId = new Map(orig.ls.filter((x) => x.id).map((x) => [x.id!, x]));
      const idsAtuais = new Set(linhas.filter((x) => x.id).map((x) => x.id!));
      const apagar = orig.ls.filter((x) => x.id && !idsAtuais.has(x.id)).map((x) => x.id!);
      if (apagar.length) await supabase.from("faturas_linhas").delete().in("id", apagar);
      const paraBD = (l: LinhaFatura, i: number) => ({
        fatura_id: faturaId, ordem: i + 1, artigo_codigo: l.artigo_codigo.trim() || null, descricao: l.descricao.trim() || null, quantidade: num(l.quantidade),
        unidade: l.unidade.trim() || null, preco_unitario: num(l.preco_unitario), desconto_pct: num(l.desconto_pct), total_linha: num(l.total_linha),
        taxa_iva: num(l.taxa_iva), lote: l.lote.trim() || null, validade: l.validade || null,
      });
      const novas: any[] = [];
      for (let i = 0; i < linhas.length; i++) {
        const l = linhas[i];
        if (!l.id) { novas.push(paraBD(l, i)); continue; }
        const o = origPorId.get(l.id);
        if (o && (JSON.stringify({ ...o, ordem: 0 }) !== JSON.stringify({ ...l, ordem: 0 }) || o.ordem !== i + 1)) {
          const { error } = await supabase.from("faturas_linhas").update(paraBD(l, i)).eq("id", l.id);
          if (error) throw new Error(error.message);
        }
      }
      if (novas.length) { const { error } = await supabase.from("faturas_linhas").insert(novas); if (error) throw new Error(error.message); }
      // iva
      const origIva = new Map(orig.vs.filter((x) => x.id).map((x) => [x.id!, x]));
      const idsIva = new Set(iva.filter((x) => x.id).map((x) => x.id!));
      const apagarIva = orig.vs.filter((x) => x.id && !idsIva.has(x.id)).map((x) => x.id!);
      if (apagarIva.length) await supabase.from("faturas_iva").delete().in("id", apagarIva);
      for (const x of iva) {
        const reg = { fatura_id: faturaId, taxa: num(x.taxa) ?? 0, base: num(x.base), montante: num(x.montante) };
        if (!x.id) await supabase.from("faturas_iva").insert(reg);
        else if (JSON.stringify(origIva.get(x.id)) !== JSON.stringify(x)) await supabase.from("faturas_iva").update(reg).eq("id", x.id);
      }
      setAviso(estadoNovo === "Validada" ? "Fatura validada." : estadoNovo === "Por validar" ? "Fatura reaberta." : "Alterações gravadas.");
      await carregar();
      return true;
    } catch (e: any) {
      setErro(e.message ?? "Erro ao gravar.");
      return false;
    } finally {
      setAGuardar(false);
    }
  }

  async function validar() {
    const falta: string[] = [];
    if (!h.fornecedor_nome.trim()) falta.push("fornecedor");
    if (!h.numero_documento.trim()) falta.push("nº do documento");
    if (!h.data_documento) falta.push("data");
    if (num(h.total_com_iva) === null) falta.push("total c/IVA");
    if (!h.empresa) falta.push("empresa");
    if (linhas.length === 0) falta.push("pelo menos uma linha");
    if (falta.length) return setErro(`Para validar falta: ${falta.join(", ")}.`);
    if (avisos.length && !window.confirm(`Há ${avisos.length} ${avisos.length === 1 ? "aviso" : "avisos"} de coerência. Validar mesmo assim?`)) return;
    await guardar("Validada");
  }

  async function eliminar() {
    if (!supabase || !f) return;
    if (!window.confirm("Eliminar esta fatura e as imagens? Não pode ser desfeito.")) return;
    if (f.ficheiros?.length) await supabase.storage.from(BUCKET_FATURAS).remove(f.ficheiros);
    const { error } = await supabase.from("faturas").delete().eq("id", faturaId);
    if (error) return setErro(error.message);
    router.push("/faturas");
  }

  if (!carregado) return <main className="max-w-7xl mx-auto px-4 py-8"><p className="text-sm text-[#6B6B6B]">A carregar…</p></main>;
  if (!f) return <main className="max-w-3xl mx-auto px-4 py-8"><p className="text-sm text-red-600">{erro}</p></main>;
  if (!permitido) return <main className="max-w-3xl mx-auto px-4 py-8"><p className="text-sm text-[#6B6B6B]">Esta área está disponível apenas para a Financeira e a Direção.</p></main>;

  const ti = (k: string, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block"><span className={rot}>{label}</span>
      <input className={campo} disabled={bloqueada} value={h[k] ?? ""} onChange={(e) => setCampo(k, e.target.value)} {...extra} />
    </label>
  );
  const cel = "h-8 w-full rounded border border-[#E4E4E0] bg-white px-1 text-xs disabled:bg-[#F6F6F4]";

  return (
    <main className="max-w-7xl mx-auto px-4 py-6">
      <a href="/faturas" className="text-xs text-[#6B6B6B] hover:underline">← Faturas</a>
      <div className="flex items-center justify-between flex-wrap gap-3 mt-1 mb-3">
        <h1 className="text-xl font-medium">Fatura {h.numero_documento || `#${f.id}`}
          <span className={`ml-3 rounded-full px-2 py-0.5 text-xs font-medium align-middle ${COR_ESTADO_FATURA[f.estado] ?? ""}`}>{f.estado}</span>
        </h1>
        <div className="flex items-center gap-2 flex-wrap">
          <HistoricoRegisto tabela="faturas" registoId={faturaId} />
          {!bloqueada && f.estado === "Por validar" && (
            <>
              <button onClick={() => guardar()} disabled={!alterado || aGuardar} className="h-9 rounded-lg border border-[#E4E4E0] bg-white text-sm px-3 disabled:opacity-50">Gravar</button>
              <button onClick={validar} disabled={aGuardar} className="h-9 rounded-lg bg-brand-500 text-white text-sm font-medium px-4 hover:bg-brand-600 disabled:opacity-60">Gravar e validar</button>
            </>
          )}
          {!bloqueada && f.estado === "Validada" && (
            <>
              {alterado && <button onClick={() => guardar()} disabled={aGuardar} className="h-9 rounded-lg border border-[#E4E4E0] bg-white text-sm px-3">Gravar</button>}
              <button onClick={() => guardar("Por validar")} disabled={aGuardar} className="h-9 rounded-lg border border-[#E4E4E0] bg-white text-sm px-3">Reabrir</button>
            </>
          )}
          {f.estado === "Exportada" && ehDirecao && (
            <button onClick={() => window.confirm("Reabrir uma fatura já exportada? Terá de ser exportada outra vez.") && guardar("Por validar")} className="h-9 rounded-lg border border-[#E4E4E0] bg-white text-sm px-3">Reabrir</button>
          )}
          {ehDirecao && <button onClick={eliminar} className="h-9 rounded-lg border border-red-200 text-red-600 text-sm px-3">Eliminar</button>}
        </div>
      </div>

      {erro && <p className="text-sm text-red-600 mb-2">{erro}</p>}
      {aviso && !erro && <p className="text-sm text-green-700 mb-2">{aviso}</p>}
      {f.leitura_erro && !f.fornecedor_nome && <p className="text-sm rounded-lg bg-yellow-50 border border-yellow-200 px-3 py-2 mb-2">A leitura automática falhou ({f.leitura_erro}). Preenche os dados à mão a partir da imagem.</p>}
      {f.estado === "Exportada" && <p className="text-xs text-[#6B6B6B] mb-2">Exportada em {f.exportado_em ? new Date(f.exportado_em).toLocaleString("pt-PT") : "—"} (lote {f.lote_exportacao}). Só a Direção a pode reabrir.</p>}

      <div className="grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4">
        {/* imagens */}
        <section className="rounded-xl border border-[#E4E4E0] bg-white p-3 lg:sticky lg:top-2 self-start max-h-[92vh] overflow-auto">
          <p className="text-xs text-[#6B6B6B] mb-2">Clica na imagem para ampliar.</p>
          <div className="space-y-2">
            {paginas.map((u, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              u && <img key={i} src={u} alt={`Página ${i + 1}`} className="w-full rounded border border-[#EFEFEC] cursor-zoom-in" onClick={() => setAmpliada(u)} />
            ))}
            {paginas.length === 0 && <p className="text-sm text-[#6B6B6B]">Sem imagens.</p>}
          </div>
        </section>

        {/* dados */}
        <section className="space-y-4 min-w-0">
          {avisos.length > 0 && (
            <div className="rounded-xl border border-yellow-300 bg-yellow-50 px-4 py-3 text-sm text-yellow-900">
              <p className="font-medium mb-1">Verifica antes de validar:</p>
              <ul className="list-disc pl-5 space-y-0.5">{avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>
            </div>
          )}

          <div className="rounded-xl border border-[#E4E4E0] bg-white p-4">
            <h2 className="text-sm font-medium mb-3">Documento</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              {ti("fornecedor_nome", "Fornecedor *")}
              <label className="block"><span className={rot}>NIF do fornecedor {h.fornecedor_nif && !nifValido(h.fornecedor_nif) && <b className="text-red-600">· inválido</b>}</span>
                <input className={campo} disabled={bloqueada} value={h.fornecedor_nif ?? ""} onChange={(e) => setCampo("fornecedor_nif", e.target.value)} />
              </label>
              {ti("tipo_documento", "Tipo de documento")}
              {ti("numero_documento", "N.º do documento *")}
              {ti("data_documento", "Data *", { type: "date" })}
              {ti("data_vencimento", "Vencimento", { type: "date" })}
              <label className="block"><span className={rot}>Empresa que recebe *</span>
                <select className={campo} disabled={bloqueada} value={h.empresa ?? ""} onChange={(e) => setCampo("empresa", e.target.value)}>
                  <option value="">—</option>
                  {EMPRESAS_FATURA.map((e) => <option key={e}>{e}</option>)}
                </select>
              </label>
              {ti("referencia", "Referência / nº de encomenda")}
              {ti("atcud", "ATCUD")}
              {ti("moeda", "Moeda")}
            </div>
            <label className="block mt-3"><span className={rot}>Observações</span>
              <textarea className="w-full rounded-lg border border-[#E4E4E0] px-2 py-1 text-sm disabled:bg-[#F6F6F4]" rows={2} disabled={bloqueada} value={h.observacoes ?? ""} onChange={(e) => setCampo("observacoes", e.target.value)} />
            </label>
          </div>

          <div className="rounded-xl border border-[#E4E4E0] bg-white p-4">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-medium">Linhas</h2>
              {!bloqueada && <button onClick={() => setLinhas((l) => [...l, linhaVazia(l.length + 1)])} className="text-xs text-brand-500 hover:underline">+ Linha</button>}
            </div>
            <div className="overflow-auto">
              <table className="text-xs min-w-[760px] w-full">
                <thead className="text-[#6B6B6B] text-left">
                  <tr><th className="p-1 w-20">Artigo</th><th className="p-1">Descrição</th><th className="p-1 w-14">Qtd</th><th className="p-1 w-12">Un.</th><th className="p-1 w-16">P. unit.</th><th className="p-1 w-12">Desc.%</th><th className="p-1 w-16">Total</th><th className="p-1 w-12">IVA%</th><th className="p-1 w-24">Lote</th><th className="p-1 w-28">Validade</th><th className="w-6"></th></tr>
                </thead>
                <tbody>
                  {linhas.map((l, i) => (
                    <tr key={l.id ?? `n${i}`} className="align-top">
                      <td className="p-0.5"><input className={cel} disabled={bloqueada} value={l.artigo_codigo} onChange={(e) => mudaLinha(i, { artigo_codigo: e.target.value })} /></td>
                      <td className="p-0.5"><input className={cel} disabled={bloqueada} value={l.descricao} onChange={(e) => mudaLinha(i, { descricao: e.target.value })} /></td>
                      <td className="p-0.5"><input className={`${cel} text-right`} disabled={bloqueada} value={l.quantidade} onChange={(e) => mudaLinha(i, { quantidade: e.target.value })} /></td>
                      <td className="p-0.5"><input className={cel} disabled={bloqueada} value={l.unidade} onChange={(e) => mudaLinha(i, { unidade: e.target.value })} /></td>
                      <td className="p-0.5"><input className={`${cel} text-right`} disabled={bloqueada} value={l.preco_unitario} onChange={(e) => mudaLinha(i, { preco_unitario: e.target.value })} /></td>
                      <td className="p-0.5"><input className={`${cel} text-right`} disabled={bloqueada} value={l.desconto_pct} onChange={(e) => mudaLinha(i, { desconto_pct: e.target.value })} /></td>
                      <td className="p-0.5"><input className={`${cel} text-right`} disabled={bloqueada} value={l.total_linha} onChange={(e) => mudaLinha(i, { total_linha: e.target.value })} /></td>
                      <td className="p-0.5"><input className={`${cel} text-right`} disabled={bloqueada} value={l.taxa_iva} onChange={(e) => mudaLinha(i, { taxa_iva: e.target.value })} /></td>
                      <td className="p-0.5"><input className={cel} disabled={bloqueada} value={l.lote} onChange={(e) => mudaLinha(i, { lote: e.target.value })} /></td>
                      <td className="p-0.5"><input type="date" className={cel} disabled={bloqueada} value={l.validade} onChange={(e) => mudaLinha(i, { validade: e.target.value })} /></td>
                      <td className="p-0.5">{!bloqueada && <button onClick={() => setLinhas((x) => x.filter((_, j) => j !== i))} className="text-red-600 px-1" title="Retirar linha">×</button>}</td>
                    </tr>
                  ))}
                  {linhas.length === 0 && <tr><td colSpan={11} className="p-3 text-[#6B6B6B]">Sem linhas.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="rounded-xl border border-[#E4E4E0] bg-white p-4">
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-sm font-medium">IVA</h2>
                {!bloqueada && <button onClick={() => setIva((x) => [...x, { taxa: "", base: "", montante: "" }])} className="text-xs text-brand-500 hover:underline">+ Taxa</button>}
              </div>
              <table className="text-xs w-full">
                <thead className="text-[#6B6B6B] text-left"><tr><th className="p-1">Taxa %</th><th className="p-1">Base</th><th className="p-1">Montante</th><th className="w-6"></th></tr></thead>
                <tbody>
                  {iva.map((x, i) => (
                    <tr key={x.id ?? `n${i}`}>
                      {(["taxa", "base", "montante"] as const).map((k) => (
                        <td key={k} className="p-0.5"><input className={`${cel} text-right`} disabled={bloqueada} value={x[k]} onChange={(e) => setIva((l) => l.map((y, j) => (j === i ? { ...y, [k]: e.target.value } : y)))} /></td>
                      ))}
                      <td>{!bloqueada && <button onClick={() => setIva((l) => l.filter((_, j) => j !== i))} className="text-red-600 px-1">×</button>}</td>
                    </tr>
                  ))}
                  {iva.length === 0 && <tr><td colSpan={4} className="p-2 text-[#6B6B6B]">Sem resumo de IVA.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="rounded-xl border border-[#E4E4E0] bg-white p-4 grid gap-3 content-start">
              <h2 className="text-sm font-medium">Totais</h2>
              {ti("total_sem_iva", "Total s/IVA", { inputMode: "decimal" })}
              {ti("total_iva", "IVA", { inputMode: "decimal" })}
              {ti("total_com_iva", "Total c/IVA *", { inputMode: "decimal" })}
            </div>
          </div>
        </section>
      </div>

      {ampliada && (
        <div className="fixed inset-0 z-[80] bg-black/85 overflow-auto p-4 cursor-zoom-out" onClick={() => setAmpliada(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={ampliada} alt="" className="mx-auto max-w-none w-[1400px]" />
        </div>
      )}
    </main>
  );
}
