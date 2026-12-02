import React, { useEffect, useRef, useState } from 'react';
import {
  Anchor,
  AudioLines,
  Check,
  Edit3,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  PhoneCall,
  Send,
  Shield,
  Sparkles,
  Square,
  Volume2,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import { getBoxBreathingState } from '../utils/companionOpsHelpers';
import { toTelHref } from '../utils/validation';

interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

/**
 * Downsamples browser mic PCM (typically 44.1kHz or 48kHz) to 16,000 Hz Int16 PCM
 * required by Gemini Live API (`audio/pcm;rate=16000`).
 */
function resampleAndEncodePcm16Base64(
  float32: Float32Array,
  inputSampleRate: number,
  targetSampleRate = 16000
): string {
  let samples = float32;
  if (inputSampleRate !== targetSampleRate && inputSampleRate > 0) {
    const ratio = inputSampleRate / targetSampleRate;
    const newLength = Math.max(1, Math.round(float32.length / ratio));
    const resampled = new Float32Array(newLength);
    for (let i = 0; i < newLength; i++) {
      const srcIdx = i * ratio;
      const idx0 = Math.floor(srcIdx);
      const idx1 = Math.min(idx0 + 1, float32.length - 1);
      const frac = srcIdx - idx0;
      resampled[i] = float32[idx0] * (1 - frac) + float32[idx1] * frac;
    }
    samples = resampled;
  }

  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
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
  const { user, house, refreshProfile, showToast } = useApp();
  const [tab, setTab] = useState<'chat' | 'voice' | 'quick'>('chat');
  const [optingIn, setOptingIn] = useState(false);

  // Interactive Box Breathing 4-4-4-4 Pacer state
  const [breathingOpen, setBreathingOpen] = useState(false);
  const [breathingSeconds, setBreathingSeconds] = useState(0);

  // Private Personal Sober Anchor (stored strictly on resident device)
  const anchorKey = `dryground_sober_anchor_v1_${user?.id ?? 'guest'}`;
  const [soberAnchor, setSoberAnchor] = useState<string>(() => {
    try {
      return (
        localStorage.getItem(anchorKey) ||
        'I am building a steady, honest life in Nashville—one clear day, one meeting, and one promise kept at a time.'
      );
    } catch {
      return 'I am building a steady, honest life in Nashville—one clear day, one meeting, and one promise kept at a time.';
    }
  });
  const [editingAnchor, setEditingAnchor] = useState(false);
  const [anchorDraft, setAnchorDraft] = useState(soberAnchor);

  useEffect(() => {
    if (!breathingOpen) {
      setBreathingSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setBreathingSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [breathingOpen]);

  const breathingState = getBoxBreathingState(breathingSeconds);

  const saveSoberAnchor = () => {
    const cleaned = anchorDraft.trim();
    if (!cleaned) return;
    setSoberAnchor(cleaned);
    try {
      localStorage.setItem(anchorKey, cleaned);
    } catch {
      // ignore storage errors
    }
    setEditingAnchor(false);
    showToast('Personal Sober Anchor saved privately.', 'success');
  };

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
  const [micLevel, setMicLevel] = useState(0);
  const [transcripts, setTranscripts] = useState<Array<{ who: 'You' | 'Companion'; text: string }>>([]);

  // Reliable Push-to-Talk Voice Turn state (/api/ai/voice-turn)
  const [pttRecording, setPttRecording] = useState(false);
  const [pttProcessing, setPttProcessing] = useState(false);
  const [voicePromptText, setVoicePromptText] = useState('');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const pttChunksRef = useRef<Blob[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const voiceActiveRef = useRef<boolean>(false);

  const playPcm24kAudio = async (base64Pcm: string) => {
    try {
      let ctx = outputCtxRef.current;
      if (!ctx || ctx.state === 'closed') {
        ctx = new AudioContext({ sampleRate: 24000 });
        outputCtxRef.current = ctx;
      }
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const audioBuf = base64Pcm24kToAudioBuffer(ctx, base64Pcm);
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
    } catch (err) {
      console.warn('Audio playback error:', err);
    }
  };

  const stopVoiceSession = () => {
    voiceActiveRef.current = false;
    setVoiceActive(false);
    setVoiceStatus('idle');
    setMicLevel(0);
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
    } catch {
      // ignore
    }
    inputCtxRef.current = null;
    nextStartTimeRef.current = 0;
  };

  useEffect(() => {
    return () => {
      stopVoiceSession();
      try {
        outputCtxRef.current?.close();
      } catch {
        // ignore
      }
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

  // Hands-free Gemini Live Voice Session with automatic sample-rate resampling
  const startVoiceSession = async () => {
    setVoiceError('');
    setVoiceStatus('connecting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const inputCtx = new AudioContext();
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      await inputCtx.resume();
      await outputCtx.resume();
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

        // Route through zero-gain node to prevent local echo while keeping onaudioprocess active
        const silentGain = inputCtx.createGain();
        silentGain.gain.value = 0;
        source.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(inputCtx.destination);

        processor.onaudioprocess = (ev) => {
          if (!voiceActiveRef.current || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
            return;
          }
          const raw = ev.inputBuffer.getChannelData(0);
          let sum = 0;
          for (let i = 0; i < raw.length; i++) sum += raw[i] * raw[i];
          const rms = Math.sqrt(sum / raw.length);
          setMicLevel(Math.min(100, Math.round(rms * 380)));

          const base64 = resampleAndEncodePcm16Base64(raw, inputCtx.sampleRate, 16000);
          wsRef.current.send(JSON.stringify({ audio: base64 }));
        };
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.error) {
          setVoiceError(`${msg.error} Try Push-to-Talk Voice below as an instant fallback.`);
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
        if (msg.audio) {
          void playPcm24kAudio(msg.audio);
        }
      };

      ws.onerror = () => {
        setVoiceError('Live voice stream interrupted. Use Push-to-Talk Voice below for reliable spoken responses.');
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

  // Push-to-Talk Turn-Based Voice (Transcribe -> Chat -> Spoken TTS audio)
  const startPushToTalk = async () => {
    setVoiceError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      pttChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) pttChunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(pttChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 200) return;
        setPttProcessing(true);
        try {
          const reader = new FileReader();
          const base64 = await new Promise<string>((resolve, reject) => {
            reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
            reader.onerror = () => reject(new Error('Failed to encode audio'));
            reader.readAsDataURL(blob);
          });
          const res = await apiFetch<{
            transcript: string;
            reply: string;
            audioBase64: string | null;
          }>('/api/ai/voice-turn', {
            method: 'POST',
            body: JSON.stringify({
              audioBase64: base64,
              mimeType: recorder.mimeType || 'audio/webm',
              history: messages.slice(-8),
            }),
          });
          setTranscripts((prev) => [
            ...prev.slice(-12),
            { who: 'You', text: res.transcript },
            { who: 'Companion', text: res.reply },
          ]);
          if (res.audioBase64) {
            await playPcm24kAudio(res.audioBase64);
          }
        } catch (err: any) {
          setVoiceError(err?.message || 'Unable to process voice turn.');
        } finally {
          setPttProcessing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setPttRecording(true);
    } catch (err: any) {
      setVoiceError(err?.message || 'Microphone permission denied.');
    }
  };

  const stopPushToTalk = () => {
    setPttRecording(false);
    try {
      mediaRecorderRef.current?.stop();
    } catch {
      // ignore
    }
  };

  const sendSpokenTextPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = voicePromptText.trim();
    if (!prompt || pttProcessing) return;
    setVoicePromptText('');
    setPttProcessing(true);
    setVoiceError('');
    try {
      const res = await apiFetch<{
        transcript: string;
        reply: string;
        audioBase64: string | null;
      }>('/api/ai/voice-turn', {
        method: 'POST',
        body: JSON.stringify({
          textPrompt: prompt,
          history: messages.slice(-8),
        }),
      });
      setTranscripts((prev) => [
        ...prev.slice(-12),
        { who: 'You', text: res.transcript },
        { who: 'Companion', text: res.reply },
      ]);
      if (res.audioBase64) {
        await playPcm24kAudio(res.audioBase64);
      }
    } catch (err: any) {
      setVoiceError(err?.message || 'Unable to generate spoken reply.');
    } finally {
      setPttProcessing(false);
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
            Supportive text coaching, live & push-to-talk AI voice, and fast daily recovery resets.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1 border border-[var(--border-subtle)] self-start">
          {[
            { id: 'chat' as const, label: 'Text Coach', icon: <MessageSquare className="w-3.5 h-3.5" /> },
            { id: 'voice' as const, label: 'AI Voice', icon: <AudioLines className="w-3.5 h-3.5" /> },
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

      {/* Twilight Companion Orb + Personal Sober Anchor + Direct Support Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Immersive Twilight Listening Orb Hero */}
        <section className="lg:col-span-7 rounded-2xl bg-gradient-to-br from-[#0e1917] via-[#132924] to-[#1a1f2e] text-white border border-white/10 p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-5 shadow-md">
          <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
            <div
              className={`absolute inset-0 rounded-full bg-gradient-to-tr from-[#38b28c]/35 via-[#d4965b]/25 to-[#6b97f0]/35 blur-md transition-transform duration-700 ${
                voiceActive || pttRecording ? 'scale-115 opacity-100' : 'scale-95 opacity-75'
              }`}
            />
            <div className="relative w-22 h-22 rounded-full bg-gradient-to-br from-[#1f5c4c] via-[#173f36] to-[#2c4666] border border-white/25 flex items-center justify-center shadow-inner">
              {voiceActive || pttRecording ? (
                <div className="flex items-end gap-1 h-7" aria-label="Voice waveform active">
                  {[0.5, 0.9, 1, 0.75, 0.6].map((h, i) => (
                    <span
                      key={i}
                      className="w-1 rounded-full bg-[#7ee6c4] animate-pulse"
                      style={{ height: `${Math.round(h * 26)}px`, animationDelay: `${i * 110}ms` }}
                    />
                  ))}
                </div>
              ) : (
                <Sparkles className="w-8 h-8 text-[#9be8cf]" />
              )}
            </div>
          </div>

          <div className="flex-1 min-w-0 text-center sm:text-left space-y-2.5">
            <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#9be8cf]">
              {voiceActive || pttRecording ? 'Listening · Private Voice Channel' : '24/7 Grounding & AI Voice'}
            </div>
            <h2 className="font-serif-display text-xl sm:text-2xl font-semibold text-white">
              Calm support whenever urges or stress hit.
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Launch hands-free voice coaching, run a 4-4-4-4 box breathing reset, or tap a HALT
              check-in below. Strictly invisible to staff.
            </p>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
              <button
                type="button"
                onClick={() => setTab('voice')}
                className="px-3.5 py-2 rounded-xl bg-[#38b28c] hover:bg-[#2d9978] text-[#081713] text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                <AudioLines className="w-3.5 h-3.5" />
                <span>{voiceActive ? 'Return to Live Voice' : 'Open AI Voice'}</span>
              </button>
              <button
                type="button"
                onClick={() => setBreathingOpen(true)}
                className="px-3.5 py-2 rounded-xl bg-white/12 hover:bg-white/20 text-white border border-white/15 text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <Wind className="w-3.5 h-3.5 text-[#9be8cf]" />
                <span>Box Breathing 4-4-4-4</span>
              </button>
            </div>
          </div>
        </section>

        {/* Editable Personal Sober Anchor + Direct-Dial Human Support */}
        <section className="lg:col-span-5 surface-card p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="eyebrow-label inline-flex items-center gap-1.5">
                <Anchor className="w-3.5 h-3.5" />
                <span>Personal Sober Anchor</span>
              </div>
              {!editingAnchor && (
                <button
                  type="button"
                  onClick={() => {
                    setAnchorDraft(soberAnchor);
                    setEditingAnchor(true);
                  }}
                  className="text-xs font-semibold text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Edit</span>
                </button>
              )}
            </div>

            {editingAnchor ? (
              <div className="space-y-2">
                <textarea
                  rows={3}
                  value={anchorDraft}
                  onChange={(e) => setAnchorDraft(e.target.value)}
                  className="input-field !text-xs resize-y"
                  placeholder="Write your personal reason for staying sober today..."
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingAnchor(false)}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={saveSoberAnchor}
                    className="btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Save Anchor</span>
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-sm font-serif-display italic text-[var(--text-primary)] leading-relaxed bg-[var(--tint-sage)]/55 rounded-xl p-3.5 border border-[var(--border-subtle)]">
                “{soberAnchor}”
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs">
            {house?.managerPhone ? (
              <a
                href={toTelHref(house.managerPhone)}
                className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <Phone className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span>Call House Mgr ({house.managerName.split(' ')[0]})</span>
              </a>
            ) : null}
            <a
              href="tel:988"
              className="px-3 py-2 rounded-xl bg-[var(--tint-amber)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-semibold inline-flex items-center gap-1.5 hover:opacity-90"
            >
              <PhoneCall className="w-3.5 h-3.5 text-[var(--accent-warm)]" />
              <span>988 Lifeline (24/7)</span>
            </a>
          </div>
        </section>
      </div>

      {tab === 'chat' && (
        <section className="surface-card flex flex-col h-[560px]">
          <div className="p-4 border-b border-[var(--border-subtle)] space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Quick HALT & Recovery Check-In Prompts
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                {
                  label: 'Hungry / Low Energy',
                  prompt: 'I am feeling worn down, hungry, and low energy after a long day. Help me reset.',
                },
                {
                  label: 'Craving / Trigger Alert',
                  prompt: 'I am experiencing a craving and feeling triggered right now. Walk me through the next 15 minutes.',
                },
                {
                  label: 'Lonely / Need to Vent',
                  prompt: 'I feel isolated and lonely tonight and want to talk through it without spiraling.',
                },
                {
                  label: "Can't Sleep / Anxious",
                  prompt: 'My mind is racing tonight and I cannot sleep. Help me calm down and ground myself.',
                },
                {
                  label: 'Step 4 Inventory',
                  prompt: 'Give me a steady, non-judgmental Step 4 moral inventory reflection prompt.',
                },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => void sendChatMessage(item.prompt)}
                  className="text-xs px-3 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft)] text-[var(--text-secondary)] hover:text-[var(--accent-primary)] font-medium transition"
                >
                  {item.label}
                </button>
              ))}
            </div>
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
        <section className="surface-card p-5 sm:p-8 flex flex-col items-center text-center space-y-6">
          <div className="max-w-lg space-y-2">
            <h2 className="font-serif-display text-2xl font-semibold">
              AI Voice Recovery Coach
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Choose <strong>Live Hands-Free Voice</strong> for a continuous conversation, or{' '}
              <strong>Push-to-Talk</strong> for crisp turn-by-turn spoken coaching on any phone or
              laptop.
            </p>
          </div>

          <div
            className={`w-32 h-32 rounded-full flex items-center justify-center transition-all duration-300 ${
              voiceActive || pttRecording
                ? 'bg-[var(--accent-primary)] text-white shadow-xl scale-105 ring-8 ring-[var(--accent-soft)]'
                : 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
            }`}
          >
            {pttProcessing ? (
              <Loader2 className="w-12 h-12 animate-spin" />
            ) : voiceActive || pttRecording ? (
              <AudioLines className="w-12 h-12 animate-pulse" />
            ) : (
              <Mic className="w-11 h-11" />
            )}
          </div>

          {voiceActive && (
            <div className="w-48 space-y-1">
              <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent-primary)] transition-all duration-75"
                  style={{ width: `${Math.max(8, micLevel)}%` }}
                />
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Microphone Level
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {pttProcessing
                ? 'Transcribing & generating spoken reply…'
                : pttRecording
                ? 'Recording your message — tap Stop & Send when ready'
                : voiceStatus === 'live'
                ? 'Live Hands-Free · Listening & Speaking'
                : voiceStatus === 'connecting'
                ? 'Connecting microphone & live session…'
                : voiceStatus === 'error'
                ? 'Voice stream paused'
                : 'Ready to talk'}
            </div>
            {voiceError && (
              <p className="text-xs text-red-600 dark:text-red-400 max-w-md">{voiceError}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            {!voiceActive ? (
              <button
                type="button"
                disabled={voiceStatus === 'connecting' || pttRecording || pttProcessing}
                onClick={startVoiceSession}
                className="btn-primary px-5 py-3 text-sm inline-flex items-center gap-2"
              >
                <AudioLines className="w-4 h-4" />
                <span>Start Live Voice</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopVoiceSession}
                className="rounded-xl bg-red-700 hover:bg-red-800 text-white font-semibold px-5 py-3 text-sm inline-flex items-center gap-2 transition"
              >
                <MicOff className="w-4 h-4" />
                <span>End Live Voice</span>
              </button>
            )}

            {!voiceActive && (
              !pttRecording ? (
                <button
                  type="button"
                  disabled={pttProcessing}
                  onClick={startPushToTalk}
                  className="btn-secondary px-5 py-3 text-sm inline-flex items-center gap-2"
                >
                  <Mic className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span>Record Push-to-Talk</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopPushToTalk}
                  className="rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold px-5 py-3 text-sm inline-flex items-center gap-2 transition"
                >
                  <Square className="w-4 h-4" />
                  <span>Stop & Get Spoken Reply</span>
                </button>
              )
            )}
          </div>

          {/* Type-to-Voice Spoken Prompt */}
          <form
            onSubmit={sendSpokenTextPrompt}
            className="w-full max-w-xl flex flex-col sm:flex-row gap-2 pt-2 border-t border-[var(--border-subtle)]"
          >
            <input
              type="text"
              value={voicePromptText}
              onChange={(e) => setVoicePromptText(e.target.value)}
              placeholder="Or type a question to hear a calm spoken response…"
              className="input-field flex-1"
            />
            <button
              type="submit"
              disabled={pttProcessing || !voicePromptText.trim()}
              className="btn-secondary px-4 py-2.5 text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <Volume2 className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>Speak Reply</span>
            </button>
          </form>

          {transcripts.length > 0 && (
            <div className="w-full max-w-xl text-left rounded-xl bg-[var(--bg-subtle)]/70 p-4 space-y-2 max-h-60 overflow-y-auto">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Voice Conversation Transcript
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

      {/* Interactive Box Breathing 4-4-4-4 Modal */}
      {breathingOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="box-breathing-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#101c19] text-white border border-white/15 p-6 space-y-6 text-center shadow-2xl">
            <div className="flex items-start justify-between gap-2 text-left">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#8be4c7]">
                  Cycle {breathingState.cycleNumber} · 4-4-4-4 Grounding
                </div>
                <h3 id="box-breathing-title" className="font-serif-display text-2xl font-semibold mt-0.5">
                  Box Breathing Pacer
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBreathingOpen(false)}
                aria-label="Close breathing pacer"
                className="p-2 rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="py-6 flex items-center justify-center">
              <div
                className="w-40 h-40 rounded-full bg-gradient-to-br from-[#2b7a64] to-[#1a4339] border-2 border-[#7ee6c4]/60 flex flex-col items-center justify-center shadow-2xl transition-transform duration-1000 ease-in-out"
                style={{ transform: `scale(${breathingState.scale})` }}
              >
                <div className="text-lg font-serif-display font-semibold tracking-wide text-white">
                  {breathingState.phase}
                </div>
                <div className="font-mono-num text-3xl font-bold text-[#9be8cf] mt-1">
                  {breathingState.secondsRemaining}s
                </div>
              </div>
            </div>

            <p className="text-sm text-slate-200">{breathingState.instruction}</p>

            <div className="grid grid-cols-4 gap-1.5 text-[11px] font-mono-num">
              {(['Inhale', 'Hold', 'Exhale', 'Rest'] as const).map((ph) => (
                <div
                  key={ph}
                  className={`py-1.5 rounded-lg border ${
                    breathingState.phase === ph
                      ? 'bg-[#38b28c]/25 border-[#7ee6c4] text-white font-bold'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  {ph} 4s
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setBreathingOpen(false)}
              className="w-full py-2.5 rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs font-semibold transition"
            >
              Finish Breathing Session
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
