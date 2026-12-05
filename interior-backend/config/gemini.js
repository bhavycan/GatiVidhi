const { GoogleGenAI } = require('@google/genai');
const brand = require('./brand');

// Google retires model versions regularly. GEMINI_MODEL picks the main model; when it is
// retired (404) or overloaded, calls fall back to GEMINI_FALLBACK_MODEL, an alias that
// always points at Google's current Flash model.
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash';
const FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || 'gemini-flash-latest';

// Created lazily so the server still boots (with AI features off) when AI_API_KEY is missing.
let client = null;
const getClient = () => {
  if (!process.env.AI_API_KEY) throw new Error('AI_API_KEY is not configured');
  if (!client) client = new GoogleGenAI({ apiKey: process.env.AI_API_KEY });
  return client;
};

const statusOf = (err) => err?.status || Number(String(err?.message || '').match(/\b(404|429|500|503)\b/)?.[1]) || 0;
const is429 = (err) => statusOf(err) === 429;
const isTransient = (err) => [429, 500, 503].includes(statusOf(err));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Retries rate-limited / overloaded calls with exponential backoff.
const generateWithModel = async (model, request, retries = 3, delayMs = 2000) => {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await getClient().models.generateContent({ model, ...request });
      return response.text;
    } catch (err) {
      if (!isTransient(err) || attempt >= retries) throw err;
      console.warn(`Gemini ${statusOf(err)} on ${model} — retrying in ${delayMs}ms (attempt ${attempt}/${retries})`);
      await sleep(delayMs);
      delayMs *= 2;
    }
  }
};

const generateWithRetry = async (request) => {
  try {
    return await generateWithModel(MODEL, request);
  } catch (err) {
    const status = statusOf(err);
    if (FALLBACK_MODEL === MODEL || ![404, 500, 503].includes(status)) throw err;
    console.warn(`Gemini model ${MODEL} unavailable (${status}) — using fallback ${FALLBACK_MODEL}`);
    return generateWithModel(FALLBACK_MODEL, request, 2);
  }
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

module.exports = { generateReport, generateReply };
