/**
 * Voz do JARVIS: reconhecimento (Web Speech API) e síntese (SpeechSynthesis).
 *
 * Tudo é opcional: se o navegador não suportar, o chat por texto continua.
 * Os callbacks avisam o restante da interface (esfera, botões, chat).
 *
 * Melhorias de voz:
 *   - Seleção inteligente de voz pt-BR (prefere vozes naturais: Google, Microsoft, etc.)
 *   - Taxa, tom e volume ajustados para soar mais humano e menos robótico
 *   - Recarga de vozes com timeout (alguns navegadores demoram a popular a lista)
 *   - Suporte a voz masculina/feminina via opção `voiceGender`
 */

const STORAGE_KEY = 'jarvis.voice.enabled';
const DEFAULT_LANG = 'pt-BR';

// Vozes preferidas, em ordem de qualidade/naturalidade (pt-BR).
const PREFERRED_VOICES = [
  /google/i,           // Google Brasil (geralmente a mais natural no Chrome/Edge)
  /microsoft/i,        // Microsoft Maria / Daniel
  /natalia/i,          // Natalia (Windows)
  /luciana/i,          // Luciana
  /francisca/i,        // Francisca
  /daniel/i,           // Daniel
  /camila/i,           // Camila
];

function readEnabled() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === null ? true : stored === 'true';
  } catch {
    return true;
  }
}

function writeEnabled(value) {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(value));
  } catch {
    /* ignora */
  }
}

function describeRecognitionError(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Permissão do microfone negada. Libere o microfone nas configurações do navegador.';
    case 'no-speech':
      return 'Não ouvi nada. Toque no microfone e fale novamente.';
    case 'audio-capture':
      return 'Nenhum microfone foi encontrado neste dispositivo.';
    case 'network':
      return 'O reconhecimento de voz precisa de conexão com a internet.';
    default:
      return 'Não consegui ouvir. Tente novamente.';
  }
}

/** Divide o texto em trechos curtos para a síntese não cortar a fala. */
function chunkText(text, maxLength = 180) {
  const sentences = String(text)
    .replace(/\s+/g, ' ')
    .match(/[^.!?…]+[.!?…]*\s*/g) || [String(text)];

  const chunks = [];
  let current = '';

  for (const sentence of sentences) {
    if ((current + sentence).length > maxLength && current) {
      chunks.push(current.trim());
      current = '';
    }

    if (sentence.length > maxLength) {
      let rest = sentence;

      while (rest.length > maxLength) {
        let cut = rest.lastIndexOf(' ', maxLength);
        if (cut < maxLength * 0.4) cut = maxLength;

        chunks.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut);
      }

      current = rest;
    } else {
      current += sentence;
    }
  }

  if (current.trim()) chunks.push(current.trim());

  return chunks.filter(Boolean);
}

