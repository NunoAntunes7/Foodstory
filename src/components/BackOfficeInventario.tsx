"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { enviarFoto, lerTudo, norm, type Armazem, type Categoria, type Empresa, type Subgrupo } from "@/lib/inventario";

const inp = "h-9 rounded-lg border border-[#E7E6F0] px-3 text-sm";
const btn = "h-9 rounded-lg bg-brand-500 text-white text-sm font-medium px-4 hover:bg-brand-600";

export default function BackOfficeInventario() {
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [armazens, setArmazens] = useState<Armazem[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [subgrupos, setSubgrupos] = useState<Subgrupo[]>([]);
  const [erro, setErro] = useState("");
  const [novaEmpresa, setNovaEmpresa] = useState("");
  const [novoArm, setNovoArm] = useState<Record<number, string>>({});
  const [novaCat, setNovaCat] = useState("");
  const [catSel, setCatSel] = useState<number | null>(null);
  const [novoSub, setNovoSub] = useState("");
  const [progresso, setProgresso] = useState("");

  const carregar = useCallback(async () => {
    try {
      const [e, a, c, s] = await Promise.all([
        lerTudo<Empresa>("inv_empresas", "*", "id"),
        lerTudo<Armazem>("inv_armazens", "*", "id"),
        lerTudo<Categoria>("inv_categorias", "*", "ordem"),
        lerTudo<Subgrupo>("inv_subgrupos", "*", "nome"),
      ]);
      setEmpresas(e); setArmazens(a); setCategorias(c); setSubgrupos(s);
      setCatSel((x) => x ?? c[0]?.id ?? null);
      setErro("");
    } catch (x: any) {
      setErro(x.message);
    }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function inserir(tabela: string, dados: any) {
    if (!supabase) return;
    const { error } = await supabase.from(tabela).insert(dados);
    if (error) setErro(error.code === "23505" ? "Já existe com esse nome." : error.message);
    else { setErro(""); carregar(); }
  }
  async function alternar(tabela: string, id: number, ativo: boolean) {
    if (!supabase) return;
    const { error } = await supabase.from(tabela).update({ ativo: !ativo }).eq("id", id);
    if (error) setErro(error.message); else carregar();
  }

  async function importarFotos(files: FileList | null) {
    if (!supabase || !files || files.length === 0) return;
    const { data } = await supabase.from("inv_artigos").select("id, codigo");
    const porCodigo = new Map((data ?? []).map((a: any) => [String(a.codigo).toUpperCase(), a.id as number]));
    let ok = 0, semArtigo = 0, falhas = 0;
    const lista = Array.from(files);
    for (let i = 0; i < lista.length; i++) {
      const f = lista[i];
      setProgresso(`A enviar ${i + 1} de ${lista.length}…`);
      const codigo = f.name.replace(/\.[^.]+$/, "").toUpperCase();
      const id = porCodigo.get(codigo);
      if (!id) { semArtigo++; continue; }
      try { await enviarFoto(id, codigo, f); ok++; } catch { falhas++; }
    }
    setProgresso(`Concluído: ${ok} fotos importadas${semArtigo ? `, ${semArtigo} sem artigo correspondente` : ""}${falhas ? `, ${falhas} com erro` : ""}.`);
  }

  const caixa = "rounded-xl border border-[#E7E6F0] bg-white p-4 mb-4";
  const linha = "flex items-center gap-3 py-1.5 text-sm";

  return (
    <div>
      {erro && <p className="text-sm text-red-600 mb-3">{erro}</p>}

      <section className={caixa}>
        <h2 className="text-sm font-medium mb-2">Empresas e armazéns</h2>
        {empresas.map((e) => (
          <div key={e.id} className="mb-3">
            <div className={linha}>
              <span className={`font-medium flex-1 ${e.ativo ? "" : "line-through text-[#A3A3AE]"}`}>{e.nome}</span>
              <button className="text-xs text-[#6B6B76] hover:underline" onClick={() => alternar("inv_empresas", e.id, e.ativo)}>{e.ativo ? "Desativar" : "Ativar"}</button>
            </div>
            {armazens.filter((a) => a.empresa_id === e.id).map((a) => (
              <div key={a.id} className={`${linha} pl-5`}>
                <span className={`flex-1 ${a.ativo ? "" : "line-through text-[#A3A3AE]"}`}>{a.nome}</span>
                <button className="text-xs text-[#6B6B76] hover:underline" onClick={() => alternar("inv_armazens", a.id, a.ativo)}>{a.ativo ? "Desativar" : "Ativar"}</button>
              </div>
            ))}
            <form className="flex gap-2 pl-5 mt-1" onSubmit={(ev) => {
              ev.preventDefault();
              const n = (novoArm[e.id] ?? "").trim();
              if (n) { inserir("inv_armazens", { empresa_id: e.id, nome: n }); setNovoArm({ ...novoArm, [e.id]: "" }); }
            }}>
              <input className={`${inp} flex-1`} placeholder={`Novo armazém de ${e.nome}`} value={novoArm[e.id] ?? ""} onChange={(ev) => setNovoArm({ ...novoArm, [e.id]: ev.target.value })} />
              <button className={btn}>Criar</button>
            </form>
          </div>
        ))}
        <form className="flex gap-2 border-t border-[#F1F0F7] pt-3" onSubmit={(ev) => { ev.preventDefault(); if (novaEmpresa.trim()) { inserir("inv_empresas", { nome: novaEmpresa.trim() }); setNovaEmpresa(""); } }}>
          <input className={`${inp} flex-1`} placeholder="Nova empresa" value={novaEmpresa} onChange={(e) => setNovaEmpresa(e.target.value)} />
          <button className={btn}>Criar empresa</button>
        </form>
      </section>

      <section className={caixa}>
        <h2 className="text-sm font-medium mb-2">Categorias do inventário</h2>
        {categorias.map((c) => (
          <div key={c.id} className={linha}>
            <span className={`flex-1 ${c.ativo ? "" : "line-through text-[#A3A3AE]"}`}>{c.nome}</span>
            <button className="text-xs text-[#6B6B76] hover:underline" onClick={() => alternar("inv_categorias", c.id, c.ativo)}>{c.ativo ? "Desativar" : "Ativar"}</button>
          </div>
        ))}
        <form className="flex gap-2 mt-2" onSubmit={(ev) => {
          ev.preventDefault();
          const n = novaCat.trim();
          if (n && !categorias.some((c) => norm(c.nome) === norm(n))) { inserir("inv_categorias", { nome: n, ordem: categorias.length + 1 }); setNovaCat(""); }
        }}>
          <input className={`${inp} flex-1`} placeholder="Nova categoria" value={novaCat} onChange={(e) => setNovaCat(e.target.value)} />
          <button className={btn}>Criar</button>
        </form>
      </section>

      <section className={caixa}>
        <h2 className="text-sm font-medium mb-2">Subgrupos</h2>
        <select className={`${inp} mb-2`} value={catSel ?? ""} onChange={(e) => setCatSel(Number(e.target.value))}>
          {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <ul className="max-h-60 overflow-auto divide-y divide-[#F1F0F7]">
          {subgrupos.filter((s) => s.categoria_id === catSel).map((s) => (
            <li key={s.id} className={linha}>
              <span className={`flex-1 ${s.ativo ? "" : "line-through text-[#A3A3AE]"}`}>{s.nome}</span>
              <button className="text-xs text-[#6B6B76] hover:underline" onClick={() => alternar("inv_subgrupos", s.id, s.ativo)}>{s.ativo ? "Desativar" : "Ativar"}</button>
            </li>
          ))}
        </ul>
        <form className="flex gap-2 mt-2" onSubmit={(ev) => { ev.preventDefault(); if (novoSub.trim() && catSel) { inserir("inv_subgrupos", { categoria_id: catSel, nome: novoSub.trim() }); setNovoSub(""); } }}>
          <input className={`${inp} flex-1`} placeholder="Novo subgrupo" value={novoSub} onChange={(e) => setNovoSub(e.target.value)} />
          <button className={btn}>Criar</button>
        </form>
      </section>

      <section className={caixa}>
        <h2 className="text-sm font-medium mb-1">Importar fotos em massa</h2>
        <p className="text-xs text-[#6B6B76] mb-2">
          Seleciona os ficheiros da pasta «inventario_fotos» (o nome de cada um é o código do artigo, ex. BUF0006.jpg). São reduzidos e enviados um a um.
        </p>
        <input type="file" accept="image/*" multiple onChange={(e) => importarFotos(e.target.files)} className="text-sm" />
        {progresso && <p className="text-sm mt-2">{progresso}</p>}
      </section>
    </div>
  );
}
