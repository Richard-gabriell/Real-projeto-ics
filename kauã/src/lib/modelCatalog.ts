export interface ReadyModel {
  id: string;
  name: string;
  category: string;
  description: string;
  difficulty: "facil" | "medio" | "dificil";
  components: string[];
  steps: string[];
  featured?: boolean;
}

export const MODEL_CATEGORIES = [
  "Dinossauros",
  "Animais",
  "Automoveis",
  "Avi�es",
  "Casas",
  "Personagens",
  "Robos",
  "Armas",
  "Natureza",
  "Fantasia",
  "Formas Geometricas",
  "Tecnologia",
];

export const READY_MODELS: ReadyModel[] = [
  {
    id: "trex",
    name: "Tiranossauro Rex",
    category: "Dinossauros",
    description: "Colos, pernas, cauda e cabeca montados por gestos.",
    difficulty: "dificil",
    components: ["corpo", "cabeca", "patas", "bracos", "cauda"],
    steps: ["corpo", "cabeca", "patas", "bracos", "cauda"],
    featured: true,
  },
  {
    id: "dragao",
    name: "Dragao",
    category: "Fantasia",
    description: "Asas, corpo, pesco�o e asas dianteiras.",
    difficulty: "dificil",
    components: ["corpo", "cabeca", "asas"],
    steps: ["corpo", "cabeca", "asas"],
  },
  {
    id: "carro",
    name: "Carro esportivo",
    category: "Automoveis",
    description: "Chassi, motor, rodas e aerodinamica.",
    difficulty: "medio",
    components: ["chassi", "motor", "rodas"],
    steps: ["chassi", "motor", "rodas"],
  },
  {
    id: "gato",
    name: "Gato",
    category: "Animais",
    description: "Cabeca, corpo, pernas e cauda.",
    difficulty: "facil",
    components: ["cabeca", "corpo", "patas", "cauda"],
    steps: ["cabeca", "corpo", "patas", "cauda"],
  },
  {
    id: "casa",
    name: "Casa",
    category: "Casas",
    description: "Fundação, paredes, telhado e porta.",
    difficulty: "dificil",
    components: ["fundacao", "paredes", "telhado", "porta"],
    steps: ["fundacao", "paredes", "telhado", "porta"],
  },
];

export function searchModels(query: string, category: string): ReadyModel[] {
  const normalized = query.trim().toLowerCase();
  return READY_MODELS.filter((model) => {
    const inCategory = category === "Todas" || model.category === category;
    if (!inCategory) {
      return false;
    }
    if (!normalized) {
      return true;
    }
    const haystack = `${model.name} ${model.category} ${model.description} ${model.components.join(" ")}`.toLowerCase();
    const terms = normalized.split(/\s+/);
    return terms.every((term) => haystack.includes(term));
  });
}
