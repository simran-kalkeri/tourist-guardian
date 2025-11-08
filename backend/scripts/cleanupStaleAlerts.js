// Script to clean up stale geofence alerts
const mongoose = require('mongoose');
require('dotenv').config();

const MONGODB_URI = process.env.MONGODB_URI || "mongodb+srv://siteadmin:officer123@cluster0.l6busjy.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0";

const geofenceAlertSchema = new mongoose.Schema({
  touristId: Number,
  touristName: String,
  latitude: Number,
  longitude: Number,
  zoneId: String,
  zoneName: String,
  zoneRiskLevel: String,
  status: String,
  exitTime: Date,
  entryTime: Date,
  lastUpdated: Date
}, { collection: 'geofence_alerts' });

const GeofenceAlert = mongoose.model('GeofenceAlert', geofenceAlertSchema);

const zoneSchema = new mongoose.Schema({
  zone_id: String,
  name: String,
  zone_type: String,
  latitude: Number,
  longitude: Number,
  radius: Number,
  polygon_coordinates: Array,
  risk_level: String
}, { collection: 'zones' });

const Zone = mongoose.model('Zone', zoneSchema);

// Calculate distance between two points
function getDistanceFromLatLonInMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000; // Earth radius in meters
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

// Check if point is in polygon
function isPointInPolygon(lat, lon, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0], yi = polygon[i][1];
    const xj = polygon[j][0], yj = polygon[j][1];
    const intersect = ((yi > lon) !== (yj > lon)) &&
      (lat < (xj - xi) * (lon - yi) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

async function cleanupStaleAlerts() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('✅ Connected to MongoDB');

    // Get all active geofence alerts
    const activeAlerts = await GeofenceAlert.find({ 
      status: 'active',
      exitTime: null 
    });

    console.log(`Found ${activeAlerts.length} active geofence alerts`);

    // Load all zones
    const zones = await Zone.find({});
    console.log(`Loaded ${zones.length} zones`);

    let resolved = 0;

    for (const alert of activeAlerts) {
      // Find the zone
      const zone = zones.find(z => z.zone_id === alert.zoneId);
      
      if (!zone) {
        console.log(`⚠️  Zone ${alert.zoneId} not found, resolving alert`);
        alert.status = 'resolved';
        alert.exitTime = new Date();
        alert.lastUpdated = new Date();
        await alert.save();
        resolved++;
        continue;
      }

      // Check if tourist is still in zone
      let isInZone = false;
      
      if (zone.zone_type === 'circle') {
        const distance = getDistanceFromLatLonInMeters(
          alert.latitude, alert.longitude,
          zone.latitude, zone.longitude
        );
        isInZone = distance <= zone.radius;
      } else if (zone.zone_type === 'polygon' && zone.polygon_coordinates.length > 0) {
        isInZone = isPointInPolygon(alert.latitude, alert.longitude, zone.polygon_coordinates);
      }

      if (!isInZone) {
        console.log(`✅ Resolving stale alert: Tourist ${alert.touristName} (ID: ${alert.touristId}) is no longer in zone ${zone.name}`);
        alert.status = 'resolved';
        alert.exitTime = new Date();
        alert.lastUpdated = new Date();
        await alert.save();
        resolved++;
      } else {
        console.log(`📍 Tourist ${alert.touristName} is still in zone ${zone.name}`);
      }
    }

    console.log(`\n✅ Cleanup complete! Resolved ${resolved} stale alerts`);
    
    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  }
}

cleanupStaleAlerts();
