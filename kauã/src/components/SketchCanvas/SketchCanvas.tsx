import { useEffect, useRef } from "react";
import type { SketchStroke } from "../../types/project";

export interface SketchCanvasProps {
  strokes: SketchStroke[];
  currentStroke: SketchStroke | null;
  tool: SketchStroke["tool"];
  color: string;
  width: number;
  onStrokeStart: (stroke: SketchStroke) => void;
  onStrokeAdd: (point: { x: number; y: number }) => void;
  onStrokeEnd: () => void;
}

export default function SketchCanvas(props: SketchCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const propsRef = useRef(props);
  propsRef.current = props;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }
    context.clearRect(0, 0, canvas.width, canvas.height);

    const drawStroke = (stroke: SketchStroke) => {
      if (stroke.points.length < 2) {
        return;
      }
      context.save();
      context.strokeStyle = stroke.color;
      context.lineWidth = stroke.width;
      context.lineCap = "round";
      context.lineJoin = "round";
      context.beginPath();
      context.moveTo(stroke.points[0].x, stroke.points[0].y);
      stroke.points.forEach((p) => context.lineTo(p.x, p.y));
      context.stroke();
      context.restore();
    };

    props.strokes.forEach(drawStroke);

    if (props.currentStroke) {
      drawStroke(props.currentStroke);
    }
  }, [props.strokes, props.currentStroke]);

  const getPosition = (event: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return { x: 0, y: 0 };
    }
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
    return { x, y };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) {
      return;
    }
    const position = getPosition(event);
    const stroke: SketchStroke = {
      id: `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      tool: props.tool,
      points: [position],
      color: props.color,
      width: props.width,
      createdAt: Date.now(),
    };
    props.onStrokeStart(stroke);
    drawingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) {
      return;
    }
    const position = getPosition(event);
    props.onStrokeAdd(position);
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) {
      return;
    }
    drawingRef.current = false;
    props.onStrokeEnd();
  };

  return (
    <canvas
      ref={canvasRef}
      data-testid="sketch-canvas"
      width={1280}
      height={720}
      style={{ width: "100%", height: "100%", touchAction: "none", cursor: "crosshair", display: "block" }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    />
  );
}
