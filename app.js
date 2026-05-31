/* ================================================
   DeckToMemo v3 — Application Logic
   Gemini AI-Powered Investment Memo Generator
   ================================================ */

// ============ FORCE HARD RESET ON NEXT LOAD ============
if (!localStorage.getItem("hard_reset_applied_v4")) {
  localStorage.clear();
  localStorage.setItem("hard_reset_applied_v4", "true");
  console.log("Hard reset applied: LocalStorage wiped clean.");
}

// ============ CONFIG ============
const MODEL_TIERS = {
  heavy:  ["gemini-1.5-flash"],
  medium: ["gemini-1.5-flash"],
  light:  ["gemini-1.5-flash"],
};
let tierModelIndex = { heavy: 0, medium: 0, light: 0 };
const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const MAX_RETRIES = 3;
const STORAGE_KEY = "decktomemo_history";
const API_KEY_STORAGE = "decktomemo_api_key";

// ============ STATE ============
let state = {
  id: null,
  companyName: "",
  deckText: "",
  documents: [],
  transcripts: [],
  projectionsText: "",
  projectionsFile: "",
  baseMemo: null,
  marketResearch: null,
  addressableMarket: null,
  swotAnalysis: null,
  investmentDecision: null,
  transcriptSignals: null,
  projectionAnalysis: null,
  chartData: null,
  memoVersions: [],
  runLog: [],
  createdAt: null,
  updatedAt: null,
};

let transcriptCounter = 1;
let documentCounter = 0;

// ============ LANDING PAGE ============
function enterTool() {
  const landing = document.getElementById("landing-page");
  const app = document.getElementById("main-app");
  landing.classList.add("exit");
  setTimeout(() => {
    landing.style.display = "none";
    app.style.display = "block";
    
    // Check if running locally (localhost or file system)
    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || window.location.protocol === 'file:';
    if (isLocal) {
      const key = getApiKey();
      if (!key) openApiKeyModal();
    } else {
      // If deployed on Vercel, hide API key button in nav
      const apiKeyBtn = document.querySelector('button[onclick="openApiKeyModal()"]');
      if (apiKeyBtn) apiKeyBtn.style.display = 'none';
    }
  }, 480);
}

// ============ INIT ============
document.addEventListener("DOMContentLoaded", () => {
  setupDropZone("deck-drop-zone", "deck-file-input", handleDeckFile);
  setupDropZone("proj-drop-zone", "proj-file-input", handleProjectionFile);
  setupDocDropZone();
  renderHistoryList();
  if (window.pdfjsLib && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  }
  // Attach transcript input listeners to initial textarea
  document.querySelectorAll(".transcript-text").forEach(t => {
    t.addEventListener("input", onTranscriptInput);
  });
});

function toggleInputSidebar() {
  const layout = document.querySelector(".two-col");
  if (layout) {
    layout.classList.toggle("sidebar-hidden");
  }
}

// ============ API KEY MANAGEMENT ============
const PROVIDER_STORAGE = "decktomemo_provider";
function getApiKey() { return localStorage.getItem(API_KEY_STORAGE) || ""; }
function getProvider() { return localStorage.getItem(PROVIDER_STORAGE) || "gemini"; }

function openApiKeyModal() {
  const modal = document.getElementById("api-key-modal");
  document.getElementById("inp-api-key").value = getApiKey() || "";
  const providerEl = document.getElementById("inp-api-provider");
  if (providerEl) providerEl.value = getProvider();
  modal.classList.add("open");
}

function closeApiKeyModal() {
  document.getElementById("api-key-modal").classList.remove("open");
}

function saveApiKey() {
  const key = document.getElementById("inp-api-key").value.trim();
  const providerEl = document.getElementById("inp-api-provider");
  const provider = providerEl ? providerEl.value : "gemini";
  if (!key) { alert("Please enter an API key."); return; }
  localStorage.setItem(API_KEY_STORAGE, key);
  localStorage.setItem(PROVIDER_STORAGE, provider);
  closeApiKeyModal();
  addLog(`API key saved for ${provider}`);
}

// ============ JSON REPAIR UTILITIES ============
function repairTruncatedJSON(str) {
  let stack = [];
  let inString = false;
  let escaped = false;
  let repaired = "";
  
  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    
    if (escaped) {
      escaped = false;
      repaired += char;
      continue;
    }
    
    if (char === '\\') {
      escaped = true;
      repaired += char;
      continue;
    }
    
    if (char === '"') {
      inString = !inString;
      repaired += char;
      continue;
    }
    
    if (!inString) {
      if (char === '{' || char === '[') {
        stack.push(char);
      } else if (char === '}') {
        if (stack.length && stack[stack.length - 1] === '{') {
          stack.pop();
        }
      } else if (char === ']') {
        if (stack.length && stack[stack.length - 1] === '[') {
          stack.pop();
        }
      }
    }
    
    repaired += char;
  }
  
  // If we ended while inside a string, close the string
  if (inString) {
    repaired += '"';
  }
  
  // Clean up trailing commas, colons, or whitespace before closing structures
  repaired = repaired.trim();
  while (repaired.endsWith(',') || repaired.endsWith(':') || repaired.endsWith('[')) {
    if (repaired.endsWith('[')) {
      repaired = repaired.slice(0, -1).trim();
      stack.pop();
    } else {
      repaired = repaired.slice(0, -1).trim();
    }
  }
  
  // Close any unclosed objects or arrays in reverse order
  while (stack.length > 0) {
    const openChar = stack.pop();
    if (openChar === '{') {
      repaired += '}';
    } else if (openChar === '[') {
      repaired += ']';
    }
  }
  
  return repaired;
}

