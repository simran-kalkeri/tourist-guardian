import React, { useState, useEffect } from 'react';
import { AlertTriangle, CheckCircle, XCircle } from 'lucide-react';

/**
 * Blockchain Status Banner
 * 
 * Displays blockchain availability status at the top of admin dashboard.
 * Updates in real-time via WebSocket and API polling.
 */
const BlockchainStatusBanner = ({ wsConnection }) => {
  const [status, setStatus] = useState({
    isAvailable: true,
    lastCheck: null,
    failureCount: 0,
    lastError: null,
    initialized: false
  });
  const [showBanner, setShowBanner] = useState(false);

  // Fetch initial status
  useEffect(() => {
    fetchBlockchainStatus();
    const interval = setInterval(fetchBlockchainStatus, 60000); // Poll every minute
    return () => clearInterval(interval);
  }, []);

  // Listen to WebSocket status updates
  useEffect(() => {
    if (!wsConnection) return;

    const handleMessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'blockchain_status_change') {
          console.log('Blockchain status changed:', data.status);
          setStatus(prev => ({
            ...prev,
            isAvailable: data.isAvailable,
            lastCheck: data.timestamp,
            lastError: data.error
          }));
          setShowBanner(!data.isAvailable);
        }
      } catch (error) {
        console.error('Error parsing WebSocket message:', error);
      }
    };

    wsConnection.addEventListener('message', handleMessage);
    return () => wsConnection.removeEventListener('message', handleMessage);
  }, [wsConnection]);

  const fetchBlockchainStatus = async () => {
    try {
      const response = await fetch('/api/blockchain/status');
      const data = await response.json();
      
      if (data.success) {
        setStatus(data.status);
        setShowBanner(!data.status.isAvailable);
      }
    } catch (error) {
      console.error('Failed to fetch blockchain status:', error);
    }
  };

  const handleDismiss = () => {
    setShowBanner(false);
  };

  if (!showBanner || status.isAvailable) {
    return null;
  }

  return (
    <div className="fixed top-0 left-0 right-0 z-50 bg-yellow-50 border-b-2 border-yellow-400 px-4 py-3 shadow-md">
      <div className="max-w-7xl mx-auto flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <AlertTriangle className="h-5 w-5 text-yellow-600 flex-shrink-0" />
          <div>
            <p className="text-sm font-medium text-yellow-800">
              ⚠️ Blockchain Temporarily Unavailable
            </p>
            <p className="text-xs text-yellow-700 mt-1">
              System is operating in fallback mode. Tourist registrations will be synced when blockchain is restored.
              {status.lastError && <span className="ml-2 font-mono">({status.lastError})</span>}
            </p>
          </div>
        </div>
        <button
          onClick={handleDismiss}
          className="text-yellow-600 hover:text-yellow-800 transition-colors"
          aria-label="Dismiss"
        >
          <XCircle className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
};

// Status indicator for dashboard
export const BlockchainStatusIndicator = () => {
  const [status, setStatus] = useState({
    isAvailable: true,
    initialized: false
  });

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 30000); // Poll every 30 seconds
    return () => clearInterval(interval);
  }, []);

  const fetchStatus = async () => {
    try {
      const response = await fetch('/api/blockchain/status');
      const data = await response.json();
      if (data.success) {
        setStatus(data.status);
      }
    } catch (error) {
      console.error('Failed to fetch blockchain status:', error);
    }
  };

  if (!status.initialized) {
    return (
      <div className="flex items-center space-x-2 text-gray-500 text-sm">
        <div className="w-2 h-2 bg-gray-400 rounded-full"></div>
        <span>Blockchain: Initializing...</span>
      </div>
    );
  }

  return (
    <div className={`flex items-center space-x-2 text-sm ${status.isAvailable ? 'text-green-600' : 'text-yellow-600'}`}>
      {status.isAvailable ? (
        <>
          <CheckCircle className="w-4 h-4" />
          <span>Blockchain: Online</span>
        </>
      ) : (
        <>
          <AlertTriangle className="w-4 h-4" />
          <span>Blockchain: Offline (Fallback Mode)</span>
        </>
      )}
    </div>
  );
};

export default BlockchainStatusBanner;
