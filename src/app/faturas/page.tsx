"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { gruposDe } from "@/lib/grupos";
import { norm } from "@/lib/inventario";
import { prepararFicheiro } from "@/lib/csAnexos";
import {
  BUCKET_FATURAS, COR_ESTADO_FATURA, ESTADOS_FATURA, csvPlano, dataPt, descarregarFicheiro, dinheiro, excelPhc, paraIA,
  type Fatura, type FaturaExport, type IvaFatura, type LinhaFatura,
} from "@/lib/faturas";

const sel = "h-9 rounded-lg border border-[#E4E4E0] bg-white px-2 text-sm";
const dataIso = (v: any) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const soDigitos = (v: any) => String(v ?? "").replace(/\D/g, "") || null;
const numero = (v: any) => (typeof v === "number" && isFinite(v) ? v : null);

export default function FaturasPage() {
  const router = useRouter();
  const [carregado, setCarregado] = useState(false);
  const [permitido, setPermitido] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [meuId, setMeuId] = useState<number | null>(null);
  const [faturas, setFaturas] = useState<Fatura[]>([]);
  const [fEstado, setFEstado] = useState("Todos");
  const [pesquisa, setPesquisa] = useState("");
  const [marcadas, setMarcadas] = useState<Set<number>>(new Set());
  const [progresso, setProgresso] = useState("");
  const [aExportar, setAExportar] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const camara = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    if (!supabase) return;
    const { data: s } = await supabase.auth.getSession();
    if (!s.session) return router.push("/login");
    const { data: eu } = await supabase.from("utilizadores").select("id, grupos, grupo").eq("auth_user_id", s.session.user.id).maybeSingle();
    setMeuId((eu as any)?.id ?? null);
    const g = gruposDe(eu as any);
    const ok = g.includes("Financeira") || g.includes("Direção");
    setPermitido(ok);
    if (ok) {
      const { data, error } = await supabase.from("faturas").select("*").order("data_documento", { ascending: false, nullsFirst: true }).order("id", { ascending: false }).limit(1000);
      if (error) setErro(error.message + " (o ficheiro faturas.sql já foi corrido?)");
      else { setFaturas((data as Fatura[]) ?? []); setErro(""); }
    }
    setCarregado(true);
  }, [router]);
  useEffect(() => { carregar(); }, [carregar]);

  // ---- carregar e ler faturas ----
  async function processar(files: FileList | null) {
    if (!supabase || !files || files.length === 0) return;
    setErro(""); setAviso("");
    const { data: s } = await supabase.auth.getSession();
    const token = s.session?.access_token;
    const lista = Array.from(files);
    let ok = 0;
    const problemas: string[] = [];
    for (let i = 0; i < lista.length; i++) {
      const f = lista[i];
      const prefixo = `Fatura ${i + 1} de ${lista.length}`;
      try {
        setProgresso(`${prefixo}: a preparar «${f.name}»…`);
        const paginas = await prepararFicheiro(f);
        if (paginas.length > 6) throw new Error("tem mais de 6 páginas");
        const { data: criada, error: ec } = await supabase.from("faturas").insert({ criado_por: meuId, estado: "Por validar" }).select("id").single();
        if (ec) throw new Error(ec.message);
        const id = (criada as any).id as number;

        setProgresso(`${prefixo}: a guardar as imagens…`);
        const caminhos: string[] = [];
        for (let p = 0; p < paginas.length; p++) {
          const c = `${id}/pag-${p + 1}.jpg`;
          const r = await supabase.storage.from(BUCKET_FATURAS).upload(c, paginas[p].blob, { contentType: "image/jpeg", upsert: true });
          if (r.error) throw new Error(r.error.message);
          caminhos.push(c);
        }
        await supabase.from("faturas").update({ ficheiros: caminhos }).eq("id", id);

        setProgresso(`${prefixo}: a ler com IA…`);
        const b64 = await Promise.all(paginas.slice(0, 4).map((p) => paraIA(p.blob)));
        const resp = await fetch("/api/faturas/ler", {
          method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ paginas: b64 }),
        });
        const corpo = await resp.json().catch(() => ({}));
        if (!resp.ok || !corpo.fatura) {
          await supabase.from("faturas").update({ leitura_erro: corpo.erro ?? `Falha na leitura (${resp.status})` }).eq("id", id);
          problemas.push(`«${f.name}»: ${corpo.erro ?? "falha na leitura"} — a fatura ficou guardada para preencher à mão.`);
          continue;
        }
        const d = corpo.fatura;
        const nome = norm(String(d.cliente_nome ?? ""));
        const empresa = nome.includes("vandelli") ? "Vandelli" : nome.includes("regium") ? "Regium" : nome ? "Foodstory" : null;
        const { error: eu } = await supabase.from("faturas").update({
          empresa, tipo_documento: d.tipo_documento ?? null, fornecedor_nome: d.fornecedor_nome ?? null, fornecedor_nif: soDigitos(d.fornecedor_nif),
          numero_documento: d.numero_documento ?? null, data_documento: dataIso(d.data_documento), data_vencimento: dataIso(d.data_vencimento),
          atcud: d.atcud ?? null, referencia: d.referencia ?? null, moeda: d.moeda || "EUR", total_sem_iva: numero(d.total_sem_iva),
          total_iva: numero(d.total_iva), total_com_iva: numero(d.total_com_iva),
          observacoes: [d.observacoes, ...(d.avisos ?? []).map((a: string) => `Aviso da leitura: ${a}`)].filter(Boolean).join("\n") || null,
          leitura: d,
        }).eq("id", id);
        if (eu) {
          if (eu.code === "23505") {
            await supabase.from("faturas").delete().eq("id", id);
            await supabase.storage.from(BUCKET_FATURAS).remove(caminhos);
            problemas.push(`«${f.name}»: o documento ${d.numero_documento} deste fornecedor já está registado (não foi duplicado).`);
            continue;
          }
          throw new Error(eu.message);
        }
        const linhas = (d.linhas ?? []).map((l: any, n: number) => ({
          fatura_id: id, ordem: n + 1, artigo_codigo: l.artigo_codigo ?? null, descricao: l.descricao ?? null, quantidade: numero(l.quantidade), unidade: l.unidade ?? null,
          preco_unitario: numero(l.preco_unitario), desconto_pct: numero(l.desconto_pct), total_linha: numero(l.total_linha), taxa_iva: numero(l.taxa_iva),
          lote: l.lote ?? null, validade: dataIso(l.validade),
        }));
        if (linhas.length) await supabase.from("faturas_linhas").insert(linhas);
        const iva = (d.iva ?? []).map((x: any) => ({ fatura_id: id, taxa: numero(x.taxa) ?? 0, base: numero(x.base), montante: numero(x.montante) }));
        if (iva.length) await supabase.from("faturas_iva").insert(iva);
        ok++;
      } catch (e: any) {
        problemas.push(`«${f.name}»: ${e.message ?? "erro"}`);
      }
    }
    setProgresso("");
    if (ok) setAviso(`${ok} ${ok === 1 ? "fatura lida" : "faturas lidas"}. Abre cada uma para confirmar os dados e validar.`);
    if (problemas.length) setErro(problemas.join("\n"));
    if (input.current) input.current.value = "";
    if (camara.current) camara.current.value = "";
    carregar();
  }

  // ---- exportação ----
  async function exportar(formato: "xlsx" | "csv") {
    if (!supabase || marcadas.size === 0) return;
    setAExportar(true);
    try {
      const escolhidas = faturas.filter((f) => marcadas.has(f.id));
      if (escolhidas.some((f) => f.estado === "Por validar")) throw new Error("Só se exportam faturas validadas. Valida primeiro as que estão «Por validar».");
      const ids = escolhidas.map((f) => f.id);
      const [{ data: l }, { data: v }] = await Promise.all([
        supabase.from("faturas_linhas").select("*").in("fatura_id", ids).order("ordem"),
        supabase.from("faturas_iva").select("*").in("fatura_id", ids),
      ]);
      const txt = (x: any) => (x === null || x === undefined ? "" : String(x));
      const completas: FaturaExport[] = escolhidas.map((f) => ({
        ...f,
        linhas: ((l as any[]) ?? []).filter((x) => x.fatura_id === f.id).map((x): LinhaFatura => ({
          ordem: x.ordem, artigo_codigo: txt(x.artigo_codigo), descricao: txt(x.descricao), quantidade: txt(x.quantidade), unidade: txt(x.unidade),
          preco_unitario: txt(x.preco_unitario), desconto_pct: txt(x.desconto_pct), total_linha: txt(x.total_linha), taxa_iva: txt(x.taxa_iva), lote: txt(x.lote), validade: txt(x.validade),
        })),
        iva: ((v as any[]) ?? []).filter((x) => x.fatura_id === f.id).map((x): IvaFatura => ({ taxa: txt(x.taxa), base: txt(x.base), montante: txt(x.montante) })),
      }));
      const agora = new Date();
      const p2 = (n: number) => String(n).padStart(2, "0");
      const lote = `PHC-${agora.getFullYear()}${p2(agora.getMonth() + 1)}${p2(agora.getDate())}-${p2(agora.getHours())}${p2(agora.getMinutes())}`;
      if (formato === "xlsx") descarregarFicheiro(await excelPhc(completas, lote), `${lote}.xlsx`);
      else descarregarFicheiro(new Blob([csvPlano(completas, lote)], { type: "text/csv;charset=utf-8" }), `${lote}.csv`);
      await supabase.from("faturas").update({ estado: "Exportada", exportado_em: new Date().toISOString(), lote_exportacao: lote }).in("id", ids);
      setAviso(`${ids.length} ${ids.length === 1 ? "fatura exportada" : "faturas exportadas"} (lote ${lote}).`);
      setMarcadas(new Set());
      carregar();
    } catch (e: any) {
      setErro(e.message ?? "Erro ao exportar.");
    }
    setAExportar(false);
  }

  const visiveis = useMemo(() => {
    const q = norm(pesquisa);
    return faturas.filter((f) => (fEstado === "Todos" || f.estado === fEstado) && (!q || norm(`${f.fornecedor_nome ?? ""} ${f.numero_documento ?? ""} ${f.fornecedor_nif ?? ""}`).includes(q)));
  }, [faturas, fEstado, pesquisa]);
  const contagem = (e: string) => faturas.filter((f) => f.estado === e).length;

  if (!carregado) return <main className="max-w-6xl mx-auto px-4 py-8"><p className="text-sm text-[#6B6B6B]">A carregar…</p></main>;
  if (!permitido)
    return (
      <main className="max-w-3xl mx-auto px-4 py-8">
        <h1 className="text-xl font-medium mb-2">Faturas</h1>
        <p className="text-sm text-[#6B6B6B]">Esta área está disponível apenas para a Financeira e a Direção.</p>
      </main>
    );

  return (
    <main className="max-w-6xl mx-auto px-4 py-6">
      <div className="flex items-center justify-between flex-wrap gap-3 mb-1">
        <h1 className="text-2xl font-medium">Faturas</h1>
        <div className="flex gap-2">
          <button onClick={() => input.current?.click()} className="h-9 rounded-lg bg-brand-500 text-white text-sm font-medium px-4 hover:bg-brand-600">+ Carregar faturas (PDF ou foto)</button>
          <button onClick={() => camara.current?.click()} className="h-9 rounded-lg border border-[#E4E4E0] bg-white text-sm px-3 md:hidden">Tirar foto</button>
        </div>
        <input ref={input} type="file" accept="application/pdf,image/*" multiple hidden onChange={(e) => processar(e.target.files)} />
        <input ref={camara} type="file" accept="image/*" capture="environment" hidden onChange={(e) => processar(e.target.files)} />
      </div>
      <p className="text-sm text-[#6B6B6B] mb-4">A IA lê a fatura e preenche os dados; confirmas e validas; depois exportas um ficheiro para importar no PHC.</p>

      {progresso && <p className="text-sm rounded-lg bg-[#F6F6F4] px-3 py-2 mb-3">{progresso}</p>}
      {erro && <p className="text-sm text-red-600 whitespace-pre-line mb-3">{erro}</p>}
      {aviso && !erro && <p className="text-sm text-green-700 mb-3">{aviso}</p>}

      <div className="flex flex-wrap items-center gap-2 mb-3">
        <select className={sel} value={fEstado} onChange={(e) => setFEstado(e.target.value)}>
          <option value="Todos">Estado: todos ({faturas.length})</option>
          {ESTADOS_FATURA.map((e) => <option key={e} value={e}>{e} ({contagem(e)})</option>)}
        </select>
        <input className={`${sel} w-64`} placeholder="Fornecedor, NIF ou nº documento" value={pesquisa} onChange={(e) => setPesquisa(e.target.value)} />
        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs text-[#6B6B6B]">{marcadas.size} selecionadas</span>
          <button disabled={marcadas.size === 0 || aExportar} onClick={() => exportar("xlsx")} className="h-9 rounded-lg bg-brand-500 text-white text-sm font-medium px-3 hover:bg-brand-600 disabled:opacity-50">Exportar Excel PHC</button>
          <button disabled={marcadas.size === 0 || aExportar} onClick={() => exportar("csv")} className="h-9 rounded-lg border border-[#E4E4E0] bg-white text-sm px-3 disabled:opacity-50">CSV</button>
        </div>
      </div>

      <div className="rounded-xl border border-[#E4E4E0] bg-white overflow-auto">
        <table className="w-full text-sm">
          <thead className="bg-[#FAFAF8] text-xs text-[#6B6B6B] text-left">
            <tr>
              <th className="p-2 w-8"></th><th className="p-2">Data</th><th className="p-2">Fornecedor</th><th className="p-2">N.º documento</th>
              <th className="p-2">Empresa</th><th className="p-2 text-right">Total c/IVA</th><th className="p-2">Estado</th>
            </tr>
          </thead>
          <tbody>
            {visiveis.map((f) => (
              <tr key={f.id} className="border-t border-[#EFEFEC] hover:bg-[#FAFAF8] cursor-pointer" onClick={() => router.push(`/faturas/${f.id}`)}>
                <td className="p-2" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox" disabled={f.estado === "Por validar"} checked={marcadas.has(f.id)}
                    onChange={(e) => setMarcadas((m) => { const n = new Set(m); if (e.target.checked) n.add(f.id); else n.delete(f.id); return n; })}
                  />
                </td>
                <td className="p-2 whitespace-nowrap">{dataPt(f.data_documento)}</td>
                <td className="p-2 font-medium">{f.fornecedor_nome ?? <span className="text-[#A3A3A3]">(por preencher)</span>}<span className="block text-[11px] text-[#6B6B6B] font-normal">{f.fornecedor_nif ?? ""}</span></td>
                <td className="p-2">{f.numero_documento ?? "—"}</td>
                <td className="p-2">{f.empresa ?? "—"}</td>
                <td className="p-2 text-right">{dinheiro(f.total_com_iva)} {f.moeda}</td>
                <td className="p-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${COR_ESTADO_FATURA[f.estado] ?? ""}`}>{f.estado}</span>
                  {f.leitura_erro && !f.fornecedor_nome && <span className="block text-[11px] text-red-600">leitura falhou</span>}
                </td>
              </tr>
            ))}
            {visiveis.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-[#6B6B6B]">Sem faturas. Carrega um PDF ou uma foto para começar.</td></tr>}
          </tbody>
        </table>
      </div>
    </main>
  );
}