function cleanAndRepairJSON(jsonString) {
  let cleaned = jsonString.trim();
  
  // Remove markdown code blocks if present
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\n?/i, "").replace(/\n?```$/, "").trim();
  }

  // Extract content starting from the first { or [ if there's leading conversational filler
  const firstBrace = cleaned.indexOf('{');
  const firstBracket = cleaned.indexOf('[');
  let startIndex = -1;
  if (firstBrace !== -1 && firstBracket !== -1) {
    startIndex = Math.min(firstBrace, firstBracket);
  } else if (firstBrace !== -1) {
    startIndex = firstBrace;
  } else if (firstBracket !== -1) {
    startIndex = firstBracket;
  }
  if (startIndex > 0) {
    cleaned = cleaned.substring(startIndex);
  }

  try {
    return JSON.parse(cleaned);
  } catch (initialError) {
    console.warn("[DeckToMemo] Standard JSON.parse failed, attempting repair...", initialError);
    
    // Attempt to repair truncated JSON
    try {
      const repaired = repairTruncatedJSON(cleaned);
      return JSON.parse(repaired);
    } catch (repairError) {
      console.error("[DeckToMemo] JSON repair failed:", repairError);
      throw initialError;
    }
  }
}

// ============ GEMINI API ============
function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

async function callGemini(prompt, tier = "heavy", retryCount = 0) {
  const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || window.location.protocol === 'file:';
  let apiKey = "";
  const provider = getProvider();
  
  if (isLocal) {
    apiKey = getApiKey();
    if (!apiKey) { openApiKeyModal(); throw new Error("API key not set"); }
  }

  let modelStr = "gemini-1.5-flash";
  if (provider === "openai") modelStr = "gpt-4o";
  if (provider === "openrouter") modelStr = "meta-llama/llama-3-8b-instruct"; // Solid default for OpenRouter free tier

  console.log(`[DeckToMemo] Provider: ${provider} | Model: ${modelStr} (attempt ${retryCount + 1})`);
  let response;

  if (isLocal) {
    let endpoint, headers, body;
    if (provider === "openai") {
      endpoint = "https://api.openai.com/v1/chat/completions";
      headers = {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      };
      body = JSON.stringify({
        model: modelStr,
        messages: [{ role: "user", content: prompt + "\n\nCRITICAL: You must return valid JSON ONLY." }],
        temperature: 0.5,
        response_format: { type: "json_object" }
      });
    } else if (provider === "openrouter") {
      endpoint = "https://openrouter.ai/api/v1/chat/completions";
      headers = {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
        "HTTP-Referer": window.location.href,
        "X-Title": "DeckToMemo"
      };
      body = JSON.stringify({
        model: modelStr,
        messages: [{ role: "user", content: prompt + "\n\nCRITICAL: You must return valid JSON ONLY." }],
        temperature: 0.5,
        response_format: { type: "json_object" }
      });
    } else {
      // Gemini
      endpoint = `${GEMINI_BASE}/${modelStr}:generateContent?key=${apiKey}`;
      headers = { "Content-Type": "application/json" };
      body = JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.5, maxOutputTokens: 1024, responseMimeType: "application/json" }
      });
    }

    response = await fetch(endpoint, { method: "POST", headers, body });
  } else {
    response = await fetch('/api/generate', {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, model: modelStr, provider }),
    });
  }

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    const errMsg = err.error?.message || err.message || `API error: ${response.status}`;
    console.error(`[DeckToMemo] API Error — Status: ${response.status} | Provider: ${provider} | Message: ${errMsg}`);
    if (response.status === 429 && retryCount < MAX_RETRIES) {
      const jitter = Math.random() * 1500;
      const waitMs = Math.min(15000, (2 + 3 * retryCount) * 1000) + jitter;
      updateLoadingStatus(`Rate limited — retrying in ${(waitMs / 1000).toFixed(1)}s...`);
      await sleep(waitMs);
      return callGemini(prompt, tier, retryCount + 1);
    }
    throw new Error(`[${response.status}] ${errMsg}`);
  }

  const data = await response.json();
  let text = "";
  if (provider === "openai" || provider === "openrouter") {
    text = data.choices?.[0]?.message?.content;
  } else {
    text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  }
  
  if (!text) throw new Error(`Empty response from ${provider}`);
  return cleanAndRepairJSON(text);
}

function showQuotaExhaustedModal() {
  let modal = document.getElementById("quota-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "quota-modal";
    modal.className = "modal-overlay";
    modal.innerHTML = `
      <div class="modal modal-danger">
        <h2>⚠️ API Quota Exceeded</h2>
        <p>The AI service limit has been reached. All available models have been tried.</p>
        <p style="opacity:0.7; font-size:0.9em;">This usually resets after a few minutes. Please wait and try again, or check your API plan limits.</p>
        <div class="btn-row" style="margin-top: 1.5rem;">
          <button class="btn btn-primary" onclick="document.getElementById('quota-modal').classList.remove('open')">Got it</button>
        </div>
      </div>
    `;
    document.getElementById("main-app").appendChild(modal);
  }
  modal.classList.add("open");
}

function showLoading(elementId) {
  document.getElementById(elementId).innerHTML = `
    <div class="loading-indicator"><div class="spinner"></div> Generating AI analysis…</div>
    <div class="shimmer wide"></div><div class="shimmer medium"></div>
    <div class="shimmer short"></div><div class="shimmer wide tall"></div>
  `;
}

function showError(elementId, error) {
  document.getElementById(elementId).innerHTML = `<p style="color:var(--danger);font-weight:600;">❌ Error: ${error}</p>`;
}

function updateLoadingStatus(message) {
  document.querySelectorAll(".loading-indicator").forEach(el => {
    el.innerHTML = `<div class="spinner"></div> ${message}`;
  });
}

// ============ FILE HANDLING ============
function setupDropZone(zoneId, inputId, handler) {
  const zone = document.getElementById(zoneId);
  const input = document.getElementById(inputId);
  if (!zone || !input) return;
  ["dragenter", "dragover", "dragleave", "drop"].forEach(ev => {
    zone.addEventListener(ev, e => { e.preventDefault(); e.stopPropagation(); });
  });
  ["dragenter", "dragover"].forEach(ev => zone.addEventListener(ev, () => zone.classList.add("dragover")));
  ["dragleave", "drop"].forEach(ev => zone.addEventListener(ev, () => zone.classList.remove("dragover")));
  zone.addEventListener("drop", e => { if (e.dataTransfer.files.length && handler) handler(e.dataTransfer.files[0]); });
  input.addEventListener("change", function() { if (this.files.length && handler) handler(this.files[0]); });
}

function setupDocDropZone() {
  const zone = document.getElementById("doc-drop-zone-small");
  const input = document.getElementById("doc-file-input");
  if (!zone || !input) return;
  ["dragenter", "dragover", "dragleave", "drop"].forEach(ev => {
    zone.addEventListener(ev, e => { e.preventDefault(); e.stopPropagation(); });
  });
  ["dragenter", "dragover"].forEach(ev => zone.addEventListener(ev, () => zone.classList.add("dragover")));
  ["dragleave", "drop"].forEach(ev => zone.addEventListener(ev, () => zone.classList.remove("dragover")));
  zone.addEventListener("drop", e => {
    if (e.dataTransfer.files.length) handleDocUpload(e.dataTransfer.files[0]);
  });
  input.addEventListener("change", function() {
    if (this.files.length) handleDocUpload(this.files[0]);
  });
}

async function handleDocUpload(file) {
  if (!file) return;
  const badge = document.getElementById("doc-file-badge");
  const nameEl = document.getElementById("doc-file-badge-name");
  if (!badge || !nameEl) return;

  nameEl.textContent = `Reading ${file.name}... ⏳`;
  badge.classList.add("has-file");

  try {
    const text = await extractFileText(file);
    documentCounter++;

    const ext = file.name.split(".").pop().toLowerCase();
    let type = "Document";
    if (ext === "pdf") type = "PDF Document";
    else if (["xlsx", "xls", "csv"].includes(ext)) type = "Data Sheet";
    else if (["pptx", "ppt"].includes(ext)) type = "Slide Deck";
    else if (["docx", "doc"].includes(ext)) type = "Word Document";
    else if (["txt", "md"].includes(ext)) type = "Text Document";

    state.documents.push({ id: documentCounter, name: file.name, type, description: type, text });
    addLog(`Document added: ${file.name} (${type})`);
    renderDocumentList();
    autoSave();
    updateFloaterState();
  } catch (err) {
    alert("Error reading file: " + err.message);
  } finally {
    badge.classList.remove("has-file");
    nameEl.textContent = "Drop files or click to browse";
    const fileInput = document.getElementById("doc-file-input");
    if (fileInput) fileInput.value = "";
  }
}

async function extractFileText(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf")) return await extractPDFText(file);
  if (name.endsWith(".txt") || name.endsWith(".md") || name.endsWith(".csv")) return await extractPlainText(file);
  if (name.endsWith(".pptx")) return await extractPPTXText(file);
  if (name.endsWith(".xlsx") || name.endsWith(".xls")) return await extractExcelText(file);
  if (name.endsWith(".docx")) return await extractDOCXText(file);
  if (name.endsWith(".ppt") || name.endsWith(".doc")) return `[Legacy format (.${name.split('.').pop()}) — please convert to modern format (.pptx, .docx) for text extraction]`;
  throw new Error("Unsupported file type: " + file.name);
}

async function extractPlainText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => resolve(e.target.result);
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsText(file);
  });
}

async function extractPDFText(file) {
  if (!window.pdfjsLib) throw new Error("PDF.js not loaded");
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  let text = "";
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    text += content.items.map(item => item.str).join(" ") + "\n\n";
  }
  return text;
}

async function extractPPTXText(file) {
  if (!window.JSZip) throw new Error("JSZip not loaded");
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  let text = "";
  const slideFiles = Object.keys(zip.files).filter(f => f.match(/ppt\/slides\/slide\d+\.xml/)).sort();
  for (const sf of slideFiles) {
    const xml = await zip.files[sf].async("text");
    const matches = xml.match(/<a:t>(.*?)<\/a:t>/g);
    if (matches)    text += matches.map(m => m.replace(/<\/?a:t>/g, "")).join(" ") + "\n\n";
  }
  return text;
}

async function extractDOCXText(file) {
  if (!window.JSZip) throw new Error("JSZip not loaded");
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  let text = "";
  if (zip.files["word/document.xml"]) {
    const xml = await zip.files["word/document.xml"].async("text");
    const matches = xml.match(/<w:t[^>]*>(.*?)<\/w:t>/g);
    if (matches) text += matches.map(m => m.replace(/<[^>]+>/g, "")).join(" ");
  }
  return text;
}

async function extractExcelText(file) {
  if (!window.XLSX) throw new Error("SheetJS not loaded");
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
  let text = "";
  for (const sheetName of workbook.SheetNames) {
    let csv = XLSX.utils.sheet_to_csv(workbook.Sheets[sheetName]);
    
    // Clean up empty rows and redundant empty columns
    csv = csv.split("\n")
      .map(line => line.trim())
      .filter(line => {
        // Remove lines that are entirely empty or consist only of commas/whitespace
        return line.replace(/[,;\s]+/g, "").length > 0;
      })
      .join("\n");
      
    text += `--- Sheet: ${sheetName} ---\n${csv}\n\n`;
  }
  return text;
}

// ============ DECK MANAGEMENT ============
async function handleDeckFile(file) {
  const statusEl = document.getElementById("deck-file-status");
  statusEl.style.display = "flex";
  statusEl.innerHTML = `⏳ Extracting text from ${file.name}...`;
  try {
    const text = await extractFileText(file);
    if (!text || text.trim().length < 20) throw new Error("Could not extract meaningful text.");
    statusEl.innerHTML = `✅ Extracted ${text.length} chars from <strong>${file.name}</strong>`;
    state.deckText = text;
    document.getElementById("inp-deck").value = text;
    detectCompanyName(text);
    addLog(`Pitch deck uploaded: ${file.name}`);
    autoSave();
    updateFloaterState();
  } catch (err) {
    statusEl.innerHTML = `❌ Error: ${err.message}`;
  }
}

function detectCompanyName(text) {
  const nameMatch = text.match(/(?:company|startup|name)\s*[:—–\-]\s*(.+)/i);
  if (nameMatch) {
    state.companyName = nameMatch[1].replace(/\s*[-—–]\s*(pitch|series|seed|deck).*/i, "").trim();
  } else {
    const firstLine = text.split("\n").map(l => l.trim()).find(l => l.length > 2);
    if (firstLine) state.companyName = firstLine.replace(/\s*[-—–]\s*(pitch|series|seed|deck).*/i, "").trim();
  }
  const parsedStatus = document.getElementById("deck-parsed-status");
  parsedStatus.style.display = "block";
  parsedStatus.innerHTML = `<span class="tag tag-green">✓ ${state.companyName || "Company"} detected</span>`;
}

// ============ DOCUMENT MANAGEMENT ============

function removeDocument(id) {
  state.documents = state.documents.filter(d => d.id !== id);
  renderDocumentList();
  addLog("Document removed");
  autoSave();
  updateFloaterState();
}

function renderDocumentList() {
  const el = document.getElementById("doc-list");

  if (state.documents.length === 0) {
    el.innerHTML = "";
    return;
  }

  el.innerHTML = state.documents.map(d => `
    <div class="doc-item">
      <span class="doc-item-name">📄 ${d.name}</span>
      <span class="tag tag-purple doc-item-type">${d.type}</span>
      <button class="btn-icon" onclick="removeDocument(${d.id})" title="Remove">✕</button>
    </div>
  `).join("");

}

// ============ TRANSCRIPT MANAGEMENT ============
function addTranscript() {
  transcriptCounter++;
  const container = document.getElementById("transcript-entries");
  const div = document.createElement("div");
  div.className = "transcript-entry";
  div.dataset.id = transcriptCounter;
  div.innerHTML = `
    <div class="transcript-header">
      <input type="text" placeholder="Call label" class="transcript-label" value="Call #${transcriptCounter}">
      <button class="btn-icon" onclick="removeTranscript(${transcriptCounter})" title="Remove">✕</button>
    </div>
    <textarea rows="6" placeholder="Paste transcript here…" class="transcript-text"></textarea>
  `;
  container.appendChild(div);
  // Attach input listener for the new textarea
  div.querySelector(".transcript-text").addEventListener("input", onTranscriptInput);
}

function removeTranscript(id) {
  const el = document.querySelector(`.transcript-entry[data-id="${id}"]`);
  if (el) el.remove();
  if (document.querySelectorAll(".transcript-entry").length === 0) addTranscript();
}

function gatherTranscripts() {
  const entries = document.querySelectorAll(".transcript-entry");
  const transcripts = [];
  entries.forEach(entry => {
    const label = entry.querySelector(".transcript-label").value.trim() || "Call";
    const text = entry.querySelector(".transcript-text").value.trim();
    if (text) transcripts.push({ id: parseInt(entry.dataset.id), label, text });
  });
  return transcripts;
}

// ============ PROJECTION MANAGEMENT ============
async function handleProjectionFile(file) {
  const statusEl = document.getElementById("proj-file-status");
  statusEl.style.display = "flex";
  statusEl.innerHTML = `⏳ Reading ${file.name}...`;
  try {
    const text = await extractFileText(file);
    if (!text || text.trim().length < 5) throw new Error("Could not extract data from file.");
    state.projectionsText = text;
    state.projectionsFile = file.name;
    statusEl.innerHTML = `✅ Loaded <strong>${file.name}</strong>`;
    const btnAnalyze = document.getElementById("btn-analyze-proj");
    if (btnAnalyze) btnAnalyze.disabled = false;
    addLog(`Projections uploaded: ${file.name}`);
    autoSave();
    updateOptionalActionRows();
  } catch (err) {
    statusEl.innerHTML = `❌ Error: ${err.message}`;
  }
}

// ============ VERSION SNAPSHOT SYSTEM ============
function snapshotVersion(label) {
  const versionId = "v_" + Date.now();
  state.memoVersions.push({
    versionId,
    label,
    timestamp: new Date().toISOString(),
    snapshot: {
      baseMemo: state.baseMemo ? JSON.parse(JSON.stringify(state.baseMemo)) : null,
      marketResearch: state.marketResearch ? JSON.parse(JSON.stringify(state.marketResearch)) : null,
      addressableMarket: state.addressableMarket ? JSON.parse(JSON.stringify(state.addressableMarket)) : null,
      swotAnalysis: state.swotAnalysis ? JSON.parse(JSON.stringify(state.swotAnalysis)) : null,
      investmentDecision: state.investmentDecision ? JSON.parse(JSON.stringify(state.investmentDecision)) : null,
      transcriptSignals: state.transcriptSignals ? JSON.parse(JSON.stringify(state.transcriptSignals)) : null,
      projectionAnalysis: state.projectionAnalysis ? JSON.parse(JSON.stringify(state.projectionAnalysis)) : null,
      chartData: state.chartData ? JSON.parse(JSON.stringify(state.chartData)) : null,
    }
  });
  return versionId;
}

function restoreVersion(versionId) {
  const entry = state.memoVersions.find(v => v.versionId === versionId);
  if (!entry) return;
  const { snapshot } = entry;
  state.baseMemo = snapshot.baseMemo;
  state.marketResearch = snapshot.marketResearch;
  state.addressableMarket = snapshot.addressableMarket;
  state.swotAnalysis = snapshot.swotAnalysis;
  state.investmentDecision = snapshot.investmentDecision;
  state.transcriptSignals = snapshot.transcriptSignals;
  state.projectionAnalysis = snapshot.projectionAnalysis;
  state.chartData = snapshot.chartData;
  if (state.baseMemo) renderBaseMemo();
  if (state.marketResearch) renderMarketResearch();
  if (state.addressableMarket) renderAddressableMarket();
  if (state.swotAnalysis) renderSwotAnalysis();
  if (state.investmentDecision) renderInvestmentDecision();
  if (state.transcriptSignals) renderTranscriptSignals();
  if (state.projectionAnalysis) renderProjectionAnalysis();
  addLog(`✦ Restored to version: "${entry.label}"`);
  autoSave();
}

// ============ STATUS BANNER HELPERS ============
function showStatusBanner(label, step, totalSteps, progress) {
  const banner = document.getElementById("gen-status-banner");
  const labelEl = document.getElementById("gen-status-label");
  const stepEl = document.getElementById("gen-status-step");
  const fillEl = document.getElementById("gen-progress-fill");
  banner.style.display = "block";
  labelEl.textContent = label;
  stepEl.textContent = totalSteps > 1 ? `Step ${step} of ${totalSteps}` : "";
  fillEl.style.width = progress + "%";
}

function hideStatusBanner() {
  const banner = document.getElementById("gen-status-banner");
  if (banner) banner.style.display = "none";
}

function updateFloaterState() {
  const dot = document.getElementById("floater-dot");
  const label = document.getElementById("floater-readiness-label");
  if (!dot || !label) return;
  const hasDeck = !!(state.deckText || document.getElementById("inp-deck")?.value?.trim());
  const extras = [];
  if (state.projectionsText) extras.push("projections");
  const transcripts = gatherTranscripts();
  if (transcripts.length) extras.push(`${transcripts.length} transcript${transcripts.length > 1 ? "s" : ""}`);
  if (state.documents.length) extras.push(`${state.documents.length} doc${state.documents.length > 1 ? "s" : ""}`);

  dot.className = "floater-dot" + (hasDeck ? " ready" : "");
  if (hasDeck) {
    label.className = "floater-readiness-label ready";
    label.textContent = extras.length
      ? `Deck + ${extras.join(" + ")} ready`
      : "Deck ready – click to generate";
  } else {
    label.className = "floater-readiness-label";
    label.textContent = "Upload a deck to begin";
  }
}

function setGenerateButtonState(generating) {
  const btn = document.getElementById("btn-generate-memo");
  const dot = document.getElementById("floater-dot");
  const label = document.getElementById("floater-readiness-label");
  if (!btn) return;
  btn.disabled = generating;
  if (generating) {
    btn.classList.add("generating");
    btn.querySelector(".floater-btn-icon").textContent = "⏳";
    btn.querySelector(".floater-btn-label").textContent = "Generating…";
    btn.querySelector(".floater-btn-arrow").style.display = "none";
    if (dot) { dot.className = "floater-dot generating"; }
    if (label) { label.className = "floater-readiness-label generating"; label.textContent = "AI is working…"; }
  } else {
    btn.classList.remove("generating");
    const arrow = btn.querySelector(".floater-btn-arrow");
    if (arrow) arrow.style.display = "";
    updateGenerateButton();
    updateFloaterState();
  }
}

// ============ MEMO GENERATION (Two-Pass: Core → Enrichment) ============
async function generateFullMemo() {
  let deckText = state.deckText || document.getElementById("inp-deck").value.trim();
  if (!deckText) { alert("Please upload or paste a pitch deck first."); return; }
  state.deckText = deckText;
  if (!state.companyName) detectCompanyName(deckText);

  const docContext = state.documents.map(d => `[Document: ${d.type} — ${d.description}]\n${d.text}`).join("\n\n");
  const transcripts = gatherTranscripts();
  state.transcripts = transcripts;

  const hasTranscripts = transcripts.length > 0;
  const hasProjections = !!state.projectionsText;
  const hasEnrichment = hasTranscripts || hasProjections;
  const totalSteps = hasEnrichment ? 2 : 1;

  if (state.baseMemo) snapshotVersion("Before re-generation");

  // Show loading on all core cards
  ["out-base-content","out-market-content","out-tam-content","out-swot-content","out-decision-content"].forEach(showLoading);

  setGenerateButtonState(true);
  showStatusBanner("Generating core memo…", 1, totalSteps, 15);
  addLog(`Generating memo from deck${hasTranscripts ? ` + ${transcripts.length} transcript(s)` : ""}${hasProjections ? " + projections" : ""}…`);

  try {
    let baseMemoSuccess = false;

    // ── Start calls sequentially to respect free tier rate limits ──
    try {
      const res1 = await callGemini(buildCoreBasePrompt(deckText, docContext), "heavy");
      if (res1.companyName) state.companyName = res1.companyName;
      state.baseMemo = res1.baseMemo;
      state.addressableMarket = res1.addressableMarket;
      renderBaseMemo();
      renderAddressableMarket();
      flashCard("out-base");
      flashCard("out-tam");

      const parsedStatus = document.getElementById("deck-parsed-status");
      if (parsedStatus) {
        parsedStatus.style.display = "block";
        parsedStatus.innerHTML = `<span class="tag tag-green">✓ ${state.companyName} — ${res1.sector || "Tech"}</span>`;
      }
      baseMemoSuccess = true;
    } catch (err) {
      console.error("Error generating base memo:", err);
      showError("out-base-content", err.message);
      showError("out-tam-content", err.message);
    }

    try {
      await sleep(2000); // Breathe before next call
      const res2 = await callGemini(buildCoreMarketResearchPrompt(deckText, docContext), "heavy");
      state.marketResearch = res2.marketResearch;
      renderMarketResearch();
      flashCard("out-market");
    } catch (err) {
      console.error("Error generating market research:", err);
      showError("out-market-content", err.message);
    }

    try {
      await sleep(2000); // Breathe before next call
      const res3 = await callGemini(buildCoreStrategicPrompt(deckText, docContext), "heavy");
      state.swotAnalysis = res3.swotAnalysis;
      state.investmentDecision = res3.investmentDecision;
      renderSwotAnalysis();
      renderInvestmentDecision();
      flashCard("out-swot");
      flashCard("out-decision");
    } catch (err) {
      console.error("Error generating SWOT/Decision:", err);
      showError("out-swot-content", err.message);
      showError("out-decision-content", err.message);
    }

    showStatusBanner("Core memo ready ✓", 1, totalSteps, 55);

    // ── CALL 2: Enrichment (projections + transcripts if present) ──
    if (hasEnrichment && baseMemoSuccess) {
      const transcriptContext = transcripts.map(t => `[${t.label}]\n${t.text}`).join("\n\n");
      if (hasTranscripts) showLoading("out-transcript-content");
      if (hasProjections) showLoading("out-projections-content");

      showStatusBanner(
        hasTranscripts && hasProjections
          ? "Analyzing projections & transcript signals…"
          : hasProjections ? "Analyzing financial projections…" : "Extracting transcript signals…",
        2, 2, 65
      );

      const enrichPrompt = buildEnrichmentPrompt(transcriptContext, hasTranscripts, hasProjections);
      await sleep(2000); // Breathe before enrichment call
      const enrichment = await callGemini(enrichPrompt, "heavy");

      if (enrichment.transcriptSignals) {
        state.transcriptSignals = enrichment.transcriptSignals;
        renderTranscriptSignals();
      }
      if (enrichment.projectionAnalysis) {
        state.projectionAnalysis = enrichment.projectionAnalysis;
        state.chartData = enrichment.chartData || null;
        renderProjectionAnalysis();
      }
      showStatusBanner("Analysis complete ✓", 2, 2, 100);
    }

    renderDocumentList();
    const vid = snapshotVersion("Memo Generated");
    addLog(`Full memo generated for ${state.companyName}`, vid);
    autoSave();
    updateGenerateButton();
    updateOptionalActionRows();
    setTimeout(hideStatusBanner, 2000);

  } catch (err) {
    console.error(err);
    if (!state.baseMemo) showError("out-base-content", err.message);
    if (!state.marketResearch) showError("out-market-content", err.message);
    if (!state.addressableMarket) showError("out-tam-content", err.message);
    if (!state.swotAnalysis) showError("out-swot-content", err.message);
    if (!state.investmentDecision) showError("out-decision-content", err.message);
    hideStatusBanner();
  } finally {
    setGenerateButtonState(false);
  }
}

// ── STANDALONE: Analyze Projections Only ──
async function analyzeProjectionsOnly() {
  if (!state.baseMemo) { alert("Generate a base memo first."); return; }
  if (!state.projectionsText) { alert("No projections uploaded."); return; }

  const btn = document.getElementById("btn-analyze-proj");
  if (btn) btn.disabled = true;
  showLoading("out-projections-content");
  showStatusBanner("Analyzing financial projections…", 1, 1, 30);
  snapshotVersion("Before Projection Re-analysis");

  try {
    const prompt = buildProjectionPrompt();
    const result = await callGemini(prompt, "medium");
    if (result.projectionAnalysis) {
      state.projectionAnalysis = result.projectionAnalysis;
      state.chartData = result.chartData || null;
      renderProjectionAnalysis();
    }
    showStatusBanner("Projection analysis added ✓", 1, 1, 100);
    const vid = snapshotVersion("Projections Analyzed");
    addLog("Projection analysis updated", vid);
    autoSave();
    setTimeout(hideStatusBanner, 2000);
  } catch (err) {
    showError("out-projections-content", err.message);
    hideStatusBanner();
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ── STANDALONE: Analyze Transcripts Only ──
async function analyzeTranscriptsOnly() {
  if (!state.baseMemo) { alert("Generate a base memo first."); return; }
  const transcripts = gatherTranscripts();
  if (!transcripts.length) { alert("No transcript text found."); return; }

  const btn = document.getElementById("btn-analyze-transcripts");
  if (btn) btn.disabled = true;
  showLoading("out-transcript-content");
  showStatusBanner("Extracting transcript signals…", 1, 1, 30);
  snapshotVersion("Before Transcript Re-analysis");
  state.transcripts = transcripts;

  try {
    const transcriptContext = transcripts.map(t => `[${t.label}]\n${t.text}`).join("\n\n");
    const prompt = buildTranscriptPrompt(transcriptContext);
    const result = await callGemini(prompt, "medium");
    if (result.transcriptSignals) {
      state.transcriptSignals = result.transcriptSignals;
      renderTranscriptSignals();
    }
    showStatusBanner("Transcript signals added ✓", 1, 1, 100);
    const vid = snapshotVersion("Transcripts Analyzed");
    addLog("Transcript signals updated", vid);
    autoSave();
    setTimeout(hideStatusBanner, 2000);
  } catch (err) {
    showError("out-transcript-content", err.message);
    hideStatusBanner();
  } finally {
    if (btn) btn.disabled = false;
  }
}

// Show/hide the standalone action rows based on current state
function updateOptionalActionRows() {
  const projRow = document.getElementById("proj-action-row");
  const transcriptRow = document.getElementById("transcript-action-row");
  if (projRow) {
    projRow.style.display = (state.projectionsText && state.baseMemo) ? "flex" : "none";
  }
  if (transcriptRow) {
    const hasText = !!document.querySelector(".transcript-text")?.value?.trim();
    transcriptRow.style.display = (hasText && state.baseMemo) ? "flex" : "none";
  }
}

function onTranscriptInput() {
  updateOptionalActionRows();
}

function updateGenerateButton() {
  const btn = document.getElementById("btn-generate-memo");
  if (!btn) return;
  const icon = btn.querySelector(".floater-btn-icon");
  const lbl = btn.querySelector(".floater-btn-label");
  if (icon) icon.textContent = state.baseMemo ? "🔄" : "🧠";
  if (lbl) lbl.textContent = state.baseMemo ? "Regenerate Memo" : "Generate Memo";
  updateFloaterState();
}

// ── PROMPT BUILDERS ──
function buildCoreBasePrompt(deckText, docContext) {
  return `You are an elite investment analyst at a top-tier VC firm. Produce a comprehensive, research-backed investment memo.
Understand the currency used by the startup from the pitch deck and use it throughout. ALWAYS keep TAM, SAM, SOM in USD ($).

=== PITCH DECK ===
${deckText}
${docContext ? `\n=== SUPPORTING DOCUMENTS ===\n${docContext}` : ""}

Respond with ONLY valid JSON (no markdown fences):
{
  "companyName": "string",
  "sector": "string",
  "baseMemo": {
    "summary": "2-3 sentence executive summary",
    "whyInteresting": "1-2 paragraphs",
    "strengths": ["3-5 strengths"],
    "risks": ["3-5 risks"],
    "competitionAnalysis": "Competitive landscape paragraph",
    "moat": "strong OR emerging OR weak",
    "moatExplanation": "1-2 sentences",
    "diligenceQuestions": ["5 due diligence questions"]
  },
  "addressableMarket": {
    "tamValue": "$X", "tamReasoning": "Must calculate explicitly.",
    "samValue": "$X", "samReasoning": "Must calculate explicitly.",
    "somValue": "$X", "somReasoning": "Must calculate explicitly.",
    "growthTrajectory": "string"
  }
}`;
}

function buildCoreMarketResearchPrompt(deckText, docContext) {
  return `You are an elite VC investment analyst. Perform thorough market research for the startup sector identified in the pitch deck.
ONLY use legitimate sources (industry reports, VC memos) from the last 3 years. Include citations.

=== PITCH DECK ===
${deckText}
${docContext ? `\n=== SUPPORTING DOCUMENTS ===\n${docContext}` : ""}

Respond with ONLY valid JSON (no markdown fences):
{
  "marketResearch": {
    "industryOverview": "2-3 paragraph overview",
    "keyTrends": ["4-5 major trends"],
    "regulatoryLandscape": "Regulatory environment",
    "recentDevelopments": ["3-4 notable developments"],
    "sourcesAndMethodology": ["Citations — max 3 years old"]
  }
}`;
}

function buildCoreStrategicPrompt(deckText, docContext) {
  return `You are an elite investment analyst at a top-tier VC firm. Formulate a SWOT analysis and an investment recommendation for the startup described in the pitch deck.

=== PITCH DECK ===
${deckText}
${docContext ? `\n=== SUPPORTING DOCUMENTS ===\n${docContext}` : ""}

Respond with ONLY valid JSON (no markdown fences):
{
  "swotAnalysis": {
    "strengths": ["3-4 strengths"],
    "weaknesses": ["3-4 weaknesses"],
    "opportunities": ["3-4 opportunities"],
    "threats": ["3-4 threats"]
  },
  "investmentDecision": {
    "decision": "INVEST or WATCH or DO NOT INVEST. Use WATCH when there is genuine potential but insufficient evidence to commit — this is the correct verdict for most early-stage companies. Use INVEST only when team, market, traction, and moat are all clearly compelling. Use DO NOT INVEST when there are fundamental structural problems.",
    "confidenceLevel": "High or Medium or Low",
    "logicalBasis": "3-5 paragraphs grounding the verdict in specific evidence from the deck",
    "keyFactors": ["4-6 decisive factors that drove the verdict"]
  }
}`;
}

function buildEnrichmentPrompt(transcriptContext, hasTranscripts, hasProjections) {
  const baseSummary = state.baseMemo?.summary || "";
  const companyName = state.companyName || "the company";
  return `You are an elite VC analyst. You have already generated a base investment memo for ${companyName}.
Base memo summary: "${baseSummary}"

${hasTranscripts ? `=== CALL TRANSCRIPTS ===\n${transcriptContext}\n` : ""}
${hasProjections ? `=== FINANCIAL PROJECTIONS ===\n${state.projectionsText}\n` : ""}

${hasProjections ? "For chartData, provide EXACT raw numbers (e.g. 1500000 for 1.5M)." : ""}

Respond with ONLY valid JSON (no markdown fences):
{${hasTranscripts ? `
  "transcriptSignals": {
    "keyClaims": ["Key claims with quotes"],
    "redFlags": ["Red flags with specifics"],
    "evidenceGaps": ["Topics not covered"],
    "founderAssessment": "2-paragraph assessment"
  }${hasProjections ? "," : ""}` : ""}${hasProjections ? `
  "projectionAnalysis": {
    "growthSummary": "string",
    "flags": ["specific concerns"],
    "observations": ["key observations"],
    "revenueAssessment": "string",
    "burnAnalysis": "Burn rate and runway analysis",
    "unitEconomics": "Unit economics if available"
  },
  "chartData": {
    "currencySymbol": "$",
    "labels": ["Year 1","Year 2","Year 3","Year 4","Year 5"],
    "revenue": [0,0,0,0,0],
    "burn": [0,0,0,0,0]
  }` : ""}
}`;
}

function buildProjectionPrompt() {
  const companyName = state.companyName || "the company";
  const baseSummary = state.baseMemo?.summary || "";
  return `You are an elite VC analyst reviewing financial projections for ${companyName}.
Base memo summary: "${baseSummary}"

=== FINANCIAL PROJECTIONS ===
${state.projectionsText}

Provide EXACT raw numbers for chartData (e.g. 1500000 for 1.5M).
Respond with ONLY valid JSON (no markdown fences):
{
  "projectionAnalysis": {
    "growthSummary": "string",
    "flags": ["specific concerns"],
    "observations": ["key observations"],
    "revenueAssessment": "string",
    "burnAnalysis": "Burn rate and runway analysis",
    "unitEconomics": "Unit economics if available"
  },
  "chartData": {
    "currencySymbol": "$",
    "labels": ["Year 1","Year 2","Year 3","Year 4","Year 5"],
    "revenue": [0,0,0,0,0],
    "burn": [0,0,0,0,0]
  }
}`;
}

function buildTranscriptPrompt(transcriptContext) {
  const companyName = state.companyName || "the company";
  const baseSummary = state.baseMemo?.summary || "";
  return `You are an elite VC analyst reviewing founder call transcripts for ${companyName}.
Base memo summary: "${baseSummary}"

=== CALL TRANSCRIPTS ===
${transcriptContext}

Respond with ONLY valid JSON (no markdown fences):
{
  "transcriptSignals": {
    "keyClaims": ["Key claims with quotes"],
    "redFlags": ["Red flags with specifics"],
    "evidenceGaps": ["Topics not covered"],
    "founderAssessment": "2-paragraph assessment"
  }
}`;
}

// ============ CHAT REFINEMENT (Smart — sends only relevant sections) ============
const SECTION_KEYWORDS = {
  baseMemo: ["memo", "summary", "executive", "strength", "risk", "competition", "competitive", "moat", "diligence", "question", "interesting"],
  marketResearch: ["market research", "industry", "trend", "regulatory", "regulation", "development", "source", "methodology", "citation"],
  addressableMarket: ["tam", "sam", "som", "addressable", "market size", "sizing", "growth trajectory"],
  swotAnalysis: ["swot", "strength", "weakness", "opportunity", "threat"],
  investmentDecision: ["decision", "invest", "recommendation", "verdict", "confidence", "factor"],
  transcriptSignals: ["transcript", "founder", "claim", "red flag", "evidence", "assessment", "call"],
  projectionAnalysis: ["projection", "financial", "revenue", "burn", "growth", "unit economics", "runway"],
  chartData: ["chart", "graph", "visualization"],
};

function detectRelevantSections(userInput) {
  const lower = userInput.toLowerCase();
  const relevant = new Set();
  for (const [section, keywords] of Object.entries(SECTION_KEYWORDS)) {
    for (const kw of keywords) {
      if (lower.includes(kw)) { relevant.add(section); break; }
    }
  }
  if (relevant.size === 0 || lower.includes("everything") || lower.includes("entire memo")) return null;
  relevant.add("baseMemo");
  relevant.add("investmentDecision");
  return relevant;
}

async function refineWithChat() {
  const input = document.getElementById("chat-refine-input").value.trim();
  if (!input) return;
  if (!state.baseMemo) { alert("Please generate a memo first."); return; }

  snapshotVersion("Before Chat Refinement");
  document.getElementById("btn-chat-send").disabled = true;
  const originalInput = input;
  document.getElementById("chat-refine-input").value = "";

  const relevantSections = detectRelevantSections(originalInput);
  const statePayload = {};
  const sectionMap = {
    baseMemo: state.baseMemo, marketResearch: state.marketResearch,
    addressableMarket: state.addressableMarket, swotAnalysis: state.swotAnalysis,
    investmentDecision: state.investmentDecision, transcriptSignals: state.transcriptSignals,
    projectionAnalysis: state.projectionAnalysis, chartData: state.chartData,
  };

  if (relevantSections === null) {
    for (const [key, val] of Object.entries(sectionMap)) { if (val) statePayload[key] = val; }
  } else {
    for (const section of relevantSections) { if (sectionMap[section]) statePayload[section] = sectionMap[section]; }
  }

  const sectionsIncluded = Object.keys(statePayload);
  console.log(`[DeckToMemo] Chat refinement \u2014 sending ${sectionsIncluded.length} section(s): ${sectionsIncluded.join(", ")}`);

  const sectionToElement = {
    baseMemo: "out-base-content", marketResearch: "out-market-content",
    addressableMarket: "out-tam-content", swotAnalysis: "out-swot-content",
    investmentDecision: "out-decision-content", transcriptSignals: "out-transcript-content",
    projectionAnalysis: "out-projections-content",
  };
  for (const section of sectionsIncluded) { if (sectionToElement[section]) showLoading(sectionToElement[section]); }

  const currentStateStr = JSON.stringify(statePayload, null, 2);
  const prompt = `You are an elite VC analyst. The user has provided feedback to refine specific parts of an existing investment memo.
  
=== CURRENT MEMO SECTIONS (only the relevant ones) ===
${currentStateStr}

=== USER FEEDBACK / INSTRUCTIONS ===
${originalInput}

Update ONLY the sections that need changes based on the feedback. Return the full updated objects for changed sections, set unchanged sections to null. Respond with JSON:
{
  "updatedBaseMemo": null,
  "updatedMarketResearch": null,
  "updatedAddressableMarket": null,
  "updatedSwot": null,
  "updatedDecision": null,
  "updatedTranscriptSignals": null,
  "updatedProjectionAnalysis": null,
  "updatedChartData": null
}`;

  try {
    const result = await callGemini(prompt, "light");
    if (result.updatedBaseMemo && Object.keys(result.updatedBaseMemo).length > 0) state.baseMemo = result.updatedBaseMemo;
    if (result.updatedMarketResearch && Object.keys(result.updatedMarketResearch).length > 0) state.marketResearch = result.updatedMarketResearch;
    if (result.updatedAddressableMarket && Object.keys(result.updatedAddressableMarket).length > 0) state.addressableMarket = result.updatedAddressableMarket;
    if (result.updatedSwot && Object.keys(result.updatedSwot).length > 0) state.swotAnalysis = result.updatedSwot;
    if (result.updatedDecision && Object.keys(result.updatedDecision).length > 0) state.investmentDecision = result.updatedDecision;
    if (result.updatedTranscriptSignals && Object.keys(result.updatedTranscriptSignals).length > 0) state.transcriptSignals = result.updatedTranscriptSignals;
    if (result.updatedProjectionAnalysis && Object.keys(result.updatedProjectionAnalysis).length > 0) state.projectionAnalysis = result.updatedProjectionAnalysis;
    if (result.updatedChartData && Object.keys(result.updatedChartData).length > 0) state.chartData = result.updatedChartData;

    renderBaseMemo(); renderMarketResearch(); renderAddressableMarket();
    renderSwotAnalysis(); renderInvestmentDecision();
    if (state.transcriptSignals) renderTranscriptSignals();
    if (state.projectionAnalysis) renderProjectionAnalysis();

    const shortFeedback = originalInput.length > 30 ? originalInput.substring(0, 30) + "..." : originalInput;
    const vid = snapshotVersion("Refined via Chat");
    addLog(`Memo refined with feedback: "${shortFeedback}"`, vid);

    const sectionToCard = { baseMemo: "out-base", marketResearch: "out-market", addressableMarket: "out-tam", swotAnalysis: "out-swot", investmentDecision: "out-decision" };
    for (const section of sectionsIncluded) { if (sectionToCard[section]) flashCard(sectionToCard[section]); }
    autoSave();
  } catch (err) {
    alert("Error applying refinement: " + err.message);
    renderBaseMemo(); renderMarketResearch(); renderAddressableMarket();
    renderSwotAnalysis(); renderInvestmentDecision();
    if (state.transcriptSignals) renderTranscriptSignals();
    if (state.projectionAnalysis) renderProjectionAnalysis();
  } finally {
    document.getElementById("btn-chat-send").disabled = false;
  }
}

// ============ RENDERING FUNCTIONS ============
function safe(arr) { return Array.isArray(arr) ? arr : []; }

function flashCard(id) {
  const el = document.getElementById(id);
  el.classList.add("active", "fade-in");
  setTimeout(() => el.classList.remove("active", "fade-in"), 1500);
}

function moatTag(moat) {
  if (!moat) return "";
  const m = moat.toLowerCase();
  if (m.includes("strong")) return '<span class="tag tag-green">🟢 Strong Moat</span>';
  if (m.includes("emerging")) return '<span class="tag tag-yellow">🟡 Emerging Moat</span>';
  return '<span class="tag tag-red">🔴 Weak Moat</span>';
}

// ---- Base Memo ----
function highlightData(text) {
  if (typeof text !== "string" || !text) return text || "";
  return text.replace(/(\$\d+(?:,\d{3})*(?:\.\d+)?(?:M|B|K|m|b|k)?|\b\d+(?:,\d{3})*(?:\.\d+)?%|\b20[1-3]\d\b|\b\d+(?:\.\d+)?[xX]\b)/g, '<span class="highlight-data">$1</span>');
}

function renderBaseMemo() {
  if (!state.baseMemo) return;
  const m = state.baseMemo;
  document.getElementById("out-base-content").innerHTML = `
    <div class="memo-section">
      <h3>Executive Summary</h3>
      <p>${highlightData(m.summary)}</p>
    </div>
    <div class="memo-section">
      <h3>Why This Is Interesting</h3>
      <p>${highlightData(m.whyInteresting)}</p>
    </div>
    <div class="memo-section">
      <h3>Strengths</h3>
      <ul class="memo-list strengths-list">
        ${safe(m.strengths).map(s => `<li><span class="li-icon">✅</span><span>${highlightData(s)}</span></li>`).join("")}
      </ul>
    </div>
    <div class="memo-section">
      <h3>Risks</h3>
      <ul class="memo-list risks-list">
        ${safe(m.risks).map(r => `<li><span class="li-icon">⚠️</span><span>${highlightData(r)}</span></li>`).join("")}
      </ul>
    </div>
    <div class="memo-section">
      <h3>Competitive Landscape</h3>
      <p>${highlightData(m.competitionAnalysis)}</p>
    </div>
    <div class="memo-section">
      <h3>Moat Assessment</h3>
      <p>${moatTag(m.moat)} ${highlightData(m.moatExplanation)}</p>
    </div>
    <div class="memo-section">
      <h3>Due Diligence Questions</h3>
      <ul class="memo-list diligence-list">
        ${safe(m.diligenceQuestions).map(q => `<li><span class="li-icon">❓</span><span>${highlightData(q)}</span></li>`).join("")}
      </ul>
    </div>
  `;
}

// ---- Market Research ----
function renderMarketResearch() {
  if (!state.marketResearch) return;
  const mr = state.marketResearch;
  document.getElementById("out-market-content").innerHTML = `
    <div class="memo-section">
      <h3>Industry Overview</h3>
      <p>${highlightData((mr.industryOverview || "").replace(/\n/g, "</p><p>"))}</p>
    </div>
    <div class="memo-section">
      <h3>Key Market Trends</h3>
      <ul class="memo-list trends-list">
        ${safe(mr.keyTrends).map(t => `<li><span class="li-icon">📈</span><span>${highlightData(t)}</span></li>`).join("")}
      </ul>
    </div>
    <div class="memo-section">
      <h3>Regulatory Landscape</h3>
      <p>${highlightData(mr.regulatoryLandscape)}</p>
    </div>
    <div class="memo-section">
      <h3>Recent Developments</h3>
      <ul class="memo-list developments-list">
        ${safe(mr.recentDevelopments).map(d => `<li><span class="li-icon">📰</span><span>${highlightData(d)}</span></li>`).join("")}
      </ul>
    </div>
    ${mr.sourcesAndMethodology && mr.sourcesAndMethodology.length > 0 ? `
    <div class="memo-section">
      <h3>Sources & Methodology</h3>
      <ul class="memo-list">
        ${safe(mr.sourcesAndMethodology).map(s => `<li><span class="li-icon">🔗</span><span>${highlightData(s)}</span></li>`).join("")}
      </ul>
    </div>` : ""}
  `;
  flashCard("out-market");
}

// ---- Addressable Market ----
function renderAddressableMarket() {
  if (!state.addressableMarket) return;
  const am = state.addressableMarket;
  document.getElementById("out-tam-content").innerHTML = `
    <div class="market-funnel">
      <div class="funnel-tier tam">
        <div>
          <div class="funnel-label">TAM — Total Addressable Market</div>
          <div class="funnel-desc">${am.tamReasoning || ""}</div>
        </div>
        <div class="funnel-value">${am.tamValue || "—"}</div>
      </div>
      <div class="funnel-tier sam">
        <div>
          <div class="funnel-label">SAM — Serviceable Addressable Market</div>
          <div class="funnel-desc">${am.samReasoning || ""}</div>
        </div>
        <div class="funnel-value">${am.samValue || "—"}</div>
      </div>
      <div class="funnel-tier som">
        <div>
          <div class="funnel-label">SOM — Serviceable Obtainable Market</div>
          <div class="funnel-desc">${am.somReasoning || ""}</div>
        </div>
        <div class="funnel-value">${am.somValue || "—"}</div>
      </div>
    </div>
    <div class="memo-section" style="margin-top:12px;">
      <h3>Growth Trajectory</h3>
      <p>${am.growthTrajectory || ""}</p>
    </div>
  `;
  flashCard("out-tam");
}

// ---- SWOT ----
function renderSwotAnalysis() {
  if (!state.swotAnalysis) return;
  const sw = state.swotAnalysis;
  document.getElementById("out-swot-content").innerHTML = `
    <div class="swot-grid">
      <div class="swot-quadrant swot-strengths">
        <h4>💪 Strengths</h4>
        <ul>${safe(sw.strengths).map(s => `<li>${highlightData(s)}</li>`).join("")}</ul>
      </div>
      <div class="swot-quadrant swot-weaknesses">
        <h4>⚠️ Weaknesses</h4>
        <ul>${safe(sw.weaknesses).map(w => `<li>${highlightData(w)}</li>`).join("")}</ul>
      </div>
      <div class="swot-quadrant swot-opportunities">
        <h4>🌟 Opportunities</h4>
        <ul>${safe(sw.opportunities).map(o => `<li>${highlightData(o)}</li>`).join("")}</ul>
      </div>
      <div class="swot-quadrant swot-threats">
        <h4>🔴 Threats</h4>
        <ul>${safe(sw.threats).map(t => `<li>${highlightData(t)}</li>`).join("")}</ul>
      </div>
    </div>
  `;
  flashCard("out-swot");
}

// ---- Investment Decision ----
function renderInvestmentDecision() {
  if (!state.investmentDecision) return;
  const d = state.investmentDecision;
  const upper = (d.decision || "").toUpperCase();
  const isInvest = upper.includes("INVEST") && !upper.includes("DO NOT") && !upper.includes("WATCH");
  const isWatch  = upper.includes("WATCH");
  const cls  = isInvest ? "invest" : isWatch ? "watch" : "pass";
  const icon = isInvest ? "✅" : isWatch ? "👀" : "❌";
  document.getElementById("out-decision-content").innerHTML = `
    <div class="decision-card ${cls}">
      <div class="decision-verdict">${icon} ${d.decision}</div>
      <div class="decision-confidence">Confidence: ${d.confidenceLevel || "Medium"}</div>
    </div>
    <div class="decision-basis">
      <h3>Logical Basis</h3>
      <p>${highlightData((d.logicalBasis || "").replace(/\n/g, "</p><p>"))}</p>
    </div>
    <div class="decision-factors">
      <h4>Key Factors</h4>
      <ul class="memo-list">
        ${safe(d.keyFactors).map(f => `<li><span class="li-icon">→</span><span>${highlightData(f)}</span></li>`).join("")}
      </ul>
    </div>
  `;
  flashCard("out-decision");
}

// ---- Transcript Signals ----
function renderTranscriptSignals() {
  if (!state.transcriptSignals) return;
  const ts = state.transcriptSignals;
  document.getElementById("out-transcript-content").innerHTML = `
    <div class="memo-section">
      <h3>Key Founder Claims</h3>
      ${safe(ts.keyClaims).map(c => `
        <div class="claim-item">
          <div class="claim-item-inner">${highlightData(c)}</div>
        </div>
      `).join("")}
    </div>
    <div class="memo-section">
      <h3>Red Flags</h3>
      ${safe(ts.redFlags).map(r => `
        <div class="flag-item">
          <span>🔴</span><span>${highlightData(r)}</span>
        </div>
      `).join("")}
    </div>
    <div class="memo-section">
      <h3>Evidence Gaps</h3>
      ${safe(ts.evidenceGaps).map(g => `
        <div class="gap-item">
          <span>🟡</span><span>${highlightData(g)}</span>
        </div>
      `).join("")}
    </div>
    ${ts.founderAssessment ? `
    <div class="memo-section">
      <h3>Founder Assessment</h3>
      <p>${highlightData((ts.founderAssessment || "").replace(/\n/g, "</p><p>"))}</p>
    </div>` : ""}
  `;
  flashCard("out-transcript");
}

// ---- Projection Analysis ----
let projectionChartInstance = null;

function renderProjectionAnalysis() {
  if (!state.projectionAnalysis) return;
  const pa = state.projectionAnalysis;
  let html = `
    <div class="memo-section">
      <h3>Growth Summary</h3>
      <p>${highlightData(pa.growthSummary)}</p>
    </div>
  `;

  if (state.chartData && state.chartData.labels && state.chartData.labels.length > 0) {
    html += `
      <div class="chart-container">
        <canvas id="projectionChartCanvas"></canvas>
      </div>
    `;
  }

  html += `
    <div class="memo-section">
      <h3>Red Flags</h3>
      ${safe(pa.flags).map(f => `<div class="flag-item"><span>🔴</span><span>${highlightData(f)}</span></div>`).join("")}
    </div>
    <div class="memo-section">
      <h3>Key Observations</h3>
      <ul class="memo-list">
        ${safe(pa.observations).map(o => `<li><span class="li-icon">📊</span><span>${highlightData(o)}</span></li>`).join("")}
      </ul>
    </div>
    ${pa.revenueAssessment ? `<div class="memo-section"><h3>Revenue Assessment</h3><p>${highlightData(pa.revenueAssessment)}</p></div>` : ""}
    ${pa.burnAnalysis ? `<div class="memo-section"><h3>Burn Analysis</h3><p>${highlightData(pa.burnAnalysis)}</p></div>` : ""}
    ${pa.unitEconomics ? `<div class="memo-section"><h3>Unit Economics</h3><p>${highlightData(pa.unitEconomics)}</p></div>` : ""}
  `;

  document.getElementById("out-projections-content").innerHTML = html;
  flashCard("out-projections");

  if (state.chartData && state.chartData.labels && state.chartData.labels.length > 0) {
    drawProjectionChart(state.chartData);
  }
}

function drawProjectionChart(data) {
  const ctx = document.getElementById('projectionChartCanvas');
  if (!ctx) return;
  
  if (projectionChartInstance) {
    projectionChartInstance.destroy();
  }
  
  const currencySymbol = data.currencySymbol || '$';

  projectionChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: data.labels,
      datasets: [
        {
          label: 'Revenue',
          data: data.revenue,
          borderColor: '#10b981',
          backgroundColor: 'rgba(16, 185, 129, 0.1)',
          borderWidth: 2,
          tension: 0.3,
          fill: true
        },
        {
          label: 'Burn / Expenses',
          data: data.burn,
          borderColor: '#ef4444',
          backgroundColor: 'rgba(239, 68, 68, 0.1)',
          borderWidth: 2,
          tension: 0.3,
          fill: true
        }
      ]
    },
    options: {
      responsive: true,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'top' },
        tooltip: {
          callbacks: {
            label: function(context) {
              let label = context.dataset.label || '';
              if (label) label += ': ';
              if (context.parsed.y !== null) {
                label += currencySymbol + Intl.NumberFormat('en-US', { notation: 'compact' }).format(context.parsed.y);
              }
              return label;
            }
          }
        }
      },
      scales: {
        x: { grid: { display: false } },
        y: {
          ticks: {
            callback: function(value) {
              return currencySymbol + Intl.NumberFormat('en-US', { notation: 'compact' }).format(value);
            }
          }
        }
      }
    }
  });
}

// ============ RUN LOG ============
function addLog(message, versionId = null) {
  const now = new Date();
  const time = now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
  state.runLog.push({ time, message, timestamp: now.toISOString(), versionId });
  renderLog();
  updateGenerateButton();
}

function renderLog() {
  const el = document.getElementById("out-log-content");
  if (state.runLog.length === 0) {
    el.innerHTML = '<p class="placeholder">Actions and changes will be logged here.</p>';
    return;
  }
  const reversedLogs = state.runLog.slice().reverse();
  el.innerHTML = reversedLogs.map((log, index) => {
    const isCurrent = index === 0;
    const versionClass = isCurrent ? "active-version" : "older-version";
    return `
    <div class="log-item ${versionClass}">
      <div class="log-item-left">
        <span class="log-timestamp">${log.time}</span>
        <span class="log-message">${log.message}</span>
      </div>
      ${log.versionId && !isCurrent ? `<button class="log-restore-btn" onclick="restoreVersion('${log.versionId}')">↩ Restore</button>` : ""}
    </div>
    `;
  }).join("");
}

// ============ HISTORY SYSTEM ============
function getHistory() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); }
  catch { return {}; }
}

function autoSave() {
  if (!state.companyName) return;
  const history = getHistory();
  const id = state.id || state.companyName.toLowerCase().replace(/\s+/g, "_") + "_" + Date.now();
  state.id = id;
  state.updatedAt = new Date().toISOString();
  if (!state.createdAt) state.createdAt = state.updatedAt;

  let status = "draft";
  if (state.baseMemo && (state.transcriptSignals || state.projectionAnalysis)) status = "complete";
  else if (state.baseMemo) status = "in-progress";

  history[id] = {
    id, companyName: state.companyName, status,
    createdAt: state.createdAt, updatedAt: state.updatedAt,
    sourcesCount: 1 + state.documents.length + (state.transcripts?.length || 0) + (state.projectionsText ? 1 : 0),
    state: { ...state },
  };

  localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
  renderHistoryList();
}

function loadStartup(id) {
  const history = getHistory();
  const entry = history[id];
  if (!entry) return;

  state = { ...entry.state };
  if (!state.memoVersions) state.memoVersions = [];

  if (state.deckText) document.getElementById("inp-deck").value = state.deckText;

  const parsedStatus = document.getElementById("deck-parsed-status");
  if (state.companyName) {
    parsedStatus.style.display = "block";
    parsedStatus.innerHTML = `<span class="tag tag-green">✓ ${state.companyName}</span>`;
  }

  if (state.deckText) {
    const deckStatus = document.getElementById("deck-file-status");
    deckStatus.style.display = "flex";
    deckStatus.textContent = "✅ Deck loaded from history";
  }

  if (state.projectionsFile) {
    const projStatus = document.getElementById("proj-file-status");
    projStatus.style.display = "flex";
    projStatus.innerHTML = `✅ <strong>${state.projectionsFile}</strong>`;
  }

  documentCounter = state.documents.reduce((max, d) => Math.max(max, d.id), 0);
  renderDocumentList();

  const container = document.getElementById("transcript-entries");
  container.innerHTML = "";
  if (state.transcripts && state.transcripts.length > 0) {
    state.transcripts.forEach(t => {
      const div = document.createElement("div");
      div.className = "transcript-entry";
      div.dataset.id = t.id;
      div.innerHTML = `
        <div class="transcript-header">
          <input type="text" class="transcript-label" value="${t.label}">
          <button class="btn-icon" onclick="removeTranscript(${t.id})" title="Remove">✕</button>
        </div>
        <textarea rows="6" class="transcript-text">${t.text}</textarea>
      `;
      container.appendChild(div);
    });
    transcriptCounter = state.transcripts.reduce((max, t) => Math.max(max, t.id), 0);
  } else {
    transcriptCounter = 0;
    addTranscript();
  }

  if (state.baseMemo) renderBaseMemo();
  if (state.marketResearch) renderMarketResearch();
  if (state.addressableMarket) renderAddressableMarket();
  if (state.swotAnalysis) renderSwotAnalysis();
  if (state.investmentDecision) renderInvestmentDecision();
  if (state.transcriptSignals) renderTranscriptSignals();
  if (state.projectionAnalysis) renderProjectionAnalysis();
  renderLog();

  addLog(`Loaded startup: ${state.companyName}`);
  renderHistoryList(); // re-render to highlight active
  updateGenerateButton();
  toggleHistory();
}

function deleteStartup(id, event) {
  event.stopPropagation();
  if (!confirm("Delete this startup from history?")) return;
  const history = getHistory();
  delete history[id];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
  renderHistoryList();
}

function newStartup() {
  autoSave(); // save current before resetting
  hardReset();
  toggleHistory();
}

function hardReset() {
  state = {
    id: null, companyName: "", deckText: "", documents: [], transcripts: [],
    projectionsText: "", projectionsFile: "",
    baseMemo: null, marketResearch: null, addressableMarket: null,
    swotAnalysis: null, investmentDecision: null, transcriptSignals: null,
    projectionAnalysis: null, memoVersions: [], runLog: [], createdAt: null, updatedAt: null,
  };

  document.getElementById("inp-deck").value = "";
  document.getElementById("deck-file-status").style.display = "none";
  document.getElementById("deck-parsed-status").style.display = "none";
  document.getElementById("proj-file-status").style.display = "none";
  document.getElementById("doc-list").innerHTML = "";
  document.getElementById("doc-file-badge").classList.remove("has-file");
  document.getElementById("doc-file-badge-name").textContent = "Drop or click to upload (PPT, Excel, PDF)";

  const container = document.getElementById("transcript-entries");
  container.innerHTML = "";
  transcriptCounter = 0;
  addTranscript();

  document.getElementById("out-base-content").innerHTML = '<p class="placeholder">Upload a pitch deck and click <strong>Generate Memo</strong> to begin.</p>';
  document.getElementById("out-market-content").innerHTML = '<p class="placeholder">Market research will be generated from AI analysis of the company\'s sector.</p>';
  document.getElementById("out-tam-content").innerHTML = '<p class="placeholder">Market sizing will appear after memo generation.</p>';
  document.getElementById("out-swot-content").innerHTML = '<p class="placeholder">SWOT analysis will be derived from all available inputs.</p>';
  document.getElementById("out-decision-content").innerHTML = '<p class="placeholder">A binary invest / don\'t invest recommendation with logical basis.</p>';
  document.getElementById("out-transcript-content").innerHTML = '<p class="placeholder">Refine with founder call transcripts to see signals.</p>';
  document.getElementById("out-projections-content").innerHTML = '<p class="placeholder">Upload projections to see financial analysis.</p>';
  document.getElementById("out-log-content").innerHTML = '<p class="placeholder">Actions and changes will be logged here.</p>';

  renderHistoryList();
}

function toggleHistory() {
  document.getElementById("history-sidebar").classList.toggle("open");
  document.getElementById("sidebar-overlay").classList.toggle("open");
}

function renderHistoryList() {
  const el = document.getElementById("history-list");
  if (!el) return;
  const history = getHistory();
  const entries = Object.values(history).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));

  if (entries.length === 0) {
    el.innerHTML = '<div class="history-empty">No startups yet.<br>Upload a pitch deck to begin.</div>';
    return;
  }

  el.innerHTML = entries.map(entry => {
    const date = new Date(entry.updatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    const isActive = state.id === entry.id;
    return `
      <div class="history-item ${isActive ? "active" : ""}" onclick="loadStartup('${entry.id}')">
        <div class="history-name">${entry.companyName}</div>
        <div class="history-meta">
          <span><span class="history-status ${entry.status}"></span>${entry.status}</span>
          <span>${entry.sourcesCount || 1} source${entry.sourcesCount > 1 ? "s" : ""}</span>
          <span>${date}</span>
        </div>
        <div class="history-item-actions">
          <button class="btn btn-sm btn-ghost" onclick="deleteStartup('${entry.id}', event)">🗑️ Delete</button>
        </div>
      </div>
    `;
  }).join("");
}

function filterHistory() {
  const query = document.getElementById("history-search").value.toLowerCase();
  document.querySelectorAll(".history-item").forEach(item => {
    const name = item.querySelector(".history-name").textContent.toLowerCase();
    item.style.display = name.includes(query) ? "" : "none";
  });
}

// ============ RESET ============
function resetAll() {
  document.getElementById("reset-modal").classList.add("open");
}

function closeResetModal() {
  document.getElementById("reset-modal").classList.remove("open");
}

function confirmReset() {
  closeResetModal();
  // Close sidebar if open, without toggling
  const sidebar = document.getElementById("history-sidebar");
  const overlay = document.getElementById("sidebar-overlay");
  if (sidebar.classList.contains("open")) {
    sidebar.classList.remove("open");
    overlay.classList.remove("open");
  }
  hardReset();
}

// ============ PDF DOWNLOAD ============
function downloadPDF() {
  const element = document.querySelector('.panel-right');
  const opt = {
    margin:       0.5,
    filename:     `${state.companyName ? state.companyName.replace(/\\s+/g, '_') : 'Investment'}_Memo.pdf`,
    image:        { type: 'jpeg', quality: 0.98 },
    html2canvas:  { scale: 2, useCORS: true },
    jsPDF:        { unit: 'in', format: 'letter', orientation: 'portrait' }
  };
  html2pdf().set(opt).from(element).save();
}
