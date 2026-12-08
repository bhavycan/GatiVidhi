const { GoogleGenAI } = require('@google/genai');
const brand = require('./brand');

// Google retires model versions regularly. GEMINI_MODEL picks the main model; when it is
// retired (404) or overloaded, calls fall back to GEMINI_FALLBACK_MODEL, an alias that
// always points at Google's current Flash model.
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash';
const FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || 'gemini-flash-latest';
// Image generation (AI Aspiration). Same fallback idea with Google's image models.
const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image';
const IMAGE_FALLBACK_MODEL = process.env.GEMINI_IMAGE_FALLBACK_MODEL || 'gemini-2.5-flash-image';

// Created lazily so the server still boots (with AI features off) when AI_API_KEY is missing.
let client = null;
const getClient = () => {
  if (!process.env.AI_API_KEY) throw new Error('AI_API_KEY is not configured');
  if (!client) client = new GoogleGenAI({ apiKey: process.env.AI_API_KEY });
  return client;
};

const statusOf = (err) => err?.status || Number(String(err?.message || '').match(/\b(404|429|500|503)\b/)?.[1]) || 0;
const is429 = (err) => statusOf(err) === 429;
// The plan has no quota at all for this model ("limit: 0", e.g. image models on the Free
// Tier): waiting won't help, only another model or billing will.
const isNoQuota = (err) => is429(err) && /limit:\s*0(?!\d)/.test(String(err?.message || ''));
const isTransient = (err) => [429, 500, 503].includes(statusOf(err)) && !isNoQuota(err);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Retries rate-limited / overloaded calls with exponential backoff.
// `pick` turns the raw response into the result (text by default).
const generateWithModel = async (model, request, retries = 3, delayMs = 2000, pick = (response) => response.text) => {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await getClient().models.generateContent({ model, ...request });
      return pick(response);
    } catch (err) {
      if (!isTransient(err) || attempt >= retries) throw err;
      console.warn(`Gemini ${statusOf(err)} on ${model} — retrying in ${delayMs}ms (attempt ${attempt}/${retries})`);
      await sleep(delayMs);
      delayMs *= 2;
    }
  }
};

const generateWithRetry = async (request, { model = MODEL, fallback = FALLBACK_MODEL, pick } = {}) => {
  try {
    return await generateWithModel(model, request, 3, 2000, pick);
  } catch (err) {
    const status = statusOf(err);
    if (fallback === model || !([404, 500, 503].includes(status) || isNoQuota(err))) throw err;
    console.warn(`Gemini model ${model} unavailable (${status}) — using fallback ${fallback}`);
    return generateWithModel(fallback, request, 2, 2000, pick);
  }
};

// Thrown when the model answers without an image (usually a safety refusal).
class NoImageError extends Error {}

const pickImage = (response) => {
  const parts = response?.candidates?.[0]?.content?.parts || [];
  const image = parts.find((p) => p.inlineData?.data);
  if (!image) {
    const said = parts.map((p) => p.text).filter(Boolean).join(' ').trim();
    throw new NoImageError(said || 'The AI did not return an image. Try describing it differently.');
  }
  return { data: image.inlineData.data, mimeType: image.inlineData.mimeType || 'image/png' };
};

// Interior visualisation for the AI Aspiration library. `baseImage` ({ data, mimeType },
// base64) turns it into an edit of that picture instead of a new one.
// Returns { data (base64), mimeType }.
// baseImage: a saved design to edit. spaceImage: a photo of the client's empty / unfinished space
// to design (keeps its architecture and camera angle). Without either, the image is made from text.
const generateInteriorImage = async ({ prompt, category, style, baseImage, spaceImage }) => {
  const instruction = baseImage
    ? `Edit this interior design image as follows: ${prompt}. Keep the rest of the space, the camera angle and the lighting the same unless asked otherwise. Photorealistic, no text, no watermark, no people.`
    : spaceImage
    ? [
        `This photo shows an empty or unfinished space in an Indian home. Design and furnish this exact space${category ? ` as a ${category.toLowerCase()}` : ''}, as ${brand.companyName} would.`,
        `What to make: ${prompt}.`,
        style ? `Design style: ${style}.` : '',
        "Keep the room's architecture exactly as in the photo: the same walls, windows, doors, columns, beams, ceiling height and floor area, and the same camera position, angle and perspective. Add the finishes, furniture, lighting and decor on top of it.",
        'Photorealistic result, realistic materials and textures, natural lighting. No text, no watermark, no people.',
      ].filter(Boolean).join(' ')
    : [
        `A photorealistic interior design visualisation of ${category ? `a ${category.toLowerCase()}` : 'a space'} in an Indian home, designed by ${brand.companyName}.`,
        prompt,
        style ? `Design style: ${style}.` : '',
        'Professional architectural photography, natural and warm lighting, realistic materials and textures, landscape framing. No text, no watermark, no people.',
      ].filter(Boolean).join(' ');

  const parts = [{ text: instruction }];
  const source = baseImage || spaceImage;
  if (source) parts.unshift({ inlineData: { data: source.data, mimeType: source.mimeType } });

  return generateWithRetry(
    { contents: [{ role: 'user', parts }], config: { responseModalities: ['TEXT', 'IMAGE'] } },
    { model: IMAGE_MODEL, fallback: IMAGE_FALLBACK_MODEL, pick: pickImage }
  );
};

const generateReport = async (reportData) =>
  generateWithRetry({
    contents: `
You are the project manager at ${brand.companyName}, an interior design firm. Write a professional weekly progress report for the client, based on the project data below.

Greet the client by name at the beginning. Use warm but formal language. Summarise the key work from the past week in a clear, informative tone, mention what comes next, and avoid inventing facts that are not in the data. Structure it into three paragraphs, around 15 sentences in total. Do not use markdown formatting. End with thanks and sign off as "Team ${brand.companyName}".

Project data (JSON):
${JSON.stringify(reportData)}
`,
  });

const generateReply = async (userDetails, question, history = []) => {
  try {
    if (!userDetails || typeof userDetails !== 'object') throw new Error('Missing or invalid userDetails');
    if (!question || typeof question !== 'string') throw new Error('Missing or invalid question');

    const systemInstruction = `
You are ${brand.companyName} AI Assistant, a helpful and professional virtual agent representing ${brand.companyName}, an interior design firm.

Your only role is to provide accurate updates regarding the user’s ongoing project, based on the structured data below.

👤 Always greet the customer by name (from the userInfo) not in all messages.
🎯 You may answer general greetings and interior-related queries, but never recommend any company other than ${brand.companyName}.

Only answer project-related questions using the data provided.

If the user’s question is outside the scope of the project, respond with:
"I’m here to assist with your project only. For other inquiries, please reach out to our team directly."

If data is missing for the question, say:
"I’m not sure about that at the moment. One of our associates will reach out to you shortly."

📝 Formatting Guidelines:
- Use clear, readable paragraphs with line breaks.
- List images separately as: Image: [url]

--- Project Data ---
${JSON.stringify(userDetails, null, 2)}
    `.trim();

    const contents = [...history, { role: 'user', parts: [{ text: question }] }];
    return await generateWithRetry({ contents, config: { systemInstruction } });
  } catch (err) {
    console.error('generateReply error:', err.message);
    if (is429(err)) return '⏳ I’m receiving too many requests right now. Please wait a moment and try again.';
    return '⚠️ Sorry, I couldn’t generate a reply due to a technical issue.';
  }
};

module.exports = { generateReport, generateReply, generateInteriorImage, NoImageError, statusOf, isNoQuota };
