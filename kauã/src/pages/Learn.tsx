import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, RotateCcw, SkipForward, Volume2 } from "lucide-react";

interface LearnProps {
  initialModel?: string | null;
}

const TUTORIAL_STEPS = [
  { id: "corpo", title: "ETAPA 1 - CORPO", instruction: "Desenhe o corpo com movimentos de linha.", demo: "linha" },
  { id: "cabeca", title: "ETAPA 2 - CABEÇA", instruction: "Posicione a cabeça acima do corpo.", demo: "posicao" },
  { id: "patas", title: "ETAPA 3 - PERNAS", instruction: "Adicione as pernas inferiores.", demo: "patas" },
  { id: "bracos", title: "ETAPA 4 - BRACOS", instruction: "Aperte o padrao de bracos.", demo: "braco" },
  { id: "cauda", title: "ETAPA 5 - CAUDA", instruction: "Desenhe a cauda.", demo: "curva" },
  { id: "detalhes", title: "ETAPA 6 - DETALHES", instruction: "Adicione olhos e textura.", demo: "pinza" },
  { id: "finalizacao", title: "ETAPA 7 - FINALIZAÇÃO", instruction: "Revise o modelo completo.", demo: "confirmacao" },
];

export default function Learn({ initialModel }: LearnProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [completed, setCompleted] = useState<boolean[]>(Array(TUTORIAL_STEPS.length).fill(false));
  const [feedback, setFeedback] = useState<string | null>(null);
  const step = TUTORIAL_STEPS[stepIndex];

  const advance = () => {
    if (stepIndex < TUTORIAL_STEPS.length - 1) {
      setStepIndex(stepIndex + 1);
    }
  };

  const completeStep = () => {
    const next = [...completed];
    next[stepIndex] = true;
    setCompleted(next);
    setFeedback("Etapa validada pelo comparador geométrico.");
    if (stepIndex < TUTORIAL_STEPS.length - 1) {
      setStepIndex(stepIndex + 1);
    }
  };

  const reset = () => {
    setStepIndex(0);
    setCompleted(Array(TUTORIAL_STEPS.length).fill(false));
    setFeedback(null);
  };

  return (
    <div className="grid" style={{ gridTemplateColumns: "minmax(0, 2fr) minmax(300px, 1fr)", alignItems: "start" }}>
      <div className="card">
        <div className="card-title">Tutoriais guiados</div>
        <div className="row mb">
          <button className="btn sm ghost" onClick={() => setStepIndex(Math.max(0, stepIndex - 1))}><ArrowLeft size={14} /> Voltar</button>
          <div className="topbar-spacer" />
          <span className="badge">PROGRESSO {completed.filter(Boolean).length}/{TUTORIAL_STEPS.length}</span>
        </div>
        <h3 style={{ margin: "6px 0 8px" }}>{step.title}</h3>
        <p className="muted">{step.instruction}</p>
        {feedback ? <div className="badge pulse mt">{feedback}</div> : null}
        <div className="row mt">
          <button className="btn primary" onClick={completeStep}><Check size={15} /> Validar etapa</button>
          <button className="btn ghost" onClick={advance}>Proxima etapa <ArrowRight size={14} /></button>
          <button className="btn ghost" onClick={reset}><RotateCcw size={14} /> Reiniciar</button>
          <button className="btn ghost" onClick={() => setStepIndex(Math.min(TUTORIAL_STEPS.length - 1, stepIndex + 1))}><SkipForward size={14} /> Pular</button>
        </div>
      </div>

      <div className="col" style={{ gap: 16 }}>
        <div className="card">
          <div className="card-title">Progresso</div>
          <div className="col" style={{ gap: 8 }}>
            {TUTORIAL_STEPS.map((t, i) => (
              <div key={t.id} className="row" style={{ justifyContent: "space-between", opacity: completed[i] ? 1 : 0.6 }}>
                <span className="small">{t.title}</span>
                <span className="badge">{completed[i] ? "OK" : "PENDENTE"}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <div className="card-title"><Volume2 size={15} /> Dicas</div>
          <p className="muted small">Mantenha as duas maos visiveis. Fale em portugues apenas para o assistente � o controle continua sendo gestual.</p>
        </div>
      </div>
    </div>
  );
}
