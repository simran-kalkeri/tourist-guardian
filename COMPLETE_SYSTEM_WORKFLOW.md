# COMPLETE SYSTEM WORKFLOW - Tourist Guardian

## 🎯 **END-TO-END WORKFLOW OVERVIEW**

```
Registration → Face Verification → Blockchain ID → Location Tracking → 
AI/ML Analysis → Geo-fence Monitoring → SOS Alerts → E-FIR Generation
```

---

## 📱 **STEP 1: TOURIST REGISTRATION FLOW**

### **Mobile App Registration (`mobile/src/screens/RegistrationScreen.js`)**

```javascript
// 1.1 Tourist opens mobile app and starts registration
handleRegister = async () => {
  // Validation checks
  if (!name || !aadharOrPassport || !emergencyContact) return error
  
  // 🔥 CRITICAL: Face verification required
  if (!faceVerified) {
    Alert.alert('Face Verification Required')
    return takePicture()
  }
  
  // Send registration data to backend
  POST /api/tourists/register
}
```

### **Face Verification Process (`mobile/src/screens/RegistrationScreen.js`)**

```javascript
// 1.2 Face Verification Integration
takePicture = async () => {
  // Request camera permissions
  const { status } = await ImagePicker.requestCameraPermissionsAsync()
  
  // Capture photo
  const result = await ImagePicker.launchCameraAsync({
    allowsEditing: true,
    quality: 0.8,
    base64: true
  })
  
  // Send to external face verification API
  await verifyFace(imageBase64)
}

verifyFace = async (imageBase64) => {
  const formData = new FormData()
  formData.append('ref_file', imageFile)
  formData.append('live_file', imageFile)
  
  // External API call
  const response = await fetch('http://10.1.24.194:8000/verify-text', {
    method: 'POST',
    body: formData
  })
  
  // Process verification result
  if (result.verified === true) {
    setFaceVerified(true)
    Alert.alert('✅ Face Verified Successfully!')
  }
}
```

### **Backend Registration Handler (`backend/server.js` lines 508-690)**

```javascript
// 1.3 Backend processes registration
app.post("/api/tourists/register", async (req, res) => {
  // Extract registration data
  const { name, aadharOrPassport, tripStart, tripEnd, emergencyContact, 
          itinerary, faceVerified, verificationTimestamp } = req.body
  
  // 🔥 Face verification validation
  if (!faceVerified) {
    return res.status(400).json({ 
      error: "Face verification required" 
    })
  }
  
  // Assign blockchain wallet from pool
  const assignedWallet = walletPool.assignWallet(0, tripEnd)
  
  // Register on blockchain
  const tempWallet = new ethers.Wallet(assignedWallet.privateKey, provider)
  const tx = await tempContract.registerTourist(
    name, aadharOrPassport, tripStartTimestamp, 
    tripEndTimestamp, emergencyContact
  )
  
  // Save to MongoDB with face verification data
  const tourist = new Tourist({
    blockchainId: blockchainResult.touristId,
    walletAddress: assignedWallet.address,
    name, aadharOrPassport, emergencyContact,
    faceVerified: true,
    faceVerificationTimestamp: new Date()
  })
  
  await tourist.save()
})
```

---

## 📍 **STEP 2: REAL-TIME LOCATION TRACKING**

### **Mobile GPS Tracking (`mobile/src/screens/MapScreen.js`)**

```javascript
// 2.1 Mobile app starts GPS tracking
useEffect(() => {
  // Request location permissions
  const { status } = await Location.requestForegroundPermissionsAsync()
  
  // Get initial location
  const loc = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.High
  })
  
  // Start continuous tracking
  const sub = Location.watchPositionAsync({ 
    accuracy: Location.Accuracy.High,
    timeInterval: 3000, // Every 3 seconds
    distanceInterval: 5 // Every 5 meters
  }, async (loc) => {
    const { latitude, longitude, accuracy } = loc.coords
    
    // Send to backend
    await fetch(`${API_BASE}/api/tourists/${touristId}/location`, {
      method: 'POST',
      body: JSON.stringify({ latitude, longitude, accuracy })
    })
  })
}, [])
```

### **Backend Location Processing (`backend/server.js` lines 747-969)**

