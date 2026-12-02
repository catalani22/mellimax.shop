const rootOf = (category) => String(category ?? "").split(" > ")[0];

export const DEPARTMENTS = [
  { id: "iluminacao", name: "Iluminação", paths: ["Iluminação Residencial"] },
  { id: "importados", name: "Importados", roots: ["Importados"], fallback: true },
  { id: "ferramentas", name: "Ferramentas & Utilidades", paths: ["Utilidades Domésticas", "Utilidades e Acessórios"], roots: ["Ferramentas", "Construção", "Indústria e Comércio", "Agro"] },
  { id: "tecnologia", name: "Tecnologia & Áudio", roots: ["Informática", "Celulares e Telefones", "Eletrônicos, Áudio e Vídeo", "Games", "Instrumentos Musicais"] },
  { id: "beleza", name: "Beleza & Cuidados", roots: ["Beleza e Cuidado Pessoal", "Saúde"] },
  { id: "moda", name: "Moda & Acessórios", roots: ["Calçados, Roupas e Bolsas", "Joias e Relógios", "Antiguidades e Coleções"] },
  { id: "esporte", name: "Esporte & Lazer", roots: ["Esportes e Fitness"] },
  { id: "pets", name: "Pets", roots: ["Animais", "Pet Shop"] },
  { id: "automotivo", name: "Automotivo", roots: ["Acessórios para Veículos"] },
  { id: "bebes-brinquedos", name: "Bebês & Brinquedos", roots: ["Bebês", "Brinquedos e Hobbies"] },
  { id: "papelaria", name: "Papelaria & Arte", roots: ["Arte, Papelaria e Armarinho"] },
  { id: "casa-cozinha", name: "Casa & Cozinha", roots: ["Casa, Móveis e Decoração", "Eletrodomésticos"] },
];

const FALLBACK = DEPARTMENTS.find((d) => d.fallback);

export const departmentOf = (category) => {
  const root = rootOf(category);
  return DEPARTMENTS.find((d) => d.paths?.some((p) => category.includes(p)) || d.roots?.includes(root)) ?? FALLBACK;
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
  return [...byId.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "pt-BR"));
}

export const departmentParam = (id) => (DEPARTMENTS.some((d) => d.id === id) ? id : "");
