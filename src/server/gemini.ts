import { Router } from 'express';
import { GoogleGenAI, LiveServerMessage, Modality, ThinkingLevel } from '@google/genai';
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
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ status: 'connected' }));
            }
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
      return;
    }

    clientWs.on('message', (raw) => {
      if (!liveSession || isClosed) return;
      try {
        const msg = JSON.parse(raw.toString());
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
  });
}
