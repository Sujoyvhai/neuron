NEURON AI runs as one site on Netlify: the React frontend and the backend (netlify/functions/api.mts) deploy together.
The app calls the backend on the same site at /api/chat and /api/test, so nothing has to run on your computer.

Run it on your computer (frontend + backend together):
1. Install Node.js LTS from https://nodejs.org
2. In this folder run:  npm install
3. Then run:           npx netlify dev     (open the link shown, usually http://localhost:8888)

Frontend only:          npm run dev      (http://localhost:5173, no backend)

Optional environment variables (set them on Netlify for the deployed site):
- NEURON_API_KEY  If set, the backend only answers requests that send this key (enter it in Settings > Backend API key).
- OLLAMA_URL      If set, the fallback uses this Ollama server instead of the built-in AI.

The old Python backend in the "backend" folder still works for local use:
  cd backend && pip install -r requirements.txt && uvicorn main:app --port 8000
Then enter http://localhost:8000 as the Backend URL in Settings.
