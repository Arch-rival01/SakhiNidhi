import React, { useMemo, useState } from 'react';
import { Modal, View, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, ScrollView } from 'react-native';
import { SvgXml } from 'react-native-svg';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useTranslation } from 'react-i18next';
import { X, Share2, QrCode, ShieldCheck } from 'lucide-react-native';
import { colors } from '../theme/colors';
import Text from './LocalizedText';
import { generateQrSvg } from '../services/qrCode';
import { buildOfflineReceiptPayload, shareMemberReceiptPdf } from '../services/receiptPdf';

export default function QrReceiptModal({ visible, onClose, receiptData }) {
  const { t } = useTranslation();
  const [sharing, setSharing] = useState(false);

  const { qrSvg, sig } = useMemo(() => {
    if (!receiptData) return { qrSvg: '', sig: '' };
    const built = buildOfflineReceiptPayload(receiptData);
    return {
      qrSvg: generateQrSvg(built.payloadString, { size: 176, fg: '#165A3E', bg: '#FFFFFF', margin: 2 }),
      sig: built.sig
    };
  }, [receiptData]);

  if (!receiptData) return null;

  const handleSharePdf = async () => {
    setSharing(true);
    try {
      await shareMemberReceiptPdf(receiptData, {
        printToFileAsync: Print.printToFileAsync,
        isAvailableAsync: Sharing.isAvailableAsync,
        shareAsync: Sharing.shareAsync
      });
    } catch (error) {
      Alert.alert(t('reports.backup_error', { defaultValue: 'Could not share receipt.' }), error.message);
    } finally {
      setSharing(false);
    }
  };

  return (
    <Modal visible={Boolean(visible)} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <QrCode size={20} color={colors.primary} strokeWidth={2.5} />
              <Text style={styles.title}>
                {t('receipt.qr_passbook_title', { defaultValue: 'Offline QR Passbook & Receipt' })}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <X size={22} color="#64748B" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            <View style={styles.badge}>
              <ShieldCheck size={14} color="#065F46" />
              <Text style={styles.badgeText}>
                {t('receipt.offline_verified', { defaultValue: 'Offline Verified' })} · #{sig}
              </Text>
            </View>

            <View style={styles.summaryBox}>
              <View style={styles.row}>
                <Text style={styles.label}>{t('ckyc.full_name', { defaultValue: 'Member' })}</Text>
                <Text style={styles.val}>{receiptData.memberName}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>{t('members.role_label', { defaultValue: 'Position' })}</Text>
                <Text style={styles.val}>{receiptData.role || 'सदस्य'}</Text>
              </View>
              {Number(receiptData.amount) > 0 ? (
                <View style={styles.row}>
                  <Text style={styles.label}>{t('receipt.amount', { defaultValue: 'Receipt Amount' })}</Text>
                  <Text style={[styles.val, { color: colors.primary }]}>
                    ₹{Math.round(Number(receiptData.amount)).toLocaleString('en-IN')}
                  </Text>
                </View>
              ) : null}
              <View style={styles.row}>
                <Text style={styles.label}>{t('home.total_savings', { defaultValue: 'Total Savings' })}</Text>
                <Text style={styles.val}>
                  ₹{Math.round(Number(receiptData.totalSavings) || 0).toLocaleString('en-IN')}
                </Text>
              </View>
              <View style={[styles.row, { borderBottomWidth: 0 }]}>
                <Text style={styles.label}>{t('home.loans_outstanding', { defaultValue: 'Loan Balance' })}</Text>
                <Text style={styles.val}>
                  ₹{Math.round(Number(receiptData.loanBalance) || 0).toLocaleString('en-IN')}
                </Text>
              </View>
            </View>

            <View style={styles.qrWrap}>
              {qrSvg ? <SvgXml xml={qrSvg} width={176} height={176} /> : null}
              <Text style={styles.qrHint}>
                {t('receipt.scan_hint', { defaultValue: 'Scan offline to verify balance without internet' })}
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.shareBtn, sharing && { opacity: 0.65 }]}
              onPress={handleSharePdf}
              disabled={sharing}
            >
              {sharing ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Share2 size={18} color="#FFFFFF" strokeWidth={2.5} />
                  <Text style={styles.shareBtnText}>
                    {t('receipt.share_whatsapp_pdf', { defaultValue: 'Share PDF Receipt (WhatsApp)' })}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end'
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 20,
    maxHeight: '88%'
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1
  },
  title: {
    fontSize: 16,
    fontWeight: '900',
    color: '#0F172A'
  },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 12
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#065F46'
  },
  summaryBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0'
  },
  label: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748B'
  },
  val: {
    fontSize: 13.5,
    fontWeight: '900',
    color: '#0F172A'
  },
  qrWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
    marginBottom: 16,
    backgroundColor: '#FFFFFF'
  },
  qrHint: {
    marginTop: 8,
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    textAlign: 'center'
  },
  shareBtn: {
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 8
  },
  shareBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900'
  }
});