```javascript
// 2.2 Backend processes location updates
app.post("/api/tourists/:id/location", async (req, res) => {
  const { latitude, longitude } = req.body
  const touristId = req.params.id
  
  // Update MongoDB with real GPS coordinates
  const tourist = await Tourist.findOneAndUpdate(
    { blockchainId: Number(touristId) },
    {
      latitude, longitude,
      locationSource: 'device',
      deviceTracked: true,
      lastDeviceFixAt: new Date()
    }
  )
  
  // Store in time-series for anomaly detection
  const entry = { timestamp: new Date(), latitude, longitude }
  const arr = recentTicks.get(touristId) || []
  arr.push(entry)
  recentTicks.set(touristId, arr)
  
  // Proceed to geo-fencing check...
})
```

---

## 🗺️ **STEP 3: GEO-FENCING MONITORING**

### **Geo-fence Boundary Checking (`backend/server.js` lines 832-931)**

```javascript
// 3.1 Check if tourist entered risk zones
const GeoFencingService = require('./services/geoFencingService')
const geofenceResult = await GeoFencingService.checkTouristLocation(
  touristId, latitude, longitude, tourist.name
)

// 3.2 Process geo-fence alerts
if (geofenceResult.isInZone && geofenceResult.enteredZones > 0) {
  const highRiskZones = geofenceResult.zones.filter(z => z.risk_level === 'high')
  const zoneName = geofenceResult.zones.map(z => z.name).join(', ')
  
  // Create geofence alert
  const geofenceAlert = {
    type: 'geofence_alert',
    touristId: touristId,
    message: `${tourist.name} entered ${highRiskZones.length > 0 ? 'high-risk' : 'risk'} zone: ${zoneName}`,
    severity: geofenceResult.alert_required ? 'high' : 'warn',
    zones: geofenceResult.zones,
    tourist: {
      name: tourist.name,
      latitude: tourist.latitude,
      longitude: tourist.longitude
    }
  }
  
  // Save to database
  const alertDoc = new Alert(geofenceAlert)
  await alertDoc.save()
  
  // Broadcast real-time alert
  broadcastToClients({
    type: "geofence_alert",
    touristId: touristId,
    alert: geofenceAlert,
    zones: geofenceResult.zones
  })
}
```

### **Mobile App Receives Geo-fence Alerts (`mobile/src/screens/MapScreen.js`)**

```javascript
// 3.3 Mobile app processes geo-fence alerts
wsRef.current.onmessage = (event) => {
  const data = JSON.parse(event.data)
  
  if (data.type === 'geofence_alert' && data.touristId === Number(touristId)) {
    handleGeofenceAlert(data)
  }
}

handleGeofenceAlert = (alertData) => {
  const { zones } = alertData
  const highRiskZones = zones.filter(z => z.risk_level === 'high')
  const zoneName = zones.map(z => z.name).join(', ')
  
  // Show visual alert to tourist
  Alert.alert(
    highRiskZones.length > 0 ? '🚨 HIGH RISK ZONE ALERT!' : '⚠️ Risk Zone Alert',
    `You have entered: ${zoneName}\n\nPlease exercise caution.`,
    [
      { text: 'Understood' },
      { text: 'Get Safety Tips', onPress: () => showSafetyTips(zones) }
    ]
  )
}
```

---

## 🤖 **STEP 4: AI/ML ANOMALY DETECTION**

### **ML Service Integration (`ml/service.py`)**

```python
# 4.1 AI/ML anomaly detection service
@app.post("/predict")
async def predict_safety(request: PredictionRequest):
    records = request.records
    results = []
    
    for record in records:
        # Feature engineering
        features = extract_features(record)
        
        # Safety score prediction (LightGBM)
        safety_score = safety_model.predict([features])[0]
        
        # Anomaly detection (Isolation Forest)
        anomaly_score = anomaly_model.decision_function([features])[0]
        is_anomaly = anomaly_model.predict([features])[0] == -1
        
        # Generate explanations
        explanations = generate_explanations(features, safety_score)
        
        results.append({
            "tourist_id": record.tourist_id,
            "predicted_safety": float(safety_score),
            "is_anomaly": is_anomaly,
            "explanations": explanations
        })
    
    return {"success": True, "results": results}
```

### **Backend ML Integration (`backend/server.js` lines 1678-1707)**

