import React, { createContext, useContext, ReactNode } from 'react';
import {
  DataSource,
  TransitSnapshot,
  useTransitStream,
} from '@yara/shared';

export interface TransitContextValue {
  data: TransitSnapshot | null;
  isConnected: boolean;
  isReconnecting: boolean;
  isDegraded: boolean;
  isConfigured: boolean;
  isOfflineCached: boolean;
  dataSource: DataSource;
  lastCachedAt: number | null;
  error: string | null;
  isMockFallback: boolean;
  reconnectAttempts: number;
  reconnect: () => void;
}

const TransitContext = createContext<TransitContextValue | null>(null);

interface TransitProviderProps {
  children: ReactNode;
}

export const TransitProvider: React.FC<TransitProviderProps> = ({ children }) => {
  const stream = useTransitStream();

  const value: TransitContextValue = {
    data: stream.data,
    isConnected: stream.isConnected,
    isReconnecting: stream.isReconnecting,
    isDegraded: stream.isDegraded,
    isConfigured: stream.isConfigured,
    isOfflineCached: stream.isOfflineCached,
    dataSource: stream.dataSource,
    lastCachedAt: stream.lastCachedAt,
    error: stream.error,
    isMockFallback: stream.isMockFallback,
    reconnectAttempts: stream.reconnectAttempts,
    reconnect: stream.reconnect,
  };

  return <TransitContext.Provider value={value}>{children}</TransitContext.Provider>;
};

export const useTransitContext = (): TransitContextValue => {
  const context = useContext(TransitContext);
  if (!context) {
    throw new Error('useTransitContext must be used within a TransitProvider');
  }
  return context;
};

export const useTransit = useTransitContext;
