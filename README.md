# DeckToMemo ⚡

Turn complex pitch decks into structured VC investment memos instantly. 

DeckToMemo is a modular, client-side application that extracts text from pitch decks, analyzes financial projections, parses founder transcripts, and generates a comprehensive, multi-section investment memo using the LLM of your choice.

![App Screenshot](https://via.placeholder.com/800x400?text=DeckToMemo+Preview)

## ✨ Features

- **Client-Side File Parsing:** Extracts text from PDFs, PPTXs, CSVs, and Word Docs entirely in the browser. Your confidential pitch decks are never sent to a central server for processing.
- **"Bring Your Own Key" (BYOK) Architecture:** Not locked into a single AI provider. Choose between **Google Gemini**, **OpenAI (GPT-4o)**, or **OpenRouter** (Llama 3, Claude, etc.) directly in the Settings menu.
- **Sequential Memo Generation:** Generates the memo in logical steps to ensure high quality and prevent rate-limit crashes:
  1. Base Memo & Sector Analysis
  2. Market Research (TAM/SAM/SOM)
  3. Strategic SWOT Analysis
  4. Final Investment Recommendation
- **Enrichment Modules:**
  - *Financial Projections*: Upload Excel/CSV files to automatically generate ARR charts and burn analysis.
  - *Founder Transcripts*: Paste call transcripts to extract sentiment signals and red flags.
- **Persistent History:** Automatically saves generated memos to your browser's local storage for instant retrieval.
- **Instant PDF Export:** Export your generated memo to a clean, formatted PDF with one click.

## 🚀 Quick Start (Local Setup)

DeckToMemo is designed to run locally with zero build steps.

### Windows
1. Clone the repository: `git clone https://github.com/YOUR_USERNAME/DeckToMemo.git`
2. Open the folder and double-click `start.bat`.
3. The app will open at `http://localhost:8080`.
4. Click the **⚙️ Settings** button in the top right, select your preferred AI provider, and paste your API key.

### Mac/Linux (Using Python)
```bash
git clone https://github.com/YOUR_USERNAME/DeckToMemo.git
cd DeckToMemo
python -m http.server 8080
# Open http://localhost:8080 in your browser
```

## ☁️ Cloud Deployment (Vercel)

If you want to host this publicly and hide your API keys securely:
1. Fork this repository.
2. Import the project into [Vercel](https://vercel.com).
3. In your Vercel project settings, add the following Environment Variables depending on which provider you want to use:
   - `GEMINI_API_KEY`
   - `OPENAI_API_KEY`
   - `OPENROUTER_API_KEY`
4. The `api/generate.js` serverless function will automatically act as a secure proxy, hiding your keys from the frontend client.

## 🤝 Contributing

Contributions, issues, and feature requests are welcome! 
If you have an idea to improve the memo quality, add new file parsers, or support new AI providers:
1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📄 License

Distributed under the MIT License. See `LICENSE` for more information.

---
*Built for VC analysts, founders, and anyone tired of manually writing market sizing reports.*
