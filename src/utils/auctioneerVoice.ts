import { soundFx } from './soundFx';
import {
  shouldInterruptCurrent,
  type VoicePriority,
  type VoiceUtteranceRequest,
} from './auctioneerVoiceLogic';

const STORAGE_KEY = 'paddleup_auctioneer_voice';
const MAX_PROTECTED_QUEUE = 2;

type CaptionListener = (caption: { text: string; speaking: boolean } | null) => void;

class AuctioneerVoiceEngine {
  private enabled = true;
  private selectedVoice: SpeechSynthesisVoice | null = null;
  private currentPriority: VoicePriority | null = null;
  private currentProtected = false;
  private currentUtteranceId = 0;
  private speaking = false;
  private lastBidSpeakAt = 0;
  private queue: VoiceUtteranceRequest[] = [];
  private caption: { text: string; speaking: boolean } | null = null;
  private clearCaptionTimer: number | null = null;
  private safetyTimer: number | null = null;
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
      // Clear Indian & British broadcast auctioneer voices first (favor natural/female broadcast tone)
      (v: SpeechSynthesisVoice) =>
        /en-IN/i.test(v.lang) && /Neerja|Heera|Veena|Kavya|Swara|Aditi|Google/i.test(v.name),
      (v: SpeechSynthesisVoice) => /en-IN/i.test(v.lang),
      (v: SpeechSynthesisVoice) =>
        /en-GB/i.test(v.lang) &&
        /Google UK English Female|Sonia|Libby|Hazel|Serena|Kate|Martha|Natural/i.test(v.name),
      (v: SpeechSynthesisVoice) => /en-GB/i.test(v.lang),
      (v: SpeechSynthesisVoice) => /en-AU/i.test(v.lang),
      (v: SpeechSynthesisVoice) =>
        /^en/i.test(v.lang) && /Natural|Neural|Google|Premium/i.test(v.name),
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

  public isSpeakingProtected(): boolean {
    return this.speaking && this.currentProtected;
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

  private clearTimers(): void {
    if (typeof window === 'undefined') return;
    if (this.clearCaptionTimer !== null) {
      window.clearTimeout(this.clearCaptionTimer);
      this.clearCaptionTimer = null;
    }
    if (this.safetyTimer !== null) {
      window.clearTimeout(this.safetyTimer);
      this.safetyTimer = null;
    }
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

  private estimateDurationMs(text: string, rate: number): number {
    const words = Math.max(1, text.trim().split(/\s+/).length);
    const msPerWord = 340 / Math.max(0.85, rate);
    return Math.min(8500, Math.max(1400, Math.round(words * msPerWord + 1200)));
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
    try {
      if (synth.paused) synth.resume();
    } catch {
      // ignore
    }
  }

  public cancel(): void {
    this.currentUtteranceId += 1;
    this.queue = [];
    this.clearTimers();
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
    this.currentProtected = false;
    soundFx.setDucking(false);
    this.emitCaption(null);
  }

  private enqueueProtected(req: VoiceUtteranceRequest): void {
    if (req.dedupeKey && this.queue.some((q) => q.dedupeKey === req.dedupeKey)) {
      return;
    }
    // If a newer player reveal arrives while queue already has a stale reveal, replace it.
    if (req.dedupeKey?.startsWith('reveal:')) {
      this.queue = this.queue.filter((q) => !q.dedupeKey?.startsWith('reveal:'));
    }
    if (this.queue.length >= MAX_PROTECTED_QUEUE) {
      this.queue.shift();
    }
    this.queue.push(req);
  }

  private finishUtterance(utteranceId: number): void {
    if (utteranceId !== this.currentUtteranceId) return;
    if (this.safetyTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.safetyTimer);
      this.safetyTimer = null;
    }

    const prevProtected = this.currentProtected;
    this.speaking = false;
    this.currentPriority = null;
    this.currentProtected = false;

    const next = this.queue.shift();
    if (next && this.enabled && !soundFx.muted) {
      this.dispatchNow(next);
      return;
    }

    soundFx.setDucking(false);
    if (this.caption) {
      this.emitCaption({ text: this.caption.text, speaking: false });
    }
    this.scheduleCaptionClear(prevProtected ? 2400 : 1800);
  }

  private dispatchNow(req: VoiceUtteranceRequest): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.clearTimers();
    this.emitCaption({ text: req.text, speaking: true });

    const synth = this.getSynth();
    const utteranceId = ++this.currentUtteranceId;
    const rate = req.rate ?? 1.04;

    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
      // Headless / no-TTS fallback: keep caption visible for its realistic spoken duration so queue order works everywhere
      this.currentPriority = req.priority;
      this.currentProtected = Boolean(req.protected);
      this.speaking = true;
      if (typeof window !== 'undefined') {
        const fakeDuration = Math.min(2400, this.estimateDurationMs(req.text, rate) - 600);
        this.safetyTimer = window.setTimeout(() => {
          this.finishUtterance(utteranceId);
        }, Math.max(900, fakeDuration));
      } else {
        this.speaking = false;
        this.currentProtected = false;
      }
      return;
    }

    try {
      // Cancel lower/interrupted line so audio never lags behind rapid bidding or countdown clock
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(req.text);
      if (this.selectedVoice) {
        utterance.voice = this.selectedVoice;
        utterance.lang = this.selectedVoice.lang;
      } else {
        utterance.lang = 'en-IN';
      }
      utterance.rate = rate;
      utterance.pitch = req.pitch ?? 1.02;
      utterance.volume = 0.94;

      this.currentPriority = req.priority;
      this.currentProtected = Boolean(req.protected);
      this.speaking = true;
      if (req.priority === 'bid') {
        this.lastBidSpeakAt = now;
      }
      soundFx.setDucking(true);

      utterance.onend = () => this.finishUtterance(utteranceId);
      utterance.onerror = () => this.finishUtterance(utteranceId);

      // Watchdog fallback in case a browser silently drops SpeechSynthesis onend
      if (typeof window !== 'undefined') {
        this.safetyTimer = window.setTimeout(() => {
          this.finishUtterance(utteranceId);
        }, this.estimateDurationMs(req.text, rate));
      }

      synth.speak(utterance);
    } catch {
      this.finishUtterance(utteranceId);
    }
  }

  public speak(req: VoiceUtteranceRequest): void {
    if (!req.text.trim()) return;
    if (!this.enabled || soundFx.muted) return;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    // Anti-spam throttle for rapid consecutive bot bids (keep audio crisp & snappy)
    if (
      req.priority === 'bid' &&
      now - this.lastBidSpeakAt < 280 &&
      this.currentPriority === 'bid'
    ) {
      return;
    }

    if (this.speaking) {
      const canInterrupt = shouldInterruptCurrent(
        this.currentPriority,
        req.priority,
        req.interrupt,
        this.currentProtected
      );
      if (!canInterrupt) {
        if (req.queueIfBlocked) {
          this.enqueueProtected(req);
        }
        return;
      }
      // Fresh hammer owns the closing stage — clear any stale queued reveals
      if (req.priority === 'hammer') {
        this.queue = [];
      }
    }

    this.dispatchNow(req);
  }
}

export const auctioneerVoice = new AuctioneerVoiceEngine();
