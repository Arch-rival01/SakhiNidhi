import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View,
  StyleSheet,
  FlatList,
  Platform,
  PanResponder,
  TouchableOpacity,
  TextInput,
  Modal,
  ScrollView,
  Alert,
  ActivityIndicator,
  Image,
  Switch
} from 'react-native';
import Svg, { Path, SvgXml } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useTranslation } from 'react-i18next';
import {
  getRoleCredentialsSummary,
  setMemberAccessPin,
  setRoleCredentials,
  subscribeMobileSyncChanges
} from '../services/sync';
import { normalizeIndianPhone, validateCkycForm } from '../services/ckycValidation';
import {
  UserCheck,
  Camera,
  CheckCircle2,
  AlertCircle,
  X,
  Plus,
  Search,
  Image as ImageIcon,
  PenLine,
  FileText,
  KeyRound
} from 'lucide-react-native';
import {
  getDatabase,
  addMember,
  updateMemberCkyc,
  removeMember,
  isMemberStrictlyVerified,
  subscribeLocalDbMutations
} from '../services/db';
import { getMemberAccessContext } from '../services/memberIdentity';
import { requestCameraPermission, requestMediaLibraryPermission } from '../services/permissions';
import { colors } from '../theme/colors';
import Text from '../components/LocalizedText';

const GROUP_ID = 1;

const emptyForm = {
  name: '',
  memberPin: '',
  guardian_name: '',
  phone: '',
  role: 'सदस्य',
  dob: '',
  village: '',
  address: '',
  aadhaar_number: '',
  pan_number: '',
  has_no_pan: false,
  bank_name: '',
  account_number: '',
  ifsc_code: '',
  ckyc_number: '',
  aadhaar_doc: null,
  pan_doc: null,
  photo_doc: null,
  signature_doc: null,
  bank_passbook_doc: null,
  is_sachiv_verified: false
};

