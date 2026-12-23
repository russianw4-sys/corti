import type http from 'node:http';
import { Modality, type LiveServerMessage } from '@google/genai';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { WebSocketServer, type WebSocket } from 'ws';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getServerGeminiClients } from './geminiClients.ts';
import {
  authorizeUserEmail,
  DualKeyRateLimiter,
  normalizeClientIp,
  parseAllowedEmails,
} from './security.ts';

type LiveMode = 'voice' | 'translate' | 'transcribe';

interface LiveSessionInitMsg {
  type?: string;
  mode?: LiveMode;
  targetLanguageCode?: string;
  voiceName?: string;
  projectSummary?: string;
  authToken?: string;
  audio?: string;
}

export interface LiveWsAuthDeps {
  readonly verifyIdToken?: (token: string) => Promise<DecodedIdToken>;
  readonly getAllowedEmails?: () => ReadonlySet<string>;
  readonly rateLimiter?: DualKeyRateLimiter;
}

export type LiveWsAuthResult =
  | { readonly ok: true; readonly uid: string; readonly email: string }
  | { readonly ok: false; readonly status: 401 | 403 | 429; readonly code: string; readonly error: string };

export function extractBearerTokenFromUpgrade(req: http.IncomingMessage): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice('Bearer '.length).trim();
    if (t) return t;
  }
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      const qp = parsed.searchParams.get('token')?.trim();
      if (qp) return qp;
    } catch {
      // Ignore malformed URL
    }
  }
  return null;
}

export function extractWsClientIp(req: http.IncomingMessage): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    const first = xff.split(',')[0]?.trim();
    if (first) return normalizeClientIp(first);
  }
  return normalizeClientIp(req.socket?.remoteAddress ?? 'unknown');
}

export async function authenticateLiveWsRequest(
  input: { readonly token: string | null | undefined; readonly ip: string },
  deps: LiveWsAuthDeps = {},
): Promise<LiveWsAuthResult> {
  const token = typeof input.token === 'string' ? input.token.trim() : '';
  if (!token) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED_MISSING_TOKEN',
      error: 'Hlasové spojení vyžaduje přihlášení (chybí token).',
    };
  }

  const verifyIdToken = deps.verifyIdToken ?? ((t: string) => adminAuth.verifyIdToken(t));
  let decoded: DecodedIdToken;
  try {
    decoded = await verifyIdToken(token);
  } catch {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED_INVALID_TOKEN',
      error: 'Neplatný nebo expirovaný přihlašovací token pro /ws/live.',
    };
  }

  const getAllowedEmails =
    deps.getAllowedEmails ?? (() => parseAllowedEmails(process.env.ALLOWED_EMAILS));
  const emailCheck = authorizeUserEmail(decoded, getAllowedEmails());
  if (!emailCheck.ok) {
    return {
      ok: false,
      status: 403,
      code: emailCheck.code,
      error: emailCheck.error,
    };
  }

  if (deps.rateLimiter) {
    const decision = deps.rateLimiter.check({ ip: input.ip, uid: decoded.uid });
    if (!decision.allowed) {
      return {
        ok: false,
        status: 429,
        code: 'RATE_LIMIT_EXCEEDED',
        error: decision.error,
      };
    }
  }

  return { ok: true, uid: decoded.uid, email: emailCheck.email };
}

