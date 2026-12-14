import InstitutionalPage, { Section } from "../components/InstitutionalPage";
import { COMPANY } from "../lib/company.js";

const SUMMARY = [
  { value: "7 dias", label: "direito de arrependimento após receber o produto" },
  { value: "30 dias", label: "garantia contra defeitos de fabricação" },
  { value: "Sem custo", label: "frete de devolução custeado pela loja, em qualquer caso" },
];

export default function Trocas() {
  return (
    <InstitutionalPage
      title="Trocas e devoluções"
      description="Política da MeLLi Max Shop: 7 dias para se arrepender com frete de devolução por conta da loja, 30 dias de garantia contra defeitos e reembolso pelo meio de pagamento usado na compra."
      intro="Nossa política segue o Código de Defesa do Consumidor (CDC). Resumimos abaixo os prazos e o passo a passo para trocar ou devolver um produto."
    >
      <ul className="grid gap-3 sm:grid-cols-3">
        {SUMMARY.map((item) => (
          <li key={item.value} className="rounded-xl bg-white p-4 ring-1 ring-black/5">
            <p className="text-2xl font-black text-azul-marinho">{item.value}</p>
            <p className="mt-1 text-sm leading-snug text-azul-logo">{item.label}</p>
          </li>
        ))}
      </ul>

      <Section title="Desistência da compra (direito de arrependimento)">
        <p>Você pode desistir da compra em até 7 dias corridos após o recebimento do produto, conforme o art. 49 do CDC.</p>
        <ul className="list-disc space-y-2 pl-5 marker:text-azul-vibrante">
          <li>O produto deve ser devolvido sem sinais de uso, com embalagem original, lacres e todos os acessórios.</li>
          <li>O valor pago pelo produto é devolvido por inteiro.</li>
          <li>O frete da devolução por desistência é custeado pela MeLLi Max Shop: você não paga nada para devolver, conforme o art. 49 do CDC.</li>
        </ul>
      </Section>

      <Section title="Produto com defeito (garantia de 30 dias)">
        <p>Produtos com defeito de fabricação têm 30 dias de garantia, contados do recebimento. Nesse caso, você escolhe entre:</p>
        <ul className="list-disc space-y-2 pl-5 marker:text-azul-vibrante">
          <li>Troca por outro produto igual; ou</li>
          <li>Devolução do valor pago.</li>
        </ul>
        <p>A devolução por defeito é custeada pela loja. Essa garantia não substitui os direitos do CDC (art. 26), que preveem prazo maior para reclamar de defeitos em produtos duráveis.</p>
      </Section>

      <Section title="Produto errado ou avariado no transporte">
        <p>Verifique a embalagem ao receber. Se o produto vier errado ou avariado, avise em até 7 dias após o recebimento, enviando fotos pelo nosso e-mail de atendimento.</p>
      </Section>

      <Section title="Como solicitar troca ou devolução">
        <ol className="list-decimal space-y-2 pl-5 marker:font-semibold marker:text-azul-vibrante">
          <li>
            Envie um e-mail para{" "}
            <a href={`mailto:${COMPANY.supportEmail}?subject=${encodeURIComponent("Troca ou devolução")}`} className="font-semibold text-azul-vibrante hover:underline">
              {COMPANY.supportEmail}
            </a>{" "}
            com o número do pedido, o SKU do produto e o motivo (com fotos, quando houver defeito ou avaria).
          </li>
          <li>Nossa equipe responde com as instruções de devolução e envia a etiqueta de postagem paga pela loja.</li>
          <li>Depois de recebermos e conferirmos o produto, processamos a troca ou o reembolso.</li>
        </ol>
      </Section>

      <Section title="Reembolso">
        <p>O reembolso é feito pelo mesmo meio de pagamento usado na compra:</p>
        <ul className="list-disc space-y-2 pl-5 marker:text-azul-vibrante">
          <li>Pix ou cripto: devolução na mesma conta ou chave, em até 5 dias úteis após a conferência do produto.</li>
          <li>Cartão de crédito: estorno na fatura, conforme o prazo da administradora do cartão (geralmente na próxima fatura).</li>
        </ul>
      </Section>

      <Section title="Canal de atendimento">
        <p>
          Atendimento por e-mail:{" "}
          <a href={`mailto:${COMPANY.supportEmail}`} className="font-semibold text-azul-vibrante hover:underline">
            {COMPANY.supportEmail}
          </a>
          . Informe sempre o número do pedido para agilizar o atendimento.
        </p>
      </Section>
    </InstitutionalPage>
  );
}
