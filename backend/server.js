const express = require("express")
const mongoose = require("mongoose")
const cors = require("cors")
const cron = require("node-cron")
const { ethers } = require("ethers")
const axios = require("axios")
const FormData = require("form-data")
const WebSocket = require("ws")
const http = require("http")
require("dotenv").config()
const EFIR = require("./models/EFIR")
const PoliceStation = require("./models/PoliceStation")
const GeofenceAlert = require('./models/GeofenceAlert'); // Add this import

// Wallet Pool Schema
const walletPoolSchema = new mongoose.Schema({
  index: { type: Number, required: true, unique: true },
  address: { type: String, required: true, unique: true },
  status: { type: String, enum: ['available', 'assigned'], default: 'available' },
  assignedToTouristId: { type: Number, default: null },
  assignedAt: { type: Date, default: null },
  expiresAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
})

// TX Queue Schema
const txQueueSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  touristId: { type: Number, required: true },
  walletIndex: { type: Number, required: true },
  txType: { type: String, enum: ['registration', 'sos', 'efir', 'tour_end'], required: true },
  payload: { type: mongoose.Schema.Types.Mixed, required: true },
  evidenceHash: { type: String, required: true },
  status: { type: String, enum: ['pending', 'sent', 'failed'], default: 'pending' },
  attempts: { type: Number, default: 0 },
  lastError: { type: String, default: null },
  txHash: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
})

const WalletPool = mongoose.model("WalletPool", walletPoolSchema)
const TXQueue = mongoose.model("TXQueue", txQueueSchema)

const { authenticateJWT, authenticateAPIKey, authorizeRole, generateToken } = require("./middleware/auth")

const app = express()
const server = http.createServer(app)
const PORT = process.env.PORT || 5000
const ML_SERVICE_URL = process.env.ML_SERVICE_URL || "http://localhost:8001"
const FACE_VERIFICATION_URL = process.env.FACE_VERIFICATION_URL || "http://10.1.18.234:8001/verify-live-file"
const FACE_VERIFICATION_API_KEY = process.env.FACE_VERIFICATION_API_KEY || process.env.API_KEY || ""
// WebSocket Server
const wss = new WebSocket.Server({ server, path: '/ws' })
const connectedClients = new Set()

// WebSocket connection handling
wss.on('connection', (ws) => {
  console.log('New WebSocket connection')
  connectedClients.add(ws)
  
  ws.on('close', () => {
    console.log('WebSocket connection closed')
    connectedClients.delete(ws)
  })
  
  ws.on('error', (error) => {
    console.error('WebSocket error:', error)
    connectedClients.delete(ws)
  })
})

// Function to broadcast data to all connected clients
const broadcastToClients = (data) => {
  console.log('Broadcasting to clients:', data); // Debug log
  const message = JSON.stringify(data)
  connectedClients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      try {
        client.send(message)
      } catch (error) {
        console.error('Error sending WebSocket message:', error)
        connectedClients.delete(client)
      }
    }
  })
}

// Middleware
app.use(cors())
app.use(express.json({ limit: '10mb' })) // Increased limit for face verification images
app.use(express.urlencoded({ extended: true, limit: '10mb' }))

// Basic health check for connectivity diagnostics
app.get('/health', (req, res) => {
  res.json({ status: 'ok' })
})

// Debug endpoint to stop all IoT simulations
app.post('/api/debug/stop-simulations', (req, res) => {
  if (iotSimulation) {
    iotSimulation.stopAllSimulations()
    res.json({ success: true, message: 'All IoT simulations stopped' })
  } else {
    res.json({ success: false, message: 'IoT simulation service not available' })
  }
})

// Debug endpoint to get simulation stats
app.get('/api/debug/simulation-stats', (req, res) => {
  if (iotSimulation) {
    const stats = iotSimulation.getSimulationStats()
    res.json({ success: true, stats })
  } else {
    res.json({ success: false, message: 'IoT simulation service not available' })
  }
})

// Face verification test endpoint (configuration only)
app.get('/api/debug/test-face-verification', async (req, res) => {
  try {
    res.json({ 
      success: true,
      message: 'Face verification configured',
      apiEndpoint: FACE_VERIFICATION_URL,
      requiresHeader: 'x-api-key',
      hasApiKeyConfigured: Boolean(FACE_VERIFICATION_API_KEY),
      expectedMethod: 'POST',
      expectedFormat: 'multipart/form-data',
      expectedFields: { live_file: 'File - Live captured image (jpeg/png)', custom_threshold: 'optional (0-1)' }
    })
  } catch (error) {
    res.json({ success: false, error: error.message })
  }
})

// Debug endpoint to understand face verification API response format
app.get('/api/debug/face-verification-format', (req, res) => {
  res.json({
    apiEndpoint: FACE_VERIFICATION_URL,
    requiredHeader: 'x-api-key',
    hasApiKeyConfigured: Boolean(FACE_VERIFICATION_API_KEY),
    expectedMethod: 'POST',
    expectedFormat: 'multipart/form-data',
    expectedFields: {
      live_file: 'File - Live captured image to verify',
      custom_threshold: 'Optional float (0-1). Default server-side ~0.30'
    },
    possibleResponses: {
      success: 'HTTP 200 with verification result JSON',
      failure: 'HTTP 200 with verification=false',
      error: 'HTTP 4xx/5xx with error details'
    }
  })
})

// Debug endpoint to force reset all tourists to device mode
app.post('/api/debug/reset-tourists-to-device', async (req, res) => {
  try {
    const result = await Tourist.updateMany(
      { isActive: true },
      {
        $set: {
          simulationMode: false,
          locationSource: 'device',
          deviceTracked: true,
          lastDeviceFixAt: new Date()
        }
      }
    )
    
    res.json({ 
      success: true, 
      message: `Updated ${result.modifiedCount} tourists to device mode`,
      modifiedCount: result.modifiedCount
    })
  } catch (error) {
    res.status(500).json({ success: false, error: error.message })
  }
})

// Authentication endpoints
app.post('/api/auth/login', (req, res) => {
  try {
    const { username, password } = req.body
    
    // Simple demo authentication (replace with proper user management)
    const validUsers = {
      'admin': { password: 'admin123', role: 'admin' },
      'police': { password: 'police123', role: 'police' },
      'tourism': { password: 'tourism123', role: 'tourismDept' }
    }
    
    const user = validUsers[username]
    if (!user || user.password !== password) {
      return res.status(401).json({ 
        error: 'Invalid credentials',
        message: 'Username or password is incorrect'
      })
    }
    
    const token = generateToken({ 
      id: username, 
      username, 
      role: user.role 
    })
    
    res.json({
      success: true,
      token,
      user: {
        username,
        role: user.role
      },
      expiresIn: '1h'
    })
  } catch (error) {
    res.status(500).json({ error: 'Login failed: ' + error.message })
  }
})

app.post('/api/auth/verify', authenticateJWT, (req, res) => {
  res.json({
    success: true,
    user: req.user
  })
})

// In-memory time-series storage and alerts (lightweight; replace with Redis/DB later)
const recentTicks = new Map() // key: touristId (number), value: [{timestamp, latitude, longitude}]
const MAX_TICKS_PER_TOURIST = 50
const alerts = [] // {touristId, type, severity, message, timestamp}

// MongoDB Atlas Connection
const MONGODB_URI = process.env.MONGODB_URI ||
  "mongodb+srv://siteadmin:officer123@cluster0.l6busjy.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0"

// Alert Schema for persistent storage
const alertSchema = new mongoose.Schema({
  type: { type: String, required: true }, // 'sos_alert', 'geofence_alert', etc.
  touristId: { type: Number, required: true },
  severity: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'medium' },
  message: { type: String, required: true },
  timestamp: { type: Date, default: Date.now },
  handled: { type: Boolean, default: false },
  tourist: {
    name: String,
    id: Number,
    latitude: Number,
    longitude: Number
  },
  zones: [mongoose.Schema.Types.Mixed], // For geofence alerts
  metadata: mongoose.Schema.Types.Mixed // Additional data
})

const Alert = mongoose.model("Alert", alertSchema)

// Set mongoose options for better Atlas connectivity
// Enable buffering to queue commands until connection is ready
mongoose.set('bufferCommands', true);
mongoose.set('strictQuery', false);

// ✅ FIXED Issue #2: Removed duplicate MongoDB connection
// MongoDB connection now only happens in startServer() function
let mongoConnected = false;

// Blockchain setup
const BlockchainService = require("../blockchain/utils")
const IoTSimulationService = require("./services/iotSimulation")
const SimulationEngine = require("./services/simulationEngine")
const WalletQueueService = require("./services/walletQueue")
const WalletPoolService = require("./services/walletPool")
const TXQueueService = require("./services/txQueue")
const blockchainStatusTracker = require("./services/blockchainStatus")
const { auditRegistration, auditSOS, auditWalletRelease, auditPIIAccess, getAuditLogs } = require("./middleware/audit")
// OLD GEOFENCING - Use routes instead of service
// const { geofenceService, GeofenceZone } = require("./services/geofence")
const geoFencingRoutes = require('./routes/geoFencing')
const { anomalyDetectorService, AnomalyDetection } = require("./services/anomalyDetector")

let blockchainService
let iotSimulation
let walletQueue
let simulationEngine
let walletPool
let txQueue

