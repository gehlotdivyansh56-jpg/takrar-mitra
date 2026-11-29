/**
 * Enhanced Voice Assistant for Indian Languages
 * Problem: Windows/macOS Chrome frequently lacks native offline voice packs for Marathi (mr), Tamil (ta), Telugu (te), Bengali (bn).
 * Solution:
 * 1. Checks speechSynthesis voices (including asynchronous voice loading).
 * 2. If browser lacks local regional voice pack, gracefully falls back to Google TTS Audio stream API,
 *    ensuring Marathi, Tamil, Telugu, and Bengali ALWAYS speak in authentic native pronunciation instead of English fallback!
 */

export class VoiceAssistant {
  constructor() {
    this.recognition = null;
    this.synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    this.audioPlayer = null;
    this.isListening = false;
    this.silenceTimer = null;
    this.voicesLoaded = false;
    this.availableVoices = [];

    this.initVoices();
    this.setupRecognition();
  }

  initVoices() {
    if (!this.synth) return;
    const loadVoices = () => {
      this.availableVoices = this.synth.getVoices();
      if (this.availableVoices.length > 0) {
        this.voicesLoaded = true;
      }
    };
    loadVoices();
    if (this.synth.onvoiceschanged !== undefined) {
      this.synth.onvoiceschanged = loadVoices;
    }
  }

