import { diaPt, fmtQ } from "@/lib/material";
import { formatarQtd } from "@/lib/inventario";

const MARGEM = "12mm";

export type LinhaMaterial = { nome: string; codigo: string; foto: string | null; qtd: number; unidade_alt: string | null; qtd_por_alt: number | null };
export type GrupoMaterial = { categoria: string; linhas: LinhaMaterial[] };

// Lista de Material de um evento, para imprimir: só artigos com quantidade, com colunas
// para registar o que foi separado e o que foi carregado, e notas por material.
// Cabeçalho (logo + dados do evento) e rodapé repetem-se em todas as páginas (thead/tfoot).
export default function MaterialDocumento({
  cliente, pax, local, data, tipologia, empresa, grupos,
}: {
  cliente: string; pax: number | null; local: string; data: string; tipologia: string; empresa: string; grupos: GrupoMaterial[];
}) {
  const c = "border border-black px-1.5 align-middle";
  const h = `${c} py-[3px] text-center font-bold`;
  const total = grupos.reduce((s, g) => s + g.linhas.length, 0);

  return (
    <table className="cs-doc w-full text-black" style={{ fontFamily: "Arial, Helvetica, sans-serif", borderCollapse: "collapse" }}>
      <thead>
        <tr>
          <td style={{ padding: `8mm ${MARGEM} 2mm` }}>
            <table className="w-full text-[9px]" style={{ borderCollapse: "collapse" }}>
              <tbody>
                <tr style={{ height: "8mm" }}>
                  <td className={`${c} w-[18%] text-center`} rowSpan={2} style={{ height: "17mm" }} data-sem-ajuste="1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/brand/logo-cs.png" alt="FoodStory" style={{ height: "9mm", width: "auto", display: "inline-block" }} />
                  </td>
                  <td className={`${c} text-center text-[15px] font-bold`} colSpan={2}>LISTA DE MATERIAL</td>
                  <td className={`${c} w-[22%] text-center font-bold`}>{empresa}</td>
                </tr>
                <tr style={{ height: "8mm" }}>
                  <td className={`${c} w-[10%]`}>Tipologia</td>
                  <td className={`${c} font-bold`} colSpan={2}>{tipologia}</td>
                </tr>
                <tr style={{ height: "7mm" }}>
                  <td className={`${c} font-bold`}>CLIENTE:</td>
                  <td className={`${c} font-bold`} colSpan={2}>{cliente}</td>
                  <td className={`${c}`}>N PAX <b className="ml-1">{pax ?? ""}</b></td>
                </tr>
                <tr style={{ height: "7mm" }}>
                  <td className={`${c} font-bold`}>LOCAL:</td>
                  <td className={`${c} font-bold`} colSpan={2}>{local}</td>
                  <td className={`${c}`}>DATA <b className="ml-1">{diaPt(data)}</b></td>
                </tr>
              </tbody>
            </table>
            <table className="w-full text-[8px] mt-[3mm]" style={{ borderCollapse: "collapse", tableLayout: "fixed" }}>
              <colgroup>
                <col style={{ width: "33%" }} /><col style={{ width: "13%" }} /><col style={{ width: "10%" }} />
                <col style={{ width: "13%" }} /><col style={{ width: "13%" }} /><col style={{ width: "18%" }} />
              </colgroup>
              <tbody>
                <tr style={{ background: "#1F5A3A", color: "#fff", height: "6mm" }}>
                  <td className={h}>Material</td><td className={h}>Imagem</td><td className={h}>Pedido</td>
                  <td className={h}>Separado</td><td className={h}>Carregado</td><td className={h}>Notas</td>
                </tr>
              </tbody>
            </table>
          </td>
        </tr>
      </thead>
      <tfoot>
        <tr>
          <td className="text-center text-[8px] text-[#8a8a8a]" style={{ padding: `2mm ${MARGEM} 6mm` }}>
            Documento Interno da FoodStory – {total} artigos – Estritamente Privado &amp; Confidencial
          </td>
        </tr>
      </tfoot>
      <tbody>
        <tr>
          <td style={{ padding: `0 ${MARGEM}` }}>
            <table className="w-full text-[9px]" style={{ borderCollapse: "collapse", tableLayout: "fixed" }}>
              <colgroup>
                <col style={{ width: "33%" }} /><col style={{ width: "13%" }} /><col style={{ width: "10%" }} />
                <col style={{ width: "13%" }} /><col style={{ width: "13%" }} /><col style={{ width: "18%" }} />
              </colgroup>
              <tbody>
                {grupos.map((g) => (
                  <GrupoLinhas key={g.categoria} g={g} c={c} />
                ))}
              </tbody>
            </table>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function GrupoLinhas({ g, c }: { g: GrupoMaterial; c: string }) {
  return (
    <>
      <tr className="break-inside-avoid">
        <td colSpan={6} className={`${c} py-[2px] font-bold bg-[#ECECE8] text-[9px]`}>{g.categoria}</td>
      </tr>
      {g.linhas.map((l, i) => (
        <tr key={i} className="break-inside-avoid" style={{ height: "15mm" }}>
          <td className={`${c} text-center uppercase`} data-sem-ajuste="1">{l.nome}</td>
          <td className={`${c} text-center`}>
            {l.foto && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={l.foto} alt="" style={{ maxHeight: "13mm", maxWidth: "100%", objectFit: "contain", display: "inline-block" }} />
            )}
          </td>
          <td className={`${c} text-center font-bold text-[10px]`}>{formatarQtd(l.qtd, l)}</td>
          <td className={c}></td>
          <td className={c}></td>
          <td className={c}></td>
        </tr>
      ))}
    </>
  );
}