export function attachLiveWebSocketBridge(
  server: http.Server,
  deps: LiveWsAuthDeps = {},
): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/ws/live' });
  const sharedLimiter =
    deps.rateLimiter ??
    new DualKeyRateLimiter({
      windowMs: 60_000,
      maxPerUser: 20,
      maxPerIp: 30,
      labelCs: 'Gemini Live WebSocket',
    });

  wss.on('connection', (clientWs: WebSocket, req: http.IncomingMessage) => {
    const clientIp = extractWsClientIp(req);
    const upgradeToken = extractBearerTokenFromUpgrade(req);

    let activeSession: {
      sendRealtimeInput: (input: { audio: { data: string; mimeType: string } }) => void;
      close: () => void;
    } | null = null;
    let closed = false;
    let connecting = false;
    let verifiedUid: string | null = null;

    const sendJson = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const cleanupSession = () => {
      if (activeSession) {
        try {
          activeSession.close();
        } catch {
          // Ignore close errors
        }
        activeSession = null;
      }
    };

    const startLiveSession = async (init: LiveSessionInitMsg) => {
      if (connecting || activeSession || closed) return;

      const token =
        typeof init.authToken === 'string' && init.authToken.trim()
          ? init.authToken.trim()
          : upgradeToken;

      const authRes = await authenticateLiveWsRequest(
        { token, ip: clientIp },
        {
          verifyIdToken: deps.verifyIdToken,
          getAllowedEmails: deps.getAllowedEmails,
          rateLimiter: sharedLimiter,
        },
      );

      if (!authRes.ok) {
        sendJson({
          type: 'error',
          code: authRes.code,
          error: authRes.error,
        });
        try {
          clientWs.close(authRes.status === 429 ? 4029 : authRes.status === 403 ? 4003 : 4001, authRes.code);
        } catch {
          // Ignore close errors
        }
        return;
      }

      verifiedUid = authRes.uid;

      const clients = getServerGeminiClients();
      if (!clients) {
        sendJson({
          type: 'error',
          error: 'GEMINI_API_KEY není nakonfigurován na serveru (Settings > Secrets).',
        });
        return;
      }

      connecting = true;
      const mode: LiveMode =
        init.mode === 'translate' || init.mode === 'transcribe' ? init.mode : 'voice';

      try {
        if (mode === 'voice') {
          const presetVoice =
            typeof init.voiceName === 'string' && init.voiceName.trim()
              ? init.voiceName.trim()
              : 'Zephyr';
          const ctxLine =
            typeof init.projectSummary === 'string' && init.projectSummary.trim()
              ? `\nAktuální kontext CAD projektu: ${init.projectSummary.slice(0, 600)}`
              : '';

          const session = await clients.liveAi.live.connect({
            model: 'gemini-4-live',
            config: {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: presetVoice } },
              },
              systemInstruction: `Jsi hlasový konstruktér zimních zahrad Cortizo & IZOS pro CAD/CAM studio. Odpovídej stručně, jasně a česky.${ctxLine}`,
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;
                if (content?.inputTranscription?.text) {
                  sendJson({ type: 'inputTranscript', text: content.inputTranscription.text });
                }
                if (content?.outputTranscription?.text) {
                  sendJson({ type: 'outputTranscript', text: content.outputTranscription.text });
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    sendJson({ type: 'audio', audio: part.inlineData.data });
                  }
                }
                if (content?.interrupted) {
                  sendJson({ type: 'interrupted' });
                }
              },
              onerror: (err: unknown) => {
                sendJson({
                  type: 'error',
                  error: err instanceof Error ? err.message : String(err),
                });
              },
              onclose: () => {
                if (!closed) sendJson({ type: 'status', status: 'closed' });
              },
            },
          });
          activeSession = session;
          sendJson({ type: 'ready', mode: 'voice', model: 'gemini-4-live' });
        } else if (mode === 'translate') {
          const targetLang =
            typeof init.targetLanguageCode === 'string' && init.targetLanguageCode.trim()
              ? init.targetLanguageCode.trim().slice(0, 12)
              : 'en';

          const session = await clients.liveAi.live.connect({
            model: 'gemini-4-live-translate',
            config: {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              translationConfig: {
                targetLanguageCode: targetLang,
                echoTargetLanguage: false,
              },
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;
                if (content?.inputTranscription?.text) {
                  sendJson({ type: 'inputTranscript', text: content.inputTranscription.text });
                }
                if (content?.outputTranscription?.text) {
                  sendJson({ type: 'outputTranscript', text: content.outputTranscription.text });
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    sendJson({ type: 'audio', audio: part.inlineData.data });
                  }
                }
              },
              onerror: (err: unknown) => {
                sendJson({
                  type: 'error',
                  error: err instanceof Error ? err.message : String(err),
                });
              },
              onclose: () => {
                if (!closed) sendJson({ type: 'status', status: 'closed' });
              },
            },
          });
          activeSession = session;
          sendJson({
            type: 'ready',
            mode: 'translate',
            model: 'gemini-4-live-translate',
            targetLanguageCode: targetLang,
          });
        } else {
          const session = await clients.liveAi.live.connect({
            model: 'gemini-3.5-transcribe-live',
            config: {
              responseModalities: [Modality.TEXT],
              inputAudioTranscription: {
                languageCodes: [],
              },
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;
                if (content?.interimInputTranscription?.text) {
                  sendJson({
                    type: 'interimTranscript',
                    text: content.interimInputTranscription.text,
                  });
                }
                if (content?.inputTranscription?.text) {
                  sendJson({ type: 'transcript', text: content.inputTranscription.text });
                }
              },
              onerror: (err: unknown) => {
                sendJson({
                  type: 'error',
                  error: err instanceof Error ? err.message : String(err),
                });
              },
              onclose: () => {
                if (!closed) sendJson({ type: 'status', status: 'closed' });
              },
            },
          });
          activeSession = session;
          sendJson({ type: 'ready', mode: 'transcribe', model: 'gemini-3.5-transcribe-live' });
        }
      } catch (err) {
        sendJson({
          type: 'error',
          error: err instanceof Error ? err.message : String(err),
        });
      } finally {
        connecting = false;
      }
    };

    clientWs.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as LiveSessionInitMsg;
        if (msg.type === 'start') {
          void startLiveSession(msg);
          return;
        }
        if (msg.type === 'stop') {
          cleanupSession();
          sendJson({ type: 'status', status: 'stopped' });
          return;
        }
        if (typeof msg.audio === 'string' && msg.audio.length > 0 && activeSession && verifiedUid) {
          activeSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      } catch (err) {
        sendJson({
          type: 'error',
          error: err instanceof Error ? err.message : String(err),
        });
      }
    });

    clientWs.on('close', () => {
      closed = true;
      cleanupSession();
    });

    clientWs.on('error', () => {
      closed = true;
      cleanupSession();
    });
  });

  return wss;
}
