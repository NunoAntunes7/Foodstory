import { dataLonga, type CsCabecalho, type CsConteudo } from "@/lib/cs";

// Documento da CS no formato do Word, para impressão / PDF.
export default function CsDocumento({
  numero, versao, estado, cabecalho: h, conteudo: c,
}: {
  numero: string; versao: number; estado: string; cabecalho: CsCabecalho; conteudo: CsConteudo;
}) {
  const linha = (rotulo: string, valor: string) => (
    <tr>
      <td className="border border-black px-2 py-1 font-medium w-40 align-top">{rotulo}</td>
      <td className="border border-black px-2 py-1 font-semibold align-top">{valor}</td>
    </tr>
  );
  const bloco = (titulo: string, texto: string) =>
    texto.trim() ? (
      <section className="mt-4 break-inside-avoid-page">
        <h3 className="text-[13px] font-bold">{titulo}</h3>
        <p className="text-[12px] whitespace-pre-wrap leading-snug">{texto}</p>
      </section>
    ) : null;

  return (
    <div className="text-black text-[12px]" style={{ fontFamily: "Arial, Helvetica, sans-serif" }}>
      <div className="cs-print-header">
        <img src="/brand/logo-cs.png" alt="FoodStory" style={{ height: "14mm", width: "auto" }} />
      </div>
      <div className="cs-print-footer">Documento Interno da FoodStory – Estritamente Privado &amp; Confidencial</div>

      <h1 className="text-[15px] font-bold uppercase mb-2">
        Comunicação de Serviço_V{versao}{"     "}N. Serviço {numero}
        <span className="ml-3 text-[11px] font-normal normal-case">({estado})</span>
      </h1>

      <table className="w-full border-collapse text-[12px]">
        <tbody>
          {linha("Nome do evento", c.nome_evento)}
          {linha("Data evento", dataLonga(h.data))}
          {linha("Cliente direto", h.cliente_direto)}
          {linha("Cliente final", h.cliente_final)}
          {linha("Segmento", h.segmento)}
          {linha("Cat. espaço", h.cat_espaco)}
          {linha("Espaço", h.espaco)}
          {linha("Tipo de serviço", h.tipo_servico)}
          {linha("# Pessoas", `${h.n_pax} pax`)}
          {linha("Convidados adultos", c.convidados_adultos)}
          {linha("Crianças", c.criancas)}
          {linha("Staff do cliente", c.staff_cliente)}
          {linha("Resp. comercial", h.comerciais)}
        </tbody>
      </table>

      {bloco("Descrição do evento", c.descricao)}
      {bloco("Cronograma do evento", c.cronograma)}
      {bloco("F&B", c.fb)}
      {bloco("Pacote de bebidas", c.pacote_bebidas)}

      {c.momentos.length > 0 && (
        <section className="mt-4">
          <h3 className="text-[13px] font-bold">Momentos de serviço</h3>
          {c.momentos.map((m, i) => (
            <table key={i} className="w-full border-collapse mt-2 text-[12px] break-inside-avoid">
              <tbody>
                <tr>
                  <td colSpan={2} className="border border-black px-2 py-1 font-bold bg-[#EEEEEE]">
                    {m.momento}
                    {(m.inicio || m.fim) && <span className="font-normal"> · {m.inicio || "—"} às {m.fim || "—"}</span>}
                  </td>
                </tr>
                {m.zona && <tr><td className="border border-black px-2 py-1 w-32 font-medium align-top">Zona</td><td className="border border-black px-2 py-1 whitespace-pre-wrap">{m.zona}</td></tr>}
                {m.bebidas && <tr><td className="border border-black px-2 py-1 font-medium align-top">Bebidas</td><td className="border border-black px-2 py-1 whitespace-pre-wrap">{m.bebidas}</td></tr>}
                {m.descricao && <tr><td className="border border-black px-2 py-1 font-medium align-top">Descrição</td><td className="border border-black px-2 py-1 whitespace-pre-wrap">{m.descricao}</td></tr>}
                {m.instrucoes && <tr><td className="border border-black px-2 py-1 font-medium align-top">Instruções operacionais</td><td className="border border-black px-2 py-1 whitespace-pre-wrap">{m.instrucoes}</td></tr>}
              </tbody>
            </table>
          ))}
        </section>
      )}

      {bloco("Restrições alimentares", c.restricoes)}
      {bloco("Refeições staff cliente", c.refeicoes_staff_cliente)}
      {bloco("Refeições staff FoodStory", c.refeicoes_staff_foodstory)}

      {c.pessoal.length > 0 && (
        <section className="mt-4 break-inside-avoid">
          <h3 className="text-[13px] font-bold">Pessoal de sala incluído na proposta</h3>
          <table className="w-full border-collapse mt-1 text-[12px]">
            <thead>
              <tr className="bg-[#EEEEEE]">
                <th className="border border-black px-2 py-1 text-left">Função</th>
                <th className="border border-black px-2 py-1 text-left w-16">Nº</th>
                <th className="border border-black px-2 py-1 text-left w-24">Entrada</th>
                <th className="border border-black px-2 py-1 text-left w-24">Saída</th>
              </tr>
            </thead>
            <tbody>
              {c.pessoal.map((p, i) => (
                <tr key={i}>
                  <td className="border border-black px-2 py-1">{p.funcao}</td>
                  <td className="border border-black px-2 py-1">{p.numero}</td>
                  <td className="border border-black px-2 py-1">{p.entrada}</td>
                  <td className="border border-black px-2 py-1">{p.saida}</td>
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
    </div>
  );
}