```javascript
// 4.2 Backend calls ML service for predictions
app.post("/api/ml/predict", async (req, res) => {
  try {
    const response = await axios.post(`${ML_SERVICE_URL}/predict`, req.body)
    res.json(response.data)
  } catch (error) {
    res.status(500).json({ 
      success: false,
      error: "ML prediction failed: " + error.message 
    })
  }
})

// 4.3 Anomaly detection during location updates
try {
  const anomalies = await anomalyDetectorService.detectAnomalies(
    touristId,
    { latitude, longitude, accuracy: 10, timestamp: new Date() },
    tourist.itinerary || []
  )
  
  if (anomalies.length > 0) {
    console.log(`🤖 Detected ${anomalies.length} anomalies for tourist ${touristId}`)
    // Process anomalies...
  }
} catch (error) {
  console.error('Anomaly detection error:', error)
}
```

---

## 🚨 **STEP 5: SOS ALERT SYSTEM**

### **Mobile SOS Trigger (`mobile/src/screens/MapScreen.js`)**

```javascript
// 5.1 Tourist triggers SOS
const triggerSOS = async () => {
  try {
    // Send immediate location update
    await fetch(`${API_BASE}/api/tourists/${touristId}/location`, {
      method: 'POST',
      body: JSON.stringify({ 
        latitude: coords.latitude, 
        longitude: coords.longitude 
      })
    })
    
    // Trigger SOS alert
    await fetch(`${API_BASE}/api/tourists/${touristId}/sos`, { 
      method: 'POST' 
    })
    
    Alert.alert('SOS', 'SOS triggered and shared with authorities')
  } catch (e) { 
    Alert.alert('Failed', e.message) 
  }
}
```

### **Backend SOS Processing (`backend/server.js` lines 972-1072)**

```javascript
// 5.2 Backend processes SOS alerts
app.post("/api/tourists/:id/sos", async (req, res) => {
  const touristId = req.params.id
  
  // Update tourist SOS status
  const tourist = await Tourist.findOneAndUpdate(
    { blockchainId: Number(touristId) },
    { sosActive: true, updatedAt: new Date() },
    { new: true }
  )
  
  // Create SOS alert
  const sosAlert = {
    touristId: touristId,
    type: 'sos_alert',
    severity: 'high',
    message: `SOS alert triggered by ${tourist.name} (ID: ${touristId})`,
    timestamp: new Date().toISOString(),
    tourist: {
      name: tourist.name,
      latitude: tourist.displayLatitude,
      longitude: tourist.displayLongitude
    }
  }
  
  // Save to database
  const alertDoc = new Alert(sosAlert)
  await alertDoc.save()
  
  // Broadcast SOS alert to all dashboards
  broadcastToClients({
    type: 'sos_alert',
    touristId: touristId,
    tourist: tourist,
    severity: 'high',
    message: sosAlert.message
  })
  
  // Enqueue SOS transaction for blockchain
  const txJobId = txQueue.enqueueJob(
    touristId, walletIndex, 'sos', sosPayload
  )
})
```

---

## 🚓 **STEP 6: E-FIR GENERATION**

### **Automated E-FIR Creation (`backend/server.js` lines 1295-1343)**

```javascript
// 6.1 Generate E-FIR for SOS incidents
app.post("/api/efir", async (req, res) => {
  const { touristId, reason } = req.body
  const tourist = await Tourist.findOne({ blockchainId: touristId })
  
  // Get recent location data
  const ticks = recentTicks.get(touristId) || []
  const lastLocation = ticks[ticks.length - 1] || {
    latitude: tourist.latitude,
    longitude: tourist.longitude
  }
  
  // Generate unique E-FIR number
  const efirNumber = `EFIR-${Date.now()}-${touristId}`
  
  // Find nearest police station using Haversine distance
  const stations = await PoliceStation.find({})
  let nearest = null
  let nearestDist = Number.POSITIVE_INFINITY
  
  for (const station of stations) {
    const distance = haversine(
      lastLocation.latitude, lastLocation.longitude,
      station.latitude, station.longitude
    )
    if (distance < nearestDist) {
      nearestDist = distance
      nearest = station
    }
  }
  
  // Create E-FIR document
  const efirDoc = await EFIR.create({
    efirNumber,
    touristId,
    touristName: tourist.name,
    incidentType: reason || 'Safety Alert',
    description: `E-FIR generated for tourist ${tourist.name} due to: ${reason}`,
    latitude: lastLocation.latitude,
    longitude: lastLocation.longitude,
    lastKnownLocation: lastLocation,
    status: 'pending',
    assignedStationId: nearest?._id,
    assignedStationName: nearest?.name,
    generatedBy: 'System'
  })
  
  // Broadcast E-FIR creation
  broadcastToClients({ 
    type: 'efir_created', 
    efir: efirDoc 
  })
})
```

