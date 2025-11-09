import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Linking,
  Alert
} from 'react-native';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL } from '../config';

const RecommendationsScreen = () => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [recommendations, setRecommendations] = useState({
    attractions: [],
    restaurants: [],
    hotels: []
  });
  const [selectedCategory, setSelectedCategory] = useState('attractions');
  const [location, setLocation] = useState(null);

  useEffect(() => {
    fetchRecommendations();
  }, []);

  const fetchRecommendations = async () => {
    try {
      // Get current location
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Location permission is required for recommendations');
        setLoading(false);
        return;
      }

      const currentLocation = await Location.getCurrentPositionAsync({});
      setLocation(currentLocation.coords);

      // Fetch recommendations
      const response = await fetch(
        `${API_BASE_URL}/api/recommendations?latitude=${currentLocation.coords.latitude}&longitude=${currentLocation.coords.longitude}`
      );
      const data = await response.json();

      if (data.success) {
        setRecommendations({
          attractions: data.attractions || [],
          restaurants: data.restaurants || [],
          hotels: data.hotels || []
        });
      }
    } catch (error) {
      console.error('Error fetching recommendations:', error);
      Alert.alert('Error', 'Failed to fetch recommendations');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    fetchRecommendations();
  };

  const openInMaps = (latitude, longitude, name) => {
    const url = `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
    Linking.openURL(url);
  };

  const callPhone = (phone) => {
    if (phone) {
      Linking.openURL(`tel:${phone}`);
    }
  };

  const openWebsite = (website) => {
    if (website) {
      Linking.openURL(website);
    }
  };

  const getCategoryIcon = (category) => {
    switch (category) {
      case 'attractions':
        return 'compass-outline';
      case 'restaurants':
        return 'restaurant-outline';
      case 'hotels':
        return 'bed-outline';
      default:
        return 'location-outline';
    }
  };

  const renderRecommendationCard = (item) => (
    <View key={item.id} style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.cardTitleRow}>
          <Ionicons name={getCategoryIcon(item.category)} size={24} color="#4CAF50" />
          <Text style={styles.cardTitle}>{item.name}</Text>
        </View>
        <Text style={styles.distance}>
          {item.distance ? `${item.distance.toFixed(2)} km` : 'N/A'}
        </Text>
      </View>

      {item.description && (
        <Text style={styles.description}>{item.description}</Text>
      )}

      {item.address && (
        <View style={styles.infoRow}>
          <Ionicons name="location-outline" size={16} color="#666" />
          <Text style={styles.infoText}>{item.address}</Text>
        </View>
      )}

      {item.cuisine && (
        <View style={styles.infoRow}>
          <Ionicons name="restaurant-outline" size={16} color="#666" />
          <Text style={styles.infoText}>Cuisine: {item.cuisine}</Text>
        </View>
      )}

      {item.opening_hours && (
        <View style={styles.infoRow}>
          <Ionicons name="time-outline" size={16} color="#666" />
          <Text style={styles.infoText}>{item.opening_hours}</Text>
        </View>
      )}

      <View style={styles.actions}>
        <TouchableOpacity
          style={styles.actionButton}
          onPress={() => openInMaps(item.latitude, item.longitude, item.name)}
        >
          <Ionicons name="navigate-outline" size={20} color="#fff" />
          <Text style={styles.actionButtonText}>Directions</Text>
        </TouchableOpacity>

        {item.phone && (
          <TouchableOpacity
            style={[styles.actionButton, styles.actionButtonSecondary]}
            onPress={() => callPhone(item.phone)}
          >
            <Ionicons name="call-outline" size={20} color="#4CAF50" />
            <Text style={[styles.actionButtonText, styles.actionButtonTextSecondary]}>Call</Text>
          </TouchableOpacity>
        )}

        {item.website && (
          <TouchableOpacity
            style={[styles.actionButton, styles.actionButtonSecondary]}
            onPress={() => openWebsite(item.website)}
          >
            <Ionicons name="globe-outline" size={20} color="#4CAF50" />
            <Text style={[styles.actionButtonText, styles.actionButtonTextSecondary]}>Website</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#4CAF50" />
        <Text style={styles.loadingText}>Finding recommendations near you...</Text>
      </View>
    );
  }

  const currentData = recommendations[selectedCategory] || [];

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Recommendations</Text>
        {location && (
          <Text style={styles.headerSubtitle}>
            Based on your current location
          </Text>
        )}
      </View>

      <View style={styles.tabs}>
        {['attractions', 'restaurants', 'hotels'].map((category) => (
          <TouchableOpacity
            key={category}
            style={[
              styles.tab,
              selectedCategory === category && styles.tabActive
            ]}
            onPress={() => setSelectedCategory(category)}
          >
            <Ionicons
              name={getCategoryIcon(category)}
              size={24}
              color={selectedCategory === category ? '#4CAF50' : '#999'}
            />
            <Text
              style={[
                styles.tabText,
                selectedCategory === category && styles.tabTextActive
              ]}
            >
              {category.charAt(0).toUpperCase() + category.slice(1)}
            </Text>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {recommendations[category]?.length || 0}
              </Text>
            </View>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView
        style={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {currentData.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="search-outline" size={64} color="#ccc" />
            <Text style={styles.emptyText}>No {selectedCategory} found nearby</Text>
            <Text style={styles.emptySubtext}>Try refreshing or moving to a different location</Text>
          </View>
        ) : (
          currentData.map(renderRecommendationCard)
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5'
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5f5'
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#666'
  },
  header: {
    backgroundColor: '#4CAF50',
    padding: 20,
    paddingTop: 60
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#fff'
  },
  headerSubtitle: {
    fontSize: 14,
    color: '#fff',
    marginTop: 4,
    opacity: 0.9
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0'
  },
  tab: {
    flex: 1,
    flexDirection: 'column',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 3,
    borderBottomColor: 'transparent'
  },
  tabActive: {
    borderBottomColor: '#4CAF50'
  },
  tabText: {
    fontSize: 12,
    color: '#999',
    marginTop: 4
  },
  tabTextActive: {
    color: '#4CAF50',
    fontWeight: '600'
  },
  badge: {
    backgroundColor: '#e0e0e0',
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginTop: 4
  },
  badgeText: {
    fontSize: 10,
    color: '#666',
    fontWeight: '600'
  },
  content: {
    flex: 1,
    padding: 16
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginLeft: 8,
    flex: 1
  },
  distance: {
    fontSize: 14,
    color: '#4CAF50',
    fontWeight: '600'
  },
  description: {
    fontSize: 14,
    color: '#666',
    marginBottom: 12,
    lineHeight: 20
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8
  },
  infoText: {
    fontSize: 14,
    color: '#666',
    marginLeft: 8,
    flex: 1
  },
  actions: {
    flexDirection: 'row',
    marginTop: 12,
    gap: 8
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4CAF50',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    gap: 6
  },
  actionButtonSecondary: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#4CAF50'
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600'
  },
  actionButtonTextSecondary: {
    color: '#4CAF50'
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60
  },
  emptyText: {
    fontSize: 18,
    color: '#999',
    marginTop: 16,
    fontWeight: '600'
  },
  emptySubtext: {
    fontSize: 14,
    color: '#bbb',
    marginTop: 8,
    textAlign: 'center'
  }
});

export default RecommendationsScreen;