// Initialize services
async function initServices() {
  try {
    // Initialize blockchain service
    blockchainService = new BlockchainService()
    const initialized = await blockchainService.initialize()
    
    // Initialize wallet pool service BEFORE connecting to blockchain
    walletPool = new WalletPoolService()
    await walletPool.initialize()
    console.log("Wallet pool service initialized")
    
    // Connect blockchain service to wallet pool
    if (initialized) {
      blockchainService.setWalletPool(walletPool)
      console.log("Blockchain service initialized successfully")

      // Get contract info
      const info = await blockchainService.getContractInfo()
      if (info.success) {
        console.log("Contract Address:", info.contractAddress)
        console.log("Admin Address:", info.admin)
        console.log("Tourist Count:", info.touristCount)
      } else {
        console.log("Contract info not available:", info.error)
      }
    } else {
      console.log("Blockchain service not available - running in database-only mode")
    }

    // Initialize wallet queue service
    walletQueue = new WalletQueueService()
    console.log("Wallet queue service initialized")

    // Wallet pool already initialized above (before blockchain connection)

    // Initialize TX queue service
    txQueue = new TXQueueService()
    await txQueue.initialize(blockchainService)
    txQueue.startWorker()
    console.log("TX queue service initialized")

    // OLD GEOFENCING - Initialize service
    // await geofenceService.initialize()
    console.log("Old geo-fencing service will be used via routes")

    // Initialize anomaly detector
    await anomalyDetectorService.initialize()
    console.log("Anomaly detector service initialized")

    // Initialize IoT simulation service
    iotSimulation = new IoTSimulationService()
    await iotSimulation.initialize(Tourist, blockchainService, Alert)

    // Start IoT simulations for existing tourists only after MongoDB is ready
    setTimeout(async () => {
      if (isMongoConnected()) {
        try {
          await iotSimulation.startAllSimulations()
        } catch (error) {
          console.log('IoT simulation startup failed:', error.message)
        }
      } else {
        console.log('⚠️  Skipping IoT simulation startup (MongoDB not available)')
      }
    }, 5000) // Wait 5 seconds for MongoDB connection

    // Start itinerary-driven simulation engine
    simulationEngine = new SimulationEngine({
      TouristModel: Tourist,
      broadcaster: broadcastToClients,
      tickSeconds: Number(process.env.SIM_TICK_INTERVAL_SECONDS || 5),
      defaultSpeedMps: Number(process.env.SIM_DEFAULT_SPEED_MPS || 12),
    })
    simulationEngine.start()
  } catch (error) {
    console.error("Service initialization error:", error)
  }
}

// Tourist Schema
const touristSchema = new mongoose.Schema({
  blockchainId: { type: Number, required: true, unique: true },
  walletAddress: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  aadharOrPassport: { type: String, required: true },
  tripStart: { type: Date, required: true },
  tripEnd: { type: Date, required: true },
  emergencyContact: { type: String, required: true },
  // Face verification fields
  faceVerified: { type: Boolean, default: false },
  faceVerificationTimestamp: { type: Date, default: null },
  // Itinerary of planned waypoints for simulation-driven tours
  itinerary: [
    {
      name: { type: String },
      lat: { type: Number, required: false },
      lng: { type: Number, required: false },
      expectedArrival: { type: Date, required: false },
      expectedDeparture: { type: Date, required: false },
    },
  ],
  simulationMode: { type: Boolean, default: false },
  simulationState: {
    currentSegmentIndex: { type: Number, default: 0 },
    lastSimTickAt: { type: Date, default: null },
    simulatedSpeedMps: { type: Number, default: 12 },
    simulatedPathId: { type: String, default: null },
  },
  latitude: { type: Number, default: 0 },
  longitude: { type: Number, default: 0 },
  rawLatitude: { type: Number, default: 0 },
  rawLongitude: { type: Number, default: 0 },
  displayLatitude: { type: Number, default: 26.2006 },
  displayLongitude: { type: Number, default: 92.9376 },
  sosActive: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true },
  // Source of last known location: 'simulation' | 'device' | 'initial'
  locationSource: { type: String, enum: ['simulation', 'device', 'initial'], default: 'initial' },
  deviceTracked: { type: Boolean, default: false },
  lastDeviceFixAt: { type: Date, default: null },
  assignedWallet: {
    address: { type: String, default: null },
    index: { type: Number, default: null },
    assignedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
  },
  blockchainStatus: {
    registrationTx: {
      status: { type: String, default: 'pending' },
      txHash: { type: String, default: null },
      triedAt: { type: [Date], default: [] },
    },
    lastEventTx: {
      status: { type: String, default: null },
      txHash: { type: String, default: null },
      triedAt: { type: [Date], default: [] },
    },
  },
  flags: { 
    simulated: { type: Boolean, default: false },
    usedFallbackId: { type: Boolean, default: false } // True if blockchain was unavailable during registration
  },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
})

const Tourist = mongoose.model("Tourist", touristSchema)

// MongoDB availability check function
function isMongoConnected() {
  return mongoose.connection.readyState === 1;
}

// Ensure MongoDB indexes are correct (drop obsolete tokenId index if present)
async function ensureTouristIndexes() {
  if (!isMongoConnected()) {
    console.log("⚠️  MongoDB not available - skipping index maintenance")
    return
  }
  
  try {
    const indexes = await Tourist.collection.indexes()
    const obsoleteNames = ["tokenId_1", "digitalID_1"]
    for (const idx of indexes) {
      if (obsoleteNames.includes(idx.name)) {
        try {
          await Tourist.collection.dropIndex(idx.name)
          console.log(`Dropped obsolete MongoDB index: ${idx.name}`)
        } catch (e) {
          console.log(`Index drop warning for ${idx.name}:`, e.message)
        }
      }
    }

    // Ensure current unique indexes exist
    await Tourist.collection.createIndex({ blockchainId: 1 }, { unique: true, sparse: false })
    await Tourist.collection.createIndex({ walletAddress: 1 }, { unique: true, sparse: false })
  } catch (error) {
    console.log("Index maintenance warning:", error.message)
  }
}

// API Routes

// 1. Register Tourist
app.post("/api/tourists/register", auditRegistration, async (req, res) => {
  try {
    const { name, aadharOrPassport, tripStart, tripEnd, emergencyContact, itinerary, faceVerified, verificationTimestamp } = req.body

    if (!name || !aadharOrPassport || !tripStart || !tripEnd || !emergencyContact) {
      return res.status(400).json({ error: "All fields are required" })
    }
    
    // 🔥 Require face verification for new registrations
    if (!faceVerified) {
      return res.status(400).json({ 
        error: "Face verification required",
        message: "You must complete face verification before registering. Please verify your identity through the mobile app."
      })
    }

    // Check for expired assignments and release wallets
    walletQueue.checkExpiredAssignments()
    walletPool.checkExpiredAssignments()

    // Get next available wallet from pool
    const assignedWallet = walletPool.assignWallet(0, tripEnd) // We'll update the touristId after creation

    const tripStartTimestamp = Math.floor(new Date(tripStart).getTime() / 1000)
    const tripEndTimestamp = Math.floor(new Date(tripEnd).getTime() / 1000)

    // Register on blockchain using the assigned wallet INDEX (not private key!)
    let blockchainResult = { success: false, touristId: 0, transactionHash: null }
    let usedFallbackId = false
    
    if (blockchainService && blockchainService.contract && blockchainStatusTracker.getStatus().isAvailable) {
      try {
        // ✅ FIXED: Use wallet index instead of exposing private key
        blockchainResult = await blockchainService.registerTouristWithWallet(
          assignedWallet.index,  // Pass index, not private key
          name,
          aadharOrPassport,
          tripStartTimestamp,
          tripEndTimestamp,
          emergencyContact
        )
        
        if (!blockchainResult.success) {
          console.error("❌ Blockchain registration failed:", blockchainResult.error)
          blockchainStatusTracker.markUnavailable(new Error(blockchainResult.error))
        }
      } catch (blockchainError) {
        console.error("❌ Blockchain registration failed:", blockchainError.message)
        blockchainStatusTracker.markUnavailable(blockchainError)
      }
    }

    // Generate fallback ID if blockchain failed or unavailable
    if (!blockchainResult.success) {
      const fallbackId = blockchainStatusTracker.generateFallbackId({
        name,
        aadharOrPassport,
        tripStart
      })
      blockchainResult.touristId = fallbackId
      usedFallbackId = true
      console.warn(`⚠️  Using fallback ID ${fallbackId} - blockchain is unavailable`)
    }

    // Resolve itinerary coordinates (if names only)
    let resolvedItinerary = []
    if (Array.isArray(itinerary) && itinerary.length > 0) {
      const { geocode } = require('./utils/geocode')
      resolvedItinerary = itinerary.map((pt) => {
        if (pt.lat !== undefined && pt.lng !== undefined) return pt
        const hit = geocode(pt.name)
        if (!hit) return pt
        return { ...pt, lat: hit.lat, lng: hit.lng }
      })
    }

    // Save to MongoDB
    const tourist = new Tourist({
      blockchainId: blockchainResult.touristId, // Uses blockchain ID or deterministic fallback ID
      walletAddress: assignedWallet.address,
      name,
      aadharOrPassport,
      tripStart: new Date(tripStart),
      tripEnd: new Date(tripEnd),
      emergencyContact,
      itinerary: resolvedItinerary,
      // 🔥 Face verification data
      faceVerified: true,
      faceVerificationTimestamp: verificationTimestamp ? new Date(verificationTimestamp) : new Date(),
      simulationMode: false, // 🔥 CHANGED: Disable simulation for real tourists
      deviceTracked: false, // Will be set to true when mobile app sends location
      // Initialize display coords to actual location
      displayLatitude: (resolvedItinerary[0]?.lat ?? 26.2006),
      displayLongitude: (resolvedItinerary[0]?.lng ?? 92.9376),
      // Set actual coordinates for immediate display
      latitude: (resolvedItinerary[0]?.lat ?? 26.2006),
      longitude: (resolvedItinerary[0]?.lng ?? 92.9376),
      locationSource: 'initial', // ✅ FIXED Issue #3: Mark as initial until first GPS update
      flags: { 
        simulated: false, // 🔥 CHANGED: Mark as real tourist
        usedFallbackId: usedFallbackId // Track if blockchain was unavailable
      },
      assignedWallet: {
        address: assignedWallet.address,
        index: assignedWallet.index,
        assignedAt: assignedWallet.assignedAt,
        expiresAt: assignedWallet.expiresAt
      }
    })

    await tourist.save()

    // Update wallet assignment with actual tourist ID
    if (blockchainResult.success) {
      const assignment = walletQueue.assignedWallets.get(assignedWallet.address)
      if (assignment) {
        assignment.touristId = tourist.blockchainId
      }
    }

    // Enqueue registration TX job with PII redaction
    const registrationPayload = {
      name,
      aadharOrPassport: '[REDACTED]', // PII redacted for blockchain
      tripStart,
      tripEnd,
      emergencyContact: '[REDACTED]', // PII redacted for blockchain
      itinerary: resolvedItinerary,
      // Store hashes instead of raw PII
      aadharHash: require('crypto').createHash('sha256').update(aadharOrPassport).digest('hex'),
      contactHash: require('crypto').createHash('sha256').update(emergencyContact).digest('hex')
    }
    const txJobId = txQueue.enqueueJob(
      tourist.blockchainId,
      assignedWallet.index,
      'registration',
      registrationPayload
    )

    // Save wallet pool state to DB
    await WalletPool.findOneAndUpdate(
      { index: assignedWallet.index },
      {
        address: assignedWallet.address,
        status: 'assigned',
        assignedToTouristId: tourist.blockchainId,
        assignedAt: assignedWallet.assignedAt,
        expiresAt: assignedWallet.expiresAt
      },
      { upsert: true }
    )

    // 🔥 REMOVED: Don't add real tourists to IoT simulation
    // Real tourists will send GPS data from mobile app
    // if (iotSimulation) {
    //   await iotSimulation.addTouristToSimulation(tourist)
    // }

    res.status(201).json({
      success: true,
      tourist: {
        id: tourist.blockchainId,
        walletAddress: tourist.walletAddress,
        name: tourist.name,
        tripStart: tourist.tripStart,
        tripEnd: tourist.tripEnd,
        transactionHash: blockchainResult.transactionHash,
      },
      blockchain: {
        available: blockchainStatusTracker.getStatus().isAvailable,
        usedFallbackId: usedFallbackId,
        warning: usedFallbackId ? "Blockchain unavailable - using temporary ID. Tourist will be synced when blockchain is restored." : null
      }
    })
  } catch (error) {
    console.error("Registration error:", error)
    res.status(500).json({ error: "Registration failed: " + error.message })
  }
})

