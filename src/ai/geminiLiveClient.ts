import type { AiPersonaId, GeminiVoiceName, LiveTranscriptItem } from './personas';

export type LiveConnectionState = 'disconnected' | 'connecting' | 'live' | 'error';

export interface LiveToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface GeminiLiveCallbacks {
  onStatus: (status: LiveConnectionState, detail?: string) => void;
  onTranscript: (item: LiveTranscriptItem) => void;
  onLiveCaption?: (text: string, isFinal: boolean) => void;
  onAiSpeakingChange: (speaking: boolean) => void;
  onAiLevel?: (level: number) => void;
  onMicLevel?: (level: number) => void;
  onToolCall?: (call: LiveToolCall) => { ok: boolean; message: string };
}

function downsampleTo16k(input: Float32Array, inputRate: number): Float32Array {
  if (inputRate === 16000) return input;
  const ratio = inputRate / 16000;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    out[i] = count > 0 ? sum / count : input[Math.min(input.length - 1, start)];
  }
  return out;
}

function floatToInt16Base64(input: Float32Array): string {
  const pcm = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(pcm.buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

function base64ToFloat32Pcm(base64: string): Float32Array {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

/**
 * Full-duplex browser client connecting through our local secure proxy (/ws/live)
 * to Gemini Live API (BidiGenerateContent):
 * - Streams 16kHz PCM mic audio
 * - Streams 1 FPS composited webcam + neon air-canvas JPEG frames
 * - Injects real-time gesture & eye events as text context
 * - Plays gapless 24kHz native Gemini audio with barge-in interrupt support
 */
export class GeminiLiveClient {
  private ws: WebSocket | null = null;
  private micStream: MediaStream | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private outputAnalyser: AnalyserNode | null = null;
  private aiLevelTimer: number | null = null;
  private processor: ScriptProcessorNode | null = null;
  private videoTimer: number | null = null;
  private nextPlayTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private micMuted = false;
  private setupReady = false;
  private muteGain: GainNode | null = null;
  private getCompositedFrameRef: (() => string | null) | null = null;
  private outTranscriptBuf = '';
  private outFallbackBuf = '';
  private inTranscriptBuf = '';
  private callbacks: GeminiLiveCallbacks;
  private frameCanvas: HTMLCanvasElement;

  constructor(callbacks: GeminiLiveCallbacks) {
    this.callbacks = callbacks;
    this.frameCanvas = document.createElement('canvas');
    this.frameCanvas.width = 640;
    this.frameCanvas.height = 360;
  }

  setMicMuted(muted: boolean): void {
    this.micMuted = muted;
  }

  isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  async connect(options: {
    persona: AiPersonaId;
    voice: GeminiVoiceName;
    model: string;
    deviceId?: string;
    getCompositedFrame: () => string | null;
  }): Promise<void> {
    this.disconnect();
    this.callbacks.onStatus('connecting', 'Starting mic & Gemini Live session...');

    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: options.deviceId ? { exact: options.deviceId } : undefined,
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      this.callbacks.onStatus(
        'error',
        err instanceof Error ? `Mic blocked: ${err.message}` : 'Microphone permission denied',
      );
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const qs = new URLSearchParams({
      persona: options.persona,
      voice: options.voice,
      model: options.model,
    });
    const wsUrl = `${proto}//${window.location.host}/ws/live?${qs.toString()}`;

    const ws = new WebSocket(wsUrl);
    this.ws = ws;
    this.setupReady = false;
    this.getCompositedFrameRef = options.getCompositedFrame;

    ws.onopen = () => {
      // Wait for setupComplete / relay_status='live' before sending audio & video frames
      this.callbacks.onStatus('connecting', 'Handshaking with Gemini Live...');
    };

    ws.onmessage = async (event) => {
      const text = typeof event.data === 'string' ? event.data : await event.data.text();
      this.handleServerMessage(text);
    };

    ws.onerror = () => {
      this.callbacks.onStatus('error', 'WebSocket relay error. Check server log & API key.');
    };

    ws.onclose = (ev) => {
      this.cleanupMedia();
      if (ev.code !== 1000) {
        this.callbacks.onStatus(
          ev.reason ? 'error' : 'disconnected',
          ev.reason || 'Session closed',
        );
      } else {
        this.callbacks.onStatus('disconnected');
      }
      this.ws = null;
    };
  }

  disconnect(): void {
    this.flushTranscripts();
    this.stopPlayback();
    this.cleanupMedia();
    if (this.ws) {
      try {
        this.ws.close(1000, 'User ended session');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.callbacks.onAiSpeakingChange(false);
    this.callbacks.onStatus('disconnected');
  }

  sendEventNote(note: string, askReply = false): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text: `[LIVE EVENT] ${note}` }] }],
          turnComplete: askReply,
        },
      }),
    );
    this.callbacks.onTranscript({
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      role: 'event',
      text: note,
      timestamp: Date.now(),
    });
  }

  private startAudioCapture(): void {
    if (!this.micStream || this.inputCtx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    // Let browser pick hardware rate if it ignores 16kHz, then downsample cleanly to 16kHz!
    this.inputCtx = new AudioCtx({ sampleRate: 16000 });
    if (this.inputCtx.state === 'suspended') {
      void this.inputCtx.resume();
    }
    const actualRate = this.inputCtx.sampleRate;
    const source = this.inputCtx.createMediaStreamSource(this.micStream);
    const processor = this.inputCtx.createScriptProcessor(4096, 1, 1);
    const silentGain = this.inputCtx.createGain();
    silentGain.gain.value = 0;

    processor.onaudioprocess = (ev) => {
      const rawPcm = ev.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < rawPcm.length; i++) {
        sum += rawPcm[i] * rawPcm[i];
      }
      const rms = Math.sqrt(sum / rawPcm.length);
      const level = this.micMuted ? 0 : Math.min(1, rms * 6.5);
      this.callbacks.onMicLevel?.(level);

      if (
        this.micMuted ||
        !this.setupReady ||
        !this.ws ||
        this.ws.readyState !== WebSocket.OPEN
      ) {
        return;
      }

      const pcm16k = downsampleTo16k(rawPcm, actualRate);
      const base64 = floatToInt16Base64(pcm16k);
      this.ws.send(
        JSON.stringify({
          realtimeInput: {
            audio: {
              mimeType: 'audio/pcm;rate=16000',
              data: base64,
            },
          },
        }),
      );
    };

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(this.inputCtx.destination);
    this.processor = processor;
    this.muteGain = silentGain;
  }

  private startVideoStream(getCompositedFrame: () => string | null): void {
    if (this.videoTimer !== null) {
      window.clearInterval(this.videoTimer);
    }
    this.videoTimer = window.setInterval(() => {
      if (!this.setupReady || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const base64Jpeg = getCompositedFrame();
      if (!base64Jpeg) return;
      this.ws.send(
        JSON.stringify({
          realtimeInput: {
            video: {
              mimeType: 'image/jpeg',
              data: base64Jpeg,
            },
          },
        }),
      );
    }, 1000);
  }

  private handleServerMessage(raw: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    if (msg.type === 'relay_status') {
      const status = String(msg.status || '');
      if (status === 'live') {
        this.setupReady = true;
        this.startAudioCapture();
        if (this.getCompositedFrameRef) {
          this.startVideoStream(this.getCompositedFrameRef);
        }
        this.callbacks.onStatus('live', `Live · ${String(msg.model || '')}`);
      } else if (status === 'connecting') {
        this.callbacks.onStatus('connecting', 'Handshaking with Gemini Live...');
      } else if (status === 'closed') {
        this.setupReady = false;
        const reason = String(msg.reason || '');
        this.callbacks.onStatus(reason ? 'error' : 'disconnected', reason || undefined);
      }
      return;
    }

    if (msg.type === 'relay_error') {
      this.callbacks.onStatus('error', String(msg.message || 'Relay error'));
      return;
    }

    // Handle native Gemini Live function/tool calls (e.g., draw_shape, clear_canvas)
    const toolCall = msg.toolCall as { functionCalls?: LiveToolCall[] } | undefined;
    if (toolCall?.functionCalls && toolCall.functionCalls.length > 0) {
      const responses = toolCall.functionCalls.map((fc) => {
        const result = this.callbacks.onToolCall
          ? this.callbacks.onToolCall({
              id: fc.id,
              name: fc.name,
              args: fc.args ?? {},
            })
          : { ok: false, message: 'No tool handler registered' };

        this.callbacks.onTranscript({
          id: `tool-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          role: 'event',
          text: result.message,
          timestamp: Date.now(),
        });

        return {
          id: fc.id,
          name: fc.name,
          response: { result },
        };
      });

      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
      }
      return;
    }

    const serverContent = msg.serverContent as
      | {
          interrupted?: boolean;
          turnComplete?: boolean;
          inputTranscription?: { text?: string };
          outputTranscription?: { text?: string };
          modelTurn?: {
            parts?: Array<{
              text?: string;
              thought?: boolean;
              inlineData?: { mimeType?: string; data?: string };
            }>;
          };
        }
      | undefined;

    if (!serverContent) return;

    if (serverContent.interrupted) {
      this.stopPlayback();
      this.callbacks.onAiSpeakingChange(false);
    }

    if (serverContent.inputTranscription?.text) {
      this.inTranscriptBuf += serverContent.inputTranscription.text;
    }

    if (serverContent.outputTranscription?.text) {
      this.outTranscriptBuf += serverContent.outputTranscription.text;
      const liveClean = this.outTranscriptBuf
        .replace(/```[\s\S]*?```/g, '')
        .replace(/\*\*[^*]+\*\*\s*/g, '')
        .trim();
      if (liveClean) {
        this.callbacks.onLiveCaption?.(liveClean, false);
      }
    }

    const parts = serverContent.modelTurn?.parts ?? [];
    for (const part of parts) {
      if (part.inlineData?.mimeType?.startsWith('audio/pcm') && part.inlineData.data) {
        this.enqueueAudioChunk(part.inlineData.data);
      } else if (part.text && !part.thought) {
        // Keep only as fallback when a model does not emit outputTranscription
        const trimmed = part.text.trim();
        if (trimmed && !trimmed.startsWith('**')) {
          this.outFallbackBuf += part.text;
        }
      }
    }

    if (serverContent.turnComplete) {
      this.flushTranscripts();
    }
  }

  private flushTranscripts(): void {
    const userText = this.inTranscriptBuf.trim();
    if (userText) {
      this.callbacks.onTranscript({
        id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        role: 'user',
        text: userText,
        timestamp: Date.now(),
      });
    }
    this.inTranscriptBuf = '';

    const aiText = (this.outTranscriptBuf.trim() || this.outFallbackBuf.trim())
      .replace(/```[\s\S]*?```/g, '')
      .replace(/\*\*[^*]+\*\*\s*/g, '')
      .trim();
    if (aiText) {
      this.callbacks.onLiveCaption?.(aiText, true);
      this.callbacks.onTranscript({
        id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        role: 'ai',
        text: aiText,
        timestamp: Date.now(),
      });
    }
    this.outTranscriptBuf = '';
    this.outFallbackBuf = '';
  }

  private enqueueAudioChunk(base64Pcm: string): void {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!this.outputCtx) {
      this.outputCtx = new AudioCtx({ sampleRate: 24000 });
      this.nextPlayTime = this.outputCtx.currentTime;
      const analyser = this.outputCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      analyser.connect(this.outputCtx.destination);
      this.outputAnalyser = analyser;

      const dataBuf = new Float32Array(analyser.fftSize);
      if (this.aiLevelTimer !== null) window.clearInterval(this.aiLevelTimer);
      this.aiLevelTimer = window.setInterval(() => {
        if (!this.outputAnalyser || this.activeSources.size === 0) {
          this.callbacks.onAiLevel?.(0);
          return;
        }
        this.outputAnalyser.getFloatTimeDomainData(dataBuf);
        let sum = 0;
        for (let i = 0; i < dataBuf.length; i++) sum += dataBuf[i] * dataBuf[i];
        const rms = Math.sqrt(sum / dataBuf.length);
        this.callbacks.onAiLevel?.(Math.min(1, rms * 5.4));
      }, 40);
    }
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume();
    }

    const samples = base64ToFloat32Pcm(base64Pcm);
    const buffer = this.outputCtx.createBuffer(1, samples.length, 24000);
    buffer.copyToChannel(new Float32Array(samples), 0);

    const src = this.outputCtx.createBufferSource();
    src.buffer = buffer;
    if (this.outputAnalyser) {
      src.connect(this.outputAnalyser);
    } else {
      src.connect(this.outputCtx.destination);
    }

    const startAt = Math.max(this.outputCtx.currentTime + 0.02, this.nextPlayTime);
    src.start(startAt);
    this.nextPlayTime = startAt + buffer.duration;

    this.activeSources.add(src);
    this.callbacks.onAiSpeakingChange(true);

    src.onended = () => {
      this.activeSources.delete(src);
      if (this.activeSources.size === 0) {
        this.callbacks.onAiSpeakingChange(false);
      }
    };
  }

  private stopPlayback(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    this.activeSources.clear();
    if (this.outputCtx) {
      this.nextPlayTime = this.outputCtx.currentTime;
    }
  }

  private cleanupMedia(): void {
    this.setupReady = false;
    this.getCompositedFrameRef = null;
    if (this.videoTimer !== null) {
      window.clearInterval(this.videoTimer);
      this.videoTimer = null;
    }
    if (this.processor) {
      this.processor.disconnect();
      this.processor.onaudioprocess = null;
      this.processor = null;
    }
    if (this.muteGain) {
      this.muteGain.disconnect();
      this.muteGain = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.inputCtx) {
      void this.inputCtx.close();
      this.inputCtx = null;
    }
    if (this.aiLevelTimer !== null) {
      window.clearInterval(this.aiLevelTimer);
      this.aiLevelTimer = null;
    }
    this.outputAnalyser = null;
    if (this.outputCtx) {
      void this.outputCtx.close();
      this.outputCtx = null;
    }
    this.frameCanvas.width = 640;
    this.callbacks.onAiLevel?.(0);
    this.callbacks.onMicLevel?.(0);
  }
}
