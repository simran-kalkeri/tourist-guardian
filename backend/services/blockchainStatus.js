/**
 * Blockchain Status Tracker
 * 
 * Monitors blockchain availability and provides fallback ID generation
 * when blockchain is unavailable.
 */

const crypto = require('crypto');

class BlockchainStatusTracker {
  constructor() {
    this.isAvailable = false;
    this.lastCheck = null;
    this.failureCount = 0;
    this.lastError = null;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 5;
    this.statusListeners = new Set();
  }

  /**
   * Mark blockchain as available
   */
  markAvailable() {
    const wasUnavailable = !this.isAvailable;
    this.isAvailable = true;
    this.failureCount = 0;
    this.reconnectAttempts = 0;
    this.lastError = null;
    this.lastCheck = new Date();
    
    if (wasUnavailable) {
      console.log('✅ Blockchain is now available');
      this.notifyListeners({
        type: 'blockchain_available',
        timestamp: new Date(),
      });
    }
  }

  /**
   * Mark blockchain as unavailable
   */
  markUnavailable(error) {
    const wasAvailable = this.isAvailable;
    this.isAvailable = false;
    this.failureCount++;
    this.lastError = error?.message || 'Unknown error';
    this.lastCheck = new Date();
    
    if (wasAvailable) {
      console.error('❌ Blockchain is now unavailable:', this.lastError);
      this.notifyListeners({
        type: 'blockchain_unavailable',
        error: this.lastError,
        timestamp: new Date(),
      });
    }
  }

  /**
   * Check if blockchain is available
   */
  getStatus() {
    return {
      isAvailable: this.isAvailable,
      lastCheck: this.lastCheck,
      failureCount: this.failureCount,
      lastError: this.lastError,
      reconnectAttempts: this.reconnectAttempts,
    };
  }

  /**
   * Generate deterministic fallback ID when blockchain is unavailable
   * Uses hash of tourist data to ensure uniqueness
   */
  generateFallbackId(touristData) {
    const { name, aadharOrPassport, tripStart } = touristData;
    const timestamp = Date.now();
    
    // Create deterministic hash from tourist data + timestamp
    const hash = crypto
      .createHash('sha256')
      .update(`${name}-${aadharOrPassport}-${tripStart}-${timestamp}`)
      .digest('hex');
    
    // Convert first 8 hex chars to integer (ensures positive 32-bit int)
    const fallbackId = parseInt(hash.substring(0, 8), 16) % 2147483647;
    
    console.log(`⚠️  Generated fallback ID ${fallbackId} for ${name} (blockchain unavailable)`);
    
    return fallbackId;
  }

  /**
   * Register listener for blockchain status changes
   */
  onStatusChange(callback) {
    this.statusListeners.add(callback);
    return () => this.statusListeners.delete(callback);
  }

  /**
   * Notify all registered listeners
   */
  notifyListeners(event) {
    this.statusListeners.forEach(listener => {
      try {
        listener(event);
      } catch (error) {
        console.error('Error notifying blockchain status listener:', error);
      }
    });
  }

  /**
   * Increment reconnect attempts
   */
  incrementReconnectAttempts() {
    this.reconnectAttempts++;
    return this.reconnectAttempts <= this.maxReconnectAttempts;
  }

  /**
   * Check if should attempt reconnection
   */
  shouldAttemptReconnect() {
    return this.reconnectAttempts < this.maxReconnectAttempts;
  }

  /**
   * Reset reconnect attempts counter
   */
  resetReconnectAttempts() {
    this.reconnectAttempts = 0;
  }
}

// Singleton instance
const blockchainStatusTracker = new BlockchainStatusTracker();

module.exports = blockchainStatusTracker;
