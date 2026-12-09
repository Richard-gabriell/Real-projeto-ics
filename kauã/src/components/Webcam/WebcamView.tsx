import { useEffect, useRef } from "react";

interface WebcamViewProps {
  videoRef: { current: HTMLVideoElement | null };
  stream: MediaStream | null;
  hands: Array<{ label: string; confidence: number }>;
  trackingQuality: number;
  onError?: (message: string) => void;
}

export default function WebcamView({ videoRef, stream, hands, trackingQuality, onError }: WebcamViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) {
      return;
    }
    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }

    const draw = () => {
      if (video.readyState >= 2) {
        const width = canvas.width;
        const height = canvas.height;
        context.clearRect(0, 0, width, height);
        context.drawImage(video, 0, 0, width, height);
        context.strokeStyle = "rgba(0, 168, 255, 0.9)";
        context.lineWidth = 2;
        context.strokeRect(0, 0, width, height);
      }
    };

    const interval = window.setInterval(draw, 33);
    draw();
    return () => {
      window.clearInterval(interval);
    };
  }, [videoRef, stream]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", background: "#000", borderRadius: 12, overflow: "hidden", border: "1px solid rgba(0,168,255,0.25)" }}>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        style={{ width: "100%", height: "100%", objectFit: "cover", transform: "scaleX(-1)" }}
      />
      <canvas ref={canvasRef} width={1280} height={720} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
      {hands.length === 0 && stream ? (
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "rgba(5,7,13,0.55)" }}>
          <span className="muted small">Aguardando detecção de mão...</span>
        </div>
      ) : null}
      {trackingQuality < 0.5 && stream ? (
        <div style={{ position: "absolute", left: 10, bottom: 10 }}>
          <span className="badge">QUALIDADE DE TRACKING: {Math.round(trackingQuality * 100)}%</span>
        </div>
      ) : null}
    </div>
  );
}
