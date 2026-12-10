import { Link } from "react-router-dom";
import { ArrowRight, Compass, Hand, Move3d, ScanFace, Sparkles, Wand2 } from "lucide-react";

export default function Home() {
  return (
    <div className="col" style={{ gap: 22 }}>
      <div className="card" style={{ padding: 34, display: "flex", gap: 26, alignItems: "center", flexWrap: "wrap" }}>
        <div className="grow" style={{ minWidth: 280 }}>
          <span className="badge">RECONHECIMENTO 3D POR GESTOS</span>
          <h2 style={{ fontSize: 34, margin: "12px 0 10px" }}>Transforme movimentos de mão em criações digitais</h2>
          <p className="muted" style={{ fontSize: 15, maxWidth: 560, lineHeight: 1.6 }}>
            O HANDVERSE captura sua webcam, reconstrói a mão em 3D com HaMeR, interpreta gestos e transforma
            trajetórias em formas, objetos e modelos editáveis.
          </p>
          <div className="row mt">
            <Link to="/studio" className="btn primary">
              <Wand2 size={16} /> COMECAR A CRIAR
            </Link>
            <Link to="/explore" className="btn ghost">
              <Compass size={16} /> EXPLORAR BIBLIOTECA
            </Link>
          </div>
        </div>
        <div style={{ width: 220, height: 220, display: "grid", placeItems: "center" }}>
          <div style={{ width: 180, height: 180, borderRadius: "50%", border: "1px solid rgba(0,168,255,0.4)", display: "grid", placeItems: "center", background: "radial-gradient(circle, rgba(0,91,255,0.25), transparent 70%)" }}>
            <Hand size={84} color="#00a8ff" />
          </div>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
        <div className="card">
          <div className="card-title"><ScanFace size={16} /> Captura real</div>
          <p className="muted small">Webcam nativa via getUserMedia com frames processados localmente no backend.</p>
        </div>
        <div className="card">
          <div className="card-title"><Move3d size={16} /> HaMeR 3D</div>
          <p className="muted small">Malha paramétrica da mão com articulações, pontas, palma e orientação.</p>
        </div>
        <div className="card">
          <div className="card-title"><Sparkles size={16} /> Interpretação</div>
          <p className="muted small">Gestos combinados, trajetorias e reconhecimento de formas geometricas.</p>
        </div>
      </div>

      <div className="card">
        <div className="card-title"><ArrowRight size={16} /> COMO FUNCIONA</div>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
          <div className="col">
            <b>1. MOVENDO</b>
            <span className="muted small">Movimente a mão dentro da área de captura.</span>
          </div>
          <div className="col">
            <b>2. RECONSTRUZINDO</b>
            <span className="muted small">HaMeR gera a malha 3D da mão em tempo real.</span>
          </div>
          <div className="col">
            <b>3. INTERPRETANDO</b>
            <span className="muted small">Trajetorias viram linhas, circulos e formas.</span>
          </div>
          <div className="col">
            <b>4. CRIANDO</b>
            <span className="muted small">Objetos 3D editaveis surgem a partir dos gestos.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