export function createVoice(options = {}) {
  const {
    lang = DEFAULT_LANG,
    voiceGender = 'auto', // 'auto' | 'female' | 'male'
    rate = 0.96,
    pitch = 1.06,
    volume = 1,
    onListeningChange = () => {},
    onTranscript = () => {},
    onSpeakingChange = () => {},
    onAmplitude = () => {},
    onError = () => {},
  } = options;

  const RecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
  const recognitionSupported = Boolean(RecognitionCtor);
  const synthesisSupported =
    typeof window.speechSynthesis !== 'undefined' &&
    typeof window.SpeechSynthesisUtterance !== 'undefined';

  let recognition = null;
  let listening = false;
  let speaking = false;
  let enabled = readEnabled();
  let voices = [];
  let voicesLoaded = false;
  let token = 0;
  let amplitudeValue = 0;
  let amplitudeTimer = null;
  let resumeTimer = null;

  const lower = (value) => String(value || '').toLowerCase();

  /** Tenta popular a lista de vozes. Alguns navegadores só preenchem depois de voiceschanged. */
  function loadVoices() {
    const list = window.speechSynthesis.getVoices() || [];
    voices = list;
    voicesLoaded = list.length > 0;
    return voices;
  }

  if (synthesisSupported) {
    loadVoices();

    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    } else {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }

    // Fallback: se as vozes ainda não carregaram, tenta novamente após um curto atraso.
    if (!voicesLoaded) {
      window.setTimeout(loadVoices, 300);
      window.setTimeout(loadVoices, 800);
    }
  }

  /**
   * Escolhe a melhor voz pt-BR disponível.
   * Prioriza vozes de síntese neural/natural (Google, Microsoft) e respeita o gênero quando possível.
   */
  function pickVoice() {
    if (!voices.length) return null;

    const langVoices = voices.filter(
      (voice) => lower(voice.lang).startsWith('pt-br') || lower(voice.lang).startsWith('pt')
    );
    const pool = langVoices.length ? langVoices : voices;

    const score = (voice) => {
      const name = lower(voice.name);
      let points = 0;

      // Vozes preferidas (qualidade)
      for (const pattern of PREFERRED_VOICES) {
        if (pattern.test(name)) points += 100;
      }

      // Gênero, quando indicado no nome
      if (voiceGender === 'female') {
        if (/maria|luciana|francisca|camila|isabela|helena|ana/i.test(name)) points += 50;
        else if (/daniel|gustavo|rafael|paulo|roberto/i.test(name)) points -= 40;
      } else if (voiceGender === 'male') {
        if (/daniel|gustavo|rafael|paulo|roberto/i.test(name)) points += 50;
        else if (/maria|luciana|francisca|camila|isabela|helena|ana/i.test(name)) points -= 40;
      }

      return points;
    };

    const best = pool
      .map((voice) => ({ voice, score: score(voice) }))
      .sort((a, b) => b.score - a.score)[0];

    return best ? best.voice : null;
  }

  function setAmplitude(value) {
    amplitudeValue = value;
    onAmplitude(value);
  }

  function startAmplitudeDecay() {
    if (amplitudeTimer) return;

    amplitudeTimer = window.setInterval(() => {
      amplitudeValue *= 0.78;
      if (amplitudeValue < 0.02) amplitudeValue = 0;
      onAmplitude(amplitudeValue);

      if (!speaking && amplitudeValue === 0) {
        window.clearInterval(amplitudeTimer);
        amplitudeTimer = null;
      }
    }, 110);
  }

  function pulseAmplitude() {
    amplitudeValue = 0.5 + Math.random() * 0.25;
    onAmplitude(amplitudeValue);
    startAmplitudeDecay();
  }

  function stopSpeaking() {
    token += 1;

    if (!synthesisSupported) return;

    try {
      window.speechSynthesis.cancel();
    } catch {
      /* ignora */
    }

    if (resumeTimer) {
      window.clearInterval(resumeTimer);
      resumeTimer = null;
    }

    if (speaking) {
      speaking = false;
      onSpeakingChange(false);
    }

    setAmplitude(0);
  }

  function speak(text) {
    if (!synthesisSupported || !enabled) return false;

    const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (!clean) return false;

    // Garante que a lista de vozes esteja populada antes de falar.
    if (!voicesLoaded) loadVoices();

    stopSpeaking();

    const chunks = chunkText(clean);
    if (!chunks.length) return false;

    const currentToken = ++token;
    let index = 0;

    const finish = () => {
      if (currentToken !== token) return;

      speaking = false;
      onSpeakingChange(false);
      setAmplitude(0);

      if (resumeTimer) {
        window.clearInterval(resumeTimer);
        resumeTimer = null;
      }
    };

    const speakNext = () => {
      if (currentToken !== token) return;

      if (index >= chunks.length) {
        finish();
        return;
      }

      const utterance = new window.SpeechSynthesisUtterance(chunks[index]);
      utterance.lang = lang;
      utterance.rate = rate;
      utterance.pitch = pitch;
      utterance.volume = volume;

      const voice = pickVoice();
      if (voice) utterance.voice = voice;

      utterance.onboundary = () => pulseAmplitude();

      utterance.onend = () => {
        index += 1;
        speakNext();
      };

      utterance.onerror = (event) => {
        if (event.error === 'canceled' || event.error === 'interrupted') return;

        console.error('[voz] Erro na síntese:', event.error);
        if (currentToken === token) finish();
      };

      window.speechSynthesis.speak(utterance);
    };

    speaking = true;
    onSpeakingChange(true);
    startAmplitudeDecay();

    if (resumeTimer) window.clearInterval(resumeTimer);
    resumeTimer = window.setInterval(() => {
      if (!speaking) return;

      try {
        if (window.speechSynthesis.paused) window.speechSynthesis.resume();
      } catch {
        /* ignora */
      }
    }, 7000);

    // Pequeno atraso evita o bug do Chrome de cancelar + falar no mesmo tick.
    window.setTimeout(() => {
      if (currentToken === token) speakNext();
    }, 60);

    return true;
  }

  function ensureRecognition() {
    if (!recognitionSupported) return null;
    if (recognition) return recognition;

    recognition = new RecognitionCtor();
    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      listening = true;
      onListeningChange(true);
    };

    recognition.onend = () => {
      listening = false;
      onListeningChange(false);
    };

    recognition.onerror = (event) => {
      const code = event.error || 'unknown';

      listening = false;
      onListeningChange(false);

      if (code === 'aborted') return;

      onError({ code, message: describeRecognitionError(code) });
    };

    recognition.onresult = (event) => {
      let interim = '';
      let finalText = '';

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const transcript = result[0]?.transcript ?? '';

        if (result.isFinal) finalText += transcript;
        else interim += transcript;
      }

      if (finalText.trim()) onTranscript(finalText.trim(), { final: true });
      else if (interim.trim()) onTranscript(interim.trim(), { final: false });
    };

    return recognition;
  }

  function startListening() {
    if (!recognitionSupported) {
      onError({
        code: 'unsupported',
        message: 'Seu navegador não suporta reconhecimento de voz. Use o chat por texto.',
      });
      return false;
    }

    if (listening) return true;

    stopSpeaking();

    const instance = ensureRecognition();

    try {
      instance.start();
      return true;
    } catch (error) {
      if (error?.name === 'InvalidStateError') return true;

      onError({
        code: 'start_failed',
        message: 'Não foi possível ativar o microfone agora. Tente novamente.',
      });
      return false;
    }
  }

  function stopListening() {
    if (!recognition || !listening) return;

    try {
      recognition.stop();
    } catch {
      /* ignora */
    }
  }

  function setEnabled(value) {
    enabled = Boolean(value);
    if (!enabled) stopSpeaking();
    writeEnabled(enabled);
    return enabled;
  }

  function setVoiceSettings(next = {}) {
    if (next.rate !== undefined) rate = Number(next.rate) || rate;
    if (next.pitch !== undefined) pitch = Number(next.pitch) || pitch;
    if (next.volume !== undefined) volume = Number(next.volume) || volume;
    if (next.voiceGender !== undefined) voiceGender = next.voiceGender;
    if (next.lang !== undefined) {
      lang = next.lang;
      if (recognition) recognition.lang = lang;
    }
  }

  function destroy() {
    stopListening();
    stopSpeaking();

    if (amplitudeTimer) {
      window.clearInterval(amplitudeTimer);
      amplitudeTimer = null;
    }
  }

  return {
    get enabled() {
      return enabled;
    },
    get listening() {
      return listening;
    },
    get speaking() {
      return speaking;
    },
    recognitionSupported,
    synthesisSupported,
    voices: () => [...voices],
    setEnabled,
    startListening,
    stopListening,
    stopSpeaking,
    speak,
    setVoiceSettings,
    destroy,
  };
}
