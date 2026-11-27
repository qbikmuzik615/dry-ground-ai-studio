import React, { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  MessageSquare,
  Mic,
  MicOff,
  PhoneCall,
  Send,
  Shield,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';

interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

function float32ToPcm16Base64(float32: Float32Array): string {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64Pcm24kToAudioBuffer(ctx: AudioContext, base64: string): AudioBuffer {
  const binary = atob(base64);
  const byteLen = binary.length;
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) bytes[i] = binary.charCodeAt(i);
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) float32[i] = int16[i] / 32768;
  const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
  audioBuffer.getChannelData(0).set(float32);
  return audioBuffer;
}

export const AICompanionView: React.FC = () => {
  const { user, refreshProfile, showToast } = useApp();
  const [tab, setTab] = useState<'chat' | 'voice' | 'quick'>('chat');
  const [optingIn, setOptingIn] = useState(false);

  // Multi-turn Chat state (gemini-4-hydrogen)
  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      role: 'model',
      text: 'Welcome. I’m your private Recovery Companion—here to help you plan your day, talk through stress or cravings, work on a 12-step question, or organize your Nashville next steps. Everything here stays private from house staff. What’s on your mind right now?',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  // Low-latency Flash Lite tools state
  const [quickContext, setQuickContext] = useState('');
  const [quickOutput, setQuickOutput] = useState('');
  const [quickLoading, setQuickLoading] = useState<string | null>(null);

  // Live Voice API state (gemini-3.8-live)
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [voiceError, setVoiceError] = useState('');
  const [transcripts, setTranscripts] = useState<Array<{ who: 'You' | 'Companion'; text: string }>>(
    []
  );
  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const voiceActiveRef = useRef<boolean>(false);

  const stopVoiceSession = () => {
    voiceActiveRef.current = false;
    setVoiceActive(false);
    setVoiceStatus('idle');
    try {
      wsRef.current?.close();
    } catch {
      // ignore
    }
    wsRef.current = null;
    try {
      processorRef.current?.disconnect();
    } catch {
      // ignore
    }
    processorRef.current = null;
    try {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    } catch {
      // ignore
    }
    streamRef.current = null;
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current = [];
    try {
      inputCtxRef.current?.close();
      outputCtxRef.current?.close();
    } catch {
      // ignore
    }
    inputCtxRef.current = null;
    outputCtxRef.current = null;
    nextStartTimeRef.current = 0;
  };

  useEffect(() => {
    return () => {
      stopVoiceSession();
    };
  }, []);

  const handleOptIn = async () => {
    setOptingIn(true);
    try {
      await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ aiCompanionOptIn: true }),
      });
      await refreshProfile();
      showToast('Private AI Recovery Companion enabled.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Unable to enable companion.', 'error');
    } finally {
      setOptingIn(false);
    }
  };

  const sendChatMessage = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || sending) return;
    const historySnapshot = [...messages];
    setMessages((prev) => [...prev, { role: 'user', text }]);
    if (!promptText) setInput('');
    setSending(true);
    try {
      const data = await apiFetch<{ reply: string }>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          history: historySnapshot.slice(-14),
          message: text,
        }),
      });
      setMessages((prev) => [...prev, { role: 'model', text: data.reply }]);
    } catch (err: any) {
      showToast(err?.message || 'Unable to reach AI Companion.', 'error');
      setMessages((prev) => [
        ...prev,
        {
          role: 'model',
          text: 'I could not connect right now. Please try again in a moment, or reach out to your sponsor or 988 if you need support immediately.',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const runQuickTool = async (
    mode: 'daily_reflection' | 'coping_plan' | 'step_study' | 'stress_action' | 'employment_prep'
  ) => {
    setQuickLoading(mode);
    try {
      const data = await apiFetch<{ text: string }>('/api/ai/quick', {
        method: 'POST',
        body: JSON.stringify({ mode, context: quickContext.trim() }),
      });
      setQuickOutput(data.text);
    } catch (err: any) {
      showToast(err?.message || 'Quick tool request failed.', 'error');
    } finally {
      setQuickLoading(null);
    }
  };

  const startVoiceSession = async () => {
    setVoiceError('');
    setVoiceStatus('connecting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const wsProto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${wsProto}://${window.location.host}/ws/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        voiceActiveRef.current = true;
        setVoiceActive(true);
        setVoiceStatus('live');

        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;
        source.connect(processor);
        processor.connect(inputCtx.destination);

        processor.onaudioprocess = (ev) => {
          if (!voiceActiveRef.current || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
            return;
          }
          const base64 = float32ToPcm16Base64(ev.inputBuffer.getChannelData(0));
          wsRef.current.send(JSON.stringify({ audio: base64 }));
        };
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.error) {
          setVoiceError(msg.error);
          setVoiceStatus('error');
          stopVoiceSession();
          return;
        }
        if (msg.inputTranscript) {
          setTranscripts((prev) => [...prev.slice(-14), { who: 'You', text: msg.inputTranscript }]);
        }
        if (msg.outputTranscript) {
          setTranscripts((prev) => [
            ...prev.slice(-14),
            { who: 'Companion', text: msg.outputTranscript },
          ]);
        }
        if (msg.interrupted) {
          for (const src of activeSourcesRef.current) {
            try {
              src.stop();
            } catch {
              // ignore
            }
          }
          activeSourcesRef.current = [];
          if (outputCtxRef.current) {
            nextStartTimeRef.current = outputCtxRef.current.currentTime;
          }
        }
        if (msg.audio && outputCtxRef.current) {
          const ctx = outputCtxRef.current;
          const audioBuf = base64Pcm24kToAudioBuffer(ctx, msg.audio);
          const source = ctx.createBufferSource();
          source.buffer = audioBuf;
          source.connect(ctx.destination);
          const startAt = Math.max(ctx.currentTime + 0.02, nextStartTimeRef.current);
          source.start(startAt);
          nextStartTimeRef.current = startAt + audioBuf.duration;
          activeSourcesRef.current.push(source);
          source.onended = () => {
            activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
          };
        }
      };

      ws.onerror = () => {
        setVoiceError('Live voice connection interrupted.');
        setVoiceStatus('error');
        stopVoiceSession();
      };

      ws.onclose = () => {
        if (voiceActiveRef.current) {
          stopVoiceSession();
        }
      };
    } catch (err: any) {
      setVoiceError(
        err?.message || 'Microphone access is required for real-time voice conversations.'
      );
      setVoiceStatus('error');
      stopVoiceSession();
    }
  };

  if (!user?.aiCompanionOptIn) {
    return (
      <div className="max-w-2xl mx-auto space-y-6 py-4">
        <div className="surface-card p-6 sm:p-8 space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <p className="eyebrow-label">Opt-In Private Tool</p>
            <h1 className="mt-1 font-serif-display text-3xl font-semibold">
              Private Recovery Companion
            </h1>
            <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
              Talk by text or real-time voice whenever you want help structuring your day,
              working through stress or urges, preparing for a 12-step reflection, or organizing
              your Nashville job and transit steps.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-[var(--bg-subtle)]/70 space-y-1">
              <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-[var(--accent-primary)]" /> Private from Staff
              </div>
              <p className="text-[var(--text-secondary)]">
                Conversations are never shown to House Managers, Admins, or operational reports.
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--tint-amber)] space-y-1">
              <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <PhoneCall className="w-3.5 h-3.5 text-[var(--accent-warm)]" /> Non-Clinical Support
              </div>
              <p className="text-[var(--text-secondary)]">
                Not medical advice or emergency care. In any crisis, call or text <strong>988</strong>{' '}
                or <strong>911</strong>.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={optingIn}
            onClick={handleOptIn}
            className="btn-primary px-5 py-3 text-sm"
          >
            {optingIn ? 'Enabling…' : 'Enable Private Recovery Companion'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="eyebrow-label">Private · Opt-In · Never Shared with Staff</p>
          <h1 className="mt-1 font-serif-display text-3xl font-semibold">
            Recovery Companion
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Supportive text coaching, real-time live voice conversations, and fast daily recovery
            tools.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1 border border-[var(--border-subtle)] self-start">
          {[
            { id: 'chat' as const, label: 'Text Coach', icon: <MessageSquare className="w-3.5 h-3.5" /> },
            { id: 'voice' as const, label: 'Live Voice', icon: <AudioLines className="w-3.5 h-3.5" /> },
            { id: 'quick' as const, label: 'Fast Tools', icon: <Zap className="w-3.5 h-3.5" /> },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                tab === item.id
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Crisis safety footer/notice */}
      <div className="rounded-xl bg-[var(--tint-amber)] border border-[var(--border-subtle)] px-4 py-2.5 text-xs text-[var(--text-secondary)] flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong>Private & Non-Clinical:</strong> Companion chats stay off staff reports. For
          urgent mental health or relapse crisis support, call or text <strong>988</strong> (24/7).
        </span>
      </div>

      {tab === 'chat' && (
        <section className="surface-card flex flex-col h-[560px]">
          <div className="p-4 border-b border-[var(--border-subtle)] flex flex-wrap gap-2">
            {[
              'Help me plan a structured sober day today',
              'I am feeling triggered and stressed after work',
              'Give me a Step 4 reflection prompt',
              'How should I follow up with Nashville staffing agencies?',
            ].map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => void sendChatMessage(prompt)}
                className="text-xs px-3 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft)] text-[var(--text-secondary)] hover:text-[var(--accent-primary)] transition"
              >
                {prompt}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {messages.map((m, i) => (
              <div
                key={i}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[var(--accent-primary)] text-white rounded-br-sm'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-bl-sm'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {sending && (
              <div className="text-xs text-[var(--text-muted)]">Companion is thinking…</div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendChatMessage();
            }}
            className="p-3 sm:p-4 border-t border-[var(--border-subtle)] flex gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Write what’s on your mind…"
              aria-label="Message Recovery Companion"
              className="input-field flex-1"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="btn-primary px-4 py-2.5 text-sm inline-flex items-center gap-1.5 shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>Send</span>
            </button>
          </form>
        </section>
      )}

      {tab === 'voice' && (
        <section className="surface-card p-6 sm:p-8 flex flex-col items-center text-center space-y-6">
          <div className="max-w-lg space-y-2">
            <h2 className="font-serif-display text-2xl font-semibold">
              Live Voice Conversation
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Speak naturally in real time. Tap the microphone to start a calm, hands-free voice
              check-in — you can interrupt anytime just by speaking.
            </p>
          </div>

          <div
            className={`w-36 h-36 rounded-full flex items-center justify-center transition-all duration-300 ${
              voiceActive
                ? 'bg-[var(--accent-primary)] text-white shadow-xl scale-105 ring-8 ring-[var(--accent-soft)]'
                : 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
            }`}
          >
            {voiceActive ? (
              <AudioLines className="w-14 h-14 animate-pulse" />
            ) : (
              <Mic className="w-12 h-12" />
            )}
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {voiceStatus === 'live'
                ? 'Live · Listening & Speaking'
                : voiceStatus === 'connecting'
                ? 'Connecting microphone & live session…'
                : voiceStatus === 'error'
                ? 'Session paused'
                : 'Ready to start'}
            </div>
            {voiceError && <p className="text-xs text-red-600 dark:text-red-400">{voiceError}</p>}
          </div>

          <div className="flex items-center gap-3">
            {!voiceActive ? (
              <button
                type="button"
                disabled={voiceStatus === 'connecting'}
                onClick={startVoiceSession}
                className="btn-primary px-6 py-3 text-sm inline-flex items-center gap-2"
              >
                <Mic className="w-4 h-4" />
                <span>Start Voice Session</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopVoiceSession}
                className="rounded-xl bg-red-700 hover:bg-red-800 text-white font-semibold px-6 py-3 text-sm inline-flex items-center gap-2 transition"
              >
                <MicOff className="w-4 h-4" />
                <span>End Voice Session</span>
              </button>
            )}
          </div>

          {transcripts.length > 0 && (
            <div className="w-full max-w-xl text-left rounded-xl bg-[var(--bg-subtle)]/70 p-4 space-y-2 max-h-56 overflow-y-auto">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Live Transcript
              </div>
              {transcripts.map((t, idx) => (
                <div key={idx} className="text-xs leading-relaxed">
                  <strong className="text-[var(--accent-primary)]">{t.who}:</strong>{' '}
                  <span className="text-[var(--text-primary)]">{t.text}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'quick' && (
        <section className="surface-card p-6 space-y-5">
          <div>
            <h2 className="font-serif-display text-xl font-semibold">
              Fast Recovery Reset & Reflections
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Instant low-latency guidance tailored to your situation today.
            </p>
          </div>

          <div>
            <label htmlFor="quick-context" className="block text-xs font-semibold mb-1.5">
              Optional context (step #, stressor, job search area)
            </label>
            <input
              id="quick-context"
              type="text"
              value={quickContext}
              onChange={(e) => setQuickContext(e.target.value)}
              placeholder="e.g., Step 3, feeling anxious before rent Friday, applying near Harding Pl…"
              className="input-field"
            />
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { mode: 'daily_reflection' as const, label: 'Morning Reflection' },
              { mode: 'coping_plan' as const, label: '60-Sec Urge Reset' },
              { mode: 'step_study' as const, label: '12-Step Prompts' },
              { mode: 'employment_prep' as const, label: 'Job Hunt Checklist' },
            ].map((item) => (
              <button
                key={item.mode}
                type="button"
                disabled={quickLoading !== null}
                onClick={() => runQuickTool(item.mode)}
                className="btn-secondary py-3 px-4 text-xs sm:text-sm text-center"
              >
                {quickLoading === item.mode ? 'Generating…' : item.label}
              </button>
            ))}
          </div>

          {quickOutput && (
            <div className="rounded-xl bg-[var(--tint-sage)] border border-[var(--border-subtle)] p-5 text-sm text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
              {quickOutput}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
