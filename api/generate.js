export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { prompt, model, provider } = req.body;
  let apiKey = "";

  if (provider === "openai") apiKey = process.env.OPENAI_API_KEY;
  else if (provider === "openrouter") apiKey = process.env.OPENROUTER_API_KEY;
  else apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return res.status(500).json({ error: `API key not configured on Vercel for provider: ${provider}` });
  }

  if (!prompt || !model) {
    return res.status(400).json({ error: 'Missing prompt or model' });
  }

  let endpoint, headers, body;

  if (provider === "openai") {
    endpoint = "https://api.openai.com/v1/chat/completions";
    headers = { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` };
    body = JSON.stringify({
      model: model,
      messages: [{ role: "user", content: prompt + "\n\nCRITICAL: You must return valid JSON ONLY." }],
      temperature: 0.5,
      response_format: { type: "json_object" }
    });
  } else if (provider === "openrouter") {
    endpoint = "https://openrouter.ai/api/v1/chat/completions";
    headers = { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}`, "HTTP-Referer": "https://decktomemo.vercel.app", "X-Title": "DeckToMemo" };
    body = JSON.stringify({
      model: model,
      messages: [{ role: "user", content: prompt + "\n\nCRITICAL: You must return valid JSON ONLY." }],
      temperature: 0.5,
      response_format: { type: "json_object" }
    });
  } else {
    endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    headers = { "Content-Type": "application/json" };
    body = JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.5, maxOutputTokens: 1024, responseMimeType: "application/json" }
    });
  }

  try {
    const response = await fetch(endpoint, { method: "POST", headers, body });
    const data = await response.json();
    return res.status(response.status).json(data);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}