// 2. Get All Tourists (Admin only)
app.get("/api/tourists", authenticateJWT, authorizeRole(['admin', 'police', 'tourismDept']), auditPIIAccess, async (req, res) => {
  try {
    const tourists = await Tourist.find({ isActive: true }).sort({ createdAt: -1 })
    res.json({ success: true, tourists })
  } catch (error) {
    console.error("Fetch tourists error:", error)
    res.status(500).json({ error: "Failed to fetch tourists" })
  }
})

// Public endpoint for frontend to get tourist locations (without PII)
app.get("/api/public/tourist-locations", async (req, res) => {
  try {
    const tourists = await Tourist.find({ isActive: true }, {
      blockchainId: 1,
      name: 1,
      displayLatitude: 1,
      displayLongitude: 1,
      latitude: 1,
      longitude: 1,
      sosActive: 1,
      locationSource: 1,
      updatedAt: 1,
      simulationMode: 1,
      tripStart: 1,
      tripEnd: 1
    }).sort({ updatedAt: -1 })
    
    res.json({ 
      success: true, 
      tourists: tourists.map(t => ({
        id: t.blockchainId,
        name: t.name,
        latitude: t.displayLatitude || t.latitude,
        longitude: t.displayLongitude || t.longitude,
        sosActive: t.sosActive,
        locationSource: t.locationSource,
        lastUpdate: t.updatedAt,
        simulated: t.simulationMode,
        tripStart: t.tripStart,
        tripEnd: t.tripEnd
      }))
    })
  } catch (error) {
    console.error("Fetch public tourist locations error:", error)
    res.status(500).json({ error: "Failed to fetch tourist locations" })
  }
})

// ✅ FIXED Issue #11: Removed dead clampToNE code
// 3. Update Tourist Location
app.post("/api/tourists/:id/location", async (req, res) => {
  try {
    const { id } = req.params
    const { latitude, longitude, forceGeofenceTest } = req.body

    if (latitude === undefined || longitude === undefined) {
      return res.status(400).json({ error: "Latitude and longitude are required" })
    }

    // Check if tourist exists and is active first
    const existing = await Tourist.findOne({ blockchainId: Number(id) })
    if (!existing) {
      return res.status(404).json({ error: "Tourist not found" })
    }
    
    if (!existing.isActive) {
      console.log(`🚫 Ignoring location update for inactive tourist ${id}`);
      return res.json({ 
        success: true, 
        ignored: true, 
        reason: 'tourist_inactive',
        message: 'Location update ignored - tourist is inactive'
      })
    }
    
    // ✅ FIXED Issue #9: Check if trip has expired
    const now = new Date()
    if (existing.tripEnd && existing.tripEnd < now) {
      console.log(`🚫 Trip expired for tourist ${id} at ${existing.tripEnd}`);
      return res.status(400).json({ 
        error: 'Trip expired',
        message: 'Location updates not accepted - trip has ended',
        tripEnd: existing.tripEnd
      })
    }
    
    // 🔥 CHANGED: Always accept real device locations for active tourists
    // Simulation should not override real GPS data from mobile apps
    console.log(`📍 Accepting GPS location update for tourist ${id}: ${latitude}, ${longitude}`);
    
    // Optional: Stop simulation if it's running for this tourist
    if (iotSimulation && existing.simulationMode) {
      console.log(`⏹️ Stopping IoT simulation for tourist ${id} (real GPS received)`);
      iotSimulation.stopTouristSimulation(Number(id));
    }
    
    if (forceGeofenceTest) {
      console.log(`🧪 Force geofence test enabled for tourist ${id}`);
    }

    // Update on blockchain using service
    let blockchainResult = { success: false, transactionHash: null }
    if (blockchainService && blockchainService.contract) {
      try {
        blockchainResult = await blockchainService.updateLocation(Number(id), latitude, longitude)
      } catch (e) {
        console.log('Blockchain location update error:', e)
      }
    }

    // 🔥 FIXED: Always use real coordinates for display, don't clamp to NE India
    // This allows admin dashboard to see real GPS locations anywhere in the world
    const display = { latitude, longitude }

    // Update in MongoDB
    const tourist = await Tourist.findOneAndUpdate(
      { blockchainId: Number(id), isActive: true },
      {
        latitude: latitude,
        longitude: longitude,
        updatedAt: new Date(),
        displayLatitude: display.latitude,
        displayLongitude: display.longitude,
        locationSource: 'device',
        deviceTracked: true,
        lastDeviceFixAt: new Date(),
        simulationMode: false, // 🔥 Mark as real tracking when GPS received
      },
      { new: true },
    )

    if (!tourist) {
      return res.status(404).json({ error: "Tourist not found" })
    }

    // Store recent tick in memory for time-series
    try {
      const tid = Number(id)
      const now = new Date()
      const entry = { timestamp: now.toISOString(), latitude, longitude }
      const arr = recentTicks.get(tid) || []
      arr.push(entry)
      while (arr.length > MAX_TICKS_PER_TOURIST) arr.shift()
      recentTicks.set(tid, arr)
    } catch {}

    // OLD GEOFENCING - Use the old service for checking zones
    let geofenceResult = { zones: [], isInZone: false, alert_required: false }
    try {
      const GeoFencingService = require('./services/geoFencingService')
      geofenceResult = await GeoFencingService.checkTouristLocation(
        Number(id), 
        latitude, 
        longitude, 
        tourist.name || 'Unknown Tourist'
      )
      
      if (geofenceResult.isInZone && geofenceResult.enteredZones > 0) {
        console.log(`🚨 Tourist ${id} entered risk zone:`, geofenceResult.zones)
        
        // Create geofence alert for Recent Alerts section
        const timestamp = new Date().toISOString()
        const highRiskZones = geofenceResult.zones.filter(zone => zone.risk_level === 'high')
        const zoneName = geofenceResult.zones.map(z => z.name).join(', ')
        
        const geofenceAlert = {
          type: 'geofence_alert',
          touristId: Number(id),
          message: `${tourist.name} entered ${highRiskZones.length > 0 ? 'high-risk' : 'risk'} zone: ${zoneName}`,
          severity: geofenceResult.alert_required ? 'high' : 'warn',
          timestamp: timestamp,
          handled: false,
          // Add location data directly to alert for map display
          latitude: tourist.displayLatitude,
          longitude: tourist.displayLongitude,
          tourist: {
            name: tourist.name,
            id: Number(id),
            latitude: tourist.displayLatitude,
            longitude: tourist.displayLongitude
          },
          zones: geofenceResult.zones,
          metadata: {
            rawLatitude: latitude,
            rawLongitude: longitude,
            displayLatitude: tourist.displayLatitude,
            displayLongitude: tourist.displayLongitude,
            zoneName: zoneName,
            highRiskZones: highRiskZones.length
          }
        }
        
        // ✅ FIXED Issue #6: Already checked isActive above (line 740-754), no need to check again
        alerts.push(geofenceAlert)
        
        // Store geofence alert in database for persistence
        try {
          const alertDoc = new Alert(geofenceAlert)
          await alertDoc.save()
          console.log(`💾 Saved geofence alert to database: ${alertDoc._id}`);
        } catch (dbError) {
          console.error('Failed to save geofence alert to database:', dbError)
        }
        
        console.log(`🔔 Added geofence alert to alerts array. Total alerts: ${alerts.length}`);
        console.log(`📍 Geofence Alert details:`, JSON.stringify(geofenceAlert, null, 2));
        
        // Broadcast geofence alert with complete data for real-time updates
        broadcastToClients({
          type: "geofence_alert",
          touristId: Number(id),
          alert: geofenceAlert,
          latitude: tourist.displayLatitude,
          longitude: tourist.displayLongitude,
          zones: geofenceResult.zones,
          timestamp: timestamp,
          alertRequired: geofenceResult.alert_required,
          tourist: {
            name: tourist.name,
            id: Number(id),
            latitude: tourist.displayLatitude,
            longitude: tourist.displayLongitude
          }
        })
        
        // ✅ FIXED Issue #15: Zone exit detection is handled automatically by geoFencingService
        // processZoneExit() marks alerts as resolved when tourist leaves the zone
      }
    } catch (geoError) {
      console.error('Geofencing check error:', geoError)
    }

    // Run anomaly detection
    try {
      const anomalies = await anomalyDetectorService.detectAnomalies(
        Number(id),
        { latitude, longitude, accuracy: 10, timestamp: new Date() },
        tourist.itinerary || []
      )
      
      if (anomalies.length > 0) {
        console.log(`🤖 Detected ${anomalies.length} anomalies for tourist ${id}`)
      }
    } catch (error) {
      console.error('Anomaly detection error:', error)
    }

    // Broadcast location update to all connected clients
    broadcastToClients({
      type: 'location_update',
      touristId: Number(id),
      tourist: tourist,
      latitude,
      longitude,
      displayLatitude: tourist.displayLatitude,
      displayLongitude: tourist.displayLongitude,
      geofenceAlerts: geofenceResult.zones,
      timestamp: new Date().toISOString()
    })

    res.json({
      success: true,
      tourist,
      transactionHash: blockchainResult.transactionHash,
    })
  } catch (error) {
    console.error("Location update error:", error)
    res.status(500).json({ error: "Failed to update location" })
  }
})

