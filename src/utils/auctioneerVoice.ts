import { soundFx } from './soundFx';
import {
  shouldInterruptCurrent,
  type VoicePriority,
  type VoiceUtteranceRequest,
} from './auctioneerVoiceLogic';

const STORAGE_KEY = 'paddleup_auctioneer_voice';

type CaptionListener = (caption: { text: string; speaking: boolean } | null) => void;

class AuctioneerVoiceEngine {
  private enabled = true;
  private selectedVoice: SpeechSynthesisVoice | null = null;
  private currentPriority: VoicePriority | null = null;
  private speaking = false;
  private lastBidSpeakAt = 0;
  private caption: { text: string; speaking: boolean } | null = null;
  private clearCaptionTimer: number | null = null;
  private listeners = new Set<CaptionListener>();
  private voicesBound = false;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved === 'false') this.enabled = false;
      } catch {
        // ignore storage errors
      }
      this.bindVoices();
    }
  }

  private getSynth(): SpeechSynthesis | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return null;
    }
    return window.speechSynthesis;
  }

  private pickBestVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
    if (voices.length === 0) return null;
    const preferredPatterns = [
      // Indian & British broadcast auctioneer voices first
      (v: SpeechSynthesisVoice) => /en-IN/i.test(v.lang) && /Ravi|Rishi|Google|Microsoft/i.test(v.name),
      (v: SpeechSynthesisVoice) => /en-IN/i.test(v.lang),
      (v: SpeechSynthesisVoice) => /en-GB/i.test(v.lang) && /Google UK English Male|Daniel|Oliver|Arthur|Ryan|George/i.test(v.name),
      (v: SpeechSynthesisVoice) => /en-GB/i.test(v.lang),
      (v: SpeechSynthesisVoice) => /en-AU/i.test(v.lang),
      (v: SpeechSynthesisVoice) => /^en/i.test(v.lang) && /Natural|Neural|Google|Premium/i.test(v.name),
      (v: SpeechSynthesisVoice) => /^en/i.test(v.lang),
    ];
    for (const test of preferredPatterns) {
      const match = voices.find(test);
      if (match) return match;
    }
    return voices[0];
  }

  private bindVoices(): void {
    const synth = this.getSynth();
    if (!synth || this.voicesBound) return;
    this.voicesBound = true;
    const refresh = () => {
      try {
        this.selectedVoice = this.pickBestVoice(synth.getVoices());
      } catch {
        this.selectedVoice = null;
      }
    };
    refresh();
    try {
      synth.addEventListener('voiceschanged', refresh);
    } catch {
      // older browsers
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
    }
    if (!next) {
      this.cancel();
    }
  }

  public isSpeaking(): boolean {
    return this.speaking;
  }

  public subscribeCaption(listener: CaptionListener): () => void {
    this.listeners.add(listener);
    listener(this.caption);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitCaption(next: { text: string; speaking: boolean } | null): void {
    this.caption = next;
    this.listeners.forEach((fn) => fn(next));
  }

  private scheduleCaptionClear(delayMs: number): void {
    if (typeof window === 'undefined') return;
    if (this.clearCaptionTimer !== null) {
      window.clearTimeout(this.clearCaptionTimer);
    }
    this.clearCaptionTimer = window.setTimeout(() => {
      this.clearCaptionTimer = null;
      if (!this.speaking) {
        this.emitCaption(null);
      }
    }, delayMs);
  }

  public unlock(): void {
    this.bindVoices();
    const synth = this.getSynth();
    if (!synth) return;
    if (!this.selectedVoice) {
      try {
        this.selectedVoice = this.pickBestVoice(synth.getVoices());
      } catch {
        // ignore
      }
    }
    // Resume paused queue on mobile Safari/Chrome after user gesture
    try {
      if (synth.paused) synth.resume();
    } catch {
      // ignore
    }
  }

  public cancel(): void {
    const synth = this.getSynth();
    if (synth) {
      try {
        synth.cancel();
      } catch {
        // ignore
      }
    }
    this.speaking = false;
    this.currentPriority = null;
    soundFx.setDucking(false);
    if (typeof window !== 'undefined' && this.clearCaptionTimer !== null) {
      window.clearTimeout(this.clearCaptionTimer);
      this.clearCaptionTimer = null;
    }
    this.emitCaption(null);
  }

  public speak(req: VoiceUtteranceRequest): void {
    if (!req.text.trim()) return;
    if (!this.enabled || soundFx.muted) return;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    // Anti-spam throttle for rapid consecutive bot bids (keep audio crisp & snappy)
    if (req.priority === 'bid' && now - this.lastBidSpeakAt < 420 && this.currentPriority === 'bid') {
      return;
    }

    if (
      this.speaking &&
      !shouldInterruptCurrent(this.currentPriority, req.priority, req.interrupt)
    ) {
      return;
    }

    // Always update live broadcast caption so players see commentary even if TTS voices are muted/loading
    if (this.clearCaptionTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.clearCaptionTimer);
      this.clearCaptionTimer = null;
    }
    this.emitCaption({ text: req.text, speaking: true });

    const synth = this.getSynth();
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
      this.speaking = false;
      this.scheduleCaptionClear(3000);
      return;
    }

    try {
      // Cancel lower/interrupted line so audio never lags behind the live countdown clock
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(req.text);
      if (this.selectedVoice) {
        utterance.voice = this.selectedVoice;
        utterance.lang = this.selectedVoice.lang;
      } else {
        utterance.lang = 'en-IN';
      }
      utterance.rate = req.rate ?? 1.04;
      utterance.pitch = req.pitch ?? 1.02;
      utterance.volume = 0.92;

      this.currentPriority = req.priority;
      this.speaking = true;
      if (req.priority === 'bid') {
        this.lastBidSpeakAt = now;
      }
      soundFx.setDucking(true);

      utterance.onend = () => {
        if (this.currentPriority === req.priority) {
          this.speaking = false;
          this.currentPriority = null;
          soundFx.setDucking(false);
          if (this.caption) {
            this.emitCaption({ text: this.caption.text, speaking: false });
          }
          this.scheduleCaptionClear(2400);
        }
      };

      utterance.onerror = () => {
        this.speaking = false;
        this.currentPriority = null;
        soundFx.setDucking(false);
        this.scheduleCaptionClear(2000);
      };

      synth.speak(utterance);
    } catch {
      this.speaking = false;
      this.currentPriority = null;
      soundFx.setDucking(false);
      this.scheduleCaptionClear(2200);
    }
  }
}

export const auctioneerVoice = new AuctioneerVoiceEngine();
