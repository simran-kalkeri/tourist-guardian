# Recommendations Feature Setup

## ✅ What's Been Created

1. **Backend Service** - `backend/services/recommendationsService.js`
   - Uses OpenStreetMap Overpass API (free, no API key needed)
   - Fetches nearby attractions, restaurants, and hotels
   - Calculates distances and sorts by proximity

2. **Backend API Endpoint** - Added to `backend/server.js`
   - `GET /api/recommendations?latitude=X&longitude=Y`
   - Returns categorized recommendations based on location

3. **Mobile Screen** - `mobile/src/screens/RecommendationsScreen.js`
   - Beautiful tab-based interface
   - Shows attractions, restaurants, hotels in separate tabs
   - Features:
     - Get directions (opens Google Maps)
     - Call phone numbers
     - Open websites
     - Pull-to-refresh
     - Distance display

## 🚀 Quick Integration Steps

### Step 1: Add to Navigation (App.js or navigation file)

Find your navigation setup and add the Recommendations screen:

```javascript
import RecommendationsScreen from './src/screens/RecommendationsScreen';

// In your Stack.Navigator or Tab.Navigator:
<Stack.Screen 
  name="Recommendations" 
  component={RecommendationsScreen}
  options={{ 
    title: 'Recommendations',
    headerShown: false // The screen has its own header
  }}
/>
```

### Step 2: Add Navigation Button

In your main tourist screen (e.g., MapScreen or HomeScreen), add a button:

```javascript
<TouchableOpacity
  style={styles.recommendationsButton}
  onPress={() => navigation.navigate('Recommendations')}
>
  <Ionicons name="compass-outline" size={24} color="#fff" />
  <Text style={styles.buttonText}>Explore Nearby</Text>
</TouchableOpacity>
```

### Step 3: Restart Backend Server

```bash
cd backend
npm start
```

### Step 4: Restart Mobile App

```bash
cd mobile
npx expo start
```

## 🎨 Features

- **3 Categories**: Attractions, Restaurants, Hotels
- **Auto-location**: Uses tourist's current GPS location
- **Distance Sorting**: Shows nearest places first
- **Quick Actions**:
  - 🧭 Get Directions (Google Maps)
  - 📞 Call phone numbers
  - 🌐 Open websites
- **Pull to Refresh**: Update recommendations anytime
- **Beautiful UI**: Material Design with green theme

## 🌍 Data Source

Uses **OpenStreetMap** via Overpass API:
- ✅ Free (no API key required)
- ✅ Global coverage
- ✅ Community-maintained
- ✅ No rate limits for reasonable use

## 📱 Permissions Required

The app already requests location permission, so no additional setup needed!

## 🔧 Customization

To adjust search radius, edit `backend/services/recommendationsService.js`:

```javascript
this.searchRadius = 5000; // Change from 5km to desired radius in meters
```

## 🐛 Testing

1. Open mobile app
2. Navigate to Recommendations screen
3. Allow location permission
4. Wait for recommendations to load
5. Switch between tabs (Attractions, Restaurants, Hotels)
6. Click "Directions" to test Google Maps integration

## 📝 Notes

- First load may take 5-10 seconds (fetching from OpenStreetMap)
- Pull down to refresh if you move to a new location
- Works globally (not limited to India)
- No backend database needed - fetches in real-time
