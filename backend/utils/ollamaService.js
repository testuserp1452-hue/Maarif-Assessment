import axios from 'axios';

const DEFAULT_BASE_URL = 'http://localhost:11434';
const DEFAULT_ENDPOINT = '/generate';
const DEFAULT_MODEL = 'mistral';

const extractJsonObject = (text) => {
  if (!text) return null;
  // Grab the first {...} block (works when the model returns JSON with extra text).
  const match = String(text).match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
};

export async function ollamaVisionChat({ prompt, imageBuffer, model }) {
  if (!imageBuffer) throw new Error('imageBuffer is required for Ollama vision');

  const baseUrl = process.env.OLLAMA_BASE_URL || DEFAULT_BASE_URL;
  const endpoint = process.env.OLLAMA_ENDPOINT || DEFAULT_ENDPOINT;
  const apiKey = process.env.OLLAMA_API_KEY || process.env.OLLAMA_KEY || '';
  const finalModel = model || process.env.OLLAMA_MODEL || DEFAULT_MODEL;

  const imageBase64 = imageBuffer.toString('base64');
  const url = `${baseUrl.replace(/\/$/, '')}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  const extractTextFromResponse = (data) => {
    return (
      data?.output ||
      data?.response ||
      data?.text ||
      data?.result ||
      data?.message?.content ||
      data?.choices?.[0]?.message?.content ||
      data?.choices?.[0]?.text ||
      data?.generated_text ||
      data
    );
  };

  // Hosted VPS endpoint example:
  // POST {baseUrl}/generate
  // Headers: x-api-key
  // Body: { model, prompt, stream:false }
  // Some implementations also accept `images`.
  const trySendGenerate = async (imagesField) => {
    const payload = {
      model: finalModel,
      prompt,
      stream: false,
      ...(imagesField ? { images: [imageBase64] } : {})
    };

    const resp = await axios.post(url, payload, {
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { 'x-api-key': apiKey } : {})
      },
      timeout: 120000
    });

    return extractTextFromResponse(resp?.data);
  };

  // 1) Try your hosted `/generate` endpoint first.
  let rawText = null;
  try {
    rawText = await trySendGenerate(true);
  } catch {
    try {
      rawText = await trySendGenerate(false);
    } catch (e) {
      // 2) Fallback to local OpenAI-ish /api/chat if hosted doesn't accept images.
      const localEndpoint = `${baseUrl.replace(/\/$/, '')}/api/chat`;
      const payload = {
        model: finalModel,
        messages: [
          {
            role: 'user',
            content: prompt,
            images: [`data:image/png;base64,${imageBase64}`]
          }
        ],
        stream: false,
        options: { temperature: 0 }
      };
      const resp = await axios.post(localEndpoint, payload, {
        headers: { 'Content-Type': 'application/json' },
        timeout: 120000
      });
      rawText = extractTextFromResponse(resp?.data);
    }
  }

  const maybeJson = extractJsonObject(rawText);
  return {
    rawText: typeof rawText === 'string' ? rawText : JSON.stringify(rawText),
    json: maybeJson
  };
}

