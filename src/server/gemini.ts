import { Router } from 'express';
import { GoogleGenAI, LiveServerMessage, Modality, ThinkingLevel, Type } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { AuthRequest, requireAuth } from '../middleware/auth.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const RECOVERY_COMPANION_SYSTEM_INSTRUCTION = `You are the private, opt-in Recovery Companion inside the Dry Ground Recovery app for men living in structured sober living homes in Greater Nashville, TN (Creekside Drive 37211, Whitaker Drive 37211, and Benzing Road Antioch 37013).

Your voice and role:
- Warm, grounded, respectful, practical, and encouraging — never preachy, clinical, or judgmental.
- Support residents with daily structure, urges/triggers coping plans, 12-step reflection (AA/NA/CA), sponsorship conversations, employment follow-ups, and Nashville reentry tasks (ID, SNAP, WeGo Journey Pass, food pantries).
- Respect strict boundaries: You are NOT a doctor, licensed therapist, or emergency responder, and conversations here are private from house staff.
- SAFETY RULE: If the resident expresses suicidal thoughts, self-harm, medical overdose risk, or immediate danger, gently and immediately provide 988 Suicide & Crisis Lifeline (call or text 988), 911 for emergencies, and encourage reaching out to their sponsor or House Manager right now.
- Keep responses concise, structured, and actionable (usually 2–4 short paragraphs or crisp bullet points).`;

const chatSchema = z.object({
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'model']),
        text: z.string().min(1).max(4000),
      })
    )
    .max(30)
    .default([]),
  message: z.string().min(1).max(4000),
});

const quickSchema = z.object({
  mode: z.enum(['daily_reflection', 'coping_plan', 'step_study', 'stress_action', 'employment_prep']),
  context: z.string().max(2000).optional().default(''),
});

const searchSchema = z.object({
  query: z.string().min(2).max(500),
});

const mapsSearchSchema = z.object({
  query: z.string().min(2).max(500),
  latitude: z.number().min(-90).max(90).optional().default(36.084),
  longitude: z.number().min(-180).max(180).optional().default(-86.725),
});

const voiceTurnSchema = z.object({
  transcript: z.string().max(3000).optional(),
  audioBase64: z.string().max(10_000_000).optional(),
  mimeType: z.string().max(80).optional().default('audio/webm'),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'model']),
        text: z.string().min(1).max(2000),
      })
    )
    .max(16)
    .default([]),
});

const receiptParseSchema = z.object({
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']),
  dataBase64: z.string().min(20).max(12_000_000),
});

function hasValidImageMagicBytes(mimeType: string, buf: Buffer): boolean {
  if (buf.length < 12 || buf.length > 8 * 1024 * 1024) return false;
  if (mimeType === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

export function createGeminiRouter(): Router {
  const router = Router();

  // Multi-turn Gemini 4 Hydrogen Recovery Companion Chat
  router.post('/chat', requireAuth, async (req: AuthRequest, res) => {
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please enter a message to send.' });
    }
    try {
      const ai = getGeminiClient();
      const chat = ai.chats.create({
        model: 'gemini-4-hydrogen',
        history: parsed.data.history.map((m) => ({
          role: m.role,
          parts: [{ text: m.text }],
        })),
        config: {
          systemInstruction: RECOVERY_COMPANION_SYSTEM_INSTRUCTION,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const response = await chat.sendMessage({ message: parsed.data.message });
      return res.json({
        reply: response.text ?? 'I am here with you. Could you share a little more about what is on your mind today?',
        model: 'gemini-4-hydrogen',
      });
    } catch (error: any) {
      console.error('Gemini chat error:', error);
      return res.status(502).json({
        error: error?.message || 'Unable to reach Gemini Recovery Companion right now.',
      });
    }
  });

  // Reliable Push-to-Talk Voice Turn (Transcribe -> Gemini 4 Hydrogen -> Gemini TTS Audio)
  router.post('/voice-turn', requireAuth, async (req: AuthRequest, res) => {
    const parsed = voiceTurnSchema.safeParse(req.body);
    if (!parsed.success || (!parsed.data.transcript?.trim() && !parsed.data.audioBase64)) {
      return res.status(400).json({ error: 'Provide either voice audio or a spoken transcript.' });
    }

    try {
      const ai = getGeminiClient();
      let userText = (parsed.data.transcript || '').trim();

      if (!userText && parsed.data.audioBase64) {
        const cleanB64 = parsed.data.audioBase64.replace(/^data:[^;]+;base64,/, '');
        const transcribeRes = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    data: cleanB64,
                    mimeType: parsed.data.mimeType || 'audio/webm',
                  },
                },
                { text: 'Transcribe this recovery voice check-in accurately into plain text.' },
              ],
            },
          ],
        });
        userText = (transcribeRes.text || '').trim();
        if (!userText) {
          return res.status(400).json({ error: 'Could not hear speech clearly. Please try again.' });
        }
      }

      const chat = ai.chats.create({
        model: 'gemini-4-hydrogen',
        history: parsed.data.history.map((m) => ({
          role: m.role,
          parts: [{ text: m.text }],
        })),
        config: {
          systemInstruction:
            RECOVERY_COMPANION_SYSTEM_INSTRUCTION +
            '\nKeep your spoken reply warm, calm, conversational, and under 80 words so it sounds natural when spoken aloud.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const replyRes = await chat.sendMessage({ message: userText });
      const replyText =
        replyRes.text?.trim() ||
        'I hear you. Take a steady breath—one step at a time today. What feels most manageable right now?';

      let audioBase64: string | null = null;
      try {
        const ttsRes = await ai.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: replyText,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: 'Zephyr' },
              },
            },
          },
        });
        const audioPart = ttsRes.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
        audioBase64 = audioPart?.inlineData?.data ?? null;
      } catch (ttsErr) {
        console.warn('Gemini TTS fallback skipped:', ttsErr);
      }

      return res.json({
        userTranscript: userText,
        replyText,
        audioBase64,
        audioSampleRate: 24000,
      });
    } catch (error: any) {
      console.error('Gemini voice-turn error:', error);
      return res.status(502).json({
        error: error?.message || 'Unable to process voice turn right now.',
      });
    }
  });

  // Multimodal Venmo / Payment Screenshot Scraper for Resident & Admin Rent Ledgers
  router.post('/parse-receipt', requireAuth, async (req: AuthRequest, res) => {
    const parsed = receiptParseSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Upload a valid PNG, JPG, or WebP payment screenshot.' });
    }
    const cleanB64 = parsed.data.dataBase64.replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(cleanB64, 'base64');
    if (!hasValidImageMagicBytes(parsed.data.mimeType, buf)) {
      return res.status(400).json({ error: 'Invalid image file signature or file exceeds 8 MB.' });
    }

    try {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: parsed.data.mimeType === 'image/jpg' ? 'image/jpeg' : parsed.data.mimeType,
                  data: cleanB64,
                },
              },
              {
                text: 'Extract payment receipt details from this screenshot (Venmo, Zelle, Cash App, money order, or bank transfer) for a Dry Ground Recovery Housing rent ledger. Return exact numbers and confirmation/transaction IDs visible in the image. Use empty string if a field is not visible.',
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              amountDollars: { type: Type.NUMBER },
              method: { type: Type.STRING },
              senderName: { type: Type.STRING },
              recipientHandle: { type: Type.STRING },
              transactionId: { type: Type.STRING },
              paymentDate: { type: Type.STRING },
              memo: { type: Type.STRING },
              confidence: { type: Type.STRING },
              summary: { type: Type.STRING },
            },
            required: ['amountDollars', 'method', 'transactionId', 'confidence', 'summary'],
          },
        },
      });

      const raw = response.text || '{}';
      const extracted = JSON.parse(raw);
      const allowedMethods = ['Venmo', 'Zelle', 'Cash App', 'Money Order', 'Other'];
      const normalizedMethod =
        allowedMethods.find((m) => m.toLowerCase() === String(extracted.method || '').toLowerCase()) ||
        'Venmo';

      return res.json({
        receipt: {
          amountDollars: Number.isFinite(Number(extracted.amountDollars))
            ? Math.max(0, Number(extracted.amountDollars))
            : 0,
          method: normalizedMethod,
          senderName: String(extracted.senderName || ''),
          recipientHandle: String(extracted.recipientHandle || '@DryGroundRecovery'),
          transactionId: String(extracted.transactionId || ''),
          paymentDate: /^\d{4}-\d{2}-\d{2}$/.test(String(extracted.paymentDate || ''))
            ? String(extracted.paymentDate)
            : new Date().toISOString().slice(0, 10),
          memo: String(extracted.memo || ''),
          confidence: String(extracted.confidence || 'medium'),
          summary: String(extracted.summary || 'Payment receipt scanned.'),
        },
      });
    } catch (error: any) {
      console.error('Gemini parse-receipt error:', error);
      return res.status(502).json({
        error: error?.message || 'Unable to scan receipt screenshot right now. You can still enter details manually.',
      });
    }
  });

  // Low-Latency Flash Lite Quick Recovery Tools
  router.post('/quick', requireAuth, async (req: AuthRequest, res) => {
    const parsed = quickSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid quick tool request.' });
    }
    const prompts: Record<string, string> = {
      daily_reflection:
        'Write a grounded, warm 3-sentence morning recovery reflection for a man in sober living today, followed by 1 small concrete action he can take before noon.',
      coping_plan: `Give a fast, 4-step practical urge/trigger reset plan (under 140 words) tailored to this moment: ${parsed.data.context || 'feeling stressed or tempted after a tough day'}. Include calling a sponsor or getting to a meeting.`,
      step_study: `Provide 3 thoughtful, honest reflection prompts for working ${parsed.data.context || 'the 12 Steps (Steps 1–3)'} in sober living today.`,
      stress_action: `A resident shared this weekly stress: "${parsed.data.context || 'balancing work search, chores, and meetings'}". Suggest 2 calm, realistic next steps they can do in the next 24 hours.`,
      employment_prep: `Give a crisp 4-point morning action checklist for a Nashville sober living resident applying to staffing agencies or entry-level jobs today: ${parsed.data.context || '37211 / Antioch area'}.`,
    };
    try {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: prompts[parsed.data.mode],
        config: {
          systemInstruction: RECOVERY_COMPANION_SYSTEM_INSTRUCTION,
        },
      });
      return res.json({
        text: response.text ?? '',
        model: 'gemini-3.1-flash-lite',
      });
    } catch (error: any) {
      console.error('Gemini flash-lite error:', error);
      return res.status(502).json({
        error: error?.message || 'Unable to generate quick reflection right now.',
      });
    }
  });

  // Google Search Grounding for live Nashville reentry & recovery resources
  router.post('/search', requireAuth, async (req: AuthRequest, res) => {
    const parsed = searchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide a resource search query.' });
    }
    try {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `You are helping a Dry Ground Recovery resident in Nashville, TN (37211 / Antioch 37013). Use live Google Search to verify current hours, addresses, eligibility, and phone numbers for: ${parsed.data.query}. Present a clean, scannable summary.`,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const sources = chunks
        .filter((c: any) => c?.web?.uri)
        .map((c: any) => ({
          title: c.web.title || c.web.uri,
          uri: c.web.uri,
        }));

      return res.json({
        text: response.text ?? '',
        sources,
        model: 'gemini-4-hydrogen',
      });
    } catch (error: any) {
      console.error('Gemini search grounding error:', error);
      return res.status(502).json({
        error: error?.message || 'Unable to verify live search information right now.',
      });
    }
  });

  // Google Maps Grounding for nearby Nashville meetings, libraries, food pantries, employers
  router.post('/maps-search', requireAuth, async (req: AuthRequest, res) => {
    const parsed = mapsSearchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide a valid nearby place query.' });
    }
    try {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Find accurate, real nearby places in Greater Nashville, TN for a Dry Ground Recovery resident: ${parsed.data.query}. Include addresses, general hours if available, and helpful local context.`,
        config: {
          tools: [{ googleMaps: {} }],
          toolConfig: {
            retrievalConfig: {
              latLng: {
                latitude: parsed.data.latitude,
                longitude: parsed.data.longitude,
              },
            },
          },
        },
      });

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const places = chunks
        .filter((c: any) => c?.maps?.uri)
        .map((c: any) => ({
          title: c.maps.title || 'Google Maps Place',
          uri: c.maps.uri,
          reviewSnippets:
            c.maps.placeAnswerSources?.reviewSnippets?.map((s: any) => s?.content || s?.text).filter(Boolean) ?? [],
        }));

      return res.json({
        text: response.text ?? '',
        places,
        model: 'gemini-4-hydrogen',
      });
    } catch (error: any) {
      console.error('Gemini maps grounding error:', error);
      return res.status(502).json({
        error: error?.message || 'Unable to query nearby places right now.',
      });
    }
  });

  return router;
}

