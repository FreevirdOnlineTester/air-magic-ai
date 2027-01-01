import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Loader2,
  Mic,
  MicOff,
  Radio,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { LiveConnectionState } from '../ai/geminiLiveClient';
import {
  PERSONA_OPTIONS,
  VOICE_OPTIONS,
  type AiPersonaId,
  type GeminiVoiceName,
  type LiveTranscriptItem,
  type ServerAiStatus,
} from '../ai/personas';

interface LiveAiDrawerProps {
  open: boolean;
  onClose: () => void;
  status: ServerAiStatus;
  liveState: LiveConnectionState;
  liveDetail: string;
  aiSpeaking: boolean;
  micMuted: boolean;
  micLevel: number;
  selectedMicId: string;
  onSelectMic: (deviceId: string) => void;
  transcripts: LiveTranscriptItem[];
  onSaveConfig: (patch: {
    apiKey?: string;
    visionModel: string;
    liveModel: string;
    persona: AiPersonaId;
    voice: GeminiVoiceName;
    fallbackBaseUrl?: string;
    fallbackApiKey?: string;
    fallbackModel?: string;
  }) => Promise<boolean>;
  onClearKey: () => Promise<void>;
  onClearFallback: () => Promise<void>;
  onToggleLive: () => void;
  onToggleMicMute: () => void;
}

