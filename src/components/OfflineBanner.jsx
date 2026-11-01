import React, { useState, useEffect } from 'react';
import { View, Text } from 'react-native';
import { WifiOff, Info } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { subscribeSyncStatus } from '../lib/sync';
import tw from '../lib/tw';

/**
 * OfflineBanner: Calm orange banner showing offline safety status.
 */
export default function OfflineBanner() {
  const { t } = useTranslation();
  const [syncState, setSyncState] = useState({
    isOnline: true,
    isConfigured: false,
    status: 'unconfigured'
  });

  useEffect(() => {
    return subscribeSyncStatus(setSyncState);
  }, []);

  if (!syncState.isOnline) {
    return (
      <View style={tw`w-full bg-[#E8892B] px-4 py-2 flex-row items-center justify-center gap-2`}>
        <WifiOff size={16} color="#FFFFFF" />
        <Text style={tw`text-white text-sm font-bold`}>{t('common.offline_notice')}</Text>
      </View>
    );
  }

  if (!syncState.isConfigured) {
    return (
      <View style={tw`w-full bg-emerald-900/90 px-4 py-1.5 flex-row items-center justify-center gap-1.5 border-b border-emerald-800`}>
        <Info size={14} color="#6EE7B7" />
        <Text style={tw`text-emerald-100 text-xs font-semibold`}>{t('common.sync_not_configured')}</Text>
      </View>
    );
  }

  return null;
}
