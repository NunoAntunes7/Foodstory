import { dataLonga, type CsCabecalho, type CsConteudo } from "@/lib/cs";

const MARGEM = "15mm";

// Documento da CS no formato do Word, para impressão / PDF.
// O cabeçalho (logo) e o rodapé repetem-se em todas as páginas (thead/tfoot).
export default function CsDocumento({
  numero, versao, estado, cabecalho: h, conteudo: c, anexos = [],
}: {
  numero: string; versao: number; estado: string; cabecalho: CsCabecalho; conteudo: CsConteudo; anexos?: { url: string; nome: string }[];
}) {
  const cel = "border border-black px-1.5 py-[3px] align-top";
  const rot = `${cel} w-[27%]`;
  const val = `${cel} font-bold`;
  const rotCurto = `${cel} w-[17%]`;

  const dataMont = c.data_montagem || h.data;
  const dataDesm = c.data_desmontagem || h.data;

  const bloco = (titulo: string, texto: string) =>
    texto.trim() ? (
      <section className="mt-3">
        <h3 className="text-[11px] font-bold mb-0.5">{titulo}</h3>
        <p className="text-[10px] whitespace-pre-wrap leading-[1.35]">{texto}</p>
      </section>
    ) : null;

  const cabecalhoTabela = (
    <div className="text-right" style={{ padding: `9mm ${MARGEM} 3mm` }}>
      <img src="/brand/logo-cs.png" alt="FoodStory" style={{ height: "11mm", width: "auto", display: "inline-block" }} />
    </div>
  );

  return (
    <table className="cs-doc w-full text-black" style={{ fontFamily: "Arial, Helvetica, sans-serif", borderCollapse: "collapse" }}>
      <thead>
        <tr><td>{cabecalhoTabela}</td></tr>
      </thead>
      <tfoot>
        <tr>
          <td className="text-center text-[8px] text-[#8a8a94]" style={{ padding: `3mm ${MARGEM} 8mm` }}>
            Documento Interno da FoodStory – Estritamente Privado &amp; Confidencial
          </td>
        </tr>
      </tfoot>
      <tbody>
        <tr>
          <td style={{ padding: `0 ${MARGEM}` }}>
            <h1 className="text-[12px] font-bold uppercase mb-1.5" style={{ fontVariant: "small-caps" }}>
              Comunicação de Serviço_V{versao}{"   "}N. Serviço {numero}
              <span className="ml-2 text-[9px] font-normal normal-case">({estado})</span>
            </h1>

            <table className="w-full text-[9px]" style={{ borderCollapse: "collapse" }}>
              <tbody>
                <tr><td className={rot}>Nome do evento</td><td className={val} colSpan={3}>{c.nome_evento}</td></tr>
                <tr>
                  <td className={rot}>Data evento</td><td className={val}>{dataLonga(h.data)}</td>
                  <td className={rotCurto}>Hora</td><td className={`${val} w-[22%]`}>{c.hora_evento}</td>
                </tr>
                <tr><td className={rot}>Cliente direto</td><td className={val} colSpan={3}>{h.cliente_direto}</td></tr>
                <tr><td className={rot}>Cliente final</td><td className={val} colSpan={3}>{h.cliente_final}</td></tr>
                <tr><td className={rot}>Segmento</td><td className={val} colSpan={3}>{h.segmento}</td></tr>
                <tr><td className={rot}>Cat. espaço</td><td className={val} colSpan={3}>{h.cat_espaco}</td></tr>
                <tr><td className={rot}>Venue / Local</td><td className={val} colSpan={3}>{h.espaco}</td></tr>
                <tr><td className={rot}>Morada</td><td className={val} colSpan={3}>{c.morada}</td></tr>
                <tr><td className={rot}>Tipo de evento</td><td className={val} colSpan={3}>{h.tipo_servico}</td></tr>
                <tr><td className={rot}># Pessoas</td><td className={val} colSpan={3}>{h.n_pax} pax</td></tr>
                <tr>
                  <td className={rot}>Convidados adultos</td><td className={val}>{c.convidados_adultos}</td>
                  <td className={rotCurto}>Crianças</td><td className={val}>{c.criancas}</td>
                </tr>
                <tr><td className={rot}>Staff do cliente</td><td className={val} colSpan={3}>{c.staff_cliente}</td></tr>
                <tr>
                  <td className={rot}>Data montagem</td><td className={val}>{dataLonga(dataMont)}</td>
                  <td className={rotCurto}>Hora</td><td className={val}>{c.hora_montagem}</td>
                </tr>
                <tr>
                  <td className={rot}>Data desmontagem</td><td className={val}>{dataLonga(dataDesm)}</td>
                  <td className={rotCurto}>Hora</td><td className={val}>{c.hora_desmontagem}</td>
                </tr>
                <tr><td className={rot}>Resp. comercial</td><td className={val} colSpan={3}>{h.comerciais}</td></tr>
              </tbody>
            </table>

            {bloco("Descrição do evento", c.descricao)}
            {bloco("Cronograma do evento", c.cronograma)}
            {bloco("F&B", c.fb)}
            {bloco("Pacote de bebidas", c.pacote_bebidas)}

            {c.momentos.length > 0 && (
              <section className="mt-3">
                <h3 className="text-[11px] font-bold">Momentos de serviço</h3>
                {c.momentos.map((m, i) => (
                  <table key={i} className="w-full mt-1.5 text-[9px] break-inside-avoid" style={{ borderCollapse: "collapse" }}>
                    <tbody>
                      <tr>
                        <td colSpan={2} className={`${cel} font-bold bg-[#EEEEEE]`}>
                          {m.momento}
                          {(m.inicio || m.fim) && <span className="font-normal"> · {m.inicio || "—"} às {m.fim || "—"}</span>}
                        </td>
                      </tr>
                      {m.zona && <tr><td className={`${cel} w-[22%]`}>Zona</td><td className={`${cel} whitespace-pre-wrap`}>{m.zona}</td></tr>}
                      {m.bebidas && <tr><td className={cel}>Bebidas</td><td className={`${cel} whitespace-pre-wrap`}>{m.bebidas}</td></tr>}
                      {m.descricao && <tr><td className={cel}>Descrição</td><td className={`${cel} whitespace-pre-wrap`}>{m.descricao}</td></tr>}
                      {m.instrucoes && <tr><td className={cel}>Instruções operacionais</td><td className={`${cel} whitespace-pre-wrap`}>{m.instrucoes}</td></tr>}
                    </tbody>
                  </table>
                ))}
              </section>
            )}

            {bloco("Restrições alimentares", c.restricoes)}
            {bloco("Refeições staff cliente", c.refeicoes_staff_cliente)}
            {bloco("Refeições staff FoodStory", c.refeicoes_staff_foodstory)}

            {c.pessoal.length > 0 && (
              <section className="mt-3 break-inside-avoid">
                <h3 className="text-[11px] font-bold">Pessoal de sala incluído na proposta</h3>
                <table className="w-full mt-1 text-[9px]" style={{ borderCollapse: "collapse" }}>
                  <thead>
                    <tr className="bg-[#EEEEEE]">
                      <th className={`${cel} text-left`}>Função</th>
                      <th className={`${cel} text-left w-12`}>Nº</th>
                      <th className={`${cel} text-left w-20`}>Entrada</th>
                      <th className={`${cel} text-left w-20`}>Saída</th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.pessoal.map((p, i) => (
                      <tr key={i}>
                        <td className={cel}>{p.funcao}</td>
                        <td className={cel}>{p.numero}</td>
                        <td className={cel}>{p.entrada}</td>
                        <td className={cel}>{p.saida}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}

            {bloco("Material, mobiliário e decoração", c.material)}
            {bloco("Fardamento", c.fardamento)}
            {bloco("Av's, animação, limpeza e outros serviços", c.avs)}
            {bloco("Observações e outras notas", c.observacoes)}

            {anexos.map((a, i) => (
              <div key={i} data-nova-pagina="1" style={{ breakBefore: "page", paddingTop: "2mm" }}>
                <p className="text-[9px] mb-1">Anexo {i + 1} · {a.nome}</p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={a.url} alt={a.nome} style={{ width: "100%", maxHeight: "235mm", objectFit: "contain" }} />
              </div>
            ))}
          </td>
        </tr>
      </tbody>
    </table>
  );
}