// 4. Trigger SOS
app.post("/api/tourists/:id/sos", auditSOS, async (req, res) => {
  try {
    const { id } = req.params

    // Trigger SOS on blockchain using service (best effort)
    let blockchainResult = { success: false, transactionHash: null }
    if (blockchainService && blockchainService.contract) {
      try {
        blockchainResult = await blockchainService.triggerSOS(Number(id))
      } catch (e) {
        console.log('Blockchain SOS trigger error:', e)
      }
    }

    // Update in MongoDB
    const tourist = await Tourist.findOneAndUpdate(
      { blockchainId: Number(id), isActive: true },
      {
        sosActive: true,
        updatedAt: new Date(),
      },
      { new: true },
    )

    if (!tourist) {
      return res.status(404).json({ error: "Tourist not found" })
    }

    // Enqueue SOS TX job
    const sosPayload = {
      touristId: Number(id),
      location: {
        latitude: tourist.displayLatitude,
        longitude: tourist.displayLongitude
      },
      timestamp: new Date().toISOString(),
      simulated: tourist.simulationMode
    }
    
    if (tourist.assignedWallet && tourist.assignedWallet.index !== null) {
      const txJobId = txQueue.enqueueJob(
        Number(id),
        tourist.assignedWallet.index,
        'sos',
        sosPayload
      )
      console.log(`🚨 Enqueued SOS TX job ${txJobId} for tourist ${id}`)
    }

    // ✅ FIXED Issue #12: Only store SOS in database, not in-memory
    // Create SOS alert object
    const sosAlert = {
      touristId: Number(id),
      type: 'sos_alert',
      severity: 'high',
      message: `SOS alert triggered by ${tourist.name} (ID: ${id})`,
      timestamp: new Date().toISOString(),
      tourist: {
        name: tourist.name,
        id: Number(id),
        latitude: tourist.displayLatitude,
        longitude: tourist.displayLongitude
      }
    }
    
    // Store SOS alert in database ONLY (not in-memory to avoid duplication)
    try {
      const alertDoc = new Alert(sosAlert)
      await alertDoc.save()
      console.log(`💾 Saved SOS alert to database: ${alertDoc._id}`);
    } catch (dbError) {
      console.error('Failed to save SOS alert to database:', dbError)
    }
    
    // Broadcast SOS alert once, include display coords
    broadcastToClients({
      type: 'sos_alert',
      touristId: Number(id),
      tourist,
      displayLatitude: tourist.displayLatitude,
      displayLongitude: tourist.displayLongitude,
      timestamp: sosAlert.timestamp,
      severity: 'high',
      message: sosAlert.message
    })

    res.json({
      success: true,
      message: "SOS triggered",
      tourist,
      transactionHash: blockchainResult.transactionHash,
    })
  } catch (error) {
    console.error("SOS trigger error:", error)
    res.status(500).json({ error: "Failed to trigger SOS" })
  }
})

// 5. Reset SOS (Admin only)
app.post("/api/tourists/:id/reset-sos", async (req, res) => {
  try {
    const { id } = req.params

    // Reset SOS on blockchain using service (optional - continue if it fails)
    let blockchainResult = { success: false, error: 'Not attempted' }
    if (blockchainService && blockchainService.contract) {
      try {
        blockchainResult = await blockchainService.resetSOS(Number(id))
        if (!blockchainResult.success) {
          console.warn(`⚠️ Blockchain SOS reset failed for tourist ${id}: ${blockchainResult.error}`)
        }
      } catch (e) {
        console.warn(`⚠️ Blockchain SOS reset error for tourist ${id}:`, e.message)
      }
    }

    // Update in MongoDB
    const tourist = await Tourist.findOneAndUpdate(
      { blockchainId: Number(id), isActive: true },
      {
        sosActive: false,
        updatedAt: new Date(),
      },
      { new: true },
    )

    if (!tourist) {
      return res.status(404).json({ error: "Tourist not found" })
    }

    res.json({
      success: true,
      message: "SOS reset",
      tourist,
      transactionHash: blockchainResult.transactionHash,
    })
  } catch (error) {
    console.error("SOS reset error:", error)
    res.status(500).json({ error: "Failed to reset SOS" })
  }
})

// Get simulation statistics
app.get("/api/simulation/stats", (req, res) => {
  try {
    const stats = iotSimulation ? iotSimulation.getSimulationStats() : { activeSimulations: 0, isRunning: false }
    res.json({ success: true, stats })
  } catch (error) {
    console.error("Simulation stats error:", error)
    res.status(500).json({ error: "Failed to get simulation stats" })
  }
})

// Get wallet queue status
app.get("/api/wallet-queue/status", (req, res) => {
  try {
    const status = walletQueue ? walletQueue.getQueueStatus() : { available: 0, assigned: 0, total: 0, assignedWallets: [] }
    res.json({ success: true, status })
  } catch (error) {
    console.error("Wallet queue status error:", error)
    res.status(500).json({ error: "Failed to get wallet queue status" })
  }
})

// Get wallet pool status
app.get("/api/wallet-pool/status", (req, res) => {
  try {
    if (!walletPool) {
      return res.json({ success: true, status: { total: 0, available: 0, assigned: 0, assignedWallets: [] } })
    }
    
    const stats = walletPool.getPoolStats()
    const assignedWallets = walletPool.getActiveAssignments().map(wallet => ({
      index: wallet.index,
      address: wallet.address,
      status: 'assigned',
      assignedToTouristId: wallet.touristId,
      assignedAt: wallet.assignedAt,
      expiresAt: wallet.expiresAt
    }))
    
    res.json({ 
      success: true, 
      status: { 
        ...stats, 
        assignedWallets 
      } 
    })
  } catch (error) {
    console.error("Wallet pool status error:", error)
    res.status(500).json({ error: "Failed to get wallet pool status" })
  }
})

// Get TX queue status
app.get("/api/tx-queue/status", (req, res) => {
  try {
    if (!txQueue) {
      return res.json({ success: true, status: { total: 0, pending: 0, sent: 0, failed: 0, jobs: [] } })
    }
    
    const queueStatus = txQueue.getQueueStatus()
    const jobs = txQueue.queue.map(job => ({
      id: job.id,
      touristId: job.data.touristId,
      walletIndex: job.data.walletIndex,
      txType: job.data.type,
      payload: job.data.payload,
      evidenceHash: job.data.evidenceHash,
      status: job.status,
      attempts: job.attempts,
      lastError: job.error,
      txHash: job.result?.transactionHash || null,
      createdAt: job.createdAt,
      updatedAt: job.lastAttempt
    }))
    
    res.json({ 
      success: true, 
      status: { 
        ...queueStatus,
        sent: queueStatus.completed, // Map 'completed' to 'sent' for frontend
        jobs 
      } 
    })
  } catch (error) {
    console.error("TX queue status error:", error)
    res.status(500).json({ error: "Failed to get TX queue status" })
  }
})

// Get specific TX job status
app.get("/api/tx-queue/job/:id", authenticateJWT, authorizeRole(['admin']), (req, res) => {
  try {
    if (!txQueue) {
      return res.status(503).json({ error: "TX queue service not available" })
    }
    
    const job = txQueue.getTransaction(req.params.id)
    if (!job) {
      return res.status(404).json({ error: "Job not found" })
    }
    
    res.json({ success: true, job })
  } catch (error) {
    console.error("Get TX job error:", error)
    res.status(500).json({ error: "Failed to get job details" })
  }
})

// Get TX jobs for a tourist
app.get("/api/tx-queue/tourist/:id", authenticateJWT, authorizeRole(['admin']), (req, res) => {
  try {
    if (!txQueue) {
      return res.status(503).json({ error: "TX queue service not available" })
    }
    
    const jobs = txQueue.getJobsForTourist(Number(req.params.id))
    res.json({ success: true, jobs, count: jobs.length })
  } catch (error) {
    console.error("Get tourist TX jobs error:", error)
    res.status(500).json({ error: "Failed to get tourist jobs" })
  }
})