const CkycHeader = React.memo(({ totalCount, verifiedCount, t, filter, onFilterChange, search, onSearchChange, showMetrics = true }) => {
  const percent = totalCount > 0 ? Math.round((verifiedCount / totalCount) * 100) : 0;
  const filters = [
    { key: 'all', label: t('ckyc.filter_all') },
    { key: 'verified', label: t('ckyc.filter_verified') },
    { key: 'pending', label: t('ckyc.filter_pending') }
  ];

  return (
    <View>
      <View style={styles.banner}>
        <View style={styles.bannerHeader}>
          <View style={styles.iconCircle}>
            <UserCheck size={20} color="#0F172A" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.bannerTitle}>{t('ckyc.title')}</Text>
            <Text style={styles.bannerSub}>{t('ckyc.subtitle')}</Text>
          </View>
        </View>

        {showMetrics ? (
          <View style={styles.metricsRow}>
            <View style={styles.metricItem}>
              <Text style={styles.metricLabel}>{t('ckyc.total_members')}</Text>
              <Text style={styles.metricVal}>{totalCount}</Text>
            </View>
            <View style={styles.metricItem}>
              <Text style={styles.metricLabel}>{t('ckyc.verified')}</Text>
              <Text style={[styles.metricVal, { color: '#FBBF24' }]}>{verifiedCount}</Text>
            </View>
            <View style={styles.metricItem}>
              <Text style={styles.metricLabel}>{t('ckyc.bank_ready')}</Text>
              <Text style={[styles.metricVal, { color: '#34D399' }]}>{percent}%</Text>
            </View>
          </View>
        ) : (
          <View style={styles.metricsRow}>
            <View style={styles.metricItem}>
              <Text style={styles.metricLabel}>{t('ckyc.total_members')}</Text>
              <Text style={styles.metricVal}>{totalCount}</Text>
            </View>
          </View>
        )}
      </View>

      <View style={styles.searchWrap}>
        <Search size={16} color="#94A3B8" />
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={onSearchChange}
          placeholder={t('ckyc.search_placeholder')}
          placeholderTextColor="#94A3B8"
        />
      </View>

      <View style={styles.filterRow}>
        {filters.map((f) => {
          const active = filter === f.key;
          return (
            <TouchableOpacity
              key={f.key}
              onPress={() => onFilterChange(f.key)}
              style={[styles.filterChip, active && styles.filterChipActive]}
            >
              <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={styles.listTitle}>{t('ckyc.group_register')}</Text>
    </View>
  );
});

const DocBadge = ({ label, ok }) => (
  <View style={[styles.chip, ok ? styles.chipSuccess : styles.chipPending]}>
    <Text style={[styles.chipText, { color: ok ? '#065F46' : '#94A3B8' }]}>
      {label} {ok ? '✓' : '✗'}
    </Text>
  </View>
);

const CkycMemberItem = React.memo(({ item, onEdit, t, mode = 'privileged', isSelf = false }) => {
  const verified = isMemberStrictlyVerified(item);
  const hasPan = Boolean(item.has_no_pan) || Boolean(item.pan_doc);

  // Normal members see every other person as a name only. Their own card can
  // show basic contact details, but never financial or document data.
  if (mode === 'member') {
    const Wrapper = isSelf ? TouchableOpacity : View;
    return (
      <Wrapper
        activeOpacity={0.85}
        onPress={isSelf ? () => onEdit(item) : undefined}
        style={[styles.memberCard, isSelf && { borderColor: colors.primary }]}
      >
        <View style={styles.cardTop}>
          <View style={styles.memberLeft}>
            <View style={[styles.avatar, { backgroundColor: item.avatar_color || '#165A3E' }]}>
              <Text style={styles.avatarText}>{item.name?.substring(0, 2)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.memberName}>{item.name}</Text>
              <Text style={styles.memberRole}>{item.role || 'सदस्य'}</Text>
              {isSelf ? (
                <>
                  <Text style={styles.memberRole}>{item.phone || '—'}</Text>
                  {item.address || item.village ? (
                    <Text style={styles.memberAddress} numberOfLines={1}>
                      {[item.village, item.address].filter(Boolean).join(', ')}
                    </Text>
                  ) : null}
                </>
              ) : null}
            </View>
          </View>
          {isSelf ? (
            <View style={[styles.statusBadge, verified ? styles.verifiedBadge : styles.pendingBadge]}>
              <Text style={[styles.statusBadgeText, { color: verified ? '#065F46' : '#92400E' }]}>
                {verified ? t('ckyc.verified') : t('ckyc.upload_my_ckyc', { defaultValue: 'Upload CKYC' })}
              </Text>
            </View>
          ) : null}
        </View>
        {isSelf ? (
          <View style={styles.docsRow}>
            <DocBadge label={t('ckyc.photo')} ok={Boolean(item.photo_doc)} />
            <DocBadge label={t('ckyc.aadhaar')} ok={Boolean(item.aadhaar_doc)} />
            <DocBadge label={hasPan ? t('ckyc.pan_form60') : t('ckyc.pan')} ok={hasPan} />
            <DocBadge label={t('ckyc.signature')} ok={Boolean(item.signature_doc)} />
          </View>
        ) : null}
      </Wrapper>
    );
  }

  return (
    <TouchableOpacity activeOpacity={0.85} style={styles.memberCard} onPress={() => onEdit(item)}>
      <View style={styles.cardTop}>
        <View style={styles.memberLeft}>
          <View style={[styles.avatar, { backgroundColor: item.avatar_color || '#165A3E' }]}>
            <Text style={styles.avatarText}>{item.name?.substring(0, 2)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.memberName}>{item.name}</Text>
            <Text style={styles.memberRole}>
              {item.role || t('ckyc.role_member')} • {item.phone || '—'}
            </Text>
            {item.address ? (
              <Text style={styles.memberAddress} numberOfLines={1}>
                {item.address}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={[styles.statusBadge, verified ? styles.verifiedBadge : styles.pendingBadge]}>
          {verified ? (
            <CheckCircle2 size={12} color="#065F46" />
          ) : (
            <AlertCircle size={12} color="#92400E" />
          )}
          <Text style={[styles.statusBadgeText, { color: verified ? '#065F46' : '#92400E' }]}>
            {verified ? t('ckyc.verified') : t('ckyc.pending')}
          </Text>
        </View>
      </View>

      <View style={styles.chipsRow}>
        <DocBadge label={t('ckyc.badge_aadhaar')} ok={Boolean(item.aadhaar_doc)} />
        <DocBadge label={t('ckyc.badge_pan')} ok={hasPan} />
        <DocBadge label={t('ckyc.badge_photo')} ok={Boolean(item.photo_doc)} />
        <DocBadge label={t('ckyc.badge_sign')} ok={Boolean(item.signature_doc)} />
        <DocBadge label={t('ckyc.badge_bank')} ok={Boolean(item.bank_passbook_doc)} />
      </View>

      <View style={styles.cardActions}>
        <TouchableOpacity style={styles.editBtn} onPress={() => onEdit(item)}>
          <PenLine size={14} color="#165A3E" />
          <Text style={styles.editBtnText}>{t('common.open')}</Text>
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
});

function Field({ label, value, onChangeText, placeholder, keyboardType, multiline, maxLength, secureTextEntry }) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.inputLabel}>{label}</Text>
      <TextInput
        style={[styles.input, multiline && styles.multilineInput]}
        value={value ?? ''}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#94A3B8"
        keyboardType={keyboardType || 'default'}
        multiline={Boolean(multiline)}
        maxLength={maxLength}
        secureTextEntry={Boolean(secureTextEntry)}
      />
    </View>
  );
}

function DocPicker({ label, hint, value, onPick, onClear, onDraw, t }) {
  return (
    <View style={styles.docWrap}>
      <Text style={styles.inputLabel}>{label}</Text>
      <View style={styles.docRow}>
        {value ? (
          <View style={styles.docThumb}>
            {String(value).startsWith('data:image/svg+xml,')
              ? <SvgXml xml={decodeURIComponent(String(value).slice('data:image/svg+xml,'.length))} width="54" height="54" />
              : <Image source={{ uri: value }} style={styles.docThumb} />}
          </View>
        ) : (
          <View style={[styles.docThumb, styles.docThumbEmpty]}>
            <FileText size={20} color="#94A3B8" />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.docHint}>{hint}</Text>
          <View style={styles.docButtons}>
            {onDraw ? (
              <TouchableOpacity style={styles.docBtn} onPress={onDraw}>
                <PenLine size={13} color="#165A3E" />
                <Text style={styles.docBtnText}>{t('ckyc.screen_sign', { defaultValue: 'Draw signature' })}</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity style={styles.docBtn} onPress={() => onPick('camera')}>
              <Camera size={13} color="#165A3E" />
              <Text style={styles.docBtnText}>{t('ckyc.click_photo')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.docBtn} onPress={() => onPick('library')}>
              <ImageIcon size={13} color="#165A3E" />
              <Text style={styles.docBtnText}>{t('ckyc.choose_from_gallery')}</Text>
            </TouchableOpacity>
            {value ? (
              <TouchableOpacity style={styles.docBtn} onPress={onClear}>
                <X size={13} color="#DC2626" />
                <Text style={[styles.docBtnText, { color: '#DC2626' }]}>{t('common.clear')}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}

function createSignaturePanResponder({ currentPathRef, pathsRef, setCurrentPath, setPaths, point }) {
  return PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (event) => {
      currentPathRef.current = `M ${point(event)}`;
      setCurrentPath(currentPathRef.current);
    },
    onPanResponderMove: (event) => {
      currentPathRef.current = `${currentPathRef.current} L ${point(event)}`;
      setCurrentPath(currentPathRef.current);
    },
    onPanResponderRelease: () => {
      if (currentPathRef.current) {
        pathsRef.current = [...pathsRef.current, currentPathRef.current];
        setPaths(pathsRef.current);
      }
      currentPathRef.current = '';
      setCurrentPath('');
    },
    onPanResponderTerminate: () => {
      currentPathRef.current = '';
      setCurrentPath('');
    }
  });
}

function SignaturePadModal({ visible, onClose, onSave, t }) {
  const [paths, setPaths] = useState([]);
  const [currentPath, setCurrentPath] = useState('');
  const [canvasWidth, setCanvasWidth] = useState(0);
  const pathsRef = useRef([]);
  const currentPathRef = useRef('');

  const point = useCallback((event) => {
    const { locationX, locationY } = event.nativeEvent;
    return `${Math.max(0, Math.min(canvasWidth, locationX)).toFixed(1)} ${Math.max(0, Math.min(160, locationY)).toFixed(1)}`;
  }, [canvasWidth]);

  // oxlint-disable-next-line react/refs -- the responder reads refs only in touch callbacks.
  const panResponder = useMemo(() => createSignaturePanResponder({
    currentPathRef,
    pathsRef,
    setCurrentPath,
    setPaths,
    point
  }), [point]);

  const clear = () => {
    pathsRef.current = [];
    currentPathRef.current = '';
    setPaths([]);
    setCurrentPath('');
  };

  const save = () => {
    if (!paths.length || !canvasWidth) return;
    const pathMarkup = paths.map((path) => (
      `<path d="${path}" fill="none" stroke="#111827" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`
    )).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${canvasWidth} 160">${pathMarkup}</svg>`;
    onSave(`data:image/svg+xml,${encodeURIComponent(svg)}`);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.signatureBackdrop}>
        <View style={styles.signatureSheet}>
          <Text style={styles.signatureTitle}>{t('ckyc.signature', { defaultValue: 'Signature / thumbprint' })}</Text>
          <Text style={styles.signatureHint}>{t('ckyc.signature_hint', { defaultValue: 'Draw with your finger or stylus, or use the camera/gallery instead.' })}</Text>
          <View
            style={styles.signatureCanvas}
            onLayout={(event) => setCanvasWidth(event.nativeEvent.layout.width)}
            {...panResponder.panHandlers}
          >
            {canvasWidth > 0 ? (
              <Svg width="100%" height="160" viewBox={`0 0 ${canvasWidth} 160`}>
                {[...paths, currentPath].filter(Boolean).map((path, index) => (
                  <Path
                    key={index}
                    d={path}
                    fill="none"
                    stroke="#111827"
                    strokeWidth={4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
              </Svg>
            ) : null}
          </View>
          <View style={styles.signatureActions}>
            <TouchableOpacity style={styles.signatureSecondary} onPress={clear}>
              <Text style={styles.signatureSecondaryText}>{t('common.clear', { defaultValue: 'Clear' })}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.signatureSecondary} onPress={onClose}>
              <Text style={styles.signatureSecondaryText}>{t('common.cancel', { defaultValue: 'Cancel' })}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.signatureSave, (!paths.length || !canvasWidth) && styles.signatureDisabled]}
              onPress={save}
              disabled={!paths.length || !canvasWidth}
            >
              <Text style={styles.signatureSaveText}>{t('common.save', { defaultValue: 'Save' })}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export default function CkycScreen() {
  const { t } = useTranslation();
  const [members, setMembers] = useState([]);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [showSignaturePad, setShowSignaturePad] = useState(false);
  const [signaturePadVersion, setSignaturePadVersion] = useState(0);
  const [showRoleCredModal, setShowRoleCredModal] = useState(false);
  const [roleCredSaving, setRoleCredSaving] = useState(false);
  const [roleCredForm, setRoleCredForm] = useState({
    treasurerId: 'TREAS-1002',
    treasurerPassword: '',
    sachivId: 'SACHIV-1003',
    sachivPassword: ''
  });
  const [access, setAccess] = useState({
    isMember: false,
    isPresident: false,
    isTreasurer: false,
    isSachiv: false,
    isPrivileged: true,
    canAddMember: true,
    canSetMemberPin: true,
    canManageSachivCredentials: false,
    canManageTreasurerCredentials: false,
    selfMemberId: null
  });

  const loadMembers = useCallback(async () => {
    try {
      const context = await getMemberAccessContext(GROUP_ID);
      setAccess(context);
      const db = await getDatabase();
      const all = await db.getAllAsync(
        'SELECT * FROM members WHERE group_id = ? AND COALESCE(active, 1) = 1 ORDER BY id ASC;',
        [GROUP_ID]
      );
      setMembers(all);
    } catch (e) {
      console.warn('CKYC load err:', e);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    loadMembers();
  }, [loadMembers]));
  useEffect(() => {
    const unsubSync = subscribeMobileSyncChanges(loadMembers);
    const unsubLocal = subscribeLocalDbMutations(loadMembers);
    return () => {
      unsubSync();
      unsubLocal();
    };
  }, [loadMembers]);

  const openNew = useCallback(() => {
    if (!access.canAddMember) {
      Alert.alert(t('members.privileged_only', {
        defaultValue: 'Only President, Treasurer, or Sachiv can add members.'
      }));
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEditing(null);
    setForm(emptyForm);
    setShowForm(true);
  }, [access.canAddMember, t]);

  const openRoleCredModal = useCallback(async () => {
    setShowRoleCredModal(true);
    try {
      const list = await getRoleCredentialsSummary();
      const treas = list.find((c) => c.role === 'treasurer');
      const sachiv = list.find((c) => c.role === 'sachiv');
      setRoleCredForm((prev) => ({
        ...prev,
        treasurerId: treas?.loginId || prev.treasurerId,
        sachivId: sachiv?.loginId || prev.sachivId,
        treasurerPassword: '',
        sachivPassword: ''
      }));
    } catch {
      // Offline or unavailable: keep editable defaults
    }
  }, []);

  const handleSaveRoleCredential = useCallback(async (targetRole, loginId, rolePassword) => {
    setRoleCredSaving(true);
    try {
      await setRoleCredentials(targetRole, loginId, rolePassword);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(
        t('common.done', { defaultValue: 'Done' }),
        `${targetRole === 'treasurer' ? 'Treasurer' : 'Sachiv'} login updated (${loginId.trim()}).`
      );
      setRoleCredForm((prev) => ({
        ...prev,
        ...(targetRole === 'treasurer' ? { treasurerPassword: '' } : { sachivPassword: '' })
      }));
    } catch (err) {
      Alert.alert(t('common.save_error', { defaultValue: 'Error' }), err.message);
    } finally {
      setRoleCredSaving(false);
    }
  }, [t]);

  const openEdit = useCallback((member) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEditing(member);
    setForm({
      name: member.name || '',
      memberPin: '',
      guardian_name: member.guardian_name || '',
      phone: normalizeIndianPhone(member.phone),
      role: member.role || 'सदस्य',
      dob: member.dob || '',
      village: member.village || '',
      address: member.address || '',
      aadhaar_number: member.aadhaar_number || '',
      pan_number: member.pan_number || '',
      has_no_pan: Boolean(member.has_no_pan || member.pan_number === 'FORM-60'),
      bank_name: member.bank_name || '',
      account_number: member.account_number || '',
      ifsc_code: member.ifsc_code || '',
      ckyc_number: member.ckyc_number || '',
      aadhaar_doc: member.aadhaar_doc || null,
      pan_doc: member.pan_doc || null,
      photo_doc: member.photo_doc || null,
      signature_doc: member.signature_doc || null,
      bank_passbook_doc: member.bank_passbook_doc || null,
      is_sachiv_verified: Boolean(member.is_sachiv_verified)
    });
    setShowForm(true);
  }, []);

  const setField = useCallback((key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  }, []);

  const pickDocument = useCallback(async (field, source) => {
    const permitted = source === 'camera'
      ? await requestCameraPermission()
      : await requestMediaLibraryPermission();
    if (!permitted) return;

    const options = { allowsEditing: true, quality: 0.6 };
    const result = source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);

    if (!result.canceled && result.assets?.[0]?.uri) {
      setField(field, result.assets[0].uri);
    }
  }, [setField]);

  const handleSave = useCallback(async (verify) => {
    const name = form.name.trim();
    if (!name) {
      Alert.alert(t('ckyc.name_required'));
      return;
    }
    const validationError = validateCkycForm(form);
    if (validationError) {
      Alert.alert(t(validationError));
      return;
    }

    const allowVerify = Boolean(verify) && !access.isMember;
    const payload = {
      group_id: GROUP_ID,
      name,
      guardian_name: form.guardian_name.trim() || null,
      phone: form.phone.trim() || null,
      role: form.role || 'सदस्य',
      dob: form.dob.trim() || null,
      village: form.village.trim() || null,
      address: form.address.trim() || null,
      aadhaar_number: form.aadhaar_number.trim() || null,
      pan_number: form.pan_number.trim() || null,
      has_no_pan: form.has_no_pan ? 1 : 0,
      bank_name: form.bank_name.trim() || null,
      account_number: form.account_number.trim() || null,
      ifsc_code: form.ifsc_code.trim() || null,
      ckyc_number: form.ckyc_number.trim() || null,
      aadhaar_doc: form.aadhaar_doc || null,
      pan_doc: form.pan_doc || null,
      photo_doc: form.photo_doc || null,
      signature_doc: form.signature_doc || null,
      bank_passbook_doc: form.bank_passbook_doc || null,
      is_sachiv_verified: allowVerify ? 1 : 0,
      verified_by: allowVerify ? 'सचिव (Sachiv)' : null
    };

    const missingDocs = !payload.aadhaar_doc ||
      (!payload.has_no_pan && !payload.pan_doc) ||
      !payload.photo_doc ||
      !payload.signature_doc;

    if (allowVerify && missingDocs) {
      Alert.alert(t('ckyc.must_upload_all'));
      return;
    }

    if (!editing?.id && !access.canAddMember) {
      Alert.alert(t('members.privileged_only', {
        defaultValue: 'Only President, Treasurer, or Sachiv can add members.'
      }));
      return;
    }
    if (access.canSetMemberPin && (!editing?.id || form.memberPin) && !/^\d{6,12}$/.test(form.memberPin)) {
      Alert.alert(t('members.member_pin_required', {
        defaultValue: 'Set a personal PIN with 6–12 digits for this member.'
      }));
      return;
    }

    setSaving(true);
    try {
      if (editing?.id) {
        await updateMemberCkyc(editing.id, payload);
        if (access.canSetMemberPin && form.memberPin) {
          await setMemberAccessPin(editing.id, form.memberPin);
        }
      } else {
        const member = await addMember(payload);
        setEditing(member);
        if (access.canSetMemberPin && form.memberPin) {
          await setMemberAccessPin(member.id, form.memberPin);
        }
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setShowForm(false);
      setEditing(null);
      setForm(emptyForm);
      await loadMembers();
      Alert.alert(
        allowVerify ? t('ckyc.verified_toast') : t('ckyc.pending_toast'),
        name
      );
    } catch (e) {
      Alert.alert(t('common.save_error'), e.message);
    } finally {
      setSaving(false);
    }
  }, [access.canAddMember, access.canSetMemberPin, access.isMember, editing, form, loadMembers, t]);

  const handleRemove = useCallback((member) => {
    if (!access.isPresident || !member?.id) return;
    Alert.alert(
      t('members.remove_title', { defaultValue: 'Remove member?' }),
      t('members.remove_confirm', {
        defaultValue: `Remove ${member.name} from the active member list? Their past savings, attendance, and loan history will be kept.`
      }),
      [
        { text: t('common.cancel', { defaultValue: 'Cancel' }), style: 'cancel' },
        {
          text: t('members.remove', { defaultValue: 'Remove' }),
          style: 'destructive',
          onPress: async () => {
            try {
              await removeMember(member.id);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              setShowForm(false);
              setEditing(null);
              setForm(emptyForm);
              await loadMembers();
            } catch (removeError) {
              Alert.alert(
                t('common.save_error', { defaultValue: 'Could not save. Please try again.' }),
                removeError.message
              );
            }
          }
        }
      ]
    );
  }, [access.isPresident, loadMembers, t]);

  const visibleMembers = useMemo(() => {
    const term = search.trim().toLowerCase();
    return members.filter((m) => {
      const verified = isMemberStrictlyVerified(m);
      if (filter === 'verified' && !verified) return false;
      if (filter === 'pending' && verified) return false;
      if (!term) return true;
      const searchable = access.isMember
        ? [m.name]
        : [m.name, m.phone, m.village, m.address, m.aadhaar_number];
      return searchable
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term));
    });
  }, [access.isMember, filter, members, search]);

  const verifiedCount = members.filter((m) => isMemberStrictlyVerified(m)).length;
  const keyExtractor = useCallback((item) => String(item.id), []);
  const renderItem = useCallback(({ item }) => (
    <CkycMemberItem
      item={item}
      onEdit={openEdit}
      t={t}
      mode={access.isMember ? 'member' : 'privileged'}
      isSelf={access.isMember && Number(item.id) === Number(access.selfMemberId)}
    />
  ), [access.isMember, access.selfMemberId, openEdit, t]);

  const getItemLayout = useCallback((data, index) => ({
    length: 192,
    offset: 192 * index,
    index
  }), []);

  return (
    <View style={styles.container}>
      <FlatList
        style={styles.container}
        contentContainerStyle={styles.content}
        data={visibleMembers}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        maxToRenderPerBatch={10}
        initialNumToRender={6}
        getItemLayout={getItemLayout}
        showsVerticalScrollIndicator={false}
        overScrollMode="never"
        ListHeaderComponent={
          <View>
            <CkycHeader
              totalCount={members.length}
              verifiedCount={verifiedCount}
              t={t}
              filter={filter}
              onFilterChange={setFilter}
              search={search}
              onSearchChange={setSearch}
              showMetrics={!access.isMember}
            />
            {access.canAddMember || access.canManageSachivCredentials ? (
              <View style={styles.headerActionRow}>
                {access.canAddMember ? (
                  <TouchableOpacity style={[styles.addMemberBtn, { flex: 1 }]} onPress={openNew}>
                    <Plus size={16} color="#FFFFFF" strokeWidth={3} />
                    <Text style={styles.addMemberBtnText}>{t('ckyc.add_member')}</Text>
                  </TouchableOpacity>
                ) : null}
                {access.canManageSachivCredentials ? (
                  <TouchableOpacity style={styles.roleCredBtn} onPress={openRoleCredModal}>
                    <KeyRound size={15} color="#165A3E" />
                    <Text style={styles.roleCredBtnText}>
                      {t('ckyc.role_logins', { defaultValue: 'Role Logins' })}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>{t('ckyc.no_members_found')}</Text>
          </View>
        }
      />

      <Modal
        visible={showForm}
        transparent
        animationType="slide"
        onRequestClose={() => setShowForm(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle} numberOfLines={1}>
              {editing ? t('ckyc.member_dossier_title') : t('ckyc.add_member')}
            </Text>
            <TouchableOpacity onPress={() => setShowForm(false)} hitSlop={8}>
              <X size={22} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.modalScroll}
            contentContainerStyle={styles.modalSheet}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.sectionTitle}>{t('ckyc.basic_info')}</Text>
            <Field
              label={t('ckyc.full_name')}
              value={form.name}
              onChangeText={(v) => setField('name', v)}
              placeholder={t('ckyc.name_placeholder')}
              maxLength={100}
            />
            {access.canSetMemberPin ? (
              <Field
                label={t('members.member_pin', { defaultValue: 'Personal member PIN (6–12 digits)' })}
                value={form.memberPin}
                onChangeText={(value) => setField('memberPin', value.replace(/\D/g, '').slice(0, 12))}
                placeholder={editing
                  ? t('members.member_pin_reset', { defaultValue: 'Enter a new PIN to reset it (optional)' })
                  : t('members.member_pin_hint', { defaultValue: 'Give this PIN privately to the member' })}
                keyboardType="number-pad"
                maxLength={12}
                secureTextEntry
              />
            ) : null}
            <Field
              label={t('ckyc.guardian_name')}
              value={form.guardian_name}
              onChangeText={(v) => setField('guardian_name', v)}
              placeholder={t('ckyc.guardian_placeholder')}
              maxLength={100}
            />
            <Field
              label={t('ckyc.mobile_no')}
              value={form.phone}
              onChangeText={(v) => setField('phone', normalizeIndianPhone(v).slice(0, 10))}
              placeholder="98765 43210"
              keyboardType="phone-pad"
              maxLength={10}
            />
            {access.canAddMember ? (
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>{t('ckyc.role')}</Text>
                <View style={styles.roleChipRow}>
                  {[
                    ...(access.isPresident ? [{ value: 'कोषाध्यक्ष', label: 'Treasurer (कोषाध्यक्ष)' }] : []),
                    ...(access.isPresident || access.isTreasurer ? [{ value: 'सचिव', label: 'Sachiv (सचिव)' }] : []),
                    { value: 'सदस्य', label: 'Member (सदस्य)' }
                  ].map((opt) => {
                    const active = form.role === opt.value;
                    return (
                      <TouchableOpacity
                        key={opt.value}
                        onPress={() => setField('role', opt.value)}
                        style={[styles.roleSelectChip, active && styles.roleSelectChipActive]}
                      >
                        <Text style={[styles.roleSelectChipText, active && styles.roleSelectChipTextActive]}>
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ) : (
              <Field
                label={t('ckyc.role')}
                value={form.role}
                onChangeText={(v) => setField('role', v)}
                placeholder={t('ckyc.role_member')}
                maxLength={50}
              />
            )}
            <Field
              label={t('ckyc.dob')}
              value={form.dob}
              onChangeText={(v) => setField('dob', v)}
              placeholder="YYYY-MM-DD"
              maxLength={10}
            />
            <Field
              label={t('ckyc.village')}
              value={form.village}
              onChangeText={(v) => setField('village', v)}
              placeholder={t('members.village_label')}
              maxLength={100}
            />
            <Field
              label={t('ckyc.address')}
              value={form.address}
              onChangeText={(v) => setField('address', v)}
              placeholder={t('ckyc.address_placeholder')}
              multiline
              maxLength={250}
            />

            <Text style={styles.sectionTitle}>{t('ckyc.ovd_section')}</Text>
            <Field
              label={t('ckyc.aadhaar')}
              value={form.aadhaar_number}
              onChangeText={(v) => setField('aadhaar_number', v.replace(/\D/g, '').slice(0, 12))}
              placeholder={t('ckyc.aadhaar_placeholder')}
              keyboardType="number-pad"
              maxLength={12}
            />
            <DocPicker
              label={t('ckyc.aadhaar')}
              hint={t('ckyc.upload_doc')}
              value={form.aadhaar_doc}
              onPick={(source) => pickDocument('aadhaar_doc', source)}
              onClear={() => setField('aadhaar_doc', null)}
              t={t}
            />

            <View style={styles.noPanRow}>
              <Switch
                value={form.has_no_pan}
                onValueChange={(v) => setField('has_no_pan', v)}
                trackColor={{ true: colors.primary, false: '#CBD5E1' }}
              />
              <Text style={styles.noPanText}>{t('ckyc.no_pan_checkbox')}</Text>
            </View>

            {!form.has_no_pan ? (
              <>
                <Field
                  label={t('ckyc.pan')}
                  value={form.pan_number}
                  onChangeText={(v) => setField('pan_number', v.replace(/[^A-Z0-9]/gi, '').slice(0, 10).toUpperCase())}
                  placeholder={t('ckyc.pan_placeholder')}
                  maxLength={10}
                />
                <DocPicker
                  label={t('ckyc.pan')}
                  hint={t('ckyc.upload_doc')}
                  value={form.pan_doc}
                  onPick={(source) => pickDocument('pan_doc', source)}
                  onClear={() => setField('pan_doc', null)}
                  t={t}
                />
              </>
            ) : (
              <Text style={styles.helperText}>{t('ckyc.form60_note')}</Text>
            )}

            <DocPicker
              label={t('ckyc.photo')}
              hint={t('ckyc.photo_hint')}
              value={form.photo_doc}
              onPick={(source) => pickDocument('photo_doc', source)}
              onClear={() => setField('photo_doc', null)}
              t={t}
            />
            <DocPicker
              label={t('ckyc.signature')}
              hint={t('ckyc.signature_hint')}
              value={form.signature_doc}
              onPick={(source) => pickDocument('signature_doc', source)}
              onDraw={() => {
                setSignaturePadVersion((version) => version + 1);
                setShowSignaturePad(true);
              }}
              onClear={() => setField('signature_doc', null)}
              t={t}
            />

            <Text style={styles.sectionTitle}>{t('ckyc.bank_name')}</Text>
            <Field
              label={t('ckyc.bank_name')}
              value={form.bank_name}
              onChangeText={(v) => setField('bank_name', v)}
              placeholder={t('ckyc.bank_name')}
              maxLength={100}
            />
            <Field
              label={t('ckyc.account_no')}
              value={form.account_number}
              onChangeText={(v) => setField('account_number', v.replace(/\D/g, '').slice(0, 18))}
              placeholder={t('ckyc.account_no')}
              keyboardType="number-pad"
              maxLength={18}
            />
            <Field
              label={t('ckyc.ifsc_code')}
              value={form.ifsc_code}
              onChangeText={(v) => setField('ifsc_code', v.replace(/[^A-Z0-9]/gi, '').slice(0, 11).toUpperCase())}
              placeholder={t('ckyc.ifsc_code')}
              maxLength={11}
            />
            <DocPicker
              label={t('ckyc.passbook')}
              hint={t('ckyc.upload_doc')}
              value={form.bank_passbook_doc}
              onPick={(source) => pickDocument('bank_passbook_doc', source)}
              onClear={() => setField('bank_passbook_doc', null)}
              t={t}
            />

            <Text style={styles.declaration}>{t('ckyc.declaration_text')}</Text>

            {editing?.id && access.isPresident ? (
              <TouchableOpacity
                style={styles.removeMemberBtn}
                onPress={() => handleRemove(editing)}
                disabled={saving}
              >
                <Text style={styles.removeMemberBtnText}>
                  {t('members.remove_member', { defaultValue: 'Remove member from group' })}
                </Text>
              </TouchableOpacity>
            ) : null}

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.draftBtn}
                onPress={() => handleSave(false)}
                disabled={saving}
              >
                <Text style={styles.draftBtnText}>
                  {access.isMember
                    ? t('ckyc.submit_my_ckyc', { defaultValue: 'Submit My CKYC' })
                    : t('ckyc.save_draft')}
                </Text>
              </TouchableOpacity>
              {access.isMember ? null : (
                <TouchableOpacity
                  style={[styles.verifyBtn, saving && { opacity: 0.6 }]}
                  onPress={() => handleSave(true)}
                  disabled={saving}
                >
                  {saving ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.verifyBtnText}>{t('ckyc.save_and_verify')}</Text>
                  )}
                </TouchableOpacity>
              )}
            </View>
          </ScrollView>
        </View>
      </Modal>
      <SignaturePadModal
        key={signaturePadVersion}
        visible={showSignaturePad}
        onClose={() => setShowSignaturePad(false)}
        onSave={(signature) => setField('signature_doc', signature)}
        t={t}
      />

      <Modal
        visible={showRoleCredModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowRoleCredModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle} numberOfLines={1}>
              {t('ckyc.role_logins', { defaultValue: 'Manage Role Logins' })}
            </Text>
            <TouchableOpacity onPress={() => setShowRoleCredModal(false)} hitSlop={8}>
              <X size={22} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
          <ScrollView
            style={styles.modalScroll}
            contentContainerStyle={styles.modalSheet}
            keyboardShouldPersistTaps="handled"
          >
            {access.canManageTreasurerCredentials ? (
              <View style={styles.roleCredCard}>
                <Text style={styles.roleCredCardTitle}>Treasurer (कोषाध्यक्ष)</Text>
                <Field
                  label="Treasurer Role ID"
                  value={roleCredForm.treasurerId}
                  onChangeText={(v) => setRoleCredForm((p) => ({ ...p, treasurerId: v }))}
                  placeholder="TREAS-1002"
                  maxLength={40}
                />
                <Field
                  label="New Treasurer Password (min 6 chars)"
                  value={roleCredForm.treasurerPassword}
                  onChangeText={(v) => setRoleCredForm((p) => ({ ...p, treasurerPassword: v }))}
                  placeholder="Enter new password"
                  secureTextEntry
                  maxLength={64}
                />
                <TouchableOpacity
                  style={[styles.verifyBtn, roleCredSaving && { opacity: 0.6 }]}
                  onPress={() => handleSaveRoleCredential('treasurer', roleCredForm.treasurerId, roleCredForm.treasurerPassword)}
                  disabled={roleCredSaving}
                >
                  <Text style={styles.verifyBtnText}>Save Treasurer Login</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {access.canManageSachivCredentials ? (
              <View style={styles.roleCredCard}>
                <Text style={styles.roleCredCardTitle}>Sachiv (सचिव)</Text>
                <Field
                  label="Sachiv Role ID"
                  value={roleCredForm.sachivId}
                  onChangeText={(v) => setRoleCredForm((p) => ({ ...p, sachivId: v }))}
                  placeholder="SACHIV-1003"
                  maxLength={40}
                />
                <Field
                  label="New Sachiv Password (min 6 chars)"
                  value={roleCredForm.sachivPassword}
                  onChangeText={(v) => setRoleCredForm((p) => ({ ...p, sachivPassword: v }))}
                  placeholder="Enter new password"
                  secureTextEntry
                  maxLength={64}
                />
                <TouchableOpacity
                  style={[styles.verifyBtn, roleCredSaving && { opacity: 0.6 }]}
                  onPress={() => handleSaveRoleCredential('sachiv', roleCredForm.sachivId, roleCredForm.sachivPassword)}
                  disabled={roleCredSaving}
                >
                  <Text style={styles.verifyBtnText}>Save Sachiv Login</Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 100 },
  banner: {
    backgroundColor: colors.primary,
    borderRadius: 24,
    padding: 18,
    marginBottom: 16
  },
  bannerHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 14,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center'
  },
  bannerTitle: { fontSize: 16, fontWeight: '900', color: '#FFFFFF' },
  bannerSub: { fontSize: 11, color: '#A7F3D0', fontWeight: '500', marginTop: 2 },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)'
  },
  metricItem: { alignItems: 'center' },
  metricLabel: { fontSize: 10, color: '#D1FAE5', fontWeight: '600', textTransform: 'uppercase' },
  metricVal: { fontSize: 18, fontWeight: '900', color: '#FFFFFF', marginTop: 2 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    marginBottom: 10,
    gap: 8
  },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: 13, color: '#0F172A' },
  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  filterChip: {
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#FFFFFF'
  },
  filterChipActive: { borderColor: colors.primary, backgroundColor: colors.primarySurface },
  filterChipText: { fontSize: 11, fontWeight: '800', color: '#64748B' },
  filterChipTextActive: { color: colors.primary },
  listTitle: { fontSize: 15, fontWeight: '800', color: '#1E293B', marginBottom: 8 },
  addMemberBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingVertical: 12,
    marginBottom: 14
  },
  addMemberBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  memberCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1.5,
    borderColor: '#E2E8F0'
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8
  },
  memberLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center'
  },
  avatarText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  memberName: { fontSize: 14, fontWeight: '900', color: '#0F172A' },
  memberRole: { fontSize: 11, color: '#64748B', fontWeight: '600', marginTop: 1 },
  memberAddress: { fontSize: 10, color: '#94A3B8', fontWeight: '600', marginTop: 1 },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12
  },
  verifiedBadge: { backgroundColor: '#D1FAE5' },
  pendingBadge: { backgroundColor: '#FEF3C7' },
  statusBadgeText: { fontSize: 10, fontWeight: '800' },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 10 },
  chip: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 10 },
  chipSuccess: { backgroundColor: '#ECFDF5' },
  chipPending: { backgroundColor: '#F1F5F9' },
  chipText: { fontSize: 9, fontWeight: '800' },
  cardActions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 10 },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primarySurface,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  editBtnText: { fontSize: 11, fontWeight: '800', color: colors.primary },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    padding: 40,
    borderRadius: 24,
    alignItems: 'center'
  },
  emptyText: { fontSize: 12, color: '#94A3B8', fontWeight: '600', textAlign: 'center' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)'
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 52,
    paddingBottom: 12,
    backgroundColor: colors.primary
  },
  modalTitle: { fontSize: 17, fontWeight: '900', color: '#FFFFFF', flex: 1, marginRight: 12 },
  modalScroll: { flex: 1, backgroundColor: '#FFFFFF' },
  modalSheet: { padding: 20, paddingBottom: 40 },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '900',
    color: colors.primary,
    marginTop: 16,
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.4
  },
  fieldWrap: { marginTop: 8 },
  inputLabel: { fontSize: 11, fontWeight: '800', color: '#475569', marginBottom: 4 },
  input: {
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: '#0F172A',
    backgroundColor: '#F8FAFC'
  },
  multilineInput: { minHeight: 56, textAlignVertical: 'top' },
  helperText: { fontSize: 10, color: '#64748B', fontWeight: '600', marginTop: 6 },
  noPanRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  noPanText: { fontSize: 12, fontWeight: '700', color: '#475569', flex: 1 },
  docWrap: { marginTop: 10 },
  docRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  docThumb: { width: 54, height: 54, borderRadius: 12, backgroundColor: '#F1F5F9' },
  docThumbEmpty: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#E2E8F0' },
  docHint: { fontSize: 10, color: '#94A3B8', fontWeight: '600', marginBottom: 4 },
  docButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  docBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderWidth: 1.5,
    borderColor: '#D1FAE5',
    backgroundColor: '#F0FDF4',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  docBtnText: { fontSize: 9, fontWeight: '800', color: '#165A3E' },
  declaration: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '600',
    marginTop: 16,
    lineHeight: 15
  },
  removeMemberBtn: {
    marginTop: 16,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    paddingVertical: 12,
    alignItems: 'center'
  },
  removeMemberBtnText: { fontSize: 13, fontWeight: '900', color: '#B91C1C' },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  draftBtn: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    backgroundColor: '#F8FAFC'
  },
  draftBtnText: { fontSize: 13, fontWeight: '900', color: '#475569' },
  verifyBtn: {
    flex: 1.4,
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center'
  },
  verifyBtnText: { fontSize: 13, fontWeight: '900', color: '#FFFFFF' },
  signatureBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    justifyContent: 'center',
    padding: 16
  },
  signatureSheet: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18
  },
  signatureTitle: { fontSize: 16, fontWeight: '900', color: '#0F172A' },
  signatureHint: { fontSize: 11, lineHeight: 16, color: '#64748B', marginTop: 4, marginBottom: 12 },
  signatureCanvas: {
    height: 160,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#94A3B8',
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    overflow: 'hidden'
  },
  signatureActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 14 },
  signatureSecondary: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12, backgroundColor: '#F1F5F9' },
  signatureSecondaryText: { fontSize: 11, fontWeight: '800', color: '#475569' },
  signatureSave: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 12, backgroundColor: colors.primary },
  signatureDisabled: { opacity: 0.45 },
  signatureSaveText: { fontSize: 11, fontWeight: '900', color: '#FFFFFF' },
  headerActionRow: { flexDirection: 'row', gap: 10, alignItems: 'center', marginBottom: 12 },
  roleCredBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    borderWidth: 1.5,
    borderColor: '#A7F3D0',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12
  },
  roleCredBtnText: { fontSize: 12, fontWeight: '800', color: '#165A3E' },
  roleChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  roleSelectChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1'
  },
  roleSelectChipActive: { backgroundColor: '#165A3E', borderColor: '#165A3E' },
  roleSelectChipText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  roleSelectChipTextActive: { color: '#FFFFFF' },
  roleCredCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14
  },
  roleCredCardTitle: { fontSize: 14, fontWeight: '900', color: '#0F172A', marginBottom: 10 }
});
