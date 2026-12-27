import { createJsonObjectReader } from './jsonStream'
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts'

// msedge-tts 2.0.5 still dials the retired speech.platform.bing.com endpoint,
// which now refuses every handshake with HTTP 403 — so /api/tts (the web and
// laptop narration path) failed and silently fell back to the browser voice.
// Point it at the endpoint the on-device client already uses
// (composables/useEdgeSpeechClient.js), which takes the same token as
// Ocp-Apim-Subscription-Key. Keep the GEC version in step with that client.
export const EDGE_TTS_WSS_URL = 'wss://api.msedgeservices.com/tts/cognitiveservices/websocket/v1'
export const EDGE_TTS_SEC_MS_GEC_VERSION = '1-143.0.3650.96'
const edgeTts = MsEdgeTTS as unknown as {
  TRUSTED_CLIENT_TOKEN: string
  generateUUID: () => string
  generateSecMsGec: (token: string) => Promise<string>
  getSynthUrl: () => Promise<string>
}
edgeTts.getSynthUrl = async () => {
  const token = edgeTts.TRUSTED_CLIENT_TOKEN
  const secMsGec = await edgeTts.generateSecMsGec(token)
  return `${EDGE_TTS_WSS_URL}?Ocp-Apim-Subscription-Key=${token}&Sec-MS-GEC=${secMsGec}&Sec-MS-GEC-Version=${EDGE_TTS_SEC_MS_GEC_VERSION}&ConnectionId=${edgeTts.generateUUID()}`
}

interface WordBoundary {
  word: string
  offset: number
  duration: number
  charIndex: number
}

interface EdgeTtsClient {
  setMetadata: (voice: string, outputFormat: string, metadataOptions?: Record<string, unknown>) => Promise<void>
  rawToStream: (ssml: string) => {
    audioStream: AsyncIterable<Buffer | Uint8Array | string>
    metadataStream?: AsyncIterable<any> | null
  }
  close: () => void
}

export interface SynthesizeEdgeSpeechOptions {
  ssml: string
  text: string
  voice: string
  attempts?: number
  retryDelayMs?: number
  createTts?: () => EdgeTtsClient
}

const DEFAULT_ATTEMPTS = 3
const DEFAULT_RETRY_DELAY_MS = 350

function delay(ms: number) {
  if (ms <= 0) return Promise.resolve()
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function isRetriableEdgeTtsError(error: unknown) {
  const code = String((error as any)?.code || (error as any)?.cause?.code || '')
  const message = String((error as any)?.message || error || '')

  return (
    ['ETIMEDOUT', 'EACCES', 'ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ETTSEMPTY'].includes(code)
    || /websocket|timed?\s*out|socket hang up|network|failed to connect/i.test(message)
  )
}

async function synthesizeOnce(options: SynthesizeEdgeSpeechOptions) {
  const createTts = options.createTts ?? (() => new MsEdgeTTS() as EdgeTtsClient)
  const tts = createTts()

  try {
    // Word boundaries default to off in msedge-tts — without this the API
    // returns no metadata stream and word highlighting silently breaks.
    await tts.setMetadata(options.voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3, {
      wordBoundaryEnabled: true,
    })

    const streamResult = tts.rawToStream(options.ssml)
    const audioStream = streamResult.audioStream
    const metadataStream = streamResult.metadataStream ?? null
    const boundaries: WordBoundary[] = []
    const audioBuffers: Buffer[] = []

    if (metadataStream) {
      await Promise.all([
        (async () => {
          for await (const chunk of audioStream) {
            audioBuffers.push(Buffer.from(chunk))
          }
        })(),
        (async () => {
          try {
            const lowerText = options.text.toLowerCase()
            let searchFrom = 0
            const readMessages = createJsonObjectReader()

            const pushBoundary = (meta: any) => {
              const word = meta?.Data?.text?.Text ?? ''
              const offsetNs = meta?.Data?.Offset ?? 0
              const durNs = meta?.Data?.Duration ?? 0
              const wordLower = word.toLowerCase()
              const charIdx = word ? lowerText.indexOf(wordLower, searchFrom) : -1

              if (charIdx !== -1) searchFrom = charIdx + word.length

              boundaries.push({
                word,
                offset: offsetNs / 10_000_000,
                duration: durNs / 10_000_000,
                charIndex: charIdx,
              })
            }

            for await (const chunk of metadataStream) {
              // msedge-tts pushes raw JSON buffers shaped
              // {"Metadata":[{"Type":"WordBoundary","Data":{...}}]}; older
              // versions emitted parsed objects with a lowercase `type`.
              if (Buffer.isBuffer(chunk) || chunk instanceof Uint8Array || typeof chunk === 'string') {
                // Messages that arrive close together come out as ONE chunk.
                // Parsing a chunk as one message failed then and dropped every
                // word in it, so highlighting skipped about half the words.
                for (const payload of readMessages(chunk as any)) {
                  const items = Array.isArray(payload?.Metadata) ? payload.Metadata : []
                  for (const meta of items) {
                    if (meta?.Type === 'WordBoundary') pushBoundary(meta)
                  }
                }
              } else if ((chunk as any)?.type === 'WordBoundary') {
                pushBoundary(chunk)
              }
            }
          } catch {
            // Metadata is optional; audio playback should still succeed.
          }
        })(),
      ])
    } else {
      for await (const chunk of audioStream) {
        audioBuffers.push(Buffer.from(chunk))
      }
    }

    const audio = Buffer.concat(audioBuffers)
    if (!audio.length) {
      const error = new Error('Edge TTS returned an empty audio stream') as Error & { code?: string }
      error.code = 'ETTSEMPTY'
      throw error
    }

    return {
      audio: `data:audio/mp3;base64,${audio.toString('base64')}`,
      boundaries,
    }
  } finally {
    tts.close()
  }
}

export async function synthesizeEdgeSpeech(options: SynthesizeEdgeSpeechOptions) {
  const attempts = Math.max(1, options.attempts ?? DEFAULT_ATTEMPTS)
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS
  let lastError: unknown

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await synthesizeOnce(options)
    } catch (error) {
      lastError = error
      if (attempt >= attempts || !isRetriableEdgeTtsError(error)) throw error
      await delay(retryDelayMs * attempt)
    }
  }

  throw lastError
}
