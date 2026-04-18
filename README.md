# AudioConnect (Monorepo)

2 static users (`alice` and `bob`) can do one-to-one audio call using:
- Backend: Express.js + Socket.IO (signaling)
- Frontend: React + WebRTC audio
- Monorepo: single global `package.json` at root

## Structure

```txt
audioconnect/
  package.json  # one global package file
  apps/
    server/   # Express + Socket.IO signaling server
    client/   # React app for call UI + WebRTC logic
```

## Run

```bash
npm install
npm run dev
```

- React app: `http://localhost:5173`
- Signaling server: `http://localhost:3001`

## Test Call

1. Open `http://localhost:5173/?user=alice` in tab 1.
2. Open `http://localhost:5173/?user=bob` in tab 2.
3. Allow microphone permission in both tabs.
4. Click `Call` from one tab and `Accept` in the other.

## Notes

- Only 2 static users are supported: `alice`, `bob`.
- If same user is opened in another tab, old socket disconnects.
- This is signaling-only backend. Audio media flows peer-to-peer via WebRTC.
- Ngrok access is enabled via `vite.config.js` `server.allowedHosts` and Socket.IO proxy.
