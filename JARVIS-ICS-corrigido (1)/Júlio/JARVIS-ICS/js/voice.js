/**
 * Voz do JARVIS: reconhecimento (Web Speech API) e síntese (SpeechSynthesis).
 *
 * Tudo é opcional: se o navegador não suportar, o chat por texto continua.
 * Os callbacks avisam o restante da interface (esfera, botões, chat).
 */

const STORAGE_KEY = 'jarvis.voice.enabled';
const DEFAULT_LANG = 'pt-BR';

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
    onListeningChange = () => {},
    onTranscript = () => {},
    onSpeakingChange = () => {},
    onAmplitude = () => {},
    onError = () => {},
    onVoicesChange = () => {},
  } = options;

  const RecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
  const recognitionSupported = Boolean(RecognitionCtor);
  const synthesisSupported =
    typeof window.speechSynthesis !== 'undefined' &&
    typeof window.SpeechSynthesisUtterance !== 'undefined';

  let recognition = null;
  let listening = false;
  let speaking = false;
  let sessionActive = false;
  let restartTimer = null;
  let selectedVoiceURI = '';
  try { selectedVoiceURI = window.localStorage.getItem('jarvis.voice.selected') || ''; } catch { /* storage opcional */ }
  let enabled = readEnabled();
  let voices = [];
  let token = 0;
  let amplitudeValue = 0;
  let amplitudeTimer = null;
  let resumeTimer = null;

  if (synthesisSupported) {
    const loadVoices = () => {
      voices = window.speechSynthesis.getVoices() || [];
      // Adiado com setTimeout para evitar executar onVoicesChange síncronamente
      // durante a construção do objeto, antes de voiceInstance ser atribuído.
      window.setTimeout(() => onVoicesChange(getAvailableVoices()), 0);
    };

    loadVoices();

    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    } else {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }

  function getAvailableVoices() {
    const portuguese = voices.filter((voice) => /^pt(-|_)/i.test(voice.lang));
    const unique = [];
    const seen = new Set();
    for (const voice of portuguese) {
      const key = voice.voiceURI || voice.name;
      if (!seen.has(key)) { seen.add(key); unique.push({ name: voice.name, lang: voice.lang, voiceURI: voice.voiceURI, localService: voice.localService }); }
    }
    if (!unique.length && voices.length) {
      console.warn('[voz] Nenhuma voz em português encontrada. Vozes disponíveis:', voices.map((v) => v.name).join(', '));
    }
    return unique.slice(0, 5);
  }

  function selectVoice(uri) {
    selectedVoiceURI = String(uri || '');
    try { window.localStorage.setItem('jarvis.voice.selected', selectedVoiceURI); } catch { /* storage opcional */ }
    return selectedVoiceURI;
  }

  function pickVoice() {
    if (!voices.length) return null;
    if (selectedVoiceURI) {
      const selected = voices.find((voice) => voice.voiceURI === selectedVoiceURI);
      if (selected) return selected;
    }

    const lower = (value) => String(value || '').toLowerCase();

    return (
      voices.find((voice) => lower(voice.lang) === 'pt-br' && /google|luciana|francisca|maria|daniel/i.test(voice.name)) ||
      voices.find((voice) => lower(voice.lang).startsWith('pt-br')) ||
      voices.find((voice) => lower(voice.lang).startsWith('pt')) ||
      null
    );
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
    if (!synthesisSupported) {
      console.error('[voz] Síntese de fala não suportada neste navegador.');
      return false;
    }

    if (!enabled) {
      console.warn('[voz] Síntese de fala está desativada.');
      return false;
    }

    const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (!clean) return false;

    const vozSelecionada = pickVoice();
    if (!vozSelecionada) {
      console.error('[voz] Nenhuma voz disponível para síntese. Instale uma voz em português no Windows.');
      return false;
    }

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
      if (sessionActive) scheduleRecognitionRestart(450);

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
      utterance.rate = 1.03;
      utterance.pitch = 0.95;
      utterance.volume = 1;

      if (vozSelecionada) utterance.voice = vozSelecionada;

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
    if (recognition && listening) { try { recognition.abort(); } catch { /* ignora */ } }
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
    recognition.continuous = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      listening = true;
      onListeningChange(true);
    };

    recognition.onend = () => {
      listening = false;
      onListeningChange(false);
      if (sessionActive && !speaking) scheduleRecognitionRestart(500);
    };

    recognition.onerror = (event) => {
      const code = event.error || 'unknown';

      listening = false;
      onListeningChange(false);

      if (code === 'aborted') return;
      if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') sessionActive = false;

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

  function scheduleRecognitionRestart(delay = 500) {
    if (restartTimer) window.clearTimeout(restartTimer);
    if (!sessionActive || speaking || !recognitionSupported) return;
    restartTimer = window.setTimeout(() => {
      restartTimer = null;
      if (!sessionActive || speaking || listening) return;
      try { ensureRecognition()?.start(); } catch (error) {
        if (error?.name !== 'InvalidStateError') {
          sessionActive = false;
          onError({ code: 'restart_failed', message: 'A conexão com o microfone foi interrompida. Toque no microfone para tentar novamente.' });
        }
      }
    }, delay);
  }

  function startListening() {
    if (!recognitionSupported) {
      onError({
        code: 'unsupported',
        message: 'Seu navegador não suporta reconhecimento de voz. Use o chat por texto.',
      });
      return false;
    }

    if (listening) { sessionActive = true; return true; }

    sessionActive = true;
    if (restartTimer) { window.clearTimeout(restartTimer); restartTimer = null; }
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
    sessionActive = false;
    if (restartTimer) { window.clearTimeout(restartTimer); restartTimer = null; }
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
    setEnabled,
    getAvailableVoices,
    selectVoice,
    get selectedVoiceURI() { return selectedVoiceURI; },
    startListening,
    stopListening,
    stopSpeaking,
    speak,
    destroy,
  };
}
