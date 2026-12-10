from typing import Any


READY_MODELS: list[dict[str, Any]] = [
    {
        "id": "trex",
        "name": "Tiranossauro Rex",
        "category": "Dinossauros",
        "description": "Colos, pernas, cauda e cabeca montados por gestos.",
        "difficulty": "dificil",
        "components": ["corpo", "cabeca", "patas", "bracos", "cauda"],
        "steps": ["corpo", "cabeca", "patas", "bracos", "cauda"],
    },
    {
        "id": "dragao",
        "name": "Dragao",
        "category": "Fantasia",
        "description": "Asas, corpo, pesco e asas dianteiras.",
        "difficulty": "dificil",
        "components": ["corpo", "cabeca", "asas"],
        "steps": ["corpo", "cabeca", "asas"],
    },
    {
        "id": "carro",
        "name": "Carro esportivo",
        "category": "Automoveis",
        "description": "Chassi, motor, rodas e aerodinamica.",
        "difficulty": "medio",
        "components": ["chassi", "motor", "rodas"],
        "steps": ["chassi", "motor", "rodas"],
    },
    {
        "id": "gato",
        "name": "Gato",
        "category": "Animais",
        "description": "Cabeca, corpo, pernas e cauda.",
        "difficulty": "facil",
        "components": ["cabeca", "corpo", "patas", "cauda"],
        "steps": ["cabeca", "corpo", "patas", "cauda"],
    },
    {
        "id": "casa",
        "name": "Casa",
        "category": "Casas",
        "description": "Fundacao, paredes, telhado e porta.",
        "difficulty": "dificil",
        "components": ["fundacao", "paredes", "telhado", "porta"],
        "steps": ["fundacao", "paredes", "telhado", "porta"],
    },
]


def search_models(query: str, category: str) -> list[dict[str, Any]]:
    normalized = query.strip().lower()
    results = []
    for model in READY_MODELS:
        if category and category != "Todas" and model["category"] != category:
            continue
        if not normalized:
            results.append(model)
            continue
        haystack = f'{model["name"]} {model["category"]} {model["description"]} ' + " ".join(model["components"])
        if normalized in haystack.lower():
            results.append(model)
    return results
