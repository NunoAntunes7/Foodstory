"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export function normalizar(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
}

// Campo de seleção com pesquisa. Com permitirNovo, aceita um valor que ainda não existe na lista
// (é criado ao guardar). Se o texto coincidir com um existente (sem contar maiúsculas e acentos),
// usa sempre o existente, para não criar duplicados como "Agencias" e "Agências".
export default function Combobox({
  value,
  onChange,
  opcoes,
  permitirNovo,
  placeholder,
  invalido,
}: {
  value: string;
  onChange: (v: string) => void;
  opcoes: string[];
  permitirNovo: boolean;
  placeholder?: string;
  invalido?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function fora(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false);
    }
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, []);

  const q = normalizar(value);
  const filtradas = useMemo(
    () => (q ? opcoes.filter((o) => normalizar(o).includes(q)) : opcoes).slice(0, 40),
    [opcoes, q]
  );
  const existente = useMemo(() => opcoes.find((o) => normalizar(o) === q), [opcoes, q]);
  const ehNovo = value.trim() !== "" && !existente;

  function aoSair() {
    if (existente && existente !== value) onChange(existente);
  }

  return (
    <div ref={ref} className="relative">
      <input
        className={`w-full h-10 rounded-lg border px-3 text-sm ${invalido ? "border-red-400" : "border-[#E4E4E0]"}`}
        value={value}
        placeholder={placeholder ?? "Escreve para pesquisar"}
        onChange={(e) => {
          onChange(e.target.value);
          setAberto(true);
        }}
        onFocus={() => setAberto(true)}
        onBlur={aoSair}
      />
      {aberto && (filtradas.length > 0 || (permitirNovo && ehNovo)) && (
        <ul className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-[#E4E4E0] bg-white shadow-lg text-sm">
          {permitirNovo && ehNovo && (
            <li>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setAberto(false);
                }}
                className="w-full text-left px-3 py-2 text-brand-600 hover:bg-[#FAFAF8]"
              >
                + Criar novo: «{value.trim()}»
              </button>
            </li>
          )}
          {filtradas.map((o) => (
            <li key={o}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(o);
                  setAberto(false);
                }}
                className="w-full text-left px-3 py-2 hover:bg-[#FAFAF8]"
              >
                {o}
              </button>
            </li>
          ))}
        </ul>
      )}
      {ehNovo && (
        <p className={`mt-1 text-[11px] ${permitirNovo ? "text-[#6B6B6B]" : "text-red-600"}`}>
          {permitirNovo ? "Valor novo: será criado ao guardar." : "Escolhe um valor da lista."}
        </p>
      )}
    </div>
  );
}
