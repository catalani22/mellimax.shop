(function (root) {
  "use strict";
  const fold = root.MelliMaxDispatch?.fold ?? ((value) => String(value ?? "").toLowerCase());

  const RULES = [
    {
      key: "name",
      label: /(^|\b)(deliver to|ship to|contact name|recipient|receiver|full name|your name|buyer name|nome( completo)?|nome do destinatario|destinatario|nome de contato|quem recebe)\b/,
      attr: /^(name|contact_?name|recipient_?name|receiver_?name|full_?name|deliver_?name|consignee)$/,
      autocomplete: ["name", "cc-name"],
      deny: /(first|last|sur|primeiro|ultimo|sobrenome|empresa|company|razao|apelido|nickname|usuario|login|e-?mail|cpf|cnpj|phone|telefone|card)/,
    },
    {
      key: "phone",
      label: /(phone|telefone|celular|mobile|whatsapp|contact number|numero de (telefone|celular|contato)|numero do telefone)/,
      attr: /^(phone|telephone|tel|mobile|cellphone|contact_?phone|phone_?no|phone_?number|telefone)$/,
      autocomplete: ["tel", "tel-national"],
      deny: /(country code|codigo do pais|area code)/,
    },
    {
      key: "cpf",
      label: /(cpf|tax ?id|cadastro de pessoa|documento|id fiscal|rut)/,
      attr: /^(cpf|cnpj|tax_?id|documento|document|fiscal_?id|cpf_?cnpj)$/,
      autocomplete: ["off", ""],
      deny: /(passport|passaporte|rn[hv]|cartao|card)/,
    },
    {
      key: "cep",
      label: /(^|\b)(cep|zip|zip code|postal code|postal|codigo postal|codigo de enderecamento|caixa postal)\b/,
      attr: /^(cep|zip|zipcode|zip_?code|postal_?code|postcode)$/,
      autocomplete: ["postal-code"],
      deny: /(country|pais)/,
    },
    {
      key: "number",
      label: /(number|street number|house number|address number|home number|house ?no\b|numero|numero da casa|numero do endereco)/,
      attr: /^(number|address_?number|street_?number|house_?number|numero|num)$/,
      autocomplete: ["off", ""],
      deny: /(phone|telefone|cpf|cnpj|document|zip|cep|card|cartao|apartament|apartment|codigo|code|quantidade|quantity)/,
    },
    {
      key: "complement",
      label: /(apartment|suite|unit|floor|building|complement|complemento|address ?2|address line 2|linha 2|second line|segunda linha|ponto de refer|reference|landmark)/,
      attr: /^(address2|address_?line_?2|apartment|suite|unit|complement|complemento|floor|building)$/,
      autocomplete: ["address-line2", "address-level3"],
      deny: /(city|cidade|state|estado|phone|telefone)/,
    },
    {
      key: "neighborhood",
      label: /(neighborhood|neighbourhood|district|bairro)/,
      attr: /^(neighborhood|neighbourhood|district|bairro)$/,
      autocomplete: ["off", ""],
      deny: /(code|codigo)/,
    },
    {
      key: "street",
      label: /(address|street|endereco|rua|avenida|logradouro|address line 1|address1|linha 1|primeira linha|first line)/,
      attr: /^(address|address1|address_?line_?1|street|street_?address|rua|endereco|logradouro)$/,
      autocomplete: ["address-line1", "street-address"],
      deny: /(line ?2|address ?2|linha ?2|apartment|suite|complement|bairro|neighborhood|neighbourhood|district|number|numero|email|e-?mail)/,
    },
    {
      key: "city",
      label: /(city|town|cidade|municipio)/,
      attr: /^(city|town|cidade|municipio)$/,
      autocomplete: ["address-level2"],
      deny: /(state|estado|province|provincia|zip|cep)/,
    },
    {
      key: "state",
      label: /(state|province|provincia|region|estado|\buf\b)/,
      attr: /^(state|province|region|estado|uf)$/,
      autocomplete: ["address-level1"],
      deny: /(united|country|pais|region code)/,
    },
  ];
  const normalizeRule = (rule) => ({
    ...rule,
    label: new RegExp(rule.label.source, "i"),
    attr: new RegExp(rule.attr.source, "i"),
    deny: new RegExp(rule.deny.source, "i"),
    autocomplete: rule.autocomplete.filter(Boolean),
  });
  const FIELD_RULES = RULES.map(normalizeRule);
  const FIELD_KEYS = FIELD_RULES.map((rule) => rule.key);
  const FORBIDDEN_RE = /(^|[^a-z0-9])(pagar|pagamento|pagamentos|pay|payment|payments|buy|comprar|place( an| the)? order|submit|order now|fazer pedido|confirm\w*|finalizar|concluir|checkout|purchase|credit card|cartao de credito|cvv|senha|password)(?![a-z0-9])/;

  const test = (regexp, value) => Boolean(value) && regexp.test(fold(value));

  function fieldFor(descriptor = {}) {
    const label = descriptor.label ?? "";
    const placeholder = descriptor.placeholder ?? "";
    const attrs = descriptor.attrs ?? "";
    const group = descriptor.group ?? "";
    const autocomplete = fold(descriptor.autocomplete ?? "");
    let best = { key: "", score: 0 };
    for (const rule of FIELD_RULES) {
      if (test(rule.deny, label) || test(rule.deny, group) || test(rule.deny, placeholder)) continue;
      if (test(rule.deny, attrs) && !test(rule.attr, attrs)) continue;
      let score = 0;
      if (test(rule.label, label)) score += 4;
      if (test(rule.label, placeholder)) score += 3;
      if (test(rule.label, group)) score += 2;
      if (test(rule.attr, attrs)) score += 3;
      if (rule.autocomplete.includes(autocomplete)) score += 3;
      if (score > best.score) best = { key: rule.key, score };
    }
    return best.key;
  }

  const isForbiddenText = (text) => FORBIDDEN_RE.test(fold(text));

  root.MelliMaxDispatch = Object.assign(root.MelliMaxDispatch || {}, {
    FIELD_KEYS: Object.freeze(FIELD_KEYS),
    FIELD_RULES: Object.freeze(FIELD_RULES.map((rule) => Object.freeze({ ...rule }))),
    fieldFor,
    isForbiddenText,
  });
})(typeof globalThis !== "undefined" ? globalThis : this);
