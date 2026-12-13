# TouristGuardian: Smart Tourist Safety & Incident Response

A full-stack tourist safety platform built for **Smart India Hackathon (SIH) 2025**. Tourists register through a mobile app after a live face check, get a blockchain-backed digital ID, and share their GPS location. Authorities get a web dashboard with a live map, SOS alerts, geofenced risk zones, ML-based safety scores and anomaly detection, and one-click e-FIR generation.

**Problem it solves:** in remote or high-risk regions (the sample data covers Delhi and North-East India, including Kaziranga, Majuli and the Assam-Meghalaya border), police and tourism departments have no single, tamper-proof view of who is travelling where. When a tourist gets lost, strays into a restricted zone or raises an SOS, response is slow. TouristGuardian gives each visitor a verifiable ID and gives responders real-time location, risk context and an audit trail.

![Version](https://img.shields.io/badge/version-1.0.0-blue)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![Node.js](https://img.shields.io/badge/Node.js-Express-339933?logo=node.js&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-47A248?logo=mongodb&logoColor=white)
![Solidity](https://img.shields.io/badge/Solidity-0.8.19-363636?logo=solidity&logoColor=white)
![Truffle](https://img.shields.io/badge/Truffle-Ganache-5E464D?logo=truffle&logoColor=white)
![Expo](https://img.shields.io/badge/Expo-SDK%2053-000020?logo=expo&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-ML%20service-009688?logo=fastapi&logoColor=white)
![LightGBM](https://img.shields.io/badge/LightGBM-safety%20score-9ACD32)

## Table of Contents

- [Features](#features)
- [Demo / Screenshots](#demo--screenshots)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Installation & Setup](#installation--setup)
- [Usage](#usage)
- [API Documentation](#api-documentation)
- [Testing](#testing)
- [Deployment](#deployment)
- [Contributing](#contributing)
- [Roadmap / Future Improvements](#roadmap--future-improvements)
- [License](#license)
- [Contact / Author](#contact--author)

## Features

### Tourist identity and registration
- **Face verification before registration:** the mobile app captures a live photo, the backend proxies it to a face-verification service (`/api/face/verify`), and registration is refused without a successful check.
- **On-chain digital ID:** the `TouristRegistry` Solidity contract stores each tourist's ID, wallet, trip window and SOS state, and emits events for registration, location updates, SOS and deletion. Aadhaar/passport numbers and emergency contacts are stored only as SHA-256 hashes in the on-chain payload.
- **Wallet pool:** a pool of HD wallets derived from a Ganache mnemonic is assigned to tourists for the length of their trip and released when it ends, with an admin page to inspect and release wallets.
- **Transaction queue with retries:** registration, SOS, e-FIR and trip-end transactions go through a queue with retry and backoff, so the app keeps working when the chain is down. A temporary ID is issued and synced later, and a banner shows blockchain status.

### Monitoring and response
- **Live map:** Leaflet map of tourist positions and SOS markers, updated over a WebSocket (`/ws`).
- **SOS:** triggered from the app, broadcast instantly to dashboards, persisted in MongoDB and written to the chain; admins can resolve it.
- **Geofencing:** circular and polygon risk zones with risk levels (seeded samples include a restricted area, a national-park buffer, a border area and a flood-prone area). Location updates are checked against zones and raise geofence alerts. Admins can create, edit, toggle and delete zones on a map.
- **Anomaly detection:** server-side detection of GPS dropout, long inactivity, route deviation, speed anomalies and location anomalies, with severity and confidence.
- **e-FIR:** generates an electronic First Information Report (`EFIR-<timestamp>-<id>`) from a tourist's last known location, with status tracking. Nearby police stations are served from MongoDB.
- **IoT simulation:** a server-side simulator moves demo tourists along routes (5 s ticks by default) to exercise the map and alerts without real devices.

### Dashboards and app
- **Admin dashboard** (React): overview, map, analytics (Recharts KPIs and timelines), wallet pool, transaction queue and risk zones, plus a tourist detail modal.
- **Role-based access:** JWT login for `admin`, `police` and `tourismDept` roles, with role checks on PII and admin endpoints, and an audit log of registrations, SOS events, wallet releases and PII access.
- **Multilingual UI:** English plus 12 Indian languages (Hindi, Tamil, Punjabi, Telugu, Kannada, Assamese, Bengali, Manipuri, Bodo, Khasi, Mizo, Nyishi).
- **Mobile app** (Expo): registration with face capture, live map with zones and SOS, ML safety status, and nearby attractions, restaurants and hotels from the OpenStreetMap Overpass API.

### ML service (`ml/`)
- Synthetic data generator for tourist trajectories with injected route deviations, sudden dropouts and prolonged inactivity.
- **Safety score:** LightGBM regressor producing a 0-100 score with a safety band and input-based explanations (for example `high_area_risk`, `off_itinerary`).
- **Anomaly model:** Isolation Forest and One-Class SVM combined with rules, producing info / warn / critical alerts.
- FastAPI inference service that trains the models on first start if they are missing. The backend proxies it at `/api/ml/*`.

#### Results (from `ml/models/training_metrics.json`)

Trained on synthetic data: 1,000 tourists, 87,315 events (61,521 train / 13,218 validation / 12,576 test).

| Safety score model | RMSE | MAE | R² |
|--------------------|------|-----|----|
| Train | 4.92 | 3.92 | 0.936 |
| Validation | 5.04 | 4.01 | 0.933 |
| Test | 5.03 | 4.00 | 0.936 |

The anomaly models were fit with a 10% outlier ratio. Because the data is synthetic, these numbers show that the pipeline works end to end, not how it would perform in the field.

## Demo / Screenshots

No screenshots or demo link are in the repository yet. Suggested additions:

- `docs/admin-dashboard.png`: overview and live map
- `docs/risk-zones.png`: the geofence editor
- `docs/mobile-registration.png`: face verification and registration in the app

## Tech Stack

| Layer | Technologies |
|-------|--------------|
| **Frontend** | React 18 (Create React App), Tailwind CSS, Leaflet / react-leaflet, Recharts, Lucide React (web); Expo SDK 53, React Native 0.79, React Navigation, react-native-maps, expo-camera, expo-location, expo-notifications (mobile) |
| **Backend** | Node.js, Express 4, `ws` WebSocket server, ethers.js 6, jsonwebtoken, node-cron, axios |
| **Database** | MongoDB (Atlas or local) via Mongoose 8 |
| **Blockchain** | Solidity 0.8.19, Truffle, Ganache (local chain, chain ID 1337, port 8545) |
| **ML / AI** | Python, FastAPI, Uvicorn, LightGBM, scikit-learn, pandas, NumPy, SHAP, joblib |
| **Tools & DevOps** | concurrently, nodemon, PowerShell diagnostic script; no CI or containers |

## Project Structure

```
tourist-guardian/
├── backend/                 # Express API, WebSocket server, background services
│   ├── server.js            # Routes, schemas, startup
│   ├── routes/geoFencing.js # /api/geofencing zone and alert routes
│   ├── services/            # walletPool, txQueue, anomalyDetector, geoFencingService,
│   │                        # iotSimulation, simulationEngine, recommendationsService, blockchainStatus
│   ├── middleware/          # JWT/role auth, audit logging
│   ├── models/              # EFIR, GeofenceAlert, PoliceStation, zone
│   ├── data/sampleZones.js  # Seed risk zones
│   └── scripts/             # Alert cleanup
├── frontend/                # React admin dashboard and registration page
│   └── src/
│       ├── components/      # AdminDashboard, TouristMap, AnalyticsDashboard, RiskZoneMap, ...
│       ├── pages/           # AdminWalletPool, AdminTxQueue, AdminRiskZones
│       ├── services/        # websocket, ML and language services
│       └── contexts/        # Language context
├── mobile/                  # Expo app (registration, map, recommendations)
├── contracts/               # TouristRegistry.sol
├── migrations/              # Truffle migration
├── blockchain/              # ethers deploy script, BlockchainService (utils.js), deployment.json
├── ml/                      # data_generator.py, model_training.py, service.py, data/, models/
├── scripts/                 # Dependency install, DB cleanup, ML service launchers
├── truffle-config.js        # Truffle network (127.0.0.1:8545) and compiler settings
├── start.js                 # Starts the services together
└── RECOMMENDATIONS_SETUP.md # Notes on the recommendations feature
```

## Installation & Setup

### Prerequisites
- Node.js 16+ and npm 8+
- MongoDB (Atlas or local)
- Ganache v7+ and Truffle: `npm i -g ganache truffle`
- Python 3.9+ for the ML service
- Expo Go on a phone, or an Android/iOS emulator, for the mobile app
- A face-verification service that accepts a `live_file` image upload (configured by URL)

### 1. Clone and install

```bash
git clone https://github.com/simran-kalkeri/tourist-guardian.git
cd tourist-guardian

npm install
cd backend && npm install && cd ..
cd frontend && npm install && cd ..
cd blockchain && npm install && cd ..
cd mobile && npm install && cd ..
pip install -r ml/requirements.txt
```

`node scripts/install-dependencies.js` installs the Node packages in one step.

### 2. Start a local chain

```bash
ganache --wallet.totalAccounts 10 --chain.chainId 1337 --port 8545 --host 127.0.0.1
```

Pass a fixed `--wallet.mnemonic` so addresses stay the same across restarts, and use the same mnemonic for `GANACHE_MNEMONIC` below. Never use a Ganache mnemonic outside local development.

### 3. Compile and deploy the contract

```bash
npm run compile              # truffle compile -> build/contracts
cd blockchain && npm run deploy && cd ..
```

`deploy.js` deploys `TouristRegistry`, writes the address and ABI to `blockchain/deployment.json`, and updates `CONTRACT_ADDRESS` in `backend/.env`. Alternatively run `npm run migrate` (Truffle) and update `deployment.json` yourself.

### 4. Environment variables

Create `backend/.env` (see `env.example` and `backend/.env.example` for the full list).

| Variable | Purpose |
|----------|---------|
| `PORT` | API port (default `5000`) |
| `MONGODB_URI` | MongoDB connection string |
| `CONTRACT_ADDRESS` | Deployed `TouristRegistry` address |
| `ADMIN_PRIVATE_KEY` | Ganache account used as contract admin |
| `GANACHE_MNEMONIC` | Mnemonic the wallet pool derives tourist wallets from |
| `WALLET_POOL_SIZE`, `WALLET_DERIVATION_PATH`, `WALLET_POOL_ALLOW_RANDOM` | Wallet pool settings |
| `JWT_SECRET` | Secret for signing login tokens |
| `API_KEY` | System API key (also the fallback key for face verification) |
| `ML_SERVICE_URL` | ML service URL (default `http://localhost:8001`) |
| `FACE_VERIFICATION_URL`, `FACE_VERIFICATION_API_KEY` | Face-verification endpoint and key |
| `SIM_TICK_INTERVAL_SECONDS`, `SIM_DEFAULT_SPEED_MPS` | IoT simulation timing and speed |
| `TX_MAX_RETRIES`, `TX_RETRY_DELAY_MS`, `TX_PROCESSING_INTERVAL_MS` | Transaction queue retry settings |
| `AUDIT_LOG_DIR` | Directory for audit logs |

Frontend: `REACT_APP_API_URL` (default `http://localhost:5000`). Mobile: `EXPO_PUBLIC_API_BASE_URL`, or `extra.apiBaseUrl` in `app.json`; otherwise the app guesses the LAN host from Expo.

### 5. Run locally

```bash
# ML service on http://localhost:8001 (trains models on first run)
cd ml && python service.py

# Backend on http://localhost:5000 (WebSocket at ws://localhost:5000/ws)
cd backend && npm start

# Admin dashboard on http://localhost:3000
cd frontend && npm run dev

# Mobile app
cd mobile && npm start
```

`npm run dev` at the root starts the backend (nodemon) and frontend together. `scripts/start-ml-service.sh` / `.bat` install the ML requirements and start the service.

## Usage

1. **Register a tourist** in the mobile app: capture a live face photo, fill in name, Aadhaar/passport, trip dates, emergency contact and itinerary, then submit.
2. **Share location and raise SOS** from the app's map screen. The app also shows nearby places and the ML safety status.
3. **Monitor** from the web dashboard: log in (demo users `admin`, `police` and `tourism` are defined in `backend/server.js` for development only), watch the live map, handle alerts, manage risk zones and review analytics.
4. **File an e-FIR** for a tourist from the dashboard, or with `POST /api/efir`.

Example calls:

```bash
# Log in and get a JWT
curl -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"<password>"}'

# Push a location update for tourist 1
curl -X POST http://localhost:5000/api/tourists/1/location \
  -H "Content-Type: application/json" \
  -d '{"latitude":26.1445,"longitude":91.7362}'

# Nearby places
curl "http://localhost:5000/api/recommendations?latitude=26.1445&longitude=91.7362"
```

## API Documentation

Base URL `http://localhost:5000`. Routes marked **JWT** need `Authorization: Bearer <token>`.

### Auth and tourists

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/health` | none | `{ "status": "ok" }` |
| POST | `/api/auth/login` | none | Returns a 1-hour JWT and role |
| POST | `/api/auth/verify` | JWT | Validates a token |
| POST | `/api/face/verify` | none | Proxies `{ imageBase64 }` to the face-verification service |
| POST | `/api/tourists/register` | none | Registers a tourist (face check required) |
| GET | `/api/tourists` | JWT (admin, police, tourismDept) | All tourists |
| GET | `/api/public/tourist-locations` | none | Locations for the public map |
| POST | `/api/tourists/:id/location` | none | Location update and geofence check |
| POST | `/api/tourists/:id/sos` | none | Trigger SOS |
| POST | `/api/tourists/:id/reset-sos` | none | Resolve SOS |
| GET | `/api/tourists/:id/details`, `/api/tourists/:id/recent-ticks` | none | Details and recent track |

### Alerts, e-FIR, zones and analytics

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/alerts` | JWT | Alerts |
| POST | `/api/alerts/:alertId/handle` | JWT (admin) | Mark an alert handled |
| POST / GET | `/api/efir` | none | Create / list e-FIRs |
| PUT | `/api/efir/:id/status` | none | Update e-FIR status |
| GET | `/api/police-stations`, `/api/zones` | none | Police stations and zones |
| GET | `/api/anomalies`, `/api/anomalies/stats`, `/api/anomalies/tourist/:id` | JWT | Anomaly detections |
| PATCH | `/api/anomalies/:id/resolve` | JWT (admin, police) | Resolve an anomaly |
| GET | `/api/analytics` | JWT | Dashboard analytics |
| GET | `/api/recommendations?latitude=&longitude=` | none | Nearby attractions, restaurants, hotels |
| GET / POST | `/api/ml/health`, `/api/ml/predict` | none | ML service proxy |
| GET | `/api/admin/audit-logs` | JWT (admin) | Audit log |

### Geofencing (`/api/geofencing`)

`POST /check-location`, `GET /alerts/:touristId`, `GET /alert-history`, `GET /critical-alerts`, `GET /statistics`, `GET|POST /zones`, `PUT|DELETE /zones/:id`, `PATCH /zones/:id/toggle-alert`, `GET /zones/risk/:riskLevel`, `DELETE /alerts/cleanup`, `POST /alerts/cleanup-inactive`.

### Blockchain and queues

`GET /api/blockchain/status`, `POST /api/blockchain/health-check` (JWT admin), `GET /api/wallet-pool/status`, `POST /api/admin/wallet-pool/:index/release` (JWT admin), `GET /api/wallet-queue/status`, `GET /api/tx-queue/status`, `GET /api/tx-queue/job/:id`, `GET /api/tx-queue/tourist/:id`, `POST /api/tx-queue/job/:id/retry` (JWT admin).

### Examples

`POST /api/tourists/register`

```json
{
  "name": "Asha Rao",
  "aadharOrPassport": "XXXX-XXXX-XXXX",
  "tripStart": "2025-10-01",
  "tripEnd": "2025-10-07",
  "emergencyContact": "+91-XXXXXXXXXX",
  "itinerary": "Guwahati, Kaziranga",
  "faceVerified": true,
  "verificationTimestamp": "2025-10-01T09:00:00Z"
}
```

Response `201`:

```json
{
  "success": true,
  "tourist": {
    "id": 1,
    "walletAddress": "0x...",
    "name": "Asha Rao",
    "tripStart": "2025-10-01T00:00:00.000Z",
    "tripEnd": "2025-10-07T00:00:00.000Z",
    "transactionHash": "0x..."
  },
  "blockchain": { "available": true, "usedFallbackId": false, "warning": null }
}
```

Without `faceVerified` the API returns `400` with `"error": "Face verification required"`.

`POST /api/tourists/:id/sos` returns `{ "success": true, "message": "SOS triggered", "tourist": { ... }, "transactionHash": "0x..." }` and broadcasts a `sos_alert` message on `/ws`.

### ML service (`http://localhost:8001`)

- `GET /health` returns `{ "status": "ok", "models_ready": true }`
- `POST /predict` takes `{ "records": [ { "tourist_id", "timestamp", "latitude", "longitude", "speed_m_s", "area_risk_score", "distance_from_itinerary", ... } ] }` and returns `predicted_safety`, `confidence`, `safety_band` and `explanations` for each record. See `ml/README.md` for the full schema.

### Smart contract (`contracts/TouristRegistry.sol`)

`registerTourist`, `registerTouristSecure`, `updateMyLocation`, `triggerMySOS`, `resetSOS` (admin), `getTourist` / `getAllTourists` (admin), `deleteTourist` (admin), `transferAdmin` (admin), `getMyTouristData`.

## Testing

There is no automated test suite. `npm test` at the root runs `truffle test`, but the repo has no `test/` directory yet, and the backend `test` script is the npm placeholder.

Manual checks:

- `curl http://localhost:5000/health` and `curl http://localhost:8001/health`
- `GET /api/blockchain/status` to confirm the contract is reachable
- Turn on the IoT simulation (`POST /api/simulation/toggle`) and watch tourists move on the dashboard map
- Send a location inside a seeded zone and check `/api/geofencing/alerts/:touristId`
- Trigger and reset an SOS and confirm the alert appears and clears on the dashboard
- On Windows, `diagnostic_check.ps1` checks the backend, tourists and geofencing

ML pipeline smoke test:

```bash
cd ml
python data_generator.py --num-tourists 100
python model_training.py --data-dir data --models-dir models
```

## Deployment

There is no deployment configuration in the repo; it was built and demoed locally. General guidance:

- **Backend:** any Node.js host with MongoDB Atlas. Set every secret through environment variables (`MONGODB_URI` falls back to a local MongoDB when unset).
- **Blockchain:** Ganache is local only. For a shared deployment, add a testnet network (for example Sepolia or Polygon Amoy) to `truffle-config.js`, deploy, and point the backend at that RPC URL instead of the hardcoded `127.0.0.1:8545` in `blockchain/utils.js`.
- **Frontend:** `npm run build` in `frontend/` produces a static build for any static host. Set `REACT_APP_API_URL`.
- **ML service:** run `uvicorn` behind a process manager, or in a container, and set `ML_SERVICE_URL` on the backend.
- **Mobile:** build with EAS and set `EXPO_PUBLIC_API_BASE_URL` to the public API.

## Contributing

1. Open an issue first for larger changes.
2. Fork the repo and create a branch: `git checkout -b feature/your-change`.
3. Never commit `.env` files, private keys or database URIs.
4. Test the affected flow manually (registration, SOS, geofencing or ML) and describe it in the PR.
5. Open a pull request with a clear summary of what changed and why.

## Roadmap / Future Improvements

- Update `blockchain/utils.js` to the ethers v6 API (`ethers.JsonRpcProvider`, `ethers.formatEther`) to match the installed ethers 6.15.
- Move demo users to a real user store with hashed passwords.
- Add auth checks to the SOS reset, e-FIR and geofencing routes, which are currently open.
- Wire in the existing `PoliceDashboard` and `VoiceSOS` (voice-keyword SOS) components, which are not yet used in the app.
- Re-enable the startup index setup and the seeding of police stations and zones, which are commented out in `server.js`.
- Add Truffle contract tests and backend API tests.
- Index on-chain events for analytics and train on real or anonymised movement data instead of synthetic data.

## License

No license has been chosen for this project yet, so all rights are reserved by the author. Open an issue if you'd like to use it.

## Contact / Author

**Simran Kalkeri**
- GitHub: [@simran-kalkeri](https://github.com/simran-kalkeri)
- LinkedIn: [simran-kalkeri](https://www.linkedin.com/in/simran-kalkeri/)

Built as a team for Smart India Hackathon 2025. See all [contributors](https://github.com/simran-kalkeri/tourist-guardian/graphs/contributors).