export function LiveAiDrawer({
  open,
  onClose,
  status,
  liveState,
  liveDetail,
  aiSpeaking,
  micMuted,
  micLevel,
  selectedMicId,
  onSelectMic,
  transcripts,
  onSaveConfig,
  onClearKey,
  onClearFallback,
  onToggleLive,
  onToggleMicMute,
}: LiveAiDrawerProps) {
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [visionModel, setVisionModel] = useState(status.visionModel);
  const [liveModel, setLiveModel] = useState(status.liveModel);
  const [persona, setPersona] = useState<AiPersonaId>(status.persona);
  const [voice, setVoice] = useState<GeminiVoiceName>(status.voice);
  const [fallbackBaseUrl, setFallbackBaseUrl] = useState(status.fallbackBaseUrl);
  const [fallbackApiKeyInput, setFallbackApiKeyInput] = useState('');
  const [fallbackModel, setFallbackModel] = useState(status.fallbackModel);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [testingMic, setTestingMic] = useState(false);
  const [testLevel, setTestLevel] = useState(0);
  const [micPeak, setMicPeak] = useState(0);
  const [micErr, setMicErr] = useState('');
  const testStreamRef = useRef<MediaStream | null>(null);
  const testCtxRef = useRef<AudioContext | null>(null);
  const testRafRef = useRef<number | null>(null);

  const stopMicTest = () => {
    if (testRafRef.current !== null) {
      cancelAnimationFrame(testRafRef.current);
      testRafRef.current = null;
    }
    if (testStreamRef.current) {
      testStreamRef.current.getTracks().forEach((t) => t.stop());
      testStreamRef.current = null;
    }
    if (testCtxRef.current) {
      void testCtxRef.current.close();
      testCtxRef.current = null;
    }
    setTestingMic(false);
    setTestLevel(0);
  };

  const refreshMics = async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setMics(devices.filter((d) => d.kind === 'audioinput'));
    } catch {
      // ignore
    }
  };

  const toggleMicTest = async () => {
    if (testingMic) {
      stopMicTest();
      return;
    }
    setMicErr('');
    setMicPeak(0);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: selectedMicId ? { exact: selectedMicId } : undefined,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      await refreshMics();
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') await ctx.resume();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);

      testStreamRef.current = stream;
      testCtxRef.current = ctx;
      setTestingMic(true);

      const tick = () => {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const level = Math.min(1, Math.sqrt(sum / buf.length) * 6);
        setTestLevel(level);
        setMicPeak((p) => Math.max(p, level));
        testRafRef.current = requestAnimationFrame(tick);
      };
      testRafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      setMicErr(err instanceof Error ? err.message : 'Mic access blocked');
      stopMicTest();
    }
  };

  useEffect(() => {
    if (!open) {
      stopMicTest();
      return;
    }
    setVisionModel(status.visionModel);
    setLiveModel(status.liveModel);
    setPersona(status.persona);
    setVoice(status.voice);
    setFallbackBaseUrl(status.fallbackBaseUrl);
    setFallbackModel(status.fallbackModel);
    void refreshMics();
    return () => stopMicTest();
  }, [
    open,
    status.visionModel,
    status.liveModel,
    status.persona,
    status.voice,
    status.fallbackBaseUrl,
    status.fallbackModel,
  ]);

  if (!open) return null;

  const handleSave = async () => {
    setSaving(true);
    setSavedMsg('');
    const ok = await onSaveConfig({
      apiKey: apiKeyInput.trim() || undefined,
      visionModel: visionModel.trim() || 'gemini-flash-latest',
      liveModel: liveModel.trim() || 'gemini-3.8-live',
      persona,
      voice,
      fallbackBaseUrl: fallbackBaseUrl.trim(),
      fallbackApiKey: fallbackApiKeyInput.trim() || undefined,
      fallbackModel: fallbackModel.trim(),
    });
    setSaving(false);
    if (ok) {
      setApiKeyInput('');
      setFallbackApiKeyInput('');
      setSavedMsg('Saved locally (.env, gitignored)');
      window.setTimeout(() => setSavedMsg(''), 2500);
    } else {
      setSavedMsg('Save failed — check input');
    }
  };

  const isLive = liveState === 'live';
  const isConnecting = liveState === 'connecting';

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="ai-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <div className="drawer-title">
              <Sparkles size={16} /> Gemini Live AI Studio
            </div>
            <div className="drawer-sub">
              Key sirf localhost server pe rehti hai (.env) — browser me kabhi expose nahi hoti.
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} title="Close">
            <X size={15} />
          </button>
        </div>

        {/* Live Duplex Status CTA */}
        <div className={`live-banner ${liveState}`}>
          <div className="live-banner-row">
            <div className="live-status-text">
              <span className={`live-dot ${liveState} ${aiSpeaking ? 'speaking' : ''}`} />
              <strong>
                {isLive
                  ? aiSpeaking
                    ? 'GEMINI SPEAKING...'
                    : 'LIVE DUPLEX CONNECTED'
                  : isConnecting
                    ? 'CONNECTING...'
                    : liveState === 'error'
                      ? 'CONNECTION ISSUE'
                      : 'READY FOR LIVE VOICE'}
              </strong>
            </div>
            {isLive && (
              <button className="icon-btn" onClick={onToggleMicMute} title="Mute/Unmute mic">
                {micMuted ? <MicOff size={14} /> : <Mic size={14} />}
              </button>
            )}
          </div>
          {liveDetail && <div className="live-detail">{liveDetail}</div>}
          <button
            className={`start-btn ${isLive ? 'stop-live' : ''}`}
            disabled={!status.configured || isConnecting}
            onClick={onToggleLive}
          >
            {isConnecting ? (
              <>
                <Loader2 size={16} className="spin" /> Connecting...
              </>
            ) : isLive ? (
              <>
                <Radio size={16} /> Stop Live Voice Session
              </>
            ) : (
              <>
                <Radio size={16} /> Go Live (Voice + 1 FPS Video)
              </>
            )}
          </button>
          {!status.configured && (
            <div className="live-hint">
              Pehle neeche apni free Google AI Studio key save karo — tab dono modes (Auto Vision
              React + Live Voice Duplex) activate honge.
            </div>
          )}
        </div>

        {/* Microphone Selection & Live Test */}
        <div className="drawer-section">
          <div className="section-label-row">
            <span className="section-label">
              <Mic size={12} /> Microphone Test
            </span>
            <button
              className={`toggle-chip ${testingMic ? 'on' : ''}`}
              onClick={() => void toggleMicTest()}
            >
              {testingMic ? 'Stop Test' : 'Test Mic'}
            </button>
          </div>
          <select
            className="drawer-input"
            value={selectedMicId}
            onChange={(e) => {
              onSelectMic(e.target.value);
              if (testingMic) stopMicTest();
            }}
          >
            <option value="">System Default Microphone</option>
            {mics.map((m, idx) => (
              <option key={m.deviceId || idx} value={m.deviceId}>
                {m.label || `Microphone ${idx + 1}`}
              </option>
            ))}
          </select>
          <div className="mic-meter-track">
            <div
              className={`mic-meter-fill ${(testingMic ? testLevel : micLevel) > 0.08 ? 'active' : ''}`}
              style={{ width: `${Math.round((testingMic ? testLevel : micLevel) * 100)}%` }}
            />
          </div>
          <div className="live-detail">
            {micErr
              ? `Error: ${micErr}`
              : testingMic
                ? micPeak > 0.09
                  ? `Mic working! Peak ${Math.round(micPeak * 100)}%`
                  : 'Ab kuch bolo ("Hello") — agar bar na hile to upar doosra mic select karo.'
                : isLive
                  ? `Live mic level: ${Math.round(micLevel * 100)}%`
                  : 'Test Mic dabakar check karo kaunsa mic awaaz pakad raha hai.'}
          </div>
        </div>

        {/* API Key Section */}
        <div className="drawer-section">
          <div className="section-label-row">
            <span className="section-label">
              <KeyRound size={12} /> Gemini API Key
            </span>
            <a
              className="key-link"
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
            >
              Get free key <ExternalLink size={11} />
            </a>
          </div>
          {status.configured ? (
            <div className="key-saved-row">
              <span className="key-saved-pill">
                <CheckCircle2 size={13} /> Connected ({status.keyHint})
              </span>
              <button className="icon-btn danger" onClick={() => void onClearKey()} title="Remove key">
                <Trash2 size={13} />
              </button>
            </div>
          ) : null}
          <input
            type="password"
            className="drawer-input"
            placeholder={status.configured ? 'Paste new key to replace...' : 'AIza...'}
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            autoComplete="off"
          />
        </div>

        {/* Personality Picker */}
        <div className="drawer-section">
          <div className="section-label">AI Personality (Hinglish Vibe)</div>
          <div className="persona-grid">
            {PERSONA_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                className={`persona-card ${persona === opt.id ? 'active' : ''}`}
                onClick={() => setPersona(opt.id)}
              >
                <span className="persona-emoji">{opt.emoji}</span>
                <strong>{opt.name}</strong>
                <span>{opt.tagline}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Voice Picker */}
        <div className="drawer-section">
          <div className="section-label">Gemini Live Voice</div>
          <div className="voice-row">
            {VOICE_OPTIONS.map((v) => (
              <button
                key={v.id}
                className={`toggle-chip ${voice === v.id ? 'on' : ''}`}
                onClick={() => setVoice(v.id)}
                title={v.note}
              >
                {v.id}
              </button>
            ))}
          </div>
        </div>

        {/* Models */}
        <div className="drawer-section">
          <div className="section-label">Models (Advanced)</div>
          <div className="model-grid">
            <label className="model-field">
              <span>Snapshot Vision</span>
              <input
                className="drawer-input mono"
                value={visionModel}
                onChange={(e) => setVisionModel(e.target.value)}
              />
            </label>
            <label className="model-field">
              <span>Live Duplex Audio</span>
              <input
                className="drawer-input mono"
                value={liveModel}
                onChange={(e) => setLiveModel(e.target.value)}
              />
            </label>
          </div>
        </div>

        {/* Optional Auto-Failover AI Router (FreeLLMAPI / OmniRoute / /v1) */}
        <div className="drawer-section">
          <div className="section-label-row">
            <span className="section-label">Auto-Failover Router (/v1)</span>
            {status.fallbackConfigured && (
              <button
                className="icon-btn danger"
                onClick={() => void onClearFallback()}
                title="Clear fallback router"
              >
                <Trash2 size={12} />
              </button>
            )}
          </div>
          <div className="live-detail">
            Optional: FreeLLMAPI, OmniRoute, OpenRouter, Groq ya Ollama URL daalo — Gemini rate
            limit hone pe <strong>React</strong> &amp; <strong>Scan</strong> auto-failover ho
            jaayenge!
          </div>
          <input
            className="drawer-input mono"
            placeholder="http://127.0.0.1:8080/v1 (FreeLLMAPI / OmniRoute)"
            value={fallbackBaseUrl}
            onChange={(e) => setFallbackBaseUrl(e.target.value)}
          />
          <div className="model-grid">
            <input
              type="password"
              className="drawer-input mono"
              placeholder={
                status.fallbackKeyHint
                  ? `Fallback Key (${status.fallbackKeyHint}) — replace...`
                  : 'Fallback API Key (optional for local)'
              }
              value={fallbackApiKeyInput}
              onChange={(e) => setFallbackApiKeyInput(e.target.value)}
              autoComplete="off"
            />
            <input
              className="drawer-input mono"
              placeholder="Model (e.g. auto or llama-4-scout / gpt-4o-mini)"
              value={fallbackModel}
              onChange={(e) => setFallbackModel(e.target.value)}
            />
          </div>
        </div>

        <button className="save-btn" onClick={() => void handleSave()} disabled={saving}>
          {saving ? <Loader2 size={14} className="spin" /> : null}
          {savedMsg || 'Save Settings'}
        </button>

        {/* Live Transcript Log */}
        {transcripts.length > 0 && (
          <div className="drawer-section transcript-section">
            <div className="section-label">Live Transcript</div>
            <div className="transcript-list">
              {transcripts.slice(-10).map((t) => (
                <div key={t.id} className={`tx-item ${t.role}`}>
                  <span className="tx-role">
                    {t.role === 'user' ? 'YOU' : t.role === 'ai' ? 'GEMINI' : 'FX'}
                  </span>
                  <span>{t.text}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
