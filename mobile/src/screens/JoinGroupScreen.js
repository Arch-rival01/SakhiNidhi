import React, { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import {
  ArrowRight,
  Check,
  Crown,
  FileCheck2,
  LockKeyhole,
  ShieldCheck,
  UserRound,
  Users,
  Wallet
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from '../components/LocalizedText';
import { colors } from '../theme/colors';
import { changeAppLanguage, LANGUAGE_OPTIONS, normalizeLanguageCode } from '../i18n';
import {
  clearSharedGroupAuthorization,
  joinSharedGroup,
  syncMobileWithCloud
} from '../services/sync';
import {
  ROLE_OPTIONS
} from '../constants/demoAccess';

const ROLE_ICONS = {
  president: Crown,
  treasurer: Wallet,
  sachiv: FileCheck2,
  member: Users
};

export default function JoinGroupScreen({ onJoined }) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(1);
  const [shgCode, setShgCode] = useState('');
  const [pin, setPin] = useState('');
  const [selectedRole, setSelectedRole] = useState(null);
  const [roleId, setRoleId] = useState('');
  const [rolePassword, setRolePassword] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberPin, setMemberPin] = useState('');
  const [authorizedGroup, setAuthorizedGroup] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLanguage = async (code) => {
    try {
      await changeAppLanguage(code);
      setStep(2);
      setError('');
    } catch (languageError) {
      console.error('Unable to change the app language.', languageError);
      setError(t('groupJoin.languageFailed', { defaultValue: 'Could not change language. Please try again.' }));
    }
  };

  const handleCredentialsContinue = () => {
    if (loading) return;
    if (!/^\d{6}$/.test(shgCode)) {
      setError(t('groupJoin.invalidId', { defaultValue: 'Enter the 6-digit SHG ID.' }));
      return;
    }
    if (!/^\d{6,12}$/.test(pin)) {
      setError(t('groupJoin.invalidPin', { defaultValue: 'Enter the group PIN (6–12 digits).' }));
      return;
    }
    setError('');
    setSelectedRole(null);
    setStep(3);
  };

  const handleJoin = async (option = selectedRole) => {
    if (loading) return;
    const role = option?.role || 'member';
    if (role !== 'member' && (!roleId.trim() || !rolePassword)) {
      setError(t('groupJoin.roleCredentialsRequired', { defaultValue: 'Enter your role ID and password.' }));
      return;
    }
    if (role === 'member' && (!memberName.trim() || !/^\d{6,12}$/.test(memberPin))) {
      setError(t('groupJoin.memberCredentialsRequired', {
        defaultValue: 'Enter your name as registered and the personal PIN given by the President.'
      }));
      return;
    }
    if (!authorizedGroup && !/^\d{6,12}$/.test(pin)) {
      setError(t('groupJoin.invalidPin', { defaultValue: 'Enter the group PIN (6–12 digits).' }));
      setStep(2);
      return;
    }

    setLoading(true);
    setError('');
    let group = authorizedGroup;
    let authorizationEstablished = Boolean(group);
    try {
      group = group || await joinSharedGroup(shgCode, pin, {
        role,
        roleId,
        rolePassword,
        memberName,
        memberPin
      });
      authorizationEstablished = true;
      setAuthorizedGroup(group);
      const syncResult = await syncMobileWithCloud();
      if (!syncResult.success) {
        if (syncResult.unauthorized) {
          setAuthorizedGroup(null);
          setPin('');
          try {
            await clearSharedGroupAuthorization();
          } catch (cleanupError) {
            console.error('Unable to clear expired SHG authorization.', cleanupError);
          }
        }
        setError(syncResult.error || 'Unable to sync group data.');
        return;
      }
      onJoined(group);
    } catch (joinError) {
      console.warn('SHG join or initial sync failed.', joinError);
      if (!authorizationEstablished) {
        setAuthorizedGroup(null);
        try {
          await clearSharedGroupAuthorization();
        } catch (cleanupError) {
          console.error('Unable to clear failed SHG authorization.', cleanupError);
        }
      }
      const message = joinError?.message
        || t('groupJoin.joinFailed', { defaultValue: 'Could not join this SHG. Check your connection and try again.' });
      setError(authorizationEstablished ? `SHG joined, but sync failed: ${message}` : message);
    } finally {
      setLoading(false);
    }
  };

  const currentLanguage = normalizeLanguageCode(i18n.language);
  const roleLabel = (option) => (
    currentLanguage === 'hi' ? option.nativeLabel : option.label
  );

  return (
    <View style={[styles.root, { paddingTop: Math.max(insets.top + 16, 32), paddingBottom: Math.max(insets.bottom + 16, 32) }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.card}>
          <View style={styles.logo}>
            <Text style={styles.logoText}>स</Text>
          </View>
          <Text style={styles.brand}>सखीनिधि · SakhiNidhi</Text>
          <Text style={styles.title}>
            {step === 1
              ? t('onboarding.select_lang_title', { defaultValue: 'Select your language' })
              : step === 2
                ? t('groupJoin.title', { defaultValue: 'Join your SHG' })
                : t('groupJoin.chooseRole', { defaultValue: 'How are you entering?' })}
          </Text>

          {step === 1 ? (
            <View style={styles.languageList}>
              {LANGUAGE_OPTIONS.map((language) => {
                const active = language.code === currentLanguage;
                return (
                  <TouchableOpacity
                    key={language.code}
                    onPress={() => handleLanguage(language.code)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.languageOption, active && styles.languageOptionActive]}
                  >
                    <View style={styles.languageCopy}>
                      <Text style={[styles.languageNative, active && styles.activeText]}>{language.nativeLabel || language.label}</Text>
                      <Text style={styles.languageEnglish}>{language.englishName}</Text>
                    </View>
                    {active ? <Check size={19} color={colors.primary} /> : <ArrowRight size={17} color={colors.textMuted} />}
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : step === 2 ? (
            <>
              <Text style={styles.description}>
                {t('groupJoin.description', { defaultValue: 'Enter your SHG ID and its private group PIN to connect this device to the shared account.' })}
              </Text>
              <Text style={styles.label}>{t('groupJoin.shgId', { defaultValue: 'SHG ID' })}</Text>
              <TextInput
                accessibilityLabel={t('groupJoin.shgId', { defaultValue: 'SHG ID' })}
                value={shgCode}
                onChangeText={(value) => setShgCode(value.replace(/\D/g, '').slice(0, 6))}
                keyboardType="number-pad"
                maxLength={6}
                autoCorrect={false}
                style={styles.input}
              />
              <Text style={styles.label}>{t('groupJoin.pin', { defaultValue: 'Shared group PIN' })}</Text>
              <View style={styles.pinInputWrap}>
                <LockKeyhole size={18} color={colors.textMuted} />
                <TextInput
                  accessibilityLabel={t('groupJoin.pin', { defaultValue: 'Shared group PIN' })}
                  value={pin}
                  onChangeText={(value) => setPin(value.replace(/\D/g, '').slice(0, 12))}
                  keyboardType="number-pad"
                  secureTextEntry
                  maxLength={12}
                  style={styles.pinInput}
                />
              </View>
              <View style={styles.securityNote}>
                <ShieldCheck size={18} color="#92400E" />
                <Text style={styles.securityText}>
                  {t('groupJoin.securityNote', { defaultValue: 'The SHG ID identifies the group; the PIN protects private member, CKYC, and account data. Do not share the PIN publicly.' })}
                </Text>
              </View>
              {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
              <TouchableOpacity
                onPress={handleCredentialsContinue}
                disabled={loading}
                style={[styles.joinButton, loading && styles.disabled]}
              >
                <Text style={styles.joinText}>{t('groupJoin.continue', { defaultValue: 'Continue' })}</Text>
                <ArrowRight size={19} color="#FFFFFF" />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setStep(1)} style={styles.backButton}>
                <Text style={styles.backText}>{t('common.back', { defaultValue: 'Back' })}</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={styles.description}>
                {t('groupJoin.roleDescription', { defaultValue: 'Choose the post you hold in this SHG. President, Treasurer, and Sachiv need their own private ID and password.' })}
              </Text>

              {!selectedRole ? (
                <>
                  <View style={styles.roleList}>
                    {ROLE_OPTIONS.map((option) => {
                      const Icon = ROLE_ICONS[option.role] || UserRound;
                      return (
                        <TouchableOpacity
                          key={option.role}
                          onPress={() => {
                            if (option.role === 'member') {
                              setSelectedRole(option);
                              setRoleId('');
                              setRolePassword('');
                              setMemberName('');
                              setMemberPin('');
                              setError('');
                              return;
                            }
                            setSelectedRole(option);
                            setRoleId('');
                            setRolePassword('');
                            setError('');
                          }}
                          disabled={loading}
                          accessibilityRole="button"
                          style={[styles.roleOption, loading && styles.disabled]}
                        >
                          <View style={styles.roleIcon}>
                            <Icon size={18} color={colors.primary} />
                          </View>
                          <View style={styles.roleCopy}>
                            <Text style={styles.roleTitle}>{roleLabel(option)}</Text>
                            <Text style={styles.roleDescription}>{option.description}</Text>
                          </View>
                          <ArrowRight size={17} color={colors.textMuted} />
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
                  <TouchableOpacity onPress={() => setStep(2)} style={styles.backButton}>
                    <Text style={styles.backText}>{t('common.back', { defaultValue: 'Back' })}</Text>
                  </TouchableOpacity>
                </>
              ) : selectedRole.role === 'member' ? (
                <>
                  <View style={styles.roleBanner}>
                    <Text style={styles.roleBannerText}>
                      {t('groupJoin.enteringAs', { defaultValue: 'Entering as {{role}}', role: roleLabel(selectedRole) })}
                    </Text>
                  </View>
                  <Text style={styles.description}>
                    {t('groupJoin.memberLoginHint', {
                      defaultValue: 'Use the name registered by your President and your own private member PIN.'
                    })}
                  </Text>
                  <Text style={styles.label}>{t('groupJoin.memberName', { defaultValue: 'Your registered member name' })}</Text>
                  <TextInput
                    accessibilityLabel={t('groupJoin.memberName', { defaultValue: 'Your registered member name' })}
                    value={memberName}
                    onChangeText={setMemberName}
                    autoCapitalize="words"
                    autoCorrect={false}
                    editable={!loading}
                    style={styles.input}
                  />
                  <Text style={styles.label}>{t('groupJoin.memberPin', { defaultValue: 'Personal member PIN' })}</Text>
                  <View style={styles.pinInputWrap}>
                    <LockKeyhole size={18} color={colors.textMuted} />
                    <TextInput
                      accessibilityLabel={t('groupJoin.memberPin', { defaultValue: 'Personal member PIN' })}
                      value={memberPin}
                      onChangeText={(value) => setMemberPin(value.replace(/\D/g, '').slice(0, 12))}
                      keyboardType="number-pad"
                      secureTextEntry
                      maxLength={12}
                      editable={!loading}
                      style={styles.pinInput}
                    />
                  </View>
                  {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
                  <TouchableOpacity
                    onPress={() => handleJoin(selectedRole)}
                    disabled={loading}
                    style={[styles.joinButton, loading && styles.disabled]}
                  >
                    {loading
                      ? <ActivityIndicator color="#FFFFFF" />
                      : <Text style={styles.joinText}>{t('groupJoin.enterAsMember', { defaultValue: 'Continue as member' })}</Text>}
                    {!loading ? <ArrowRight size={19} color="#FFFFFF" /> : null}
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      setSelectedRole(null);
                      setMemberName('');
                      setMemberPin('');
                      setError('');
                    }}
                    style={styles.backButton}
                  >
                    <Text style={styles.backText}>{t('groupJoin.chooseDifferentRole', { defaultValue: 'Choose a different role' })}</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <View style={styles.roleBanner}>
                    <Text style={styles.roleBannerText}>
                      {t('groupJoin.enteringAs', { defaultValue: 'Entering as {{role}}', role: roleLabel(selectedRole) })}
                    </Text>
                  </View>
                  <Text style={styles.label}>{t('groupJoin.roleId', { defaultValue: 'Role ID' })}</Text>
                  <TextInput
                    accessibilityLabel={t('groupJoin.roleId', { defaultValue: 'Role ID' })}
                    value={roleId}
                    onChangeText={setRoleId}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    editable={!loading}
                    style={styles.input}
                  />
                  <Text style={styles.label}>{t('groupJoin.rolePassword', { defaultValue: 'Role password' })}</Text>
                  <View style={styles.pinInputWrap}>
                    <LockKeyhole size={18} color={colors.textMuted} />
                    <TextInput
                      accessibilityLabel={t('groupJoin.rolePassword', { defaultValue: 'Role password' })}
                      value={rolePassword}
                      onChangeText={setRolePassword}
                      secureTextEntry
                      autoCorrect={false}
                      editable={!loading}
                      style={styles.pinInput}
                    />
                  </View>
                  {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
                  <TouchableOpacity
                    onPress={() => handleJoin(selectedRole)}
                    disabled={loading}
                    style={[styles.joinButton, loading && styles.disabled]}
                  >
                    {loading
                      ? <ActivityIndicator color="#FFFFFF" />
                      : <Text style={styles.joinText}>
                        {t('groupJoin.enterAsRole', { defaultValue: 'Enter as {{role}}', role: roleLabel(selectedRole) })}
                      </Text>}
                    {!loading ? <ArrowRight size={19} color="#FFFFFF" /> : null}
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      setSelectedRole(null);
                      setRolePassword('');
                      setError('');
                    }}
                    style={styles.backButton}
                  >
                    <Text style={styles.backText}>{t('groupJoin.chooseDifferentRole', { defaultValue: 'Choose a different role' })}</Text>
                  </TouchableOpacity>
                </>
              )}
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFF9F0', paddingHorizontal: 18, justifyContent: 'center' },
  scrollContent: { flexGrow: 1, justifyContent: 'center', paddingVertical: 16 },
  card: { width: '100%', maxWidth: 480, alignSelf: 'center', backgroundColor: '#FFFFFF', borderRadius: 28, padding: 22, borderWidth: 1, borderColor: '#DDEFE5', elevation: 8 },
  logo: { width: 58, height: 58, borderRadius: 29, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 8 },
  logoText: { color: '#FFFFFF', fontSize: 32, fontWeight: '900' },
  brand: { textAlign: 'center', color: colors.primary, fontSize: 20, fontWeight: '900' },
  title: { textAlign: 'center', color: colors.text, fontSize: 15, fontWeight: '800', marginTop: 4, marginBottom: 18 },
  languageList: { gap: 9 },
  languageOption: { minHeight: 58, borderRadius: 16, borderWidth: 1.5, borderColor: '#E2E8F0', paddingHorizontal: 14, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  languageOptionActive: { borderColor: colors.primary, backgroundColor: colors.primarySurface },
  languageCopy: { flex: 1 },
  languageNative: { fontSize: 15, fontWeight: '800', color: colors.text },
  activeText: { color: colors.primary },
  languageEnglish: { fontSize: 11, color: colors.textMuted, marginTop: 1 },
  description: { color: colors.textMuted, fontSize: 13, lineHeight: 20, marginBottom: 14 },
  label: { color: colors.text, fontSize: 13, fontWeight: '800', marginBottom: 6, marginTop: 8 },
  input: { minHeight: 50, borderRadius: 13, borderWidth: 1.5, borderColor: '#CBD5E1', paddingHorizontal: 14, fontSize: 18, fontWeight: '800', color: colors.text, letterSpacing: 2 },
  pinInputWrap: { minHeight: 50, borderRadius: 13, borderWidth: 1.5, borderColor: '#CBD5E1', paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 10 },
  pinInput: { flex: 1, height: 48, fontSize: 18, fontWeight: '800', color: colors.text, letterSpacing: 3 },
  securityNote: { backgroundColor: '#FFFBEB', borderRadius: 12, padding: 11, marginTop: 14, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  securityText: { flex: 1, color: '#78350F', fontSize: 11, lineHeight: 17 },
  roleList: { gap: 9 },
  roleOption: { minHeight: 60, borderRadius: 15, borderWidth: 1.5, borderColor: '#E2E8F0', paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  roleIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primarySurface, alignItems: 'center', justifyContent: 'center' },
  roleCopy: { flex: 1 },
  roleTitle: { color: colors.text, fontSize: 14, fontWeight: '900' },
  roleDescription: { color: colors.textMuted, fontSize: 11, lineHeight: 16, marginTop: 1 },
  roleBanner: { backgroundColor: colors.primarySurface, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 4 },
  roleBannerText: { color: colors.primary, fontSize: 13, fontWeight: '900' },
  error: { marginTop: 12, color: '#B91C1C', backgroundColor: '#FEF2F2', padding: 11, borderRadius: 10, fontSize: 12, fontWeight: '700' },
  joinButton: { minHeight: 50, borderRadius: 14, marginTop: 15, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  joinText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  disabled: { opacity: 0.65 },
  backButton: { alignItems: 'center', paddingVertical: 12 },
  backText: { color: colors.textMuted, fontSize: 13, fontWeight: '700' }
});