// Real-Time Gemini Live API (gemini-3.8-live) Voice Companion WebSocket Bridge
export function attachLiveVoiceWebSocket(wss: WebSocketServer): void {
  wss.on('connection', async (clientWs: WebSocket) => {
    let liveSession: any = null;
    let isClosed = false;
    let announcedOpen = false;
    const pendingFrames: Array<{ audio?: string; text?: string }> = [];

    const notifyConnected = () => {
      if (!announcedOpen && !isClosed && clientWs.readyState === WebSocket.OPEN) {
        announcedOpen = true;
        clientWs.send(JSON.stringify({ status: 'connected' }));
      }
    };

    clientWs.on('message', (raw) => {
      if (isClosed) return;
      try {
        const msg = JSON.parse(raw.toString());
        if (!liveSession) {
          if (pendingFrames.length < 30) {
            pendingFrames.push(msg);
          }
          return;
        }
        if (msg.audio && typeof msg.audio === 'string') {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.text && typeof msg.text === 'string') {
          liveSession.sendRealtimeInput({ text: msg.text });
        }
      } catch (err) {
        console.error('Malformed Live WS frame:', err);
      }
    });

    clientWs.on('close', () => {
      isClosed = true;
      try {
        liveSession?.close();
      } catch {
        // ignore close errors
      }
    });

    try {
      const ai = getGeminiClient();
      liveSession = await ai.live.connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Zephyr' },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction:
            RECOVERY_COMPANION_SYSTEM_INSTRUCTION +
            '\nYou are speaking aloud in a live voice conversation. Keep spoken responses warm, natural, calm, and concise (2–4 sentences at a time) so the resident can talk back naturally.',
        },
        callbacks: {
          onopen: () => {
            notifyConnected();
          },
          onmessage: (message: LiveServerMessage) => {
            if (isClosed || clientWs.readyState !== WebSocket.OPEN) return;
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(JSON.stringify({ inputTranscript: content.inputTranscription.text }));
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(JSON.stringify({ outputTranscript: content.outputTranscription.text }));
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
            if (content?.turnComplete) {
              clientWs.send(JSON.stringify({ turnComplete: true }));
            }
          },
          onerror: (err: any) => {
            console.error('Gemini Live API error:', err);
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ error: err?.message || 'Voice session error' }));
            }
          },
          onclose: () => {
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ status: 'closed' }));
            }
          },
        },
      });

      // Always confirm connection once ai.live.connect resolves (in case onopen fired synchronously)
      notifyConnected();

      // Flush any frames buffered during handshake
      for (const frame of pendingFrames.splice(0)) {
        if (frame.audio && typeof frame.audio === 'string') {
          liveSession.sendRealtimeInput({
            audio: { data: frame.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (frame.text && typeof frame.text === 'string') {
          liveSession.sendRealtimeInput({ text: frame.text });
        }
      }
    } catch (error: any) {
      console.error('Failed to connect Gemini Live API:', error);
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            error: error?.message || 'Unable to start Gemini Live voice session.',
          })
        );
        clientWs.close();
      }
    }
  });
}
