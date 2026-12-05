import React, { useState, useCallback, useMemo } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View,
  StyleSheet,
  FlatList,
  Platform,
  TouchableOpacity,
  TextInput,
  Modal,
  ScrollView,
  Alert,
  ActivityIndicator,
  Image,
  Switch
} from 'react-native';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useTranslation } from 'react-i18next';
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
  FileText
} from 'lucide-react-native';
import {
  getDatabase,
  addMember,
  updateMemberCkyc,
  isMemberStrictlyVerified
} from '../services/db';
import { requestCameraPermission, requestMediaLibraryPermission } from '../services/permissions';
import { colors } from '../theme/colors';
import Text from '../components/LocalizedText';

const GROUP_ID = 1;

const emptyForm = {
  name: '',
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

const CkycHeader = React.memo(({ totalCount, verifiedCount, t, filter, onFilterChange, search, onSearchChange }) => {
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

const CkycMemberItem = React.memo(({ item, onEdit, t }) => {
  const verified = isMemberStrictlyVerified(item);
  const hasPan = Boolean(item.has_no_pan) || Boolean(item.pan_doc);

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

function Field({ label, value, onChangeText, placeholder, keyboardType, multiline }) {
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
      />
    </View>
  );
}

function DocPicker({ label, hint, value, onPick, onClear, t }) {
  return (
    <View style={styles.docWrap}>
      <Text style={styles.inputLabel}>{label}</Text>
      <View style={styles.docRow}>
        {value ? (
          <Image source={{ uri: value }} style={styles.docThumb} />
        ) : (
          <View style={[styles.docThumb, styles.docThumbEmpty]}>
            <FileText size={20} color="#94A3B8" />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.docHint}>{hint}</Text>
          <View style={styles.docButtons}>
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

export default function CkycScreen() {
  const { t } = useTranslation();
  const [members, setMembers] = useState([]);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const loadMembers = useCallback(async () => {
    try {
      const db = await getDatabase();
      const all = await db.getAllAsync(
        'SELECT * FROM members WHERE group_id = ? ORDER BY id ASC;',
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

  const openNew = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEditing(null);
    setForm(emptyForm);
    setShowForm(true);
  }, []);

  const openEdit = useCallback((member) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEditing(member);
    setForm({
      name: member.name || '',
      guardian_name: member.guardian_name || '',
      phone: member.phone || '',
      role: member.role || 'सदस्य',
      dob: member.dob || '',
      village: member.village || '',
      address: member.address || '',
      aadhaar_number: member.aadhaar_number || '',
      pan_number: member.pan_number || '',
      has_no_pan: Boolean(member.has_no_pan),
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
      is_sachiv_verified: verify ? 1 : 0,
      verified_by: verify ? 'सचिव (Sachiv)' : null
    };

    const missingDocs = !payload.aadhaar_doc ||
      (!payload.has_no_pan && !payload.pan_doc) ||
      !payload.photo_doc ||
      !payload.signature_doc;

    if (verify && missingDocs) {
      Alert.alert(t('ckyc.must_upload_all'));
      return;
    }

    setSaving(true);
    try {
      if (editing?.id) {
        await updateMemberCkyc(editing.id, payload);
      } else {
        await addMember(payload);
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setShowForm(false);
      setEditing(null);
      setForm(emptyForm);
      await loadMembers();
      Alert.alert(
        verify ? t('ckyc.verified_toast') : t('ckyc.pending_toast'),
        name
      );
    } catch (e) {
      Alert.alert(t('common.save_error'), e?.message || String(e));
    } finally {
      setSaving(false);
    }
  }, [editing, form, loadMembers, t]);

  const visibleMembers = useMemo(() => {
    const term = search.trim().toLowerCase();
    return members.filter((m) => {
      const verified = isMemberStrictlyVerified(m);
      if (filter === 'verified' && !verified) return false;
      if (filter === 'pending' && verified) return false;
      if (!term) return true;
      return [m.name, m.phone, m.village, m.address, m.aadhaar_number]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term));
    });
  }, [filter, members, search]);

  const verifiedCount = members.filter((m) => isMemberStrictlyVerified(m)).length;
  const keyExtractor = useCallback((item) => String(item.id), []);
  const renderItem = useCallback(({ item }) => (
    <CkycMemberItem item={item} onEdit={openEdit} t={t} />
  ), [openEdit, t]);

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
            />
            <TouchableOpacity style={styles.addMemberBtn} onPress={openNew}>
              <Plus size={16} color="#FFFFFF" strokeWidth={3} />
              <Text style={styles.addMemberBtnText}>{t('ckyc.add_member')}</Text>
            </TouchableOpacity>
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
            />
            <Field
              label={t('ckyc.guardian_name')}
              value={form.guardian_name}
              onChangeText={(v) => setField('guardian_name', v)}
              placeholder={t('ckyc.guardian_placeholder')}
            />
            <Field
              label={t('ckyc.mobile_no')}
              value={form.phone}
              onChangeText={(v) => setField('phone', v)}
              placeholder="98765 43210"
              keyboardType="phone-pad"
            />
            <Field
              label={t('ckyc.role')}
              value={form.role}
              onChangeText={(v) => setField('role', v)}
              placeholder={t('ckyc.role_member')}
            />
            <Field
              label={t('ckyc.dob')}
              value={form.dob}
              onChangeText={(v) => setField('dob', v)}
              placeholder="YYYY-MM-DD"
            />
            <Field
              label={t('ckyc.village')}
              value={form.village}
              onChangeText={(v) => setField('village', v)}
              placeholder={t('members.village_label')}
            />
            <Field
              label={t('ckyc.address')}
              value={form.address}
              onChangeText={(v) => setField('address', v)}
              placeholder={t('ckyc.address_placeholder')}
              multiline
            />

            <Text style={styles.sectionTitle}>{t('ckyc.ovd_section')}</Text>
            <Field
              label={t('ckyc.aadhaar')}
              value={form.aadhaar_number}
              onChangeText={(v) => setField('aadhaar_number', v)}
              placeholder={t('ckyc.aadhaar_placeholder')}
              keyboardType="number-pad"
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
                  onChangeText={(v) => setField('pan_number', v)}
                  placeholder={t('ckyc.pan_placeholder')}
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
              onClear={() => setField('signature_doc', null)}
              t={t}
            />

            <Text style={styles.sectionTitle}>{t('ckyc.bank_name')}</Text>
            <Field
              label={t('ckyc.bank_name')}
              value={form.bank_name}
              onChangeText={(v) => setField('bank_name', v)}
              placeholder={t('ckyc.bank_name')}
            />
            <Field
              label={t('ckyc.account_no')}
              value={form.account_number}
              onChangeText={(v) => setField('account_number', v)}
              placeholder={t('ckyc.account_no')}
              keyboardType="number-pad"
            />
            <Field
              label={t('ckyc.ifsc_code')}
              value={form.ifsc_code}
              onChangeText={(v) => setField('ifsc_code', v.toUpperCase())}
              placeholder={t('ckyc.ifsc_code')}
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

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.draftBtn}
                onPress={() => handleSave(false)}
                disabled={saving}
              >
                <Text style={styles.draftBtnText}>{t('ckyc.save_draft')}</Text>
              </TouchableOpacity>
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
            </View>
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
  verifyBtnText: { fontSize: 13, fontWeight: '900', color: '#FFFFFF' }
});