  setupRecognition() {
    if (typeof window === 'undefined') return;
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      this.recognition = new SpeechRecognition();
      this.recognition.continuous = true;
      this.recognition.interimResults = true;
      this.recognition.maxAlternatives = 1;
    }
  }

  speak(text, langCode = 'mr-IN', onEnd = null) {
    this.stopSpeaking();

    // Map BCP 47 codes to clean language codes
    const langPrefix = langCode.split('-')[0].toLowerCase(); // 'mr', 'hi', 'ta', 'te', 'bn', 'en'

    // Refresh voices if empty
    if (this.synth && this.availableVoices.length === 0) {
      this.availableVoices = this.synth.getVoices();
    }

    // Try finding exact or matching local voice
    const voice = this.availableVoices.find(v => {
      const vLang = v.lang.toLowerCase().replace('_', '-');
      return vLang === langCode.toLowerCase() || vLang.startsWith(langPrefix);
    });

    // If local system actually has the voice installed, use SpeechSynthesis
    if (voice && this.synth) {
      try {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = langCode;
        utterance.voice = voice;
        utterance.rate = 0.92;
        utterance.pitch = 1.0;

        if (onEnd) {
          utterance.onend = () => onEnd();
          utterance.onerror = (ev) => {
            // A cancelled/interrupted utterance (e.g. user tapped again) must not trigger the next step
            if (ev && (ev.error === 'interrupted' || ev.error === 'canceled')) return;
            onEnd();
          };
        }

        this.synth.speak(utterance);
        return;
      } catch (e) {
        console.warn('SpeechSynthesis error, falling back to TTS stream', e);
      }
    }

    // Fallback: If OS has NO voice installed for Marathi/Tamil/Telugu/Bengali,
    // Google Translate TTS stream plays native audio. The endpoint accepts ~200 chars,
    // so long text is split into sentence chunks and played one after another.
    const fallbackToSynth = () => {
      if (this.synth) {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = langCode;
        if (onEnd) {
          u.onend = () => onEnd();
          u.onerror = (ev) => {
            if (ev && (ev.error === 'interrupted' || ev.error === 'canceled')) return;
            onEnd();
          };
        }
        this.synth.speak(u);
      } else if (onEnd) {
        onEnd();
      }
    };

    try {
      const chunks = this.splitForTts(text);
      let index = 0;
      let cancelled = false;

      const playNext = () => {
        if (cancelled) return;
        if (index >= chunks.length) {
          if (onEnd) onEnd();
          return;
        }
        const encodedText = encodeURIComponent(chunks[index++]);
        const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${langPrefix}&client=tw-ob&q=${encodedText}`;
        const player = new Audio(ttsUrl);
        this.audioPlayer = player;
        player.onended = playNext;
        player.onerror = () => {
          if (cancelled || this.audioPlayer !== player) return;
          // Network blocked / offline: finish with the browser voice instead
          cancelled = true;
          fallbackToSynth();
        };
        const playPromise = player.play();
        if (playPromise !== undefined) {
          playPromise.catch(() => {
            if (cancelled || this.audioPlayer !== player) return;
            cancelled = true;
            fallbackToSynth();
          });
        }
      };
      this.cancelChunks = () => { cancelled = true; };
      playNext();
    } catch (err) {
      console.warn('TTS Stream playback failed', err);
      fallbackToSynth();
    }
  }

  splitForTts(text, max = 180) {
    const sentences = text.match(/[^.!?।॥\n]+[.!?।॥]?/g) || [text];
    const chunks = [];
    let current = '';
    for (const raw of sentences) {
      const sentence = raw.trim();
      if (!sentence) continue;
      if ((current + ' ' + sentence).trim().length <= max) {
        current = (current + ' ' + sentence).trim();
      } else {
        if (current) chunks.push(current);
        // Hard-split very long sentences on word boundaries
        let rest = sentence;
        while (rest.length > max) {
          let cut = rest.lastIndexOf(' ', max);
          if (cut <= 0) cut = max;
          chunks.push(rest.slice(0, cut).trim());
          rest = rest.slice(cut).trim();
        }
        current = rest;
      }
    }
    if (current) chunks.push(current);
    return chunks.length ? chunks : [text.slice(0, max)];
  }

  stopSpeaking() {
    if (this.cancelChunks) {
      this.cancelChunks();
      this.cancelChunks = null;
    }
    if (this.audioPlayer) {
      this.audioPlayer.pause();
      this.audioPlayer.currentTime = 0;
      this.audioPlayer = null;
    }
    if (this.synth) {
      this.synth.cancel();
    }
  }

  playBeep() {
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.25);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.25);
    } catch {
      // AudioContext unavailable
    }
  }

  startListening({ langCode = 'mr-IN', onResult, onError, onSilenceStop, onEnd }) {
    if (!this.recognition) {
      if (onError) onError('Speech recognition not supported in this browser.');
      return;
    }

    try {
      this.recognition.lang = langCode;
      this.isListening = true;

      this.recognition.onresult = (event) => {
        let interimTranscript = '';
        let finalTranscript = '';

        // Rebuild from ALL results so earlier spoken segments are not lost in continuous mode
        for (let i = 0; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalTranscript += event.results[i][0].transcript + ' ';
          } else {
            interimTranscript += event.results[i][0].transcript;
          }
        }

        const currentText = (finalTranscript + interimTranscript).trim();
        if (currentText) {
          if (onResult) onResult(currentText);

          // Reset silence timer (2.2 seconds)
          if (this.silenceTimer) clearTimeout(this.silenceTimer);
          this.silenceTimer = setTimeout(() => {
            this.stopListening();
            if (onSilenceStop) onSilenceStop(currentText);
          }, 2200);
        }
      };

      this.recognition.onerror = (e) => {
        console.warn('Speech recognition error:', e.error);
        if (onError) onError(e.error);
      };

      this.recognition.onend = () => {
        this.isListening = false;
        if (this.silenceTimer) {
          clearTimeout(this.silenceTimer);
          this.silenceTimer = null;
        }
        if (onEnd) onEnd();
      };

      this.recognition.start();
    } catch (err) {
      console.warn('Recognition start exception:', err);
      if (onError) onError(err.message);
    }
  }

  stopListening() {
    if (this.silenceTimer) clearTimeout(this.silenceTimer);
    if (this.recognition && this.isListening) {
      try {
        this.recognition.stop();
      } catch (e) {
        // Ignored
      }
      this.isListening = false;
    }
  }
}