### **Dashboard E-FIR Management (`frontend/src/components/`)**

```javascript
// 6.2 Police dashboard receives E-FIR
useEffect(() => {
  // WebSocket listener for new E-FIRs
  ws.onmessage = (event) => {
    const data = JSON.parse(event.data)
    
    if (data.type === 'efir_created') {
      // Add new E-FIR to dashboard
      setEfirs(prev => [data.efir, ...prev])
      
      // Show notification
      showNotification(`New E-FIR: ${data.efir.efirNumber}`)
    }
  }
}, [])

// 6.3 Update E-FIR status
const updateEfirStatus = async (efirId, status) => {
  await fetch(`/api/efir/${efirId}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status })
  })
}
```

---

## 📊 **STEP 7: REAL-TIME DASHBOARD MONITORING**

### **Admin Dashboard Real-time Updates (`frontend/src/components/Dashboard.jsx`)**

```javascript
// 7.1 Dashboard receives all real-time events
useEffect(() => {
  const ws = new WebSocket('ws://localhost:5000/ws')
  
  ws.onmessage = (event) => {
    const data = JSON.parse(event.data)
    
    switch(data.type) {
      case 'location_update':
        updateTouristLocation(data.touristId, data.latitude, data.longitude)
        break
        
      case 'geofence_alert':
        addAlert({
          type: 'geofence',
          tourist: data.tourist,
          zones: data.zones,
          timestamp: data.timestamp
        })
        break
        
      case 'sos_alert':
        addAlert({
          type: 'sos',
          tourist: data.tourist,
          severity: 'critical',
          timestamp: data.timestamp
        })
        showSOSModal(data.tourist)
        break
        
      case 'efir_created':
        addEfir(data.efir)
        break
    }
  }
}, [])
```

---

## 🔄 **COMPLETE WORKFLOW SUMMARY**

```mermaid
flowchart TD
    A[📱 Tourist Opens App] --> B[📝 Registration Form]
    B --> C[📸 Face Verification]
    C --> D{Face Verified?}
    D -->|No| C
    D -->|Yes| E[⛓️ Blockchain Registration]
    E --> F[📍 GPS Tracking Starts]
    F --> G[📡 Location Update Every 3s]
    G --> H[🗺️ Geo-fence Check]
    H --> I{In Risk Zone?}
    I -->|Yes| J[🚨 Geo-fence Alert]
    I -->|No| K[🤖 AI/ML Analysis]
    J --> L[📱 Alert to Tourist]
    K --> M{Anomaly Detected?}
    M -->|Yes| N[⚠️ Anomaly Alert]
    M -->|No| O[✅ Normal Monitoring]
    L --> O
    N --> O
    O --> P{SOS Triggered?}
    P -->|No| G
    P -->|Yes| Q[🚨 SOS Alert]
    Q --> R[📊 Dashboard Alert]
    Q --> S[🚓 E-FIR Generation]
    S --> T[👮 Police Assignment]
    T --> U[📝 Incident Response]
    R --> V[📈 Analytics Update]
    U --> W[✅ Case Resolution]
    
    style C fill:#fff3e0
    style E fill:#f3e5f5
    style J fill:#ffebee
    style Q fill:#ffebee
    style S fill:#e3f2fd
```

## 🎯 **KEY INTEGRATION POINTS**

1. **Registration → Face Verification**: Mandatory biometric auth
2. **Face Verification → Blockchain**: Immutable identity creation
3. **Location Tracking → AI/ML**: Real-time risk assessment
4. **AI/ML → Geo-fencing**: Multi-layer safety monitoring
5. **Geo-fencing → Alerts**: Instant risk notifications
6. **SOS → E-FIR**: Automated emergency response
7. **All Events → Dashboard**: Real-time command center

This workflow demonstrates your **enterprise-grade safety ecosystem** with **end-to-end automation**! 🚀