const rootOf = (category) => String(category ?? "").split(" > ")[0];

export const DEPARTMENTS = [
  { id: "iluminacao", name: "Iluminação", paths: ["Iluminação Residencial"], names: ["LED & Luminárias"] },
  { id: "importados", name: "Importados", roots: ["Importados"], names: ["Gadgets & Acessórios"], fallback: true },
  { id: "ferramentas", name: "Ferramentas & Utilidades", roots: ["Ferramentas", "Construção", "Indústria e Comércio", "Agro"], names: ["Ferramentas de Precisão"] },
  { id: "tecnologia", name: "Tecnologia & Áudio", roots: ["Informática", "Celulares e Telefones", "Eletrônicos, Áudio e Vídeo", "Games", "Instrumentos Musicais"], names: ["Áudio & Carregamento"] },
  { id: "beleza", name: "Beleza & Cuidados", roots: ["Beleza e Cuidado Pessoal", "Saúde"], names: ["Cuidados Pessoais"] },
  { id: "moda", name: "Moda & Acessórios", roots: ["Calçados, Roupas e Bolsas", "Joias e Relógios"], names: ["Óculos & Carteiras"] },
  { id: "esporte", name: "Esporte & Lazer", roots: ["Esportes e Fitness"], names: ["Fitness & Ciclismo"] },
  { id: "pets", name: "Pets", roots: ["Animais", "Pet Shop"], names: ["Higiene & Alimentação Pet"] },
  { id: "automotivo", name: "Automotivo", roots: ["Acessórios para Veículos"], names: ["Acessórios Automotivos"] },
  { id: "bebes-brinquedos", name: "Bebês & Brinquedos", roots: ["Bebês", "Brinquedos e Hobbies"], names: ["Educativos & Maternidade"] },
  { id: "papelaria", name: "Papelaria & Arte", roots: ["Arte, Papelaria e Armarinho"], names: ["Desenho & Organização"] },
  { id: "casa-cozinha", name: "Casa & Cozinha", roots: ["Casa, Móveis e Decoração", "Eletrodomésticos", "Antiguidades e Coleções"], names: ["Utilidades Domésticas"] },
  { id: "relogios", name: "Relógios & Smartwatches", names: ["Relógios & Smartwatches"], added: true },
  { id: "games", name: "Games & Periféricos", names: ["Periféricos Gamer"], added: true },
  { id: "casa-inteligente", name: "Casa Inteligente", names: ["Automação Tuya & Zigbee"], added: true },
  { id: "cozinha-gourmet", name: "Cozinha Gourmet & Café", names: ["Barista & Café Especial"], added: true },
  { id: "viagem", name: "Viagem & Organização", names: ["Mochilas & Bagagem"], added: true },
  { id: "jardim-camping", name: "Jardim & Camping", names: ["Camping & Jardim"], added: true },
];

const FALLBACK = DEPARTMENTS.find((d) => d.fallback);

export const departmentOf = (category) => {
  const root = rootOf(category);
  return DEPARTMENTS.find((d) => d.names?.includes(category) || d.paths?.some((p) => category.includes(p)) || d.roots?.includes(root)) ?? FALLBACK;
};

export const departmentById = (id) => DEPARTMENTS.find((d) => d.id === id) ?? null;

export const shortCategory = (category) => String(category ?? "").split(" > ").join(" › ");

export function buildDepartments(categories) {
  const byId = new Map();
  for (const { name, count } of categories) {
    const dept = departmentOf(name);
    if (!byId.has(dept.id)) byId.set(dept.id, { ...dept, count: 0, categories: [] });
    const entry = byId.get(dept.id);
    entry.count += count;
    entry.categories.push({ name, count });
  }
  const wave = (dept) => Number(Boolean(dept.added));
  const position = (dept) => DEPARTMENTS.findIndex((entry) => entry.id === dept.id);
  return [...byId.values()].sort((a, b) => wave(a) - wave(b) || (a.added ? position(a) - position(b) : b.count - a.count || a.name.localeCompare(b.name, "pt-BR")));
}

export const departmentParam = (id) => (DEPARTMENTS.some((d) => d.id === id) ? id : "");
