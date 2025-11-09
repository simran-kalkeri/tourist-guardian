const axios = require('axios');

class RecommendationsService {
  constructor() {
    this.overpassUrl = 'https://overpass-api.de/api/interpreter';
    this.searchRadius = 5000; // 5km radius
  }

  // Get nearby tourist attractions
  async getNearbyAttractions(latitude, longitude, radius = this.searchRadius) {
    const query = `
      [out:json];
      (
        node["tourism"="attraction"](around:${radius},${latitude},${longitude});
        node["tourism"="museum"](around:${radius},${latitude},${longitude});
        node["tourism"="viewpoint"](around:${radius},${latitude},${longitude});
        node["historic"](around:${radius},${latitude},${longitude});
        node["natural"="peak"](around:${radius},${latitude},${longitude});
        way["tourism"="attraction"](around:${radius},${latitude},${longitude});
      );
      out center 20;
    `;

    try {
      const response = await axios.post(this.overpassUrl, query, {
        timeout: 10000,
        headers: { 'Content-Type': 'text/plain' }
      });

      return this.parseOverpassResponse(response.data, 'attraction');
    } catch (error) {
      console.error('Error fetching attractions:', error.message);
      return [];
    }
  }

  // Get nearby restaurants
  async getNearbyRestaurants(latitude, longitude, radius = this.searchRadius) {
    const query = `
      [out:json];
      (
        node["amenity"="restaurant"](around:${radius},${latitude},${longitude});
        node["amenity"="cafe"](around:${radius},${latitude},${longitude});
        node["amenity"="fast_food"](around:${radius},${latitude},${longitude});
      );
      out center 20;
    `;

    try {
      const response = await axios.post(this.overpassUrl, query, {
        timeout: 10000,
        headers: { 'Content-Type': 'text/plain' }
      });

      return this.parseOverpassResponse(response.data, 'restaurant');
    } catch (error) {
      console.error('Error fetching restaurants:', error.message);
      return [];
    }
  }

  // Get nearby hotels
  async getNearbyHotels(latitude, longitude, radius = this.searchRadius) {
    const query = `
      [out:json];
      (
        node["tourism"="hotel"](around:${radius},${latitude},${longitude});
        node["tourism"="guest_house"](around:${radius},${latitude},${longitude});
        node["tourism"="hostel"](around:${radius},${latitude},${longitude});
      );
      out center 20;
    `;

    try {
      const response = await axios.post(this.overpassUrl, query, {
        timeout: 10000,
        headers: { 'Content-Type': 'text/plain' }
      });

      return this.parseOverpassResponse(response.data, 'hotel');
    } catch (error) {
      console.error('Error fetching hotels:', error.message);
      return [];
    }
  }

  // Parse Overpass API response
  parseOverpassResponse(data, category) {
    if (!data.elements) return [];

    return data.elements
      .filter(element => element.tags && element.tags.name)
      .map(element => {
        const lat = element.lat || element.center?.lat;
        const lon = element.lon || element.center?.lon;
        
        return {
          id: element.id,
          name: element.tags.name,
          category: category,
          type: element.tags.tourism || element.tags.amenity || element.tags.historic || 'unknown',
          latitude: lat,
          longitude: lon,
          address: this.extractAddress(element.tags),
          cuisine: element.tags.cuisine,
          rating: element.tags.stars,
          website: element.tags.website,
          phone: element.tags.phone,
          opening_hours: element.tags.opening_hours,
          description: element.tags.description || element.tags.tourism || element.tags.historic,
          distance: null // Will be calculated on client side
        };
      })
      .filter(place => place.latitude && place.longitude);
  }

  // Extract address from OSM tags
  extractAddress(tags) {
    const parts = [];
    if (tags['addr:street']) parts.push(tags['addr:street']);
    if (tags['addr:housenumber']) parts.push(tags['addr:housenumber']);
    if (tags['addr:city']) parts.push(tags['addr:city']);
    return parts.join(', ') || 'Address not available';
  }

  // Calculate distance between two points (Haversine formula)
  calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // Earth's radius in km
    const dLat = this.toRad(lat2 - lat1);
    const dLon = this.toRad(lon2 - lon1);
    const a = 
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.toRad(lat1)) * Math.cos(this.toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  toRad(value) {
    return value * Math.PI / 180;
  }

  // Get all recommendations for a location
  async getAllRecommendations(latitude, longitude, radius = this.searchRadius) {
    try {
      console.log(`🗺️  Fetching recommendations for location: ${latitude}, ${longitude}`);
      
      const [attractions, restaurants, hotels] = await Promise.all([
        this.getNearbyAttractions(latitude, longitude, radius),
        this.getNearbyRestaurants(latitude, longitude, radius),
        this.getNearbyHotels(latitude, longitude, radius)
      ]);

      // Add distance to each recommendation
      const addDistance = (places) => places.map(place => ({
        ...place,
        distance: this.calculateDistance(latitude, longitude, place.latitude, place.longitude)
      })).sort((a, b) => a.distance - b.distance);

      return {
        success: true,
        location: { latitude, longitude },
        attractions: addDistance(attractions),
        restaurants: addDistance(restaurants),
        hotels: addDistance(hotels),
        total: attractions.length + restaurants.length + hotels.length
      };
    } catch (error) {
      console.error('Error getting recommendations:', error);
      return {
        success: false,
        error: error.message,
        attractions: [],
        restaurants: [],
        hotels: []
      };
    }
  }
}

module.exports = new RecommendationsService();
