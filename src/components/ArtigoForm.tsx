"use client";

import HistoricoRegisto from "@/components/HistoricoRegisto";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { CATEGORIAS_COM_UNIDADE_ALT, enviarFoto, formatarQtd, lerQtd, urlsAssinadas, type Armazem, type Artigo, type Categoria, type Empresa, type Subgrupo } from "@/lib/inventario";

const campo = "h-9 w-full rounded-lg border border-[#E7E6F0] bg-white px-2 text-sm";

export default function ArtigoForm({
  artigo, categoria, subgrupos, armazens, empresas, stockInicial, minInicial, onGuardado, onFechar,
}: {
  artigo: Artigo | null; // null = novo
  categoria: Categoria;
  subgrupos: Subgrupo[];
  armazens: Armazem[];
  empresas: Empresa[];
  stockInicial: Record<number, number>;
  minInicial: Record<number, number>;
  onGuardado: () => void;
  onFechar: () => void;
}) {
  const [nome, setNome] = useState(artigo?.nome ?? "");
  const [subId, setSubId] = useState<string>(artigo?.subgrupo_id ? String(artigo.subgrupo_id) : "");
  const [colecao, setColecao] = useState(artigo?.colecao ?? "");
  const [material, setMaterial] = useState(artigo?.material ?? "");
  const [cor, setCor] = useState(artigo?.cor ?? "");
  const [notas, setNotas] = useState(artigo?.notas ?? "");
  const [ativo, setAtivo] = useState(artigo?.ativo ?? true);
  const [stock, setStock] = useState<Record<number, string>>(
    Object.fromEntries(armazens.map((a) => [a.id, String(stockInicial[a.id] ?? 0)]))
  );
  const [minimo, setMinimo] = useState<Record<number, string>>(
    Object.fromEntries(armazens.map((a) => [a.id, String(minInicial[a.id] ?? 0)]))
  );
  const [unidade, setUnidade] = useState(artigo?.unidade ?? "");
  const [unidadeAlt, setUnidadeAlt] = useState(artigo?.unidade_alt ?? "");
  const [qtdAlt, setQtdAlt] = useState(artigo?.qtd_por_alt != null ? String(artigo.qtd_por_alt) : "");
  const [preco, setPreco] = useState(artigo?.preco_unitario != null ? String(artigo.preco_unitario) : "");
  const [ficheiro, setFicheiro] = useState<File | null>(null);
  const [previa, setPrevia] = useState<string>("");
  const [aGuardar, setAGuardar] = useState(false);
  const [erro, setErro] = useState("");
  const [ampliada, setAmpliada] = useState(false);
  const inputGaleria = useRef<HTMLInputElement>(null);
  const inputCamara = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (artigo?.foto_path) urlsAssinadas([artigo.foto_path]).then((m) => setPrevia(m[artigo.foto_path!] ?? ""));
  }, [artigo]);

  useEffect(() => {
    if (!ficheiro) return;
    const u = URL.createObjectURL(ficheiro);
    setPrevia(u);
    return () => URL.revokeObjectURL(u);
  }, [ficheiro]);

  async function guardar() {
    if (!supabase) return;
    if (!nome.trim()) return setErro("Indica o nome do artigo.");
    const usaAlt = CATEGORIAS_COM_UNIDADE_ALT.includes(categoria.nome);
    const fAlt = Number(qtdAlt.replace(",", "."));
    if (usaAlt && (unidadeAlt.trim() !== "" || qtdAlt.trim() !== "") && (!unidadeAlt.trim() || !(fAlt > 0)))
      return setErro("Para usar uma unidade alternativa indica o nome (ex.: CX) e quantas unidades base tem (ex.: 24).");
    setAGuardar(true);
    setErro("");
    try {
      const dados = {
        nome: nome.trim(), subgrupo_id: subId ? Number(subId) : null, colecao: colecao.trim() || null,
        material: material.trim() || null, cor: cor.trim() || null, notas: notas.trim() || null, ativo,
        unidade: unidade.trim() || null,
        unidade_alt: usaAlt && unidadeAlt.trim() ? unidadeAlt.trim() : null,
        qtd_por_alt: usaAlt && unidadeAlt.trim() ? fAlt : null,
        preco_unitario: preco.trim() === "" ? null : Number(preco.replace(",", ".")) || 0,
      };
      let id = artigo?.id ?? 0;
      let codigo = artigo?.codigo ?? "";
      if (artigo) {
        const { error } = await supabase.from("inv_artigos").update(dados).eq("id", id);
        if (error) throw new Error(error.message);
      } else {
        // Código novo: prefixo da categoria + número seguinte.
        const prefixo = ({ Bebidas: "BEB", Comida: "COM", "Mobiliário": "MOB", "Material Buffet": "BUF", "Material de Sala": "SAL",
          "Produtos de Limpeza": "LIM", Lavandaria: "LAV", "Material de Cozinha": "COZ", "Material Diverso": "DIV" } as Record<string, string>)[categoria.nome] ?? "ART";
        const { data: ult } = await supabase.from("inv_artigos").select("codigo").like("codigo", `${prefixo}%`).order("codigo", { ascending: false }).limit(1);
        const n = ult && ult[0] ? parseInt(String(ult[0].codigo).slice(prefixo.length), 10) + 1 : 1;
        codigo = `${prefixo}${String(n).padStart(4, "0")}`;
        const { data, error } = await supabase.from("inv_artigos").insert({ ...dados, codigo, categoria_id: categoria.id }).select("id").single();
        if (error) throw new Error(error.message);
        id = (data as any).id;
      }
      const altAtual = { unidade_alt: unidadeAlt.trim() || null, qtd_por_alt: Number(qtdAlt.replace(",", ".")) || null };
      const linhas = armazens.map((a) => ({
        artigo_id: id, armazem_id: a.id, quantidade: lerQtd(String(stock[a.id]), altAtual),
        stock_minimo: lerQtd(String(minimo[a.id]), altAtual), atualizado_em: new Date().toISOString(),
      }));
      const { error: e2 } = await supabase.from("inv_stock").upsert(linhas, { onConflict: "artigo_id,armazem_id" });
      if (e2) throw new Error(e2.message);
      if (ficheiro) await enviarFoto(id, codigo, ficheiro);
      onGuardado();
    } catch (e: any) {
      setErro(e.message ?? "Erro ao guardar.");
      setAGuardar(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center overflow-auto p-4" onClick={onFechar}>
      <div className="bg-white rounded-xl w-full max-w-xl p-5 my-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-medium">{artigo ? `${artigo.codigo} · Editar artigo` : `Novo artigo · ${categoria.nome}`}</h2>
          <div className="flex items-center gap-3">
            {artigo && (
              <HistoricoRegisto
                tabela="inv_artigos"
                registoId={artigo.id}
                extras={[{ tabela: "inv_stock", prefixo: `${artigo.id}/`, rotulo: "stock" }]}
                className="h-8 rounded-lg border border-[#E7E6F0] px-3 text-xs hover:border-brand-400"
              />
            )}
            <button onClick={onFechar} className="text-sm text-[#6B6B76]">Fechar</button>
          </div>
        </div>

        <div className="flex gap-4 mb-4">
          <div
            className={`w-28 h-28 shrink-0 rounded-lg border border-[#E7E6F0] bg-[#FAFAFD] flex items-center justify-center overflow-hidden ${previa ? "cursor-zoom-in" : ""}`}
            onClick={() => previa && setAmpliada(true)}
            title={previa ? "Clicar para ampliar" : undefined}
          >
            {previa ? <img src={previa} alt="" className="w-full h-full object-contain" /> : <span className="text-xs text-[#A3A3AE]">Sem foto</span>}
          </div>
          <div className="flex flex-col gap-2 justify-center">
            <button type="button" onClick={() => inputGaleria.current?.click()} className="h-9 rounded-lg border border-[#E7E6F0] px-3 text-sm">Escolher imagem…</button>
            <button type="button" onClick={() => inputCamara.current?.click()} className="h-9 rounded-lg border border-[#E7E6F0] px-3 text-sm">Tirar foto (telemóvel)</button>
            <input ref={inputGaleria} type="file" accept="image/*" hidden onChange={(e) => setFicheiro(e.target.files?.[0] ?? null)} />
            <input ref={inputCamara} type="file" accept="image/*" capture="environment" hidden onChange={(e) => setFicheiro(e.target.files?.[0] ?? null)} />
            <p className="text-[11px] text-[#6B6B76]">A imagem é reduzida automaticamente (poucos KB).</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 mb-3">
          <label className="col-span-2 text-xs text-[#6B6B76]">Nome
            <input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} />
          </label>
          <label className="text-xs text-[#6B6B76]">Subgrupo
            <select className={campo} value={subId} onChange={(e) => setSubId(e.target.value)}>
              <option value="">—</option>
              {subgrupos.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
          </label>
          <label className="text-xs text-[#6B6B76]">Coleção
            <input className={campo} value={colecao} onChange={(e) => setColecao(e.target.value)} />
          </label>
          <label className="text-xs text-[#6B6B76]">Material
            <input className={campo} value={material} onChange={(e) => setMaterial(e.target.value)} />
          </label>
          <label className="text-xs text-[#6B6B76]">Cor
            <input className={campo} value={cor} onChange={(e) => setCor(e.target.value)} />
          </label>
          <label className="text-xs text-[#6B6B76]">Unidade
            <input className={campo} value={unidade} onChange={(e) => setUnidade(e.target.value)} placeholder="ex.: 1 kg, cx, un" />
          </label>
          {CATEGORIAS_COM_UNIDADE_ALT.includes(categoria.nome) && (
            <>
              <label className="text-xs text-[#6B6B76]">Unidade alternativa
                <input className={campo} value={unidadeAlt} onChange={(e) => setUnidadeAlt(e.target.value)} placeholder="ex.: CX" />
              </label>
              <label className="text-xs text-[#6B6B76]">Unidades base por unidade alternativa
                <input className={campo} inputMode="decimal" value={qtdAlt} onChange={(e) => setQtdAlt(e.target.value)} placeholder="ex.: 24" />
              </label>
              {unidadeAlt.trim() && Number(qtdAlt.replace(",", ".")) > 0 && (
                <p className="col-span-2 text-[11px] text-[#6B6B76] -mt-1">
                  1 {unidadeAlt.trim()} = {qtdAlt} {unidade.trim() || "unidades"}. Nos campos de stock podes escrever, por exemplo, «5 {unidadeAlt.trim()}» e a app converte.
                </p>
              )}
            </>
          )}
          <label className="text-xs text-[#6B6B76]">Preço unitário (€)
            <input className={campo} inputMode="decimal" value={preco} onChange={(e) => setPreco(e.target.value)} />
          </label>
          <label className="col-span-2 text-xs text-[#6B6B76]">Notas
            <input className={campo} value={notas} onChange={(e) => setNotas(e.target.value)} />
          </label>
        </div>

        <p className="text-xs font-medium mb-1">Stock e stock mínimo por armazém</p>
        <div className="grid grid-cols-1 gap-2 mb-3">
          {armazens.filter((a) => a.ativo || (stockInicial[a.id] ?? 0) > 0 || (minInicial[a.id] ?? 0) > 0).map((a) => (
            <div key={a.id} className="grid grid-cols-[1fr_90px_90px] gap-2 items-end text-xs text-[#6B6B76]">
              <span className="pb-2">{empresas.find((e) => e.id === a.empresa_id)?.nome} — {a.nome}</span>
              <label>Stock
                <input className={campo} inputMode="decimal" value={stock[a.id] ?? "0"} onChange={(e) => setStock({ ...stock, [a.id]: e.target.value })} />
                {Number(qtdAlt.replace(",", ".")) > 0 && unidadeAlt.trim() && (
                  <span className="text-[10px]">= {formatarQtd(lerQtd(String(stock[a.id] ?? "0"), { unidade_alt: unidadeAlt.trim(), qtd_por_alt: Number(qtdAlt.replace(",", ".")) }), { unidade_alt: unidadeAlt.trim(), qtd_por_alt: Number(qtdAlt.replace(",", ".")) })}</span>
                )}
              </label>
              <label>Mínimo
                <input className={campo} inputMode="decimal" value={minimo[a.id] ?? "0"} onChange={(e) => setMinimo({ ...minimo, [a.id]: e.target.value })} />
              </label>
            </div>
          ))}
        </div>

        <label className="text-xs text-[#6B6B76] flex items-center gap-2 mb-3">
          <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} /> Artigo ativo
        </label>

        {erro && <p className="text-sm text-red-600 mb-2">{erro}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onFechar} className="h-9 rounded-lg border border-[#E7E6F0] px-4 text-sm">Cancelar</button>
          <button onClick={guardar} disabled={aGuardar} className="h-9 rounded-lg bg-brand-500 text-white text-sm font-medium px-4 hover:bg-brand-600 disabled:opacity-60">
            {aGuardar ? "A guardar…" : "Guardar"}
          </button>
        </div>
      </div>
      {ampliada && previa && (
        <div
          className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4 cursor-zoom-out"
          onClick={(e) => { e.stopPropagation(); setAmpliada(false); }}
        >
          <img src={previa} alt="" className="max-w-full max-h-full object-contain" />
        </div>
      )}
    </div>
  );
}