// Retry a failed TX job
app.post("/api/tx-queue/job/:id/retry", authenticateJWT, authorizeRole(['admin']), (req, res) => {
  try {
    if (!txQueue) {
      return res.status(503).json({ error: "TX queue service not available" })
    }
    
    const result = txQueue.retryTransaction(req.params.id)
    if (result.success) {
      res.json(result)
    } else {
      res.status(400).json(result)
    }
  } catch (error) {
    console.error("Retry TX job error:", error)
    res.status(500).json({ error: "Failed to retry job" })
  }
})

// Get blockchain status
app.get("/api/blockchain/status", (req, res) => {
  try {
    const status = blockchainService ? blockchainService.getStatus() : {
      initialized: false,
      isAvailable: false,
      lastCheck: null,
      failureCount: 0,
      lastError: "Blockchain service not initialized"
    }
    res.json({ success: true, status })
  } catch (error) {
    console.error("Blockchain status error:", error)
    res.status(500).json({ error: "Failed to get blockchain status" })
  }
})

// Manual blockchain health check (admin only)
app.post("/api/blockchain/health-check", authenticateJWT, authorizeRole(['admin']), async (req, res) => {
  try {
    if (!blockchainService) {
      return res.json({ success: false, message: "Blockchain service not initialized" })
    }
    
    const isHealthy = await blockchainService.healthCheck()
    const status = blockchainService.getStatus()
    
    res.json({ 
      success: true, 
      healthy: isHealthy,
      status,
      message: isHealthy ? "Blockchain is available" : "Blockchain is unavailable"
    })
  } catch (error) {
    console.error("Blockchain health check error:", error)
    res.status(500).json({ error: "Failed to perform health check" })
  }
})

// Release wallet (admin only)
app.post("/api/admin/wallet-pool/:index/release", authenticateJWT, authorizeRole(['admin']), auditWalletRelease, async (req, res) => {
  try {
    const { index } = req.params
    const walletIndex = parseInt(index)
    
    if (isNaN(walletIndex)) {
      return res.status(400).json({ error: "Invalid wallet index" })
    }

    // Check if wallet can be released (no pending TXs)
    if (txQueue && !txQueue.canReleaseWallet(walletIndex)) {
      return res.status(400).json({ 
        error: "Cannot release wallet - has pending transactions",
        pendingJobs: txQueue.getJobsForWallet(walletIndex).filter(j => j.status === 'pending').length
      })
    }

    // Release wallet
    const result = walletPool.releaseWallet(walletIndex)
    
    // Update DB
    await WalletPool.findOneAndUpdate(
      { index: walletIndex },
      {
        status: 'available',
        assignedToTouristId: null,
        assignedAt: null,
        expiresAt: null,
        updatedAt: new Date()
      }
    )

    res.json({ success: true, message: "Wallet released successfully", result })
  } catch (error) {
    console.error("Wallet release error:", error)
    res.status(500).json({ error: "Failed to release wallet: " + error.message })
  }
})

// Fetch recent ticks and alerts (basic observability)
app.get("/api/tourists/:id/recent-ticks", (req, res) => {
  const id = Number(req.params.id)
  res.json({ success: true, ticks: recentTicks.get(id) || [] })
})

// Mark alert as handled (admin can manually dismiss)
app.post("/api/alerts/:alertId/handle", authenticateJWT, authorizeRole(['admin']), async (req, res) => {
  try {
    const { alertId } = req.params
    const { alertType } = req.body
    
    // Handle geofence alerts
    if (alertType === 'geofence_alert') {
      const geofenceAlert = await GeofenceAlert.findById(alertId)
      if (geofenceAlert) {
        geofenceAlert.status = 'resolved'
        geofenceAlert.exitTime = new Date()
        geofenceAlert.lastUpdated = new Date()
        await geofenceAlert.save()
        console.log(`✅ Admin marked geofence alert ${alertId} as handled`)
        return res.json({ success: true, message: 'Geofence alert marked as handled' })
      }
    }
    
    // Handle SOS alerts (mark in database)
    if (alertType === 'sos_alert') {
      const sosAlert = await Alert.findById(alertId)
      if (sosAlert) {
        sosAlert.handled = true
        await sosAlert.save()
        console.log(`✅ Admin marked SOS alert ${alertId} as handled`)
        return res.json({ success: true, message: 'SOS alert marked as handled' })
      }
    }
    
    // Handle other alerts from Alert collection
    const alert = await Alert.findById(alertId)
    if (alert) {
      alert.handled = true
      await alert.save()
      console.log(`✅ Admin marked alert ${alertId} as handled`)
      return res.json({ success: true, message: 'Alert marked as handled' })
    }
    
    // Handle in-memory alerts (anomalies)
    const inMemoryIndex = alerts.findIndex(a => a._id === alertId)
    if (inMemoryIndex !== -1) {
      alerts.splice(inMemoryIndex, 1)
      console.log(`✅ Admin dismissed in-memory alert ${alertId}`)
      return res.json({ success: true, message: 'Alert dismissed' })
    }
    
    res.status(404).json({ success: false, error: 'Alert not found' })
  } catch (error) {
    console.error('Mark alert handled error:', error)
    res.status(500).json({ success: false, error: error.message })
  }
})

