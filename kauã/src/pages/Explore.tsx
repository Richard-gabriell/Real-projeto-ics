import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Search } from "lucide-react";
import { MODEL_CATEGORIES, READY_MODELS, searchModels, type ReadyModel } from "../lib/modelCatalog";

interface ExploreProps {
  onStartCreation: (model: ReadyModel) => void;
}

export default function Explore(_props: ExploreProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Todas");

  const results = useMemo(() => searchModels(query, category), [query, category]);

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="card">
        <div className="card-title">Explorar modelos</div>
        <div className="row mb">
          <div style={{ position: "relative", flex: 1 }}>
            <Search size={15} style={{ position: "absolute", left: 10, top: 10, color: "var(--color-text-dim)" }} />
            <input type="text" placeholder="Buscar modelo, categoria ou palavra relacionada..." value={query} onChange={(e) => setQuery(e.target.value)} style={{ paddingLeft: 30 }} />
          </div>
          <select value={category} onChange={(e) => setCategory(e.target.value)} style={{ width: 220 }}>
            {["Todas", ...MODEL_CATEGORIES].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="small muted mb">{results.length} modelos encontrados.</div>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
          {results.map((model) => (
            <ModelCard key={model.id} model={model} />
          ))}
          {results.length === 0 ? (
            <div className="card"><span className="muted">Nenhum modelo encontrado para a pesquisa.</span></div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ModelCard({ model }: { model: ReadyModel }) {
  const navigate = useNavigate();
  return (
    <div className="card" style={{ padding: 16 }}>
      <div className="row mb">
        <b>{model.name}</b>
        <div className="topbar-spacer" />
        <span className="badge">{model.difficulty}</span>
      </div>
      <div className="small muted mb">{model.description}</div>
      <div className="row mb" style={{ flexWrap: "wrap" }}>
        {model.components.map((c) => (
          <span key={c} className="badge">{c}</span>
        ))}
      </div>
      <div className="row">
        <button className="btn sm primary" onClick={() => navigate("/studio")}>
          COMECAR A CRIAR <ArrowRight size={13} />
        </button>
      </div>
    </div>
  );
}
