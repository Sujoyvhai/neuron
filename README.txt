1. Install Node.js LTS from https://nodejs.org
2. In this folder run:  npm install
3. Then run:           npm run dev      (open the link shown, usually http://localhost:5173)
4. For hosting run:    npm run build    (upload the "dist" folder)

Hosted on Netlify
- The chat API (/api/chat, /api/test, /api/health) runs as a Netlify Function (netlify/functions/api.mts),
  so the live site works without running uvicorn. Leave "Backend URL" in Settings empty to use it.
- The local Ollama model only works with the Python backend on your own computer:
  cd backend, activate the venv, run  uvicorn main:app --port 8000, and set Backend URL to http://localhost:8000.
- Optional: set NEURON_API_KEY in the Netlify environment variables to require a backend API key.