// Return latest alerts but filter out those whose tourist is no longer active
app.get('/api/alerts', authenticateJWT, async (req, res) => {
  try {
    const { limit = 50 } = req.query;
    
    // Get alerts from our new persistent Alert collection
    const dbAlerts = await Alert.find({})
      .sort({ timestamp: -1 })
      .limit(parseInt(limit))
      .lean();
    
    // Get list of active tourists to filter all alerts
    const activeTourists = await Tourist.find({ isActive: true }).select('blockchainId sosActive').lean()
    const activeTouristIds = new Set(activeTourists.map(t => t.blockchainId))
    
    // Anomalies
    const dbAnomalies = await AnomalyDetection.find().sort({ createdAt: -1 }).limit(parseInt(limit)).lean();
    const mappedAnomalies = dbAnomalies.map(a => ({
      touristId: a.touristId,
      type: a.anomalyType,
      severity: a.severity,
      message: a.description,
      timestamp: a.createdAt.toISOString()
    }));
    
    // Geofence - only show alerts for active tourists still in zones
    const geofenceAlerts = await GeofenceAlert.find({ 
      status: 'active',
      exitTime: null
    }).sort({ entryTime: -1 }).limit(parseInt(limit)).lean();
    
    const mappedGeofence = geofenceAlerts
      .filter(a => activeTouristIds.has(a.touristId))
      .map(a => ({
        _id: a._id,
        touristId: a.touristId,
        type: 'geofence_alert',
        severity: a.severity,
        message: a.message,
        timestamp: a.entryTime.toISOString()
      }));
    
    // ✅ FIXED Issue #12: Show current SOS OR historical, not both
    const sosActiveTouristIds = new Set(activeTourists.filter(t => t.sosActive).map(t => t.blockchainId))
    
    // Current active SOS from tourist status
    const currentActiveSOS = activeTourists
      .filter(t => t.sosActive)
      .map(t => ({
        touristId: t.blockchainId,
        type: 'sos_alert',
        severity: 'critical',
        message: `SOS currently active`,
        timestamp: new Date().toISOString()
      }));
    
    // Historical SOS from DB - only for tourists without active SOS
    const historicalSOS = dbAlerts.filter(alert => 
      alert.type === 'sos_alert' && !sosActiveTouristIds.has(alert.touristId)
    );
    
    // Other DB alerts (not SOS)
    const otherDBAlerts = dbAlerts.filter(alert => alert.type !== 'sos_alert');
    
    // Combine: current SOS + historical SOS + other alerts
    const allAlerts = [...currentActiveSOS, ...historicalSOS, ...otherDBAlerts, ...alerts, ...mappedAnomalies, ...mappedGeofence]
      .filter(alert => activeTouristIds.has(alert.touristId))
      .filter((alert, index, self) => {
        // Deduplicate by touristId, type, 5-min window
        const key = `${alert.touristId}-${alert.type}-${Math.floor(new Date(alert.timestamp).getTime() / 300000)}`
        return index === self.findIndex(a => 
          `${a.touristId}-${a.type}-${Math.floor(new Date(a.timestamp).getTime() / 300000)}` === key
        )
      })
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
      .slice(0, parseInt(limit));
      
    console.log(`📊 Fetched ${allAlerts.length} alerts (${dbAlerts.length} from DB, ${alerts.length} in-memory)`);
    res.json({ success: true, alerts: allAlerts });
  } catch (error) {
    console.error('Failed to fetch alerts:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Tourist detail with recent ticks
app.get("/api/tourists/:id/details", async (req, res) => {
  try {
    const id = Number(req.params.id)
    const tourist = await Tourist.findOne({ blockchainId: id, isActive: true })
    if (!tourist) return res.status(404).json({ success: false, error: "Tourist not found" })
    const ticks = recentTicks.get(id) || []
    res.json({ success: true, tourist, recentTicks: ticks })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// Simple E-FIR generation (now persisted in MongoDB, with nearest station assignment)
app.post("/api/efir", async (req, res) => {
  try {
    const { touristId, reason } = req.body
    const idNum = Number(touristId)
    const tourist = await Tourist.findOne({ blockchainId: idNum })
    if (!tourist) return res.status(404).json({ success: false, error: "Tourist not found" })
    const ticks = recentTicks.get(idNum) || []
    const last = ticks[ticks.length - 1] || { latitude: tourist.latitude, longitude: tourist.longitude, timestamp: new Date().toISOString() }
    const efirNumber = `EFIR-${Date.now()}-${idNum}`

    // Find nearest police station (simple haversine)
    const stations = await PoliceStation.find({})
    let nearest = null
    let nearestDist = Number.POSITIVE_INFINITY
    const toRad = (v) => (v * Math.PI) / 180
    function haversine(lat1, lon1, lat2, lon2) {
      const R = 6371000
      const dLat = toRad(lat2 - lat1)
      const dLon = toRad(lon2 - lon1)
      const a = Math.sin(dLat/2)**2 + Math.cos(toRad(lat1))*Math.cos(toRad(lat2))*Math.sin(dLon/2)**2
      return 2 * R * Math.asin(Math.sqrt(a))
    }
    for (const st of stations) {
      const d = haversine(last.latitude, last.longitude, st.latitude, st.longitude)
      if (d < nearestDist) { nearestDist = d; nearest = st }
    }

    const efirDoc = await EFIR.create({
      efirNumber,
      touristId: idNum,
      touristName: tourist.name,
      incidentType: reason || 'Safety Alert',
      description: `E-FIR generated for tourist ${tourist.name} due to: ${reason || 'Safety alert triggered'}`,
      latitude: last.latitude,
      longitude: last.longitude,
      lastKnownLocation: { latitude: last.latitude, longitude: last.longitude, timestamp: last.timestamp },
      status: 'pending',
      assignedStationId: nearest?._id,
      assignedStationName: nearest?.name,
      generatedBy: 'System'
    })

    // Broadcast E-FIR create
    broadcastToClients({ type: 'efir_created', efir: efirDoc })
    res.json({ success: true, efir: efirDoc })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

app.get("/api/efir", async (req, res) => {
  const efirs = await EFIR.find({}).sort({ createdAt: -1 }).limit(200)
  res.json({ success: true, efirs })
})

// Update E-FIR Status
app.put("/api/efir/:id/status", async (req, res) => {
  try {
    const { id } = req.params
    const { status } = req.body

    if (!status || !["pending", "in_progress", "resolved", "closed"].includes(status)) {
      return res.status(400).json({ error: "Invalid status" })
    }

    const efir = await EFIR.findOneAndUpdate({ efirNumber: id }, { status }, { new: true })
    if (!efir) return res.status(404).json({ error: "E-FIR not found" })

    broadcastToClients({ type: 'efir_status_update', efirId: id, status, efir })

    res.json({ success: true, message: "E-FIR status updated successfully", efir })
  } catch (error) {
    console.error("Failed to update E-FIR status:", error)
    res.status(500).json({ error: "Failed to update E-FIR status" })
  }
})

// Police stations APIs
app.get('/api/police-stations', async (req, res) => {
  const stations = await PoliceStation.find({}).limit(500)
  res.json({ success: true, stations })
})

// Restricted/high-risk zones (demo; replace with DB/GIS feed)
app.get('/api/zones', (req, res) => {
  const zones = [
    {
      name: 'High Security Area',
      riskLevel: 'high',
      coordinates: [[28.6139, 77.209],[28.6149,77.209],[28.6149,77.219],[28.6139,77.219],[28.6139,77.209]]
    },
    {
      name: 'Restricted Tourist Zone',
      riskLevel: 'medium',
      coordinates: [[28.6039,77.199],[28.6049,77.199],[28.6049,77.209],[28.6039,77.209],[28.6039,77.199]]
    },
    {
      name: 'Night Curfew Zone',
      riskLevel: 'low',
      coordinates: [[25.5788,91.8933],[25.5798,91.8933],[25.5798,91.9033],[25.5788,91.9033],[25.5788,91.8933]]
    }
  ]
  res.json({ success: true, zones })
})

// seed minimal NE police stations if empty
async function seedPoliceStationsIfEmpty() {
  if (!isMongoConnected()) {
    console.log("⚠️  MongoDB not available - skipping police station seeding")
    return
  }
  
  try {
    const count = await PoliceStation.countDocuments()
    if (count > 0) return
    const demo = [
      { name: 'Panbazar PS', state: 'Assam', district: 'Kamrup Metro', latitude: 26.1838, longitude: 91.7450, phone: '0361-000000' },
      { name: 'Dispur PS', state: 'Assam', district: 'Kamrup Metro', latitude: 26.1433, longitude: 91.7898, phone: '0361-000000' },
      { name: 'Shillong Sadar PS', state: 'Meghalaya', district: 'East Khasi Hills', latitude: 25.5788, longitude: 91.8933, phone: '0364-000000' },
      { name: 'Itanagar PS', state: 'Arunachal Pradesh', district: 'Papum Pare', latitude: 27.0844, longitude: 93.6053, phone: '0360-000000' },
    ]
    await PoliceStation.insertMany(demo)
    console.log('Seeded demo police stations')
  } catch (error) {
    console.log('Police station seeding failed:', error.message)
  }
}

// seed sample geofencing zones if empty
async function seedSampleZonesIfEmpty() {
  if (!isMongoConnected()) {
    console.log("⚠️  MongoDB not available - skipping zone seeding")
    return
  }
  
  try {
    const { seedSampleZones } = require('./data/sampleZones')
    await seedSampleZones()
  } catch (error) {
    console.log('Sample zone seeding failed:', error.message)
  }
}

// Start/Stop simulation
app.post("/api/simulation/toggle", async (req, res) => {
  try {
    if (!iotSimulation) {
      return res.status(500).json({ error: "IoT simulation service not available" })
    }

    const stats = iotSimulation.getSimulationStats()

    if (stats.isRunning) {
      iotSimulation.stopAllSimulations()
      res.json({ success: true, message: "Simulations stopped", isRunning: false })
    } else {
      await iotSimulation.startAllSimulations()
      res.json({ success: true, message: "Simulations started", isRunning: true })
    }
  } catch (error) {
    console.error("Simulation toggle error:", error)
    res.status(500).json({ error: "Failed to toggle simulations" })
  }
})

// Get audit logs (admin only)
app.get("/api/admin/audit-logs", authenticateJWT, authorizeRole(['admin']), getAuditLogs)

// OLD GEOFENCING ROUTES - Use the old proven geofencing system
app.use('/api/geofencing', geoFencingRoutes)

// OLD GEOFENCING - Endpoints are now handled by the routes
// (Geofencing endpoints have been moved to /api/geofencing/ routes)

// Anomaly detection endpoints
app.get("/api/anomalies", authenticateJWT, authorizeRole(['admin', 'police', 'tourismDept']), async (req, res) => {
  try {
    const filters = {
      touristId: req.query.touristId ? parseInt(req.query.touristId) : undefined,
      anomalyType: req.query.anomalyType,
      severity: req.query.severity,
      status: req.query.status,
      limit: req.query.limit ? parseInt(req.query.limit) : 50
    }
    
    const anomalies = await anomalyDetectorService.getAllAnomalies(filters)
    res.json({ success: true, anomalies })
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch anomalies: ' + error.message })
  }
})

app.get("/api/anomalies/stats", authenticateJWT, authorizeRole(['admin', 'police', 'tourismDept']), async (req, res) => {
  try {
    const stats = await anomalyDetectorService.getAnomalyStats()
    res.json({ success: true, stats })
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch anomaly stats: ' + error.message })
  }
})

app.get("/api/anomalies/tourist/:id", authenticateJWT, authorizeRole(['admin', 'police', 'tourismDept']), async (req, res) => {
  try {
    const touristId = parseInt(req.params.id)
    const anomalies = await anomalyDetectorService.getTouristAnomalies(touristId)
    res.json({ success: true, anomalies })
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch tourist anomalies: ' + error.message })
  }
})

app.patch("/api/anomalies/:id/resolve", authenticateJWT, authorizeRole(['admin', 'police']), async (req, res) => {
  try {
    const { status, resolvedBy } = req.body
    const result = await anomalyDetectorService.resolveAnomaly(req.params.id, resolvedBy, status)
    if (result.success) {
      res.json({ success: true, anomaly: result.anomaly })
    } else {
      res.status(400).json({ error: result.error })
    }
  } catch (error) {
    res.status(500).json({ error: 'Failed to resolve anomaly: ' + error.message })
  }
})


// Get analytics data
app.get("/api/analytics", authenticateJWT, authorizeRole(['admin', 'police', 'tourismDept']), async (req, res) => {
  try {
    const tourists = await Tourist.find({ isActive: true })

    // Calculate analytics
    const totalTourists = tourists.length
    const activeTourists = tourists.filter((t) => t.latitude !== 0 && t.longitude !== 0).length
    const sosAlerts = tourists.filter((t) => t.sosActive).length

    // Group by areas
    const areaStats = tourists.reduce((acc, tourist) => {
      const area = getAreaFromCoordinates(tourist.latitude, tourist.longitude)
      if (!acc[area]) {
        acc[area] = { total: 0, sos: 0 }
      }
      acc[area].total++
      if (tourist.sosActive) acc[area].sos++
      return acc
    }, {})

    // Recent activity (last 24 hours)
    const last24Hours = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const recentActivity = await Tourist.find({
      updatedAt: { $gte: last24Hours },
      isActive: true,
    }).sort({ updatedAt: -1 })

    // Generate hourly activity data for the last 24 hours
    const hourlyActivity = []
    for (let hour = 0; hour < 24; hour++) {
      const hourStart = new Date()
      hourStart.setHours(hour, 0, 0, 0)
      const hourEnd = new Date()
      hourEnd.setHours(hour, 59, 59, 999)
      
      // Count activity and alerts for this hour
      const hourActivity = recentActivity.filter(t => {
        const updatedHour = new Date(t.updatedAt).getHours()
        return updatedHour === hour
      }).length
      
      const hourAlerts = alerts.filter(alert => {
        const alertHour = new Date(alert.timestamp).getHours()
        const alertDate = new Date(alert.timestamp)
        return alertHour === hour && alertDate >= last24Hours
      }).length
      
      hourlyActivity.push({
        hour: hour.toString().padStart(2, '0') + ':00',
        activity: hourActivity,
        alerts: hourAlerts
      })
    }

    // Generate SOS alerts over time data (last 48 hours in 2-hour intervals) - FROM DATABASE for persistence
    const sosAlertsOverTime = []
    const now = new Date()
    
    // Generate data for last 48 hours in 2-hour intervals (24 intervals)
    for (let interval = 23; interval >= 0; interval--) {
      const intervalStart = new Date(now.getTime() - (interval * 2 * 60 * 60 * 1000))
      intervalStart.setMinutes(0, 0, 0) // Round to nearest hour
      const intervalEnd = new Date(intervalStart.getTime() + (2 * 60 * 60 * 1000)) // Add 2 hours
      
      // Count SOS alerts from database for this 2-hour interval
      let intervalAlerts = 0
      try {
        intervalAlerts = await Alert.countDocuments({
          type: 'sos_alert',
          timestamp: {
            $gte: intervalStart,
            $lt: intervalEnd
          }
        })
      } catch (dbError) {
        console.error('Error counting SOS alerts from database:', dbError)
        // Fallback to in-memory count if database fails
        intervalAlerts = alerts.filter(alert => {
          const alertDate = new Date(alert.timestamp)
          const isSOS = alert.type === 'sos_alert' || alert.type === 'sos' || 
                       (alert.type && alert.type.toLowerCase().includes('sos'))
          return alertDate >= intervalStart && alertDate < intervalEnd && isSOS
        }).length
      }
      
      // Format time as "HH:MM" for 2-hour intervals
      const timeLabel = intervalStart.toLocaleTimeString('en-US', { 
        hour: '2-digit', 
        minute: '2-digit',
        hour12: false 
      })
      
      sosAlertsOverTime.push({
        time: timeLabel,
        alerts: intervalAlerts
      })
    }

    res.json({
      success: true,
      analytics: {
        totalTourists,
        activeTourists,
        sosAlerts,
        areaStats,
        recentActivity: recentActivity.slice(0, 10), // Last 10 activities
        hourlyActivity,
        sosAlertsOverTime,
        simulationStats: iotSimulation ? iotSimulation.getSimulationStats() : null,
        alertsLast10: alerts.slice(-10)
      },
    })
  } catch (error) {
    console.error("Analytics error:", error)
    res.status(500).json({ error: "Failed to get analytics" })
  }
})

// Helper function for area classification
function getAreaFromCoordinates(lat, lng) {
  if (lat === 0 && lng === 0) return "Unknown"
  
  // Area classification based on coordinate ranges to ensure variety
  // Mountains: Higher latitudes in the region
  if (lat >= 27.0 && lat < 28.0 && lng >= 92.6 && lng <= 93.0) return "Mountains"
  
  // Forests: Mid-latitude forest regions
  if (lat >= 26.3 && lat < 27.0 && lng >= 92.7 && lng <= 93.0) return "Forests"
  
  // Urban: Major city areas and populated centers
  if ((lat >= 28.5 && lat <= 28.8 && lng >= 77 && lng <= 77.5) || // Delhi
      (lat >= 19 && lat <= 19.3 && lng >= 72.7 && lng <= 73.1) || // Mumbai
      (lat >= 26.8 && lat <= 27.2 && lng >= 75.6 && lng <= 76.1) || // Jaipur
      (lat >= 26.1 && lat <= 26.4 && lng >= 91.7 && lng <= 92.1) || // Guwahati
      (lat >= 26.15 && lat < 26.3 && lng >= 92.8 && lng <= 93.0)) return "Urban"
  
  // Rural: Agricultural and village areas
  if ((lat >= 26 && lat <= 29 && lng >= 76 && lng <= 85) || 
      (lat >= 25.9 && lat < 26.15 && lng >= 92.6 && lng <= 92.9) || 
      (lat >= 22 && lat <= 26 && lng >= 85 && lng <= 90)) return "Rural"
  
  // Outskirts: Everything else (remote areas, outskirts of cities)
  return "Outskirts"
}

// GET /api/geofencing/alerts/:touristId
app.get('/api/geofencing/alerts/:touristId', async (req, res) => {
  const touristId = parseInt(req.params.touristId);
  try {
    const alerts = await GeoFencingService.getActiveAlerts(touristId);
    res.json({ success: true, data: alerts });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Recommendations API
const recommendationsService = require('./services/recommendationsService');

app.get('/api/recommendations', async (req, res) => {
  try {
    const { latitude, longitude, radius } = req.query;
    
    if (!latitude || !longitude) {
      return res.status(400).json({ 
        success: false, 
        error: 'Latitude and longitude are required' 
      });
    }
    
    const lat = parseFloat(latitude);
    const lon = parseFloat(longitude);
    const searchRadius = radius ? parseInt(radius) : 5000;
    
    const recommendations = await recommendationsService.getAllRecommendations(lat, lon, searchRadius);
    res.json(recommendations);
  } catch (error) {
    console.error('Recommendations API error:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// ML Service proxy routes
app.get("/api/ml/health", async (req, res) => {
  try {
    const response = await axios.get(`${ML_SERVICE_URL}/health`, { timeout: 5000 })
    res.json(response.data)
  } catch (error) {
    console.error("ML service health check failed:", error.message)
    res.status(503).json({ 
      status: "error", 
      message: "ML service unavailable",
      error: error.message 
    })
  }
})

app.post("/api/ml/predict", async (req, res) => {
  try {
    const response = await axios.post(`${ML_SERVICE_URL}/predict`, req.body, { 
      timeout: 10000,
      headers: { 'Content-Type': 'application/json' }
    })
    res.json(response.data)
  } catch (error) {
    console.error("ML prediction failed:", error.message)
    res.status(500).json({ 
      success: false,
      error: "ML prediction failed: " + error.message 
    })
  }
})

// Face verification proxy (keeps API key on server)
app.post('/api/face/verify', async (req, res) => {
  try {
    console.log(`[face] Incoming request from ${req.ip} at ${new Date().toISOString()}`)
    const { imageBase64, customThreshold } = req.body || {}
    console.log(`[face] Body received: imageBase64=${imageBase64 ? imageBase64.length + ' bytes(b64)' : 'missing'}, customThreshold=${customThreshold}`)
    if (!imageBase64) {
      return res.status(400).json({ success: false, error: 'imageBase64 required' })
    }

    const form = new FormData()
    const buf = Buffer.from(imageBase64, 'base64')
    form.append('live_file', buf, {
      filename: 'live.jpg',
      contentType: 'image/jpeg',
      knownLength: buf.length
    })
    if (customThreshold !== undefined && customThreshold !== null) {
      form.append('custom_threshold', String(customThreshold))
    }

    const headers = {
      ...form.getHeaders(),
      'x-api-key': FACE_VERIFICATION_API_KEY || ''
    }

    console.log(`[face] Forwarding to ${FACE_VERIFICATION_URL} with headers:`, { 'x-api-key': !!headers['x-api-key'], 'content-type': headers['content-type'] })
    const response = await axios.post(FACE_VERIFICATION_URL, form, { headers, timeout: 20000 })
    console.log('[face] Upstream responded:', response.status)
    return res.json({ success: true, apiResponse: response.data })
  } catch (error) {
    const status = error.response?.status
    const data = error.response?.data
    console.error('Face verification proxy error:', status || '', error.message)
    return res.status(500).json({ success: false, error: error.message, status, apiResponse: data })
  }
})

// Cron job to clean up expired tourists (TEMPORARILY DISABLED FOR TESTING)
// cron.schedule("0 * * * *", async () => {
setInterval(async () => {
  // Run cleanup every 24 hours instead of every hour for testing
  try {
    console.log("Running cleanup job for expired tourists...")

    const expiredTourists = await Tourist.find({
      tripEnd: { $lt: new Date() },
      isActive: true,
    })

    for (const tourist of expiredTourists) {
      try {
        if (iotSimulation) {
          iotSimulation.removeTouristFromSimulation(tourist.blockchainId)
        }

        // ✅ FIXED Issue #14: Delete from blockchain FIRST, then release wallet
        let blockchainDeleted = false
        if (blockchainService && blockchainService.contract) {
          const blockchainResult = await blockchainService.deleteTourist(tourist.blockchainId)
          if (blockchainResult.success) {
            blockchainDeleted = true
            console.log(`✅ Blockchain deletion successful for tourist ${tourist.blockchainId}`)
          } else {
            console.log(`⚠️  Blockchain cleanup failed for tourist ${tourist.blockchainId}:`, blockchainResult.error)
          }
        } else {
          console.log(`⚠️  Blockchain service unavailable, skipping on-chain deletion for tourist ${tourist.blockchainId}`)
        }

        // Only release wallet AFTER blockchain deletion succeeds (or if blockchain unavailable)
        if (blockchainDeleted || !blockchainService || !blockchainService.contract) {
          // Check if wallet has pending TX jobs
          const walletIndex = tourist.assignedWallet?.index
          if (walletIndex !== null && walletIndex !== undefined) {
            if (txQueue && !txQueue.canReleaseWallet(walletIndex)) {
              console.log(`⚠️  Cannot release wallet ${walletIndex} - has pending transactions`)
            } else if (walletPool) {
              const released = walletPool.releaseWallet(walletIndex)
              if (released) {
                console.log(`✅ Released wallet ${walletIndex} back to pool`)
                
                // Update DB
                await WalletPool.findOneAndUpdate(
                  { index: walletIndex },
                  {
                    status: 'available',
                    assignedToTouristId: null,
                    assignedAt: null,
                    expiresAt: null,
                    updatedAt: new Date()
                  }
                )
              }
            }
          }
          
          // Legacy: Also release from old walletQueue if address exists
          if (walletQueue && tourist.walletAddress) {
            walletQueue.releaseWallet(tourist.walletAddress)
          }
        } else {
          console.log(`⚠️  Wallet NOT released for tourist ${tourist.blockchainId} - blockchain deletion failed`)
        }

        // Mark as inactive in MongoDB
        await Tourist.findByIdAndUpdate(tourist._id, { isActive: false })
        console.log(`Cleaned up expired tourist: ${tourist.name} (ID: ${tourist.blockchainId})`)

        // Resolve any active geofence alerts for this tourist
        try {
          const GeofenceAlert = require('./models/GeofenceAlert')
          const activeGeofenceAlerts = await GeofenceAlert.find({
            touristId: tourist.blockchainId,
            status: 'active',
            exitTime: null
          })
          
          if (activeGeofenceAlerts.length > 0) {
            console.log(`🧹 Resolving ${activeGeofenceAlerts.length} active geofence alert(s) for inactive tourist ${tourist.blockchainId}`)
            
            // Mark all active alerts as resolved
            for (const alert of activeGeofenceAlerts) {
              await alert.markAsExited({
                latitude: tourist.latitude || 0,
                longitude: tourist.longitude || 0
              })
              console.log(`✅ Resolved geofence alert ${alert._id} for inactive tourist`)
            }
          }
        } catch (geofenceError) {
          console.error(`Failed to clean up geofence alerts for tourist ${tourist.blockchainId}:`, geofenceError)
        }

        // Remove in-memory alerts for this tourist to avoid showing stale alerts
        for (let i = alerts.length - 1; i >= 0; i--) {
          if (alerts[i].touristId === tourist.blockchainId) {
            alerts.splice(i, 1);
          }
        }
      } catch (error) {
        console.error(`Failed to cleanup tourist ${tourist.blockchainId}:`, error)
      }
    }

    // Check for expired wallet assignments
    if (walletQueue) {
      const releasedCount = walletQueue.checkExpiredAssignments()
      if (releasedCount > 0) {
        console.log(`Released ${releasedCount} expired wallet assignments`)
      }
    }
  } catch (error) {
    console.error("Cleanup job error:", error)
  }
}, 24 * 60 * 60 * 1000) // Run every 24 hours instead of every hour

// ✅ FIXED Issue #13: Track last alert time to prevent duplicates
const lastAnomalyAlertTime = new Map(); // key: "touristId-anomalyType"
const ANOMALY_ALERT_COOLDOWN_MS = 10 * 60 * 1000; // 10 min cooldown

// Lightweight periodic anomaly scan using in-memory ticks
setInterval(() => {
  try {
    const now = Date.now()
    const COMM_LOSS_MS = 20 * 60 * 1000 // 20 minutes
    const INACTIVITY_MS = 30 * 60 * 1000 // 30 minutes
    const MOVEMENT_THRESHOLD_METERS = 30 // ~30m

    function haversine(lat1, lon1, lat2, lon2) {
      function toRad(v) { return (v * Math.PI) / 180 }
      const R = 6371000
      const dLat = toRad(lat2 - lat1)
      const dLon = toRad(lon2 - lon1)
      const a = Math.sin(dLat/2)**2 + Math.cos(toRad(lat1))*Math.cos(toRad(lat2))*Math.sin(dLon/2)**2
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a))
      return R * c
    }

    for (const [tid, ticks] of recentTicks.entries()) {
      if (!ticks.length) continue
      const last = ticks[ticks.length - 1]
      const lastTs = new Date(last.timestamp).getTime()
      // Communication loss
      if (now - lastTs > COMM_LOSS_MS) {
        const alertKey = `${tid}-communication_loss`
        const lastAlertTime = lastAnomalyAlertTime.get(alertKey) || 0
        
        if (now - lastAlertTime > ANOMALY_ALERT_COOLDOWN_MS) {
          const alert = {
            touristId: tid,
            type: 'communication_loss',
            severity: 'warn',
            message: 'No location update for >20 minutes',
            timestamp: new Date().toISOString()
          }
          alerts.push(alert)
          lastAnomalyAlertTime.set(alertKey, now)
          
          broadcastToClients({
            type: 'anomaly_alert',
            alert: alert
          })
        }
        continue
      }
      // Inactivity: minimal movement over 30 minutes
      const windowTicks = ticks.filter(t => now - new Date(t.timestamp).getTime() <= INACTIVITY_MS)
      if (windowTicks.length >= 2) {
        let moved = 0
        for (let i = 1; i < windowTicks.length; i++) {
          moved += haversine(
            windowTicks[i-1].latitude, windowTicks[i-1].longitude,
            windowTicks[i].latitude, windowTicks[i].longitude
          )
          if (moved > MOVEMENT_THRESHOLD_METERS) break
        }
        if (moved <= MOVEMENT_THRESHOLD_METERS) {
          const alertKey = `${tid}-prolonged_inactivity`
          const lastAlertTime = lastAnomalyAlertTime.get(alertKey) || 0
          
          if (now - lastAlertTime > ANOMALY_ALERT_COOLDOWN_MS) {
            const alert = {
              touristId: tid,
              type: 'prolonged_inactivity',
              severity: 'warn',
              message: 'Low movement over last 30 minutes',
              timestamp: new Date().toISOString()
            }
            alerts.push(alert)
            lastAnomalyAlertTime.set(alertKey, now)
            
            // Broadcast inactivity alert to all connected clients
            broadcastToClients({
              type: 'anomaly_alert',
              alert: alert
            })
          }
        }
      }
      // Keep alerts list from growing unbounded
      if (alerts.length > 100) alerts.splice(0, alerts.length - 50)
    }
  } catch (e) {
    console.error('Anomaly scan error:', e.message)
  }
}, 60 * 1000) // every minute

// Periodic blockchain health check
setInterval(async () => {
  try {
    if (blockchainService) {
      await blockchainService.healthCheck()
    }
  } catch (error) {
    console.error('Periodic blockchain health check error:', error)
  }
}, 2 * 60 * 1000) // Every 2 minutes

// Listen to blockchain status changes and broadcast to clients
blockchainStatusTracker.onStatusChange((event) => {
  console.log('Broadcasting blockchain status change:', event.type)
  broadcastToClients({
    type: 'blockchain_status_change',
    status: event.type,
    error: event.error || null,
    timestamp: event.timestamp,
    isAvailable: event.type === 'blockchain_available'
  })
})

// ✅ FIXED Issue #5: Removed duplicate periodic geofencing check
// Geofencing is already checked in real-time during location updates (line 816-914)
// Periodic checks create duplicate alerts and waste resources

// ✅ NEW: Automatic cleanup of stale geofence alerts (tourists who exited zones)
setInterval(async () => {
  try {
    if (!isMongoConnected()) return
    
    const GeoFencingService = require('./services/geoFencingService')
    
    // Get all active geofence alerts
    const activeAlerts = await GeofenceAlert.find({ 
      status: 'active',
      exitTime: null 
    })
    
    if (activeAlerts.length === 0) return
    
    console.log(`🧹 Checking ${activeAlerts.length} active geofence alerts for stale entries...`)
    
    // Get all tourists
    const tourists = await Tourist.find({ isActive: true })
    const touristMap = new Map(tourists.map(t => [t.blockchainId, t]))
    
    for (const alert of activeAlerts) {
      const tourist = touristMap.get(alert.touristId)
      
      // If tourist no longer exists or is inactive, resolve alert
      if (!tourist) {
        console.log(`✅ Resolving alert for inactive tourist ${alert.touristId}`)
        alert.status = 'resolved'
        alert.exitTime = new Date()
        alert.lastUpdated = new Date()
        await alert.save()
        continue
      }
      
      // Check if tourist is still in the zone
      const result = await GeoFencingService.checkTouristLocation(
        tourist.blockchainId,
        tourist.latitude,
        tourist.longitude,
        tourist.name
      )
      
      // If not in any zone or not in the specific zone, processZoneExit was called
      // The geoFencingService handles marking as resolved automatically
    }
  } catch (error) {
    console.error('Stale geofence alert cleanup error:', error)
  }
}, 5 * 60 * 1000) // Check every 5 minutes

// Error handling middleware
app.use((error, req, res, next) => {
  console.error("Server error:", error)
  res.status(500).json({ error: "Internal server error" })
})

// Graceful shutdown
process.on("SIGINT", () => {
  console.log("Shutting down gracefully...")
  if (iotSimulation) {
    iotSimulation.stopAllSimulations()
  }
  process.exit(0)
})

// Initialize and start server
async function startServer() {
  try {
    // 1. Connect to MongoDB first (single connection point)
    await mongoose.connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 30000,
      socketTimeoutMS: 0,
      connectTimeoutMS: 30000,
      maxPoolSize: 10,
      minPoolSize: 2,
      maxIdleTimeMS: 30000,
      retryWrites: true,
      retryReads: true,
      heartbeatFrequencyMS: 10000,
    });
    mongoConnected = true;
    console.log("✅ Connected to MongoDB Atlas successfully");

    // 2. Ensure Mongo indexes + seed data
    //await ensureTouristIndexes();
    //await seedPoliceStationsIfEmpty();
    //await seedSampleZonesIfEmpty();

    // 3. Initialize blockchain / IoT services AFTER DB is ready
    await initServices();
    
    // 3.5. Immediately cleanup expired tourists on startup
    console.log('🧹 Checking for expired tourists...');
    try {
      const expiredTourists = await Tourist.find({
        tripEnd: { $lt: new Date() },
        isActive: true
      });
      
      if (expiredTourists.length > 0) {
        console.log(`Found ${expiredTourists.length} expired tourists, deactivating...`);
        for (const tourist of expiredTourists) {
          tourist.isActive = false;
          await tourist.save();
          console.log(`✅ Deactivated: ${tourist.name} (trip ended: ${tourist.tripEnd})`);
        }
      } else {
        console.log('✅ No expired tourists found');
      }
    } catch (cleanupError) {
      console.error('⚠️  Startup cleanup error:', cleanupError);
    }

    // 4. Start server
    server.listen(PORT, "0.0.0.0", () => {
      console.log(`Server running on http://0.0.0.0:${PORT}`);
      console.log(`WebSocket server running on ws://0.0.0.0:${PORT}/ws`);
    });
  } catch (err) {
    console.error("❌ Error starting server:", err);
    process.exit(1);
  }
}

startServer()

