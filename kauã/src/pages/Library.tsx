import { useCallback, useEffect, useState } from "react";
import { Copy, Download, Pencil, Search, Trash2 } from "lucide-react";
import { deleteProjectEntry, getAllProjectEntries, saveProjectEntry } from "../lib/db/indexedDb";
import type { LibraryItem } from "../types/library";

interface LibraryProps {
  onOpenProject: (project: unknown) => void;
}

export default function Library({ onOpenProject }: LibraryProps) {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Todas");
  const [status, setStatus] = useState("Carregando...");

  const load = useCallback(async () => {
    try {
      const entries = await getAllProjectEntries();
      setItems(entries);
      setStatus("Carregado");
    } catch {
      setStatus("Falha ao carregar biblioteca.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = items.filter((item) => {
    const inCategory = category === "Todas" || item.category === category;
    const q = query.trim().toLowerCase();
    if (!inCategory) {
      return false;
    }
    if (!q) {
      return true;
    }
    return `${item.name} ${item.category} ${item.description}`.toLowerCase().includes(q);
  });

  const remove = async (id: string) => {
    await deleteProjectEntry(id);
    await load();
  };

  const duplicate = async (id: string) => {
    const entry = items.find((i) => i.id === id);
    if (!entry) {
      return;
    }
    const copy: LibraryItem = { ...entry, id: `lib-${Date.now()}`, name: `${entry.name} (copia)`, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    await saveProjectEntry(copy);
    await load();
  };

  const exportItem = async (item: LibraryItem) => {
    const blob = new Blob([JSON.stringify(item.project, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${item.name.replace(/\s+/g, "-").toLowerCase()}.handverse.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="card">
        <div className="card-title">Minha Biblioteca</div>
        <div className="row mb">
          <div style={{ position: "relative", flex: 1 }}>
            <Search size={15} style={{ position: "absolute", left: 10, top: 10, color: "var(--color-text-dim)" }} />
            <input type="text" placeholder="Pesquisar criações..." value={query} onChange={(e) => setQuery(e.target.value)} style={{ paddingLeft: 30 }} />
          </div>
          <select value={category} onChange={(e) => setCategory(e.target.value)} style={{ width: 220 }}>
            {["Todas", "Desenhos", "Criacoes 3D", "Animais", "Dinossauros", "Veiculos", "Fantasia"].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="small muted mb">{status} - {filtered.length} criações salvas localmente.</div>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))" }}>
          {filtered.map((item) => (
            <div key={item.id} className="card" style={{ padding: 14 }}>
              <div className="row mb">
                <b>{item.name}</b>
                <div className="topbar-spacer" />
                <span className="badge">{item.category}</span>
              </div>
              <div className="small muted mb">{item.description}</div>
              <div className="small muted">Atualizado: {new Date(item.updatedAt).toLocaleString("pt-BR")}</div>
              <div className="row mt">
                <button className="btn sm primary" onClick={() => onOpenProject(item.project)}>Abrir</button>
                <button className="btn sm ghost" onClick={() => void duplicate(item.id)}><Copy size={13} /></button>
                <button className="btn sm ghost" onClick={() => void exportItem(item)}><Download size={13} /></button>
                <button className="btn sm ghost" onClick={() => void remove(item.id)}><Trash2 size={13} /></button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
