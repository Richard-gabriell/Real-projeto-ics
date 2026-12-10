import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

export type WebcamStatus = "idle" | "requesting" | "active" | "error";

export interface WebcamState {
  status: WebcamStatus;
  error: string | null;
  stream: MediaStream | null;
  videoRef: RefObject<HTMLVideoElement>;
  resolution: { width: number; height: number };
}

export const DEFAULT_WEBCAM: WebcamState = {
  status: "idle",
  error: null,
  stream: null,
  videoRef: { current: null },
  resolution: { width: 1280, height: 720 },
};

export function useWebcam() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<WebcamStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [resolution, setResolution] = useState({ width: 1280, height: 720 });

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const start = useCallback(async () => {
    stopStream();
    setStatus("requesting");
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: "user",
        },
        audio: false,
      });
      streamRef.current = stream;
      setStatus("active");
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => undefined);
      }
      const track = stream.getVideoTracks()[0];
      if (track) {
        const capabilities = (track.getCapabilities?.() ?? {}) as { widthRange?: number[] };
        const range = capabilities?.widthRange;
      const ideal = range ? Number(range[1]) : 1280;
        const height = Math.round((ideal * 9) / 16);
        setResolution({ width: ideal, height });
      }
      return true;
    } catch (err) {
      setStatus("error");
      setError(
        err instanceof Error
          ? `Webcam indisponivel: ${err.message}. Verifique as permissoes do navegador e a integracao do hardware.`
          : "Webcam indisponivel."
      );
      return false;
    }
  }, [stopStream]);

  const stop = useCallback(() => {
    stopStream();
    const video = videoRef.current;
    if (video) {
      video.srcObject = null;
      video.pause();
    }
    setStatus("idle");
  }, [stopStream]);

  useEffect(() => () => stopStream(), [stopStream]);

  return { status, error, stream: streamRef.current, videoRef, resolution, start, stop };
}
