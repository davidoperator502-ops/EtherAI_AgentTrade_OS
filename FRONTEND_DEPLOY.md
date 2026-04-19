# Frontend Deployment Guide

## Option 1: Vercel (Recommended)

### 1. Install Vercel CLI
```bash
npm i -g vercel
```

### 2. Configure Environment Variables in Vercel
Go to your Vercel project settings and add:
```
VITE_API_URL=http://localhost:3001
```

### 3. Deploy
```bash
cd frontend
vercel --prod
```

### 4. Update CORS in Backend
Add frontend URL to CORS configuration in `server.js`:
```javascript
app.use(cors({
  origin: ['http://localhost:8080', 'https://your-frontend.vercel.app']
}));
```

---

## Option 2: Netlify

### 1. Install Netlify CLI
```bash
npm i -g netlify-cli
```

### 2. Create netlify.toml
```toml
[build]
  command = "npm run build"
  publish = "dist"

[[redirects]]
  from = "/api/*"
  to = "https://your-backend.herokuapp.com/api/:splat"
  status = 200
```

### 3. Deploy
```bash
netlify deploy --prod
```

---

## Option 3: Build Only (for any hosting)

### Build the frontend
```bash
cd frontend
npm run build
```

The built files will be in `frontend/dist/`

---

## Current Configuration

| Setting | Value |
|---------|-------|
| Dev Server | http://localhost:8080 |
| API Proxy | http://localhost:3001 |
| Build Output | frontend/dist/ |

---

## To Update Backend CORS (Required)

Edit `backend/server.js` around line ~720:

```javascript
import cors from 'cors';

app.use(cors({
  origin: ['http://localhost:8080', 'https://your-frontend.vercel.app'],
  credentials: true
}));
```

Then restart the backend.
