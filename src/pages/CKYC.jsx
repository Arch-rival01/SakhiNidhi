import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  Pressable,
  TextInput,
  Image,
  Modal,
  ScrollView,
  Platform,
  PanResponder,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  useWindowDimensions
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import Svg, { Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  UserCheck,
  ShieldCheck,
  Upload,
  Camera,
  FileText,
  Download,
  Plus,
  CheckCircle2,
  AlertCircle,
  Eye,
  X,
  CreditCard,
  Search,
  Users,
  Check,
  Image as ImageIcon,
  PenTool,
  RotateCcw,
  FolderOpen
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import tw from '../lib/tw';
import { db, logAudit } from '../lib/db';
import { syncNow } from '../lib/sync';
import { generateMemberCkycDossierPdf, generateGroupCkycSummaryPdf, previewPdf } from '../lib/pdf';
import { showToast } from '../components/Toast';
import { triggerHaptic, playChime, speak } from '../lib/voice';

// Monospace font (Tailwind `font-mono` resolves to an unknown family on native)
const MONO = { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }) };

// Native camera/gallery JPEG quality. The web build additionally downscales to 1000px via canvas
// (same as the original compressImageFile); native has no resizer installed, so a lower quality keeps size down.
const NATIVE_IMAGE_QUALITY = 0.5;
// Upper limit for files picked through the document picker (PDF / image files that are not re-compressed)
const MAX_FILE_BYTES = 2 * 1024 * 1024;

const pressFx = (base) => ({ pressed }) => [base, pressed ? { opacity: 0.8 } : null];

const isPdfDataUri = (uri) => typeof uri === 'string' && uri.startsWith('data:application/pdf');

/**
 * Toasts render under RN Modals, so messages that the user MUST see while a modal is open
 * (errors / "please draw first") are also shown as a blocking alert.
 */
function notifyBlocking(message, type = 'error') {
  showToast(message, type);
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && typeof window.alert === 'function') window.alert(message);
  } else {
    Alert.alert(message);
  }
}

/**
 * Utility to downscale & compress images before storing in the DB (web build only — uses canvas)
 * Converts 5-10MB camera photos to lightweight ~100-150KB JPEG
 */
function compressImageDataUrlWeb(dataUrl, maxWidth = 1000, maxHeight = 1000, quality = 0.7) {
  return new Promise((resolve, reject) => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') {
      resolve(dataUrl);
      return;
    }
    const img = new window.Image();
    img.onload = () => {
      let width = img.width;
      let height = img.height;

      if (width > height) {
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
      } else {
        if (height > maxHeight) {
          width = Math.round((width * maxHeight) / height);
          height = maxHeight;
        }
      }

      const canvas = window.document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = (err) => reject(err);
    img.src = dataUrl;
  });
}

function readBlobAsDataUrlWeb(blob) {
  return new Promise((resolve, reject) => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') {
      reject(new Error('NO_FILE_DATA'));
      return;
    }
    const reader = new window.FileReader();
    reader.onload = (ev) => resolve(ev.target.result);
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(blob);
  });
}

/**
 * Opens camera / gallery and returns the picked image asset (or null when cancelled).
 * IMPORTANT (web): must be called directly from a press handler — nothing is awaited before launching.
 */
async function launchImageSource(source, cameraType = 'back') {
  const options = {
    mediaTypes: ['images'],
    base64: true,
    quality: Platform.OS === 'web' ? 1 : NATIVE_IMAGE_QUALITY,
    allowsEditing: false,
    exif: false,
    cameraType: cameraType === 'front' ? ImagePicker.CameraType.front : ImagePicker.CameraType.back
  };
  let result;
  if (source === 'camera') {
    if (Platform.OS !== 'web') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm?.granted) throw new Error('CAMERA_PERMISSION_DENIED');
    }
    result = await ImagePicker.launchCameraAsync(options);
  } else {
    result = await ImagePicker.launchImageLibraryAsync(options);
  }
  if (!result || result.canceled || !result.assets?.length) return null;
  return result.assets[0];
}

/** Converts an image-picker asset to the same `data:image/...;base64,` string the web app stored */
async function imageAssetToDataUri(asset) {
  if (Platform.OS === 'web') {
    let raw = null;
    if (asset.base64) {
      raw = asset.base64.startsWith('data:') ? asset.base64 : `data:${asset.mimeType || 'image/jpeg'};base64,${asset.base64}`;
    } else if (asset.file) {
      raw = await readBlobAsDataUrlWeb(asset.file);
    }
    if (!raw) throw new Error('NO_IMAGE_DATA');
    return compressImageDataUrlWeb(raw);
  }
  const mime = asset.mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
  if (asset.base64) return `data:${mime};base64,${asset.base64}`;
  if (asset.uri) {
    const b64 = await new File(asset.uri).base64();
    return `data:${mime};base64,${b64}`;
  }
  throw new Error('NO_IMAGE_DATA');
}

/** Opens the system file picker (PDF or image file of an ID document); returns the asset or null */
async function launchDocumentSource() {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/pdf', 'image/*'],
    copyToCacheDirectory: true,
    multiple: false,
    base64: true
  });
  if (!result || result.canceled || !result.assets?.length) return null;
  return result.assets[0];
}

/** Converts a document-picker asset to a data URI (PDF kept as-is, images compressed on web) */
async function documentAssetToDataUri(asset) {
  const name = asset.name || '';
  const mime = asset.mimeType || (/\.pdf$/i.test(name) ? 'application/pdf' : /\.png$/i.test(name) ? 'image/png' : 'image/jpeg');
  const isPdf = mime === 'application/pdf';
  if (!isPdf && !mime.startsWith('image/')) throw new Error('UNSUPPORTED_FILE');

  if (Platform.OS === 'web') {
    let raw = null;
    if (asset.base64) {
      raw = asset.base64.startsWith('data:') ? asset.base64 : `data:${mime};base64,${asset.base64}`;
    } else if (asset.uri && asset.uri.startsWith('data:')) {
      raw = asset.uri;
    } else if (asset.file) {
      raw = await readBlobAsDataUrlWeb(asset.file);
    }
    if (!raw) throw new Error('NO_FILE_DATA');
    if (!isPdf) return compressImageDataUrlWeb(raw);
    if (asset.size && asset.size > MAX_FILE_BYTES) throw new Error('FILE_TOO_LARGE');
    return raw;
  }

  if (asset.size && asset.size > MAX_FILE_BYTES) throw new Error('FILE_TOO_LARGE');
  const b64 = await new File(asset.uri).base64();
  if (!asset.size && b64.length * 0.75 > MAX_FILE_BYTES) throw new Error('FILE_TOO_LARGE');
  return `data:${mime};base64,${b64}`;
}

function uploadErrorMessage(err) {
  if (err?.message === 'CAMERA_PERMISSION_DENIED') return 'कैमरा की अनुमति नहीं मिली। कृपया सेटिंग में अनुमति दें।';
  if (err?.message === 'FILE_TOO_LARGE') return 'फ़ाइल बहुत बड़ी है (अधिकतम 2 MB)';
  if (err?.message === 'UNSUPPORTED_FILE') return 'केवल फोटो या PDF फ़ाइल चुनें';
  return 'दस्तावेज़ पढ़ने में त्रुटि';
}

/**
 * Strict Verification Rule:
 * A member is strictly verified ONLY when:
 * 1. Aadhaar document image is uploaded
 * 2. PAN document image is uploaded OR Form 60 (hasNoPan) is checked
 * 3. Member live photo is uploaded
 * 4. Signature / Thumb impression is uploaded or drawn
 * 5. Sachiv physical attestation is completed
 * 6. ckycStatus is explicitly 'verified'
 */
export function isMemberStrictlyVerified(member) {
  if (!member) return false;
  const hasAadhaar = Boolean(member.aadhaarDoc);
  const hasPan = Boolean(member.hasNoPan || member.panDoc);
  const hasPhoto = Boolean(member.photoDoc);
  const hasSignature = Boolean(member.signatureDoc);
  const isSachivSigned = Boolean(member.isSachivVerified !== false && member.verifiedBy);
  const isStatusMarked = member.ckycStatus === 'verified';

  return Boolean(hasAadhaar && hasPan && hasPhoto && hasSignature && isSachivSigned && isStatusMarked);
}

/** Formats typed digits as YYYY-MM-DD (same value format the web <input type="date"> stored) */
function formatDobInput(text) {
  const digits = (text || '').replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 4) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
}

/** Small checkbox replacement */
function CheckBox({ checked, size = 14 }) {
  return (
    <View
      style={[
        tw.style('rounded items-center justify-center border', checked ? 'bg-[#165A3E] border-[#165A3E]' : 'bg-white border-slate-400'),
        { width: size, height: size }
      ]}
    >
      {checked ? <Check size={size - 4} color="#FFFFFF" strokeWidth={3.5} /> : null}
    </View>
  );
}

/** Thumbnail for a stored document: image, or a PDF tile when the data URI is a PDF */
function DocThumb({ uri, style, resizeMode = 'cover', onPress }) {
  const content = isPdfDataUri(uri) ? (
    <View style={[tw`bg-white border border-slate-200 rounded-lg items-center justify-center`, style]}>
      <FileText size={24} color="#165A3E" />
      <Text style={tw`text-[10px] font-black text-[#165A3E] mt-0.5`}>PDF</Text>
    </View>
  ) : (
    <Image source={{ uri }} resizeMode={resizeMode} style={style} />
  );
  if (!onPress) return content;
  return <Pressable onPress={onPress}>{content}</Pressable>;
}

/**
 * Digital Signature & Thumb Touch Pad Component
 */
function SignaturePadModal({ isOpen, onClose, onSave, title }) {
  const { t } = useTranslation();
  const svgRef = useRef(null);
  const currentPathRef = useRef('');
  const [strokes, setStrokes] = useState([]);
  const [currentPath, setCurrentPath] = useState('');
  const [hasDrawn, setHasDrawn] = useState(false);
  const [padSize, setPadSize] = useState({ width: 340, height: 176 });

  useEffect(() => {
    if (isOpen) {
      currentPathRef.current = '';
      setStrokes([]);
      setCurrentPath('');
      setHasDrawn(false);
    }
  }, [isOpen]);

  const [panResponder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (e) => {
        const { locationX, locationY } = e.nativeEvent;
        // tiny segment so a single tap/thumb press leaves a visible dot (round line cap)
        currentPathRef.current = `M${locationX.toFixed(1)} ${locationY.toFixed(1)} l0.1 0`;
        setCurrentPath(currentPathRef.current);
        setHasDrawn(true);
      },
      onPanResponderMove: (e) => {
        if (!currentPathRef.current) return;
        const { locationX, locationY } = e.nativeEvent;
        currentPathRef.current += ` L${locationX.toFixed(1)} ${locationY.toFixed(1)}`;
        setCurrentPath(currentPathRef.current);
      },
      onPanResponderRelease: () => {
        const finished = currentPathRef.current;
        currentPathRef.current = '';
        if (finished) setStrokes((prev) => [...prev, finished]);
        setCurrentPath('');
      },
      onPanResponderTerminate: () => {
        const finished = currentPathRef.current;
        currentPathRef.current = '';
        if (finished) setStrokes((prev) => [...prev, finished]);
        setCurrentPath('');
      }
    })
  );

  const handleClear = () => {
    currentPathRef.current = '';
    setStrokes([]);
    setCurrentPath('');
    setHasDrawn(false);
  };

  const handleSave = () => {
    if (!svgRef.current || !hasDrawn) {
      notifyBlocking(t('ckyc.draw_signature', 'कृपया स्क्रीन पर हस्ताक्षर या अंगूठे का निशान लगाएं'), 'info');
      return;
    }
    try {
      svgRef.current.toDataURL((base64) => {
        if (!base64) {
          notifyBlocking('हस्ताक्षर सहेजने में त्रुटि', 'error');
          return;
        }
        onSave(`data:image/png;base64,${base64}`);
        onClose();
      });
    } catch (err) {
      console.error('Signature save error:', err);
      notifyBlocking('हस्ताक्षर सहेजने में त्रुटि', 'error');
    }
  };

  const handlePadCameraCapture = async () => {
    try {
      const asset = await launchImageSource('camera', 'back');
      if (!asset) return;
      const dataUri = await imageAssetToDataUri(asset);
      onSave(dataUri);
      onClose();
    } catch (err) {
      console.error('Signature camera error:', err);
      notifyBlocking(uploadErrorMessage(err), 'error');
    }
  };

  return (
    <Modal transparent animationType="fade" visible={Boolean(isOpen)} onRequestClose={onClose} statusBarTranslucent>
      <View style={tw`flex-1 items-center justify-center p-3 bg-black/75`}>
        <View style={tw`w-full max-w-sm bg-white rounded-3xl p-4 shadow-xl border border-slate-200 gap-3`}>
          <View style={tw`flex-row items-center justify-between border-b border-slate-100 pb-2 gap-2`}>
            <View style={tw`flex-row items-center gap-2 flex-1`}>
              <PenTool size={16} color="#165A3E" />
              <Text style={tw`font-black text-sm text-slate-800 flex-shrink`}>
                {title || t('ckyc.draw_signature', 'स्क्रीन पर हस्ताक्षर / अंगूठा लगाएं')}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              style={tw`w-7 h-7 rounded-full bg-slate-100 items-center justify-center`}
            >
              <X size={16} color="#64748B" />
            </Pressable>
          </View>

          <Text style={tw`text-[11px] text-slate-500 font-medium leading-tight`}>
            {t('ckyc.signature_desc', 'उंगली या स्टाइलस पेन से बॉक्स के अंदर हस्ताक्षर करें या अंगूठे का निशान लगाएं।')}
          </Text>

          {/* Drawing area */}
          <View style={tw`w-full h-44 bg-slate-50 rounded-2xl border-2 border-dashed border-slate-300 overflow-hidden`}>
            <View
              style={tw`flex-1`}
              onLayout={(e) => {
                const { width, height } = e.nativeEvent.layout;
                if (width > 0 && height > 0) setPadSize({ width, height });
              }}
              {...panResponder.panHandlers}
            >
              <View style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}>
                <Svg ref={svgRef} width={padSize.width} height={padSize.height}>
                  <Rect x={0} y={0} width={padSize.width} height={padSize.height} fill="#FFFFFF" />
                  {strokes.map((d, idx) => (
                    <Path
                      key={idx}
                      d={d}
                      stroke="#0F172A"
                      strokeWidth={3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />
                  ))}
                  {currentPath ? (
                    <Path
                      d={currentPath}
                      stroke="#0F172A"
                      strokeWidth={3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />
                  ) : null}
                </Svg>
              </View>
              {!hasDrawn ? (
                <View style={[StyleSheet.absoluteFill, tw`items-center justify-center`, { pointerEvents: 'none' }]}>
                  <Text style={tw`text-base text-center`}>✍️</Text>
                  <Text style={tw`text-slate-400 text-xs font-semibold text-center`}>
                    {t('ckyc.draw_here', 'यहां उंगली से हस्ताक्षर करें')}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          {/* Action buttons */}
          <View style={tw`flex-row items-center justify-between gap-2 pt-1 flex-wrap`}>
            <View style={tw`flex-row items-center gap-1.5`}>
              <Pressable
                onPress={handleClear}
                style={pressFx(tw`px-2.5 py-1.5 rounded-xl border border-slate-200 flex-row items-center gap-1`)}
              >
                <RotateCcw size={14} color="#334155" />
                <Text style={tw`text-slate-700 text-xs font-bold`}>{t('ckyc.clear_signature', 'साफ़ करें')}</Text>
              </Pressable>

              {/* Direct Camera Button */}
              <Pressable
                onPress={handlePadCameraCapture}
                style={pressFx(tw`px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-300 flex-row items-center gap-1 shadow-sm`)}
              >
                <Camera size={14} color="#165A3E" />
                <Text style={tw`text-[#165A3E] text-xs font-black`}>{t('ckyc.click_photo', 'फोटो खींचे')}</Text>
              </Pressable>
            </View>

            <View style={tw`flex-row items-center gap-1.5`}>
              <Pressable onPress={onClose} style={pressFx(tw`px-2.5 py-1.5 rounded-xl`)}>
                <Text style={tw`text-slate-500 text-xs font-bold`}>{t('ckyc.cancel', 'रद्द')}</Text>
              </Pressable>
              <Pressable
                onPress={handleSave}
                style={pressFx(tw`px-3.5 py-1.5 rounded-xl bg-[#165A3E] shadow-sm flex-row items-center gap-1`)}
              >
                <Check size={14} color="#FFFFFF" />
                <Text style={tw`text-white text-xs font-black`}>{t('ckyc.save_signature', 'सुरक्षित करें')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export default function CKYC({ group, onNavigate }) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [members, setMembers] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState('all'); // 'all' | 'verified' | 'pending'
  const [selectedMember, setSelectedMember] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null); // { title: '', dataUrl: '' }
  const [isSignaturePadOpen, setIsSignaturePadOpen] = useState(false);
  const [viewingPdf, setViewingPdf] = useState(null); // null | { type: 'group_register' } | { type: 'member_dossier', member: Object }
  const [sourcePicker, setSourcePicker] = useState(null); // null | { fieldName, title, allowFile, cameraType }
  const pdfBusyRef = useRef(false);

  // New / Edit Member Form State
  const [formState, setFormState] = useState({
    name: '',
    guardianName: '',
    phone: '',
    role: 'member',
    village: group?.village || 'झारखंड',
    dob: '',
    gender: 'Female',
    aadhaarNumber: '',
    hasNoPan: false,
    panNumber: '',
    bankName: 'झारखंड राज्य ग्रामीण बैंक',
    accountNumber: '',
    ifscCode: 'JHAR0001234',
    photoDoc: null,
    aadhaarDoc: null,
    panDoc: null,
    signatureDoc: null,
    bankPassbookDoc: null,
    isSachivVerified: true
  });

  useEffect(() => {
    loadMembers();
  }, [group]);

  async function loadMembers() {
    try {
      const allMembers = await db.members.toArray();
      setMembers(allMembers);
    } catch (err) {
      console.error('Error loading members for CKYC:', err);
    }
  }

  // Open modal for adding brand new member with CKYC
  const handleOpenAddMember = () => {
    playChime('tap');
    triggerHaptic('tap');
    setSelectedMember(null);
    setFormState({
      name: '',
      guardianName: '',
      phone: '',
      role: 'member',
      village: group?.village || 'झारखंड',
      dob: '1990-01-01',
      gender: 'Female',
      aadhaarNumber: '',
      hasNoPan: false,
      panNumber: '',
      bankName: 'झारखंड राज्य ग्रामीण बैंक',
      accountNumber: '',
      ifscCode: 'JHAR0001234',
      photoDoc: null,
      aadhaarDoc: null,
      panDoc: null,
      signatureDoc: null,
      bankPassbookDoc: null,
      isSachivVerified: true
    });
    setIsEditing(true);
  };

  // Open modal for editing/completing CKYC of existing member
  const handleOpenMemberCKYC = (member) => {
    playChime('tap');
    triggerHaptic('tap');
    setSelectedMember(member);
    setFormState({
      name: member.name || '',
      guardianName: member.guardianName || '',
      phone: member.phone || '',
      role: member.role || 'member',
      village: member.village || group?.village || 'झारखंड',
      dob: member.dob || '',
      gender: member.gender || 'Female',
      aadhaarNumber: member.aadhaarNumber || '',
      hasNoPan: Boolean(member.hasNoPan),
      panNumber: member.panNumber || '',
      bankName: member.bankName || 'झारखंड राज्य ग्रामीण बैंक',
      accountNumber: member.accountNumber || '',
      ifscCode: member.ifscCode || 'JHAR0001234',
      photoDoc: member.photoDoc || null,
      aadhaarDoc: member.aadhaarDoc || null,
      panDoc: member.panDoc || null,
      signatureDoc: member.signatureDoc || null,
      bankPassbookDoc: member.bankPassbookDoc || null,
      isSachivVerified: member.isSachivVerified !== false
    });
    setIsEditing(true);
  };

  // Handle Document Upload & Compression
  // source: 'camera' | 'gallery' | 'file'  (launch happens first, synchronously — required by mobile browsers)
  const handleFileUpload = async (fieldName, source, cameraType = 'back') => {
    try {
      const asset = source === 'file' ? await launchDocumentSource() : await launchImageSource(source, cameraType);
      if (!asset) return;

      showToast('दस्तावेज़ प्रोसेस हो रहा है...', 'info');
      const dataUri = source === 'file' ? await documentAssetToDataUri(asset) : await imageAssetToDataUri(asset);
      setFormState((prev) => ({ ...prev, [fieldName]: dataUri }));
      playChime('coin');
      triggerHaptic('success');
      showToast('दस्तावेज़ सफलतापूर्वक अपलोड हुआ!', 'success');
    } catch (err) {
      console.error('File upload error:', err);
      notifyBlocking(uploadErrorMessage(err), 'error');
    }
  };

  const openSourcePicker = (fieldName, title, { allowFile = false, cameraType = 'back' } = {}) => {
    playChime('tap');
    setSourcePicker({ fieldName, title, allowFile, cameraType });
  };

  const handlePickSource = (source) => {
    const picker = sourcePicker;
    setSourcePicker(null);
    if (!picker) return;
    handleFileUpload(picker.fieldName, source, picker.cameraType);
  };

  // View a stored document: images open in the in-app viewer, PDFs in the system PDF preview
  const handleViewDoc = async (title, dataUrl) => {
    if (!dataUrl) return;
    if (isPdfDataUri(dataUrl)) {
      try {
        await previewPdf({ uri: dataUrl });
      } catch (err) {
        console.error('PDF preview error:', err);
        notifyBlocking('PDF खोलने में समस्या आई', 'error');
      }
      return;
    }
    setPreviewDoc({ title, dataUrl });
  };

  // Save CKYC Record to DB & trigger background sync
  const handleSaveCKYC = async () => {
    if (!formState.name.trim()) {
      notifyBlocking('सदस्य का नाम दर्ज करना आवश्यक है', 'error');
      return;
    }

    try {
      playChime('cash');
      triggerHaptic('success');

      // STRICT VERIFICATION CHECK:
      // Must have Aadhaar image, PAN image (or Form 60), Photo image, Signature/Thumb, and Sachiv attestation
      const isAllDocsUploaded = Boolean(
        formState.aadhaarDoc &&
        (formState.hasNoPan || formState.panDoc) &&
        formState.photoDoc &&
        formState.signatureDoc
      );

      const isFullyVerified = Boolean(formState.isSachivVerified && isAllDocsUploaded);
      const ckycStatus = isFullyVerified ? 'verified' : 'pending';
      const ckycNumber = selectedMember?.ckycNumber || `CKYC-JH-${Date.now().toString().slice(-6)}`;

      const memberPayload = {
        groupId: group?.id || 1,
        name: formState.name.trim(),
        guardianName: formState.guardianName.trim(),
        phone: formState.phone.trim(),
        role: formState.role,
        village: formState.village.trim(),
        dob: formState.dob,
        gender: formState.gender,
        aadhaarNumber: formState.aadhaarNumber.trim(),
        hasNoPan: formState.hasNoPan,
        panNumber: formState.hasNoPan ? 'FORM-60' : formState.panNumber.trim().toUpperCase(),
        bankName: formState.bankName.trim(),
        accountNumber: formState.accountNumber.trim(),
        ifscCode: formState.ifscCode.trim(),
        photoDoc: formState.photoDoc,
        aadhaarDoc: formState.aadhaarDoc,
        panDoc: formState.panDoc,
        signatureDoc: formState.signatureDoc,
        bankPassbookDoc: formState.bankPassbookDoc,
        ckycNumber,
        ckycStatus,
        isSachivVerified: formState.isSachivVerified,
        verifiedBy: isFullyVerified ? 'सचिव (Sachiv)' : null,
        verifiedAt: isFullyVerified ? new Date().toISOString() : null,
        active: true,
        synced: false
      };

      if (selectedMember?.id) {
        // Update existing member
        await db.members.update(selectedMember.id, memberPayload);
        await logAudit(group?.id || 1, 'UPDATE_MEMBER_CKYC', 'members', selectedMember.id, {
          name: formState.name,
          ckycStatus
        });
        const lang = i18n.language || 'hi';
        if (isFullyVerified) {
          showToast(`${formState.name} का CKYC पूर्ण रूप से सत्यापित हो गया!`, 'success');
          const spokenVerified = {
            hi: `${formState.name} का CKYC पूर्ण रूप से सत्यापित हो गया।`,
            sat: `${formState.name} ᱟᱜ CKYC ᱯᱩᱨᱟᱹ ᱥᱟᱹᱨᱤ ᱮᱱᱟ ᱾`,
            ho: `${formState.name} आः CKYC पूरा सत्यापित हुबाएना।`,
            mun: `${formState.name} आः CKYC पूरा सत्यापित जाना।`,
            en: `${formState.name}'s CKYC has been successfully verified.`
          };
          speak(spokenVerified[lang] || spokenVerified.hi, { lang });
        } else {
          showToast(`${formState.name} का विवरण सुरक्षित हुआ। सत्यापन अभी बाकी है।`, 'info');
          const spokenPending = {
            hi: `${formState.name} का विवरण सहेज लिया गया है, लेकिन सत्यापन अभी बाकी है।`,
            sat: `${formState.name} ᱟᱜ ᱚᱞ ᱥᱟᱧᱪᱟᱣ ᱮᱱᱟ, ᱢᱮᱱᱠᱷᱟᱱ ᱥᱟᱹᱨᱤ ᱵᱟᱹᱠᱤ ᱢᱮᱱᱟᱜ-ᱟ ᱾`,
            ho: `${formState.name} आः विवरण सांचावेना, सत्यापन बाकी मेनाः।`,
            mun: `${formState.name} आः विवरण सांचाव जाना, सत्यापन बाकी मेनाः।`,
            en: `${formState.name}'s details saved, but verification is pending.`
          };
          speak(spokenPending[lang] || spokenPending.hi, { lang });
        }
      } else {
        // Add new member
        const colors = ['#165A3E', '#E8892B', '#2563EB', '#7C3AED', '#DB2777', '#059669'];
        memberPayload.avatarColor = colors[Math.floor(Math.random() * colors.length)];
        memberPayload.joinedDate = new Date().toISOString();

        const newId = await db.members.add(memberPayload);
        await logAudit(group?.id || 1, 'ADD_MEMBER_CKYC', 'members', newId, {
          name: formState.name,
          ckycStatus
        });
        const lang = i18n.language || 'hi';
        if (isFullyVerified) {
          showToast(`नया सदस्य ${formState.name} सत्यापित CKYC सहित जोड़ा गया!`, 'success');
          const spokenAddVerified = {
            hi: `नया सदस्य ${formState.name} पूर्ण CKYC सहित जुड़ गया।`,
            sat: `ᱱᱟᱶᱟ ᱥᱚᱦᱮᱫ ${formState.name} ᱥᱟᱹᱨᱤ CKYC ᱥᱟᱶ ᱥᱮᱞᱮᱫ ᱮᱱᱟ ᱾`,
            ho: `नवा सदस्य ${formState.name} पूरा CKYC सांचावेना।`,
            mun: `नवा सदस्य ${formState.name} पूरा CKYC सांचाव जाना।`,
            en: `New member ${formState.name} added with verified CKYC.`
          };
          speak(spokenAddVerified[lang] || spokenAddVerified.hi, { lang });
        } else {
          showToast(`नया सदस्य ${formState.name} जोड़ा गया। सत्यापन अभी बाकी है।`, 'info');
          const spokenAddPending = {
            hi: `नया सदस्य ${formState.name} जोड़ा गया, लेकिन सत्यापन अभी बाकी है।`,
            sat: `ᱱᱟᱶᱟ ᱥᱚᱦᱮᱫ ${formState.name} ᱥᱮᱞᱮᱫ ᱮᱱᱟ, ᱢᱮᱱᱠᱷᱟᱱ ᱥᱟᱹᱨᱤ ᱵᱟᱹᱠᱤ ᱢᱮᱱᱟᱜ-ᱟ ᱾`,
            ho: `नवा सदस्य ${formState.name} जोड़ायेना, सत्यापन बाकी मेनाः।`,
            mun: `नवा सदस्य ${formState.name} जोड़ाव जाना, सत्यापन बाकी मेनाः।`,
            en: `New member ${formState.name} added, but verification is pending.`
          };
          speak(spokenAddPending[lang] || spokenAddPending.hi, { lang });
        }
      }

      setIsEditing(false);
      await loadMembers();

      // Background cloud sync
      syncNow().catch((err) => console.warn('CKYC cloud sync notice:', err.message));
    } catch (err) {
      console.error('Save CKYC error:', err);
      notifyBlocking('सहेजने में त्रुटि', 'error');
    }
  };

  // In-App Document View Handlers (Opens document directly inside app)
  const handleOpenMemberPdf = (member) => {
    playChime('tap');
    triggerHaptic('tap');
    setViewingPdf({ type: 'member_dossier', member });
  };

  const handleOpenGroupRegisterPdf = () => {
    playChime('tap');
    triggerHaptic('tap');
    setViewingPdf({ type: 'group_register' });
  };

  // Download / share Individual Member CKYC Dossier PDF
  const handleDownloadMemberPdf = async (member) => {
    if (pdfBusyRef.current) return;
    pdfBusyRef.current = true;
    try {
      playChime('tap');
      triggerHaptic('success');
      const targetMember = member || viewingPdf?.member || {};
      await generateMemberCkycDossierPdf({
        member: targetMember,
        group,
        sachivName: 'सचिव (Secretary)',
        save: true
      });
      showToast(`${targetMember.name || 'सदस्य'} CKYC Dossier PDF डाउनलोड हो गया`, 'success');
    } catch (err) {
      console.error('Download member PDF error:', err);
      notifyBlocking('PDF डाउनलोड करने में समस्या आई', 'error');
    } finally {
      pdfBusyRef.current = false;
    }
  };

  // Download / share Group CKYC Register PDF
  const handleDownloadGroupRegisterPdf = async () => {
    if (pdfBusyRef.current) return;
    pdfBusyRef.current = true;
    try {
      playChime('cash');
      triggerHaptic('success');
      await generateGroupCkycSummaryPdf({
        group,
        members,
        sachivName: 'सचिव (Secretary)',
        save: true
      });
      showToast('समूह का CKYC रजिस्टर PDF डाउनलोड हो गया', 'success');
    } catch (err) {
      console.error('Download group register PDF error:', err);
      notifyBlocking('PDF डाउनलोड करने में समस्या आई', 'error');
    } finally {
      pdfBusyRef.current = false;
    }
  };

  const handleDownloadCurrentPdf = () => {
    if (!viewingPdf) return;
    if (viewingPdf.type === 'group_register') {
      handleDownloadGroupRegisterPdf();
    } else {
      handleDownloadMemberPdf(viewingPdf.member);
    }
  };

  // Filter members strictly based on all documents
  const filteredMembers = members.filter((m) => {
    const matchesSearch =
      (m.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (m.phone || '').includes(searchQuery) ||
      (m.ckycNumber || '').toLowerCase().includes(searchQuery.toLowerCase());

    const isVerified = isMemberStrictlyVerified(m);

    if (filterStatus === 'verified') return matchesSearch && isVerified;
    if (filterStatus === 'pending') return matchesSearch && !isVerified;
    return matchesSearch;
  });

  const verifiedCount = members.filter((m) => isMemberStrictlyVerified(m)).length;
  const pendingCount = members.length - verifiedCount;
  const complianceRate = members.length > 0 ? Math.round((verifiedCount / members.length) * 100) : 0;

  const inputStyle = tw`w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-900 bg-white`;
  const docInputStyle = [tw`mt-1 w-full max-w-xs px-2 py-1 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white`, MONO];

  const renderSectionTitle = (Icon, label) => (
    <View style={tw`flex-row items-center gap-1.5 mb-2`}>
      <Icon size={14} color="#165A3E" />
      <Text style={tw`text-[11px] font-black text-slate-700 uppercase tracking-wider flex-shrink`}>{label}</Text>
    </View>
  );

  const renderFieldLabel = (label) => (
    <Text style={tw`text-[10px] font-bold text-slate-600 mb-0.5`}>{label}</Text>
  );

  const renderViewButton = (title, dataUrl) => (
    <Pressable
      onPress={() => handleViewDoc(title, dataUrl)}
      style={pressFx(tw`p-1.5 rounded-lg bg-emerald-100 flex-row items-center gap-1`)}
    >
      <Eye size={14} color="#065F46" />
      <Text style={tw`text-[11px] font-bold text-emerald-800`}>{t('ckyc.view', 'देखें')}</Text>
    </Pressable>
  );

  const renderGreenButton = (Icon, label, onPress) => (
    <Pressable
      onPress={onPress}
      style={pressFx(tw`py-1 px-2.5 rounded-xl bg-[#165A3E] flex-row items-center gap-1 shadow-sm`)}
    >
      <Icon size={14} color="#FFFFFF" />
      <Text style={tw`text-[11px] font-bold text-white`}>{label}</Text>
    </Pressable>
  );

  // Image preview modal. Rendered inside whichever modal is currently on screen
  // (iOS can only stack a Modal that is nested inside the presenting Modal).
  const renderDocPreview = () => {
    if (!previewDoc) return null;
    return (
      <Modal transparent animationType="fade" visible onRequestClose={() => setPreviewDoc(null)} statusBarTranslucent>
        <View style={tw`flex-1 items-center justify-center p-3 bg-black/75`}>
          <View style={tw`max-w-md w-full bg-white rounded-2xl overflow-hidden shadow-xl`}>
            <View style={tw`p-3 bg-slate-900 flex-row items-center justify-between gap-2`}>
              <Text numberOfLines={1} style={tw`font-bold text-xs text-white flex-1`}>{previewDoc.title}</Text>
              <Pressable onPress={() => setPreviewDoc(null)} hitSlop={8} style={tw`p-1`}>
                <X size={16} color="#94A3B8" />
              </Pressable>
            </View>

            <View style={tw`p-2 bg-slate-100 items-center justify-center`}>
              <Image
                source={{ uri: previewDoc.dataUrl }}
                resizeMode="contain"
                accessibilityLabel={previewDoc.title}
                style={[tw`w-full rounded-xl`, { height: Math.round(windowHeight * 0.6) }]}
              />
            </View>

            <View style={tw`p-2.5 bg-white items-center`}>
              <Pressable
                onPress={() => setPreviewDoc(null)}
                style={pressFx(tw`px-5 py-1.5 rounded-xl bg-slate-800`)}
              >
                <Text style={tw`text-white font-bold text-xs`}>{t('ckyc.close', 'बंद करें (Close)')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    );
  };

  const docPill = (ok, label) => (
    <View
      style={tw.style(
        'flex-1 p-1 rounded-lg border',
        ok ? 'bg-emerald-50 border-emerald-200' : 'bg-slate-50 border-slate-200'
      )}
    >
      <Text numberOfLines={1} style={tw.style('text-[9px] font-bold text-center', ok ? 'text-emerald-800' : 'text-slate-400')}>
        {label}
      </Text>
    </View>
  );

  const roleOptions = [
    { value: 'member', label: t('ckyc.role_member', 'सदस्य (Member)') },
    { value: 'leader', label: t('ckyc.role_leader', 'अध्यक्ष (President/Leader)') },
    { value: 'treasurer', label: t('ckyc.role_treasurer', 'सचिव (Secretary)') }
  ];

  const filterOptions = [
    { id: 'all', label: `${t('ckyc.filter_all', 'सभी')} (${members.length})` },
    { id: 'verified', label: `${t('ckyc.filter_verified', 'सत्यापित')} (${verifiedCount})` },
    { id: 'pending', label: `${t('ckyc.filter_pending', 'बाकी')} (${pendingCount})` }
  ];

  // Group register table column widths (horizontal scroll)
  const REGISTER_COLS = [
    { key: 'idx', label: '#', width: 32 },
    { key: 'name', label: 'सदस्य का नाम', width: 120 },
    { key: 'guardian', label: 'पति/पिता', width: 110 },
    { key: 'role', label: 'पद', width: 80 },
    { key: 'phone', label: 'मोबाइल', width: 100 },
    { key: 'ovd', label: 'पहचान पत्र (OVD)', width: 110 },
    { key: 'pan', label: 'पैन / Form 60', width: 100 },
    { key: 'status', label: 'CKYC स्थिति', width: 90 },
    { key: 'docs', label: 'दस्तावेज़', width: 150 }
  ];

  const vm = viewingPdf?.member;

  const dossierRows = vm
    ? [
        {
          n: 1,
          type: 'आधार कार्ड / अन्य OVD',
          detail: vm.aadhaarNumber ? `..${vm.aadhaarNumber.slice(-4)}` : (vm.aadhaarDoc ? 'दस्तावेज़ उपलब्ध' : 'बाकी'),
          mono: true,
          status: vm.aadhaarDoc
            ? { text: '✓ भौतिक जांच पूर्ण', style: 'text-emerald-700 font-bold' }
            : { text: '⚠️ सत्यापन बाकी', style: 'text-amber-700 font-bold' }
        },
        {
          n: 2,
          type: 'पैन कार्ड / Form 60',
          detail: vm.hasNoPan ? 'Form 60 स्व-घोषणा' : (vm.panNumber || '—'),
          mono: true,
          status: (vm.hasNoPan || vm.panDoc)
            ? { text: '✓ मान्य', style: 'text-emerald-700 font-bold' }
            : { text: '⚠️ बाकी', style: 'text-amber-700 font-bold' }
        },
        {
          n: 3,
          type: 'सदस्य की फ़ोटो (Live Photo)',
          detail: 'लाइव पोर्ट्रेट फ़ोटो',
          mono: false,
          status: vm.photoDoc
            ? { text: '✓ चेहरा मिलान पूर्ण', style: 'text-emerald-700 font-bold' }
            : { text: '⚠️ फ़ोटो बाकी', style: 'text-amber-700 font-bold' }
        },
        {
          n: 4,
          type: 'हस्ताक्षर / अंगूठे का निशान',
          detail: 'स्क्रीन / पेपर नमूना',
          mono: false,
          status: vm.signatureDoc
            ? { text: '✓ नमूना सुरक्षित', style: 'text-emerald-700 font-bold' }
            : { text: '⚠️ हस्ताक्षर बाकी', style: 'text-amber-700 font-bold' }
        },
        {
          n: 5,
          type: 'बैंक पासबुक प्रति',
          detail: vm.ifscCode || 'IFSC',
          mono: true,
          status: vm.bankPassbookDoc
            ? { text: '✓ खाता सत्यापित', style: 'text-emerald-700 font-bold' }
            : { text: 'वैकल्पिक / शाखा रिकॉर्ड', style: 'text-slate-500' }
        }
      ]
    : [];

  const unavailableBox = (sizeStyle) => (
    <View style={[tw`rounded-lg bg-slate-200 items-center justify-center`, sizeStyle]}>
      <Text style={tw`text-[10px] text-slate-400`}>अनुपलब्ध</Text>
    </View>
  );

  return (
    <View style={tw`gap-3.5 pb-4 w-full`}>
      {/* 1. Top Header Banner with Role Explainer */}
      <View style={tw`rounded-2xl shadow-md bg-[#165A3E]`}>
        <LinearGradient
          colors={['#165A3E', '#124933', '#0A2E20']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={tw`rounded-2xl p-3.5 border border-emerald-700/60 w-full overflow-hidden`}
        >
          <View style={tw`flex-row items-center justify-between gap-2.5 mb-2`}>
            <View style={tw`flex-row items-center gap-2 min-w-0 flex-1`}>
              <View style={tw`w-9 h-9 rounded-xl bg-amber-400 items-center justify-center shadow-sm flex-shrink-0`}>
                <UserCheck size={20} color="#0F172A" strokeWidth={2.5} />
              </View>
              <View style={tw`min-w-0 flex-1`}>
                <Text numberOfLines={1} style={tw`text-base font-black leading-tight tracking-tight text-white`}>
                  {t('ckyc.title', 'सचिव CKYC व सदस्य केंद्र')}
                </Text>
                <Text numberOfLines={1} style={tw`text-[10px] text-emerald-200 font-medium`}>
                  {t('ckyc.subtitle', 'NRLM एवं बैंक लिंकेज हेतु आधार, पैन व बैंक खाता सत्यापन')}
                </Text>
              </View>
            </View>
          </View>

          {/* 3 Metric Badges */}
          <View style={tw`flex-row gap-1.5 mt-2.5 pt-2.5 border-t border-emerald-600/40`}>
            <View style={tw`flex-1 bg-white/10 rounded-xl p-1.5 min-w-0 items-center`}>
              <Text numberOfLines={1} style={tw`text-[9px] text-emerald-200 font-semibold uppercase text-center`}>
                {t('ckyc.total_members', 'कुल सदस्य')}
              </Text>
              <Text style={tw`text-base font-black text-white text-center`}>{members.length}</Text>
            </View>
            <View style={tw`flex-1 bg-white/10 rounded-xl p-1.5 min-w-0 items-center`}>
              <Text numberOfLines={1} style={tw`text-[9px] text-emerald-200 font-semibold uppercase text-center`}>
                {t('ckyc.verified', 'सत्यापित')}
              </Text>
              <Text style={tw`text-base font-black text-amber-300 text-center`}>{verifiedCount}</Text>
            </View>
            <View style={tw`flex-1 bg-white/10 rounded-xl p-1.5 min-w-0 items-center`}>
              <Text numberOfLines={1} style={tw`text-[9px] text-emerald-200 font-semibold uppercase text-center`}>
                {t('ckyc.bank_ready', 'बैंक लिंकेज')}
              </Text>
              <Text style={tw`text-base font-black text-emerald-300 text-center`}>{complianceRate}%</Text>
            </View>
          </View>
        </LinearGradient>
      </View>

      {/* 2. Primary Actions Bar */}
      <View style={tw`gap-2 w-full`}>
        <Pressable
          onPress={handleOpenAddMember}
          style={pressFx(tw`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#E8892B] flex-row items-center justify-center gap-1.5 shadow-md`)}
        >
          <Plus size={16} color="#FFFFFF" strokeWidth={3} />
          <Text numberOfLines={1} style={tw`text-white font-black text-xs flex-shrink`}>
            {t('ckyc.add_member', '+ नया सदस्य व CKYC जोड़ें')}
          </Text>
        </Pressable>

        <Pressable
          onPress={handleOpenGroupRegisterPdf}
          style={pressFx(tw`min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 flex-row items-center justify-center gap-1.5 shadow-sm`)}
        >
          <FileText size={14} color="#165A3E" />
          <Text numberOfLines={1} style={tw`text-[#165A3E] font-bold text-xs flex-shrink`}>
            {t('ckyc.group_register', 'CKYC रजिस्टर (PDF)')}
          </Text>
        </Pressable>
      </View>

      {/* 3. Search and Status Filter */}
      <View style={tw`gap-2 w-full`}>
        <View style={tw`relative w-full`}>
          <View style={[tw`absolute left-3 top-0 bottom-0 justify-center z-10`, { pointerEvents: 'none' }]}>
            <Search size={16} color="#94A3B8" />
          </View>
          <TextInput
            placeholder={t('ckyc.search_placeholder', 'सदस्य का नाम, फोन या CKYC नंबर खोजें...')}
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={tw`w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 shadow-sm`}
          />
        </View>

        <View style={tw`flex-row gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200`}>
          {filterOptions.map((flt) => (
            <Pressable
              key={flt.id}
              onPress={() => { playChime('tap'); setFilterStatus(flt.id); }}
              style={tw.style('px-2.5 py-1.5 rounded-lg', filterStatus === flt.id && 'bg-white shadow-sm')}
            >
              <Text
                numberOfLines={1}
                style={tw.style('text-[11px] font-bold', filterStatus === flt.id ? 'text-[#165A3E]' : 'text-slate-600')}
              >
                {flt.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* 4. Members CKYC Cards List - Compact & Mobile Edge Friendly */}
      <View style={tw`gap-2.5 w-full`}>
        {filteredMembers.map((member) => {
          const isVerified = isMemberStrictlyVerified(member);
          const hasAadhaar = Boolean(member.aadhaarDoc);
          const hasPan = Boolean(member.hasNoPan || member.panDoc);
          const hasPhoto = Boolean(member.photoDoc);
          const hasSignature = Boolean(member.signatureDoc);
          const hasPassbook = Boolean(member.bankPassbookDoc || member.accountNumber);

          return (
            <View
              key={member.id}
              style={tw`bg-white rounded-2xl p-3 border border-slate-200/90 shadow-sm gap-2.5 w-full overflow-hidden`}
            >
              <View style={tw`flex-row items-start justify-between gap-2 min-w-0`}>
                <View style={tw`flex-row items-center gap-2.5 min-w-0 flex-1`}>
                  {/* Photo or Avatar */}
                  {member.photoDoc ? (
                    <Pressable
                      onPress={() => handleViewDoc(`${member.name} - फ़ोटो`, member.photoDoc)}
                      style={tw`flex-shrink-0`}
                    >
                      <Image
                        source={{ uri: member.photoDoc }}
                        accessibilityLabel={member.name}
                        resizeMode="cover"
                        style={tw`w-11 h-11 rounded-xl border-2 border-[#165A3E]`}
                      />
                    </Pressable>
                  ) : (
                    <View
                      style={[
                        tw`w-11 h-11 rounded-xl items-center justify-center shadow-sm flex-shrink-0`,
                        { backgroundColor: member.avatarColor || '#165A3E' }
                      ]}
                    >
                      <Text style={tw`font-black text-white text-sm`}>
                        {(member.name || '').substring(0, 2).toUpperCase()}
                      </Text>
                    </View>
                  )}

                  <View style={tw`min-w-0 flex-1`}>
                    <View style={tw`flex-row items-center gap-1.5 flex-wrap`}>
                      <Text numberOfLines={1} style={tw`font-extrabold text-sm text-slate-900 flex-shrink`}>
                        {member.name}
                      </Text>
                      {member.role === 'leader' ? (
                        <View style={tw`bg-emerald-100 px-1 py-0.5 rounded flex-shrink-0`}>
                          <Text style={tw`text-[8px] font-black text-[#165A3E] uppercase`}>
                            {t('ckyc.role_leader', 'अध्यक्ष')}
                          </Text>
                        </View>
                      ) : null}
                      {member.role === 'treasurer' ? (
                        <View style={tw`bg-amber-100 px-1 py-0.5 rounded flex-shrink-0`}>
                          <Text style={tw`text-[8px] font-black text-[#E8892B] uppercase`}>
                            {t('ckyc.role_treasurer', 'सचिव')}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    <Text numberOfLines={1} style={tw`text-[11px] text-slate-500 font-medium mt-0.5`}>
                      {member.guardianName ? `${t('ckyc.guardian_name', 'पति/पिता')}: ${member.guardianName}` : `${t('ckyc.mobile_no', 'फोन')}: ${member.phone || '—'}`}
                    </Text>

                    <Text numberOfLines={1} style={[tw`text-[10px] text-slate-400`, MONO]}>
                      {member.ckycNumber ? `ID: ${member.ckycNumber}` : `${t('ckyc.village', 'गांव')}: ${member.village || group?.village || 'झारखंड'}`}
                    </Text>
                  </View>
                </View>

                {/* Verification Badge */}
                <View style={tw`flex-shrink-0`}>
                  {isVerified ? (
                    <View style={tw`flex-row items-center gap-1 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300`}>
                      <CheckCircle2 size={12} color="#059669" strokeWidth={2.5} />
                      <Text style={tw`text-[9px] font-black text-emerald-800`}>{t('ckyc.verified', 'सत्यापित')}</Text>
                    </View>
                  ) : (
                    <View style={tw`flex-row items-center gap-1 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-300`}>
                      <AlertCircle size={12} color="#D97706" strokeWidth={2.5} />
                      <Text style={tw`text-[9px] font-black text-amber-900`}>{t('ckyc.pending', 'सत्यापन अभी बाकी है')}</Text>
                    </View>
                  )}
                </View>
              </View>

              {/* 5 Compact Document Status Checklist Pills */}
              <View style={tw`flex-row gap-1 pt-1.5 border-t border-slate-100`}>
                {docPill(hasAadhaar, `${t('ckyc.badge_aadhaar', 'आधार')} ${hasAadhaar ? '✓' : '✗'}`)}
                {docPill(hasPan, member.hasNoPan ? 'F60 ✓' : `${t('ckyc.badge_pan', 'पैन')} ${hasPan ? '✓' : '✗'}`)}
                {docPill(hasPhoto, `${t('ckyc.badge_photo', 'फ़ोटो')} ${hasPhoto ? '✓' : '✗'}`)}
                {docPill(hasSignature, `${t('ckyc.badge_sign', 'हस्ताक्षर')} ${hasSignature ? '✓' : '✗'}`)}
                {docPill(hasPassbook, `${t('ckyc.badge_bank', 'बैंक')} ${hasPassbook ? '✓' : '✗'}`)}
              </View>

              {/* Action Buttons */}
              <View style={tw`flex-row items-center gap-1.5 pt-0.5`}>
                <Pressable
                  onPress={() => handleOpenMemberCKYC(member)}
                  style={pressFx(tw`flex-1 min-w-0 py-1.5 px-2.5 rounded-xl bg-slate-100 flex-row items-center justify-center gap-1.5`)}
                >
                  <Upload size={14} color="#1E293B" />
                  <Text numberOfLines={1} style={tw`text-slate-800 font-extrabold text-xs flex-shrink`}>
                    {t('ckyc.upload_doc', 'दस्तावेज़ जोड़ें / सुधारें')}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => handleOpenMemberPdf(member)}
                  accessibilityLabel={t('ckyc.view_pdf_in_app', 'ऐप में CKYC Dossier देखें')}
                  style={pressFx(tw`p-1.5 rounded-xl border border-slate-200 flex-shrink-0`)}
                >
                  <FileText size={16} color="#165A3E" />
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>

      {filteredMembers.length === 0 ? (
        <View style={tw`p-6 bg-white rounded-2xl border border-slate-200`}>
          <Text style={tw`text-xs font-bold text-slate-500 text-center`}>
            {t('ckyc.no_members_found', 'कोई सदस्य नहीं मिला। नया सदस्य जोड़ने के लिए ऊपर बटन दबाएं।')}
          </Text>
        </View>
      ) : null}

      {/* 5. CKYC Upload & Member Form Modal */}
      <Modal
        transparent
        animationType="fade"
        visible={isEditing}
        onRequestClose={() => {
          if (sourcePicker) {
            setSourcePicker(null);
            return;
          }
          setIsEditing(false);
        }}
        statusBarTranslucent
      >
        <KeyboardAvoidingView style={tw`flex-1`} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={[tw`flex-1 items-center justify-center p-2.5 bg-black/60`, { paddingTop: Math.max(insets.top, 10), paddingBottom: Math.max(insets.bottom, 10) }]}>
            <View style={[tw`w-full max-w-lg bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden flex-shrink`, { maxHeight: '100%' }]}>
              {/* Modal Header */}
              <LinearGradient
                colors={['#165A3E', '#114631']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={tw`p-3.5 flex-row items-center justify-between gap-2`}
              >
                <View style={tw`flex-row items-center gap-2 min-w-0 flex-1`}>
                  <View style={tw`w-8 h-8 rounded-xl bg-white/20 items-center justify-center flex-shrink-0`}>
                    <ShieldCheck size={16} color="#FCD34D" />
                  </View>
                  <View style={tw`min-w-0 flex-1`}>
                    <Text numberOfLines={1} style={tw`font-black text-sm text-white`}>
                      {selectedMember ? `${selectedMember.name} - ${t('ckyc.title', 'CKYC सत्यापन')}` : t('ckyc.add_member', 'नया सदस्य जोड़ें व CKYC दर्ज करें')}
                    </Text>
                    <Text numberOfLines={1} style={tw`text-[10px] text-emerald-200`}>
                      {t('ckyc.sachiv_check', 'सचिव द्वारा भौतिक दस्तावेजों की जांच')}
                    </Text>
                  </View>
                </View>

                <Pressable
                  onPress={() => setIsEditing(false)}
                  hitSlop={8}
                  style={tw`w-7 h-7 rounded-full bg-white/10 items-center justify-center flex-shrink-0`}
                >
                  <X size={16} color="#FFFFFF" />
                </Pressable>
              </LinearGradient>

              {/* Modal Body - Scrollable Form */}
              <ScrollView
                style={tw`flex-shrink`}
                contentContainerStyle={tw`p-3.5 gap-3.5`}
                keyboardShouldPersistTaps="handled"
              >
                {/* 1. Basic Member Information */}
                <View>
                  {renderSectionTitle(Users, t('ckyc.basic_info', '1. सदस्य की बुनियादी जानकारी (Basic Info)'))}

                  <View style={tw`gap-2`}>
                    <View>
                      {renderFieldLabel(`${t('ckyc.full_name', 'पूरा नाम')} *`)}
                      <TextInput
                        placeholder="उदा: सीता हांसदा"
                        placeholderTextColor="#94A3B8"
                        value={formState.name}
                        onChangeText={(text) => setFormState({ ...formState, name: text })}
                        style={inputStyle}
                      />
                    </View>

                    <View>
                      {renderFieldLabel(t('ckyc.guardian_name', 'पिता / पति का नाम'))}
                      <TextInput
                        placeholder="उदा: बिरसा हांसदा"
                        placeholderTextColor="#94A3B8"
                        value={formState.guardianName}
                        onChangeText={(text) => setFormState({ ...formState, guardianName: text })}
                        style={inputStyle}
                      />
                    </View>

                    <View>
                      {renderFieldLabel(`${t('ckyc.mobile_no', 'मोबाइल नंबर')} (Max 11)`)}
                      <TextInput
                        keyboardType="phone-pad"
                        maxLength={11}
                        placeholder="9835123400"
                        placeholderTextColor="#94A3B8"
                        value={formState.phone}
                        onChangeText={(text) => setFormState({ ...formState, phone: text.replace(/[^\d+]/g, '').slice(0, 11) })}
                        style={inputStyle}
                      />
                    </View>

                    <View>
                      {renderFieldLabel(t('ckyc.role', 'समूह में पद'))}
                      <View style={tw`flex-row flex-wrap gap-1.5`}>
                        {roleOptions.map((opt) => {
                          const active = formState.role === opt.value;
                          return (
                            <Pressable
                              key={opt.value}
                              onPress={() => setFormState({ ...formState, role: opt.value })}
                              style={tw.style(
                                'px-2.5 py-1.5 rounded-xl border',
                                active ? 'bg-[#165A3E] border-[#165A3E]' : 'bg-white border-slate-300'
                              )}
                            >
                              <Text style={tw.style('text-xs font-bold', active ? 'text-white' : 'text-slate-700')}>
                                {opt.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>

                    <View>
                      {renderFieldLabel(t('ckyc.dob', 'जन्म तिथि'))}
                      <TextInput
                        keyboardType="number-pad"
                        maxLength={10}
                        placeholder="YYYY-MM-DD"
                        placeholderTextColor="#94A3B8"
                        value={formState.dob}
                        onChangeText={(text) => setFormState({ ...formState, dob: formatDobInput(text) })}
                        style={inputStyle}
                      />
                    </View>

                    <View>
                      {renderFieldLabel(t('ckyc.village', 'गांव / टोला'))}
                      <TextInput
                        value={formState.village}
                        onChangeText={(text) => setFormState({ ...formState, village: text })}
                        style={inputStyle}
                      />
                    </View>
                  </View>
                </View>

                {/* 2. Official Identity Documents (OVDs) & Upload Section */}
                <View style={tw`pt-2 border-t border-slate-200`}>
                  {renderSectionTitle(CreditCard, t('ckyc.ovd_section', '2. दस्तावेज़ एवं सत्यापन अपलोड (OVD Upload)'))}

                  <View style={tw`gap-2.5`}>
                    {/* A. Aadhaar Card / Other Identity Document */}
                    <View style={tw`p-2.5 rounded-xl bg-slate-50 border border-slate-200 gap-2`}>
                      <View style={tw`w-full`}>
                        <Text style={tw`text-xs font-bold text-slate-800`}>
                          {t('ckyc.aadhaar_or_other', 'आधार कार्ड / अन्य (Aadhaar / Others)')} *
                        </Text>
                        <TextInput
                          maxLength={30}
                          placeholder={t('ckyc.id_number_placeholder', 'पहचान पत्र नंबर दर्ज करें (ID / Doc No.)')}
                          placeholderTextColor="#94A3B8"
                          value={formState.aadhaarNumber}
                          onChangeText={(text) => setFormState({ ...formState, aadhaarNumber: text })}
                          style={docInputStyle}
                        />
                      </View>

                      <View style={tw`flex-row items-center gap-1.5`}>
                        {formState.aadhaarDoc
                          ? renderViewButton(t('ckyc.aadhaar_or_other', 'आधार कार्ड / अन्य (Aadhaar / Others)'), formState.aadhaarDoc)
                          : null}
                        {renderGreenButton(
                          Camera,
                          formState.aadhaarDoc ? t('ckyc.reupload', 'दोबारा अपलोड') : t('ckyc.upload', 'अपलोड'),
                          () => openSourcePicker('aadhaarDoc', t('ckyc.aadhaar_or_other', 'आधार कार्ड / अन्य (Aadhaar / Others)'), { allowFile: true })
                        )}
                      </View>
                    </View>

                    {/* B. PAN Card / Form 60 */}
                    <View style={tw`p-2.5 rounded-xl bg-slate-50 border border-slate-200 gap-2`}>
                      <View style={tw`w-full`}>
                        <View style={tw`flex-row items-center justify-between pr-2 gap-2`}>
                          <Text style={tw`text-xs font-bold text-slate-800`}>{t('ckyc.pan', 'पैन कार्ड')}</Text>
                          <Pressable
                            onPress={() => setFormState({ ...formState, hasNoPan: !formState.hasNoPan })}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: formState.hasNoPan }}
                            hitSlop={6}
                            style={tw`flex-row items-center gap-1 flex-shrink`}
                          >
                            <CheckBox checked={formState.hasNoPan} size={14} />
                            <Text style={tw`text-[10px] text-amber-700 font-bold flex-shrink`}>
                              {t('ckyc.no_pan_checkbox', 'पैन नहीं है (Form 60)')}
                            </Text>
                          </Pressable>
                        </View>

                        {!formState.hasNoPan ? (
                          <TextInput
                            maxLength={10}
                            autoCapitalize="characters"
                            autoCorrect={false}
                            placeholder={t('ckyc.pan_placeholder', '10-अक्षरों का पैन (ABCDE1234F)')}
                            placeholderTextColor="#94A3B8"
                            value={formState.panNumber}
                            onChangeText={(text) => setFormState({ ...formState, panNumber: text.toUpperCase() })}
                            style={docInputStyle}
                          />
                        ) : (
                          <Text style={tw`text-[10px] text-slate-500 font-semibold mt-0.5`}>
                            {t('ckyc.form60_note', 'फॉर्म 60 स्व-घोषणा पत्र मान्य होगा।')}
                          </Text>
                        )}
                      </View>

                      <View style={tw`flex-row items-center gap-1.5`}>
                        {formState.panDoc ? renderViewButton(`${t('ckyc.pan', 'पैन कार्ड')} / Form 60`, formState.panDoc) : null}
                        {renderGreenButton(
                          Camera,
                          formState.panDoc ? t('ckyc.reupload', 'दोबारा अपलोड') : t('ckyc.upload', 'अपलोड'),
                          () => openSourcePicker('panDoc', `${t('ckyc.pan', 'पैन कार्ड')} / Form 60`, { allowFile: true })
                        )}
                      </View>
                    </View>

                    {/* C. Member Live Photo */}
                    <View style={tw`p-2.5 rounded-xl bg-slate-50 border border-slate-200 gap-2`}>
                      <View style={tw`flex-row items-center gap-2.5 min-w-0`}>
                        {formState.photoDoc ? (
                          <Image
                            source={{ uri: formState.photoDoc }}
                            accessibilityLabel="Photo"
                            resizeMode="cover"
                            style={tw`w-10 h-10 rounded-xl border-2 border-emerald-600 flex-shrink-0`}
                          />
                        ) : (
                          <View style={tw`w-10 h-10 rounded-xl bg-slate-200 items-center justify-center flex-shrink-0`}>
                            <ImageIcon size={20} color="#94A3B8" />
                          </View>
                        )}
                        <View style={tw`min-w-0 flex-1`}>
                          <Text style={tw`text-xs font-bold text-slate-800`}>{t('ckyc.photo', 'सदस्य का लाइव फ़ोटो')} *</Text>
                          <Text numberOfLines={1} style={tw`text-[10px] text-slate-500 font-medium`}>
                            {t('ckyc.photo_hint', 'चेहरे की स्पष्ट तस्वीर खींचें')}
                          </Text>
                        </View>
                      </View>

                      <View style={tw`flex-row items-center gap-1.5`}>
                        {renderGreenButton(
                          Camera,
                          formState.photoDoc ? t('ckyc.change_photo', 'फोटो बदलें') : t('ckyc.click_photo', 'फोटो खींचे'),
                          () => openSourcePicker('photoDoc', t('ckyc.photo', 'सदस्य का लाइव फ़ोटो'), { allowFile: false, cameraType: 'front' })
                        )}
                      </View>
                    </View>

                    {/* D. Signature / Thumb Print (हस्ताक्षर / अंगूठे का निशान) - Direct Mobile Camera Click Added */}
                    <View style={tw`p-2.5 rounded-xl bg-slate-50 border border-slate-200 gap-2`}>
                      <View style={tw`flex-row items-center gap-2.5 min-w-0`}>
                        {formState.signatureDoc ? (
                          <Image
                            source={{ uri: formState.signatureDoc }}
                            accessibilityLabel="Signature"
                            resizeMode="contain"
                            style={tw`w-12 h-10 rounded-xl bg-white border border-slate-300 flex-shrink-0`}
                          />
                        ) : (
                          <View style={tw`w-10 h-10 rounded-xl bg-slate-200 items-center justify-center flex-shrink-0`}>
                            <PenTool size={20} color="#94A3B8" />
                          </View>
                        )}
                        <View style={tw`min-w-0 flex-1`}>
                          <Text style={tw`text-xs font-bold text-slate-800`}>
                            {t('ckyc.signature_thumb', 'हस्ताक्षर या अंगूठे का निशान')} *
                          </Text>
                          <Text numberOfLines={1} style={tw`text-[10px] text-slate-500 font-medium`}>
                            {t('ckyc.signature_hint', 'कागज़ का फोटो या स्क्रीन पर दस्तखत')}
                          </Text>
                        </View>
                      </View>

                      <View style={tw`flex-row items-center gap-1.5 flex-wrap`}>
                        {formState.signatureDoc
                          ? renderViewButton(t('ckyc.signature', 'हस्ताक्षर / अंगूठा'), formState.signatureDoc)
                          : null}

                        {/* 1. Direct Camera Button */}
                        <Pressable
                          onPress={() => handleFileUpload('signatureDoc', 'camera', 'back')}
                          accessibilityLabel="फोन कैमरा से हस्ताक्षर या अंगूठे की सीधी फोटो लें"
                          style={pressFx(tw`py-1 px-2.5 rounded-xl bg-[#165A3E] flex-row items-center gap-1 shadow-sm`)}
                        >
                          <Camera size={14} color="#FFFFFF" />
                          <Text style={tw`text-[11px] font-bold text-white`}>{t('ckyc.click_photo', 'फोटो खींचे')}</Text>
                        </Pressable>

                        {/* 2. Draw on screen */}
                        <Pressable
                          onPress={() => setIsSignaturePadOpen(true)}
                          style={pressFx(tw`py-1 px-2 rounded-xl bg-amber-500 flex-row items-center gap-1 shadow-sm`)}
                        >
                          <PenTool size={14} color="#FFFFFF" />
                          <Text style={tw`text-[11px] font-bold text-white`}>{t('ckyc.screen_sign', 'स्क्रीन दस्तखत')}</Text>
                        </Pressable>

                        {/* 3. Upload file from storage (gallery) */}
                        <Pressable
                          onPress={() => handleFileUpload('signatureDoc', 'gallery')}
                          style={pressFx(tw`py-1 px-2 rounded-xl bg-slate-200 flex-row items-center gap-1 shadow-sm border border-slate-300`)}
                        >
                          <Upload size={14} color="#334155" />
                          <Text style={tw`text-[11px] font-bold text-slate-700`}>{t('ckyc.upload', 'फ़ाइल')}</Text>
                        </Pressable>
                      </View>
                    </View>

                    {/* E. Bank Passbook */}
                    <View style={tw`p-2.5 rounded-xl bg-slate-50 border border-slate-200 gap-2`}>
                      <View style={tw`w-full`}>
                        <Text style={tw`text-xs font-bold text-slate-800`}>{t('ckyc.passbook', 'बैंक पासबुक')}</Text>
                        <View style={tw`flex-row gap-1.5 mt-1`}>
                          <TextInput
                            placeholder={t('ckyc.account_no', 'खाता नंबर (A/C No)')}
                            placeholderTextColor="#94A3B8"
                            value={formState.accountNumber}
                            onChangeText={(text) => setFormState({ ...formState, accountNumber: text })}
                            style={[tw`flex-1 min-w-0 px-2 py-1 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white`, MONO]}
                          />
                          <TextInput
                            maxLength={11}
                            autoCapitalize="characters"
                            autoCorrect={false}
                            placeholder={`${t('ckyc.ifsc_code', 'IFSC कोड')} (11)`}
                            placeholderTextColor="#94A3B8"
                            value={formState.ifscCode}
                            onChangeText={(text) => setFormState({ ...formState, ifscCode: text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11) })}
                            style={[tw`flex-1 min-w-0 px-2 py-1 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white`, MONO]}
                          />
                        </View>
                      </View>

                      <View style={tw`flex-row items-center gap-1.5`}>
                        {formState.bankPassbookDoc
                          ? renderViewButton(t('ckyc.passbook', 'बैंक पासबुक'), formState.bankPassbookDoc)
                          : null}
                        {renderGreenButton(
                          Camera,
                          formState.bankPassbookDoc ? t('ckyc.reupload', 'बदलें') : t('ckyc.upload', 'अपलोड'),
                          () => openSourcePicker('bankPassbookDoc', t('ckyc.passbook', 'बैंक पासबुक'), { allowFile: true })
                        )}
                      </View>
                    </View>
                  </View>
                </View>

                {/* 3. Sachiv Attestation Declaration */}
                <View style={tw`p-2.5 bg-emerald-50 rounded-xl border border-emerald-200`}>
                  <Pressable
                    onPress={() => setFormState({ ...formState, isSachivVerified: !formState.isSachivVerified })}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: formState.isSachivVerified }}
                    style={tw`flex-row items-start gap-2`}
                  >
                    <View style={tw`mt-0.5 flex-shrink-0`}>
                      <CheckBox checked={formState.isSachivVerified} size={16} />
                    </View>
                    <Text style={tw`flex-1 text-[11px] text-emerald-900 font-semibold leading-relaxed`}>
                      <Text style={tw`font-bold`}>{t('ckyc.declaration', 'सचिव द्वारा भौतिक सत्यापन घोषणा')}:</Text>{' '}
                      {t('ckyc.declaration_text', 'मैं (सचिव) प्रमाणित करती हूँ कि मैंने सदस्य के मूल आधार कार्ड, पैन/फॉर्म 60 और बैंक पासबुक की भौतिक जांच कर ली है।')}
                    </Text>
                  </Pressable>
                </View>

                {/* Notice regarding strict verification */}
                <View style={tw`bg-slate-50 p-2 rounded-lg border border-slate-200`}>
                  <Text style={tw`text-[10px] text-slate-500 font-medium`}>
                    ⚠️ <Text style={tw`font-bold`}>सूचना:</Text>{' '}
                    {t('ckyc.must_upload_all', 'सत्यापन हेतु आधार, पैन/Form 60, फोटो और हस्ताक्षर/अंगूठा अपलोड होना अनिवार्य है। यदि कोई दस्तावेज़ बाकी है तो स्थिति \'सत्यापन अभी बाकी है\' रहेगी।')}
                  </Text>
                </View>
              </ScrollView>

              {/* Modal Footer */}
              <View style={tw`p-3 bg-slate-50 border-t border-slate-200 flex-row items-center justify-end gap-2`}>
                <Pressable
                  onPress={() => setIsEditing(false)}
                  style={pressFx(tw`px-3.5 py-2 rounded-xl border border-slate-300`)}
                >
                  <Text style={tw`font-bold text-xs text-slate-700`}>{t('ckyc.cancel', 'रद्द करें')}</Text>
                </Pressable>

                <Pressable
                  onPress={handleSaveCKYC}
                  style={pressFx(tw`px-4 py-2 rounded-xl bg-[#165A3E] flex-row items-center gap-1.5 shadow-md`)}
                >
                  <Check size={16} color="#FFFFFF" />
                  <Text style={tw`text-white font-black text-xs`}>{t('ckyc.save_and_verify', 'सत्यापित करें व सहेजें')}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>

        {/* Upload source chooser (camera / gallery / PDF file) — inline overlay inside the form modal */}
        {sourcePicker ? (
          <View style={tw`absolute inset-0 bg-black/50 justify-end`}>
            <Pressable style={tw`flex-1`} onPress={() => setSourcePicker(null)} />
            <View style={[tw`w-full max-w-lg self-center bg-white rounded-t-3xl p-4 gap-2 shadow-xl`, { paddingBottom: 16 + insets.bottom }]}>
              <Text numberOfLines={1} style={tw`font-black text-sm text-slate-800 mb-1`}>{sourcePicker.title}</Text>

              <Pressable
                onPress={() => handlePickSource('camera')}
                style={pressFx(tw`flex-row items-center gap-3 p-3 rounded-2xl bg-emerald-50 border border-emerald-200`)}
              >
                <Camera size={20} color="#165A3E" />
                <Text style={tw`text-sm font-bold text-[#165A3E]`}>{t('ckyc.click_photo', 'फोटो खींचे')}</Text>
              </Pressable>

              <Pressable
                onPress={() => handlePickSource('gallery')}
                style={pressFx(tw`flex-row items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200`)}
              >
                <ImageIcon size={20} color="#334155" />
                <Text style={tw`text-sm font-bold text-slate-700`}>{t('ckyc.pick_gallery', 'गैलरी से चुनें')}</Text>
              </Pressable>

              {sourcePicker.allowFile ? (
                <Pressable
                  onPress={() => handlePickSource('file')}
                  style={pressFx(tw`flex-row items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200`)}
                >
                  <FolderOpen size={20} color="#334155" />
                  <Text style={tw`text-sm font-bold text-slate-700`}>{t('ckyc.pick_file', 'PDF / फ़ाइल चुनें')}</Text>
                </Pressable>
              ) : null}

              <Pressable
                onPress={() => setSourcePicker(null)}
                style={pressFx(tw`items-center p-2.5 rounded-2xl border border-slate-300 mt-1`)}
              >
                <Text style={tw`text-xs font-bold text-slate-600`}>{t('ckyc.cancel', 'रद्द करें')}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* 6. Signature / Thumb Draw Pad Modal (nested so it stacks above the form on iOS) */}
        <SignaturePadModal
          isOpen={isSignaturePadOpen}
          onClose={() => setIsSignaturePadOpen(false)}
          onSave={(dataUrl) => {
            setFormState((prev) => ({ ...prev, signatureDoc: dataUrl }));
            playChime('coin');
            triggerHaptic('success');
            showToast(t('ckyc.save_signature', 'हस्ताक्षर / अंगूठा सुरक्षित हो गया!'), 'success');
          }}
          title={`${formState.name || 'सदस्य'} - ${t('ckyc.signature', 'हस्ताक्षर / अंगूठा')}`}
        />

        {/* 7a. Document Preview (opened from the form) */}
        {isEditing ? renderDocPreview() : null}
      </Modal>

      {/* 7b. Document Preview Modal (opened from member cards) */}
      {!isEditing && !viewingPdf ? renderDocPreview() : null}

      {/* 8. In-App CKYC Document Viewer Modal */}
      <Modal
        transparent
        animationType="fade"
        visible={Boolean(viewingPdf)}
        onRequestClose={() => setViewingPdf(null)}
        statusBarTranslucent
      >
        <View style={[tw`flex-1 items-center justify-center p-2 bg-black/75`, { paddingTop: Math.max(insets.top, 8), paddingBottom: Math.max(insets.bottom, 8) }]}>
          {viewingPdf ? (
            <View style={[tw`max-w-3xl w-full bg-slate-100 rounded-2xl overflow-hidden shadow-xl border border-slate-300 flex-shrink`, { maxHeight: '100%' }]}>
              {/* Header Bar */}
              <View style={tw`p-3 bg-[#165A3E] flex-row items-center justify-between gap-2`}>
                <View style={tw`flex-row items-center gap-2 min-w-0 flex-1`}>
                  <FileText size={20} color="#FCD34D" />
                  <View style={tw`min-w-0 flex-1`}>
                    <Text numberOfLines={1} style={tw`font-bold text-xs text-white`}>
                      {viewingPdf.type === 'group_register'
                        ? t('ckyc.group_register_title', 'समूह CKYC रजिस्टर (Group Register)')
                        : `${viewingPdf.member?.name || 'सदस्य'} - ${t('ckyc.member_dossier_title', 'CKYC Dossier (OVD)')}`}
                    </Text>
                    <Text numberOfLines={1} style={tw`text-[10px] text-emerald-200`}>
                      {t('ckyc.view_pdf_in_app', 'ऐप में आधिकारिक दस्तावेज़ पूर्वावलोकन')}
                    </Text>
                  </View>
                </View>

                <View style={tw`flex-row items-center gap-1.5 flex-shrink-0`}>
                  <Pressable
                    onPress={handleDownloadCurrentPdf}
                    accessibilityLabel={t('ckyc.download_pdf', 'PDF डाउनलोड करें')}
                    style={pressFx(tw`px-2.5 py-1.5 rounded-xl bg-[#E8892B] flex-row items-center gap-1 shadow-sm`)}
                  >
                    <Download size={14} color="#FFFFFF" />
                    <Text style={tw`text-white text-xs font-bold`}>PDF</Text>
                  </Pressable>

                  <Pressable onPress={() => setViewingPdf(null)} hitSlop={6} style={tw`p-1.5 rounded-lg`}>
                    <X size={20} color="rgba(255,255,255,0.8)" />
                  </Pressable>
                </View>
              </View>

              {/* Scrollable Document Canvas */}
              <ScrollView style={tw`flex-shrink`} contentContainerStyle={tw`p-3 gap-4`}>
                {viewingPdf.type === 'group_register' ? (
                  /* GROUP CKYC REGISTER IN-APP VIEW */
                  <View style={tw`bg-white rounded-xl p-4 shadow-sm border border-slate-200 gap-4`}>
                    {/* Header */}
                    <View style={tw`border-b-2 border-[#165A3E] pb-3`}>
                      <View style={tw`flex-row items-center justify-between gap-2`}>
                        <View style={tw`flex-1`}>
                          <Text style={tw`text-sm font-black text-[#165A3E]`}>
                            SakhiNidhi - SHG Member Central KYC (CKYC) & Bank Linkage Register
                          </Text>
                          <Text style={tw`text-[11px] text-slate-600 mt-0.5`}>
                            National Rural Livelihood Mission (NRLM) / NABARD Compliance Format
                          </Text>
                        </View>
                        <View style={tw`bg-emerald-100 px-2 py-0.5 rounded-md`}>
                          <Text style={tw`text-[10px] text-emerald-800 font-bold uppercase`}>Bank Copy</Text>
                        </View>
                      </View>
                      <View style={tw`flex-row flex-wrap gap-2 mt-3 bg-slate-50 p-2.5 rounded-xl`}>
                        {[
                          { label: 'समूह (SHG):', value: group?.name || 'सखी मंडल' },
                          { label: 'गांव / टोला:', value: group?.village || 'झारखंड' },
                          { label: 'कुल सदस्य:', value: String(members.length) },
                          { label: 'सत्यापित सदस्य:', value: String(verifiedCount), valueStyle: 'text-[#165A3E]' }
                        ].map((item) => (
                          <View key={item.label} style={{ width: '47%' }}>
                            <Text style={tw`text-[11px] text-slate-800`}>
                              <Text style={tw`font-bold text-slate-500`}>{item.label}</Text>{' '}
                              <Text style={tw.style('font-bold', item.valueStyle)}>{item.value}</Text>
                            </Text>
                          </View>
                        ))}
                      </View>
                    </View>

                    {/* Member List Table */}
                    <ScrollView horizontal showsHorizontalScrollIndicator nestedScrollEnabled>
                      <View>
                        <View style={tw`flex-row bg-[#165A3E] rounded-lg`}>
                          {REGISTER_COLS.map((col) => (
                            <View key={col.key} style={[tw`p-2`, { width: col.width }]}>
                              <Text style={tw`text-[11px] font-bold text-white`}>{col.label}</Text>
                            </View>
                          ))}
                        </View>
                        {members.map((m, idx) => {
                          const isV = isMemberStrictlyVerified(m);
                          const docsText = [
                            m.aadhaarDoc && 'आधार/ID',
                            (m.panDoc || m.hasNoPan) && (m.hasNoPan ? 'F60' : 'PAN'),
                            m.photoDoc && 'फोटो',
                            m.bankPassbookDoc && 'पासबुक',
                            m.signatureDoc && 'सही'
                          ].filter(Boolean).join(', ') || '—';
                          const ovdText = m.aadhaarNumber
                            ? (m.aadhaarNumber.length >= 4 ? `..${m.aadhaarNumber.slice(-4)}` : m.aadhaarNumber)
                            : (m.aadhaarDoc ? 'अपलोड किया गया' : '—');
                          return (
                            <View
                              key={m.id || idx}
                              style={tw.style('flex-row', idx < members.length - 1 && 'border-b border-slate-200')}
                            >
                              <View style={[tw`p-2`, { width: REGISTER_COLS[0].width }]}>
                                <Text style={tw`text-[11px] font-bold text-slate-500`}>{idx + 1}</Text>
                              </View>
                              <View style={[tw`p-2`, { width: REGISTER_COLS[1].width }]}>
                                <Text style={tw`text-[11px] font-bold text-slate-900`}>{m.name}</Text>
                              </View>
                              <View style={[tw`p-2`, { width: REGISTER_COLS[2].width }]}>
                                <Text style={tw`text-[11px] text-slate-600`}>{m.guardianName || '—'}</Text>
                              </View>
                              <View style={[tw`p-2`, { width: REGISTER_COLS[3].width }]}>
                                <Text style={tw`text-[11px] font-semibold text-slate-700 uppercase`}>{(m.role || 'Member')}</Text>
                              </View>
                              <View style={[tw`p-2`, { width: REGISTER_COLS[4].width }]}>
                                <Text style={[tw`text-[11px] text-slate-600`, MONO]}>{m.phone || '—'}</Text>
                              </View>
                              <View style={[tw`p-2`, { width: REGISTER_COLS[5].width }]}>
                                <Text style={[tw`text-[11px] text-slate-700`, MONO]}>{ovdText}</Text>
                              </View>
                              <View style={[tw`p-2`, { width: REGISTER_COLS[6].width }]}>
                                <Text style={[tw`text-[11px] text-slate-700`, MONO]}>{m.hasNoPan ? 'Form 60' : (m.panNumber || '—')}</Text>
                              </View>
                              <View style={[tw`p-2`, { width: REGISTER_COLS[7].width }]}>
                                <View style={tw.style('px-2 py-0.5 rounded self-start', isV ? 'bg-emerald-100' : 'bg-amber-100')}>
                                  <Text style={tw.style('text-[10px] font-bold', isV ? 'text-emerald-800' : 'text-amber-900')}>
                                    {isV ? 'सत्यापित' : 'बाकी है'}
                                  </Text>
                                </View>
                              </View>
                              <View style={[tw`p-2`, { width: REGISTER_COLS[8].width }]}>
                                <Text style={tw`text-[10px] text-slate-500`}>{docsText}</Text>
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    </ScrollView>

                    {/* Official Signatures Section */}
                    <View style={tw`pt-4 border-t border-slate-200 gap-3`}>
                      {[
                        { title: 'सचिव (Secretary) हस्ताक्षर व मुहर', sub: 'सखी मंडल समिति' },
                        { title: 'अध्यक्ष (President) हस्ताक्षर', sub: 'सखी मंडल समिति' },
                        { title: 'बैंक शाखा प्रबंधक / फील्ड ऑफिसर', sub: 'मुहर व हस्ताक्षर (Credit Linkage)' }
                      ].map((box) => (
                        <View key={box.title} style={tw`border border-slate-300 rounded-xl p-3 h-20 justify-end items-center`}>
                          <Text style={tw`text-[10px] font-bold text-slate-800 text-center`}>{box.title}</Text>
                          <Text style={tw`text-[10px] text-slate-600 text-center`}>{box.sub}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : (
                  /* MEMBER INDIVIDUAL CKYC DOSSIER IN-APP VIEW */
                  <View style={tw`bg-white rounded-xl p-4 shadow-sm border border-slate-200 gap-4`}>
                    {/* Header */}
                    <View style={tw`bg-[#165A3E] p-3 rounded-xl flex-row items-center justify-between gap-2`}>
                      <View style={tw`flex-1`}>
                        <Text style={tw`text-sm font-black text-white`}>
                          SakhiNidhi - SHG Member Central KYC (CKYC) Dossier
                        </Text>
                        <Text style={tw`text-[11px] text-emerald-100`}>
                          {group?.name || 'सखी मंडल'} | {vm?.village || group?.village || 'झारखंड'}
                        </Text>
                      </View>
                      <View style={tw`items-end`}>
                        <View style={tw`bg-[#E8892B] px-2 py-0.5 rounded`}>
                          <Text style={tw`text-[9px] text-white font-black uppercase`}>NABARD / OVD Form</Text>
                        </View>
                        <Text style={[tw`text-[10px] text-emerald-200 mt-0.5 text-right`, MONO]}>
                          {vm?.ckycNumber || `CKYC-JH-${vm?.id || 101}`}
                        </Text>
                      </View>
                    </View>

                    {/* Member Info Grid */}
                    <View style={tw`flex-row flex-wrap gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200`}>
                      {[
                        { label: 'सदस्य का नाम:', value: vm?.name, style: tw`font-bold text-sm text-slate-900` },
                        { label: 'पति / पिता:', value: vm?.guardianName || '—', style: tw`font-bold text-[11px] text-slate-800` },
                        { label: 'पद:', value: (vm?.role || 'Member'), style: tw`font-bold text-[11px] text-slate-800 uppercase` },
                        { label: 'मोबाइल नंबर:', value: vm?.phone || '—', style: [tw`font-bold text-[11px] text-slate-800`, MONO] },
                        { label: 'जन्म तिथि:', value: vm?.dob || '—', style: tw`text-[11px] text-slate-800` },
                        { label: 'गांव / टोला:', value: vm?.village || group?.village || 'झारखंड', style: tw`text-[11px] text-slate-800` },
                        { label: 'बैंक का नाम:', value: vm?.bankName || 'झारखंड राज्य ग्रामीण बैंक', style: tw`text-[11px] text-slate-800` },
                        { label: 'खाता संख्या:', value: vm?.accountNumber || '—', style: [tw`text-[11px] text-slate-800`, MONO] }
                      ].map((item) => (
                        <View key={item.label} style={{ width: '46%' }}>
                          <Text style={tw`text-[11px] font-bold text-slate-500`}>{item.label}</Text>
                          <Text style={item.style}>{item.value || ''}</Text>
                        </View>
                      ))}
                    </View>

                    {/* OVD Verification Status Checklist Table */}
                    <View>
                      <Text style={tw`text-xs font-black text-slate-900 mb-1.5`}>
                        आधिकारिक मान्य दस्तावेज़ सत्यापन (OVD Checklist)
                      </Text>
                      <View style={tw`border border-slate-200 rounded-lg overflow-hidden`}>
                        <View style={tw`flex-row bg-slate-100 border-b border-slate-200`}>
                          <View style={[tw`p-2`, { width: 28 }]}>
                            <Text style={tw`text-[11px] font-bold text-slate-700`}>#</Text>
                          </View>
                          <View style={[tw`p-2`, { flex: 1.3 }]}>
                            <Text style={tw`text-[11px] font-bold text-slate-700`}>दस्तावेज़ का प्रकार</Text>
                          </View>
                          <View style={[tw`p-2`, { flex: 1.1 }]}>
                            <Text style={tw`text-[11px] font-bold text-slate-700`}>पहचान संख्या / विवरण</Text>
                          </View>
                          <View style={[tw`p-2`, { flex: 1.1 }]}>
                            <Text style={tw`text-[11px] font-bold text-slate-700`}>सत्यापन स्थिति</Text>
                          </View>
                        </View>
                        {dossierRows.map((row, idx) => (
                          <View
                            key={row.n}
                            style={tw.style('flex-row', idx < dossierRows.length - 1 && 'border-b border-slate-200')}
                          >
                            <View style={[tw`p-2`, { width: 28 }]}>
                              <Text style={tw`text-[11px] font-bold text-slate-500`}>{row.n}</Text>
                            </View>
                            <View style={[tw`p-2`, { flex: 1.3 }]}>
                              <Text style={tw`text-[11px] font-bold text-slate-800`}>{row.type}</Text>
                            </View>
                            <View style={[tw`p-2`, { flex: 1.1 }]}>
                              <Text style={[tw`text-[11px] text-slate-800`, row.mono ? MONO : null]}>{row.detail}</Text>
                            </View>
                            <View style={[tw`p-2`, { flex: 1.1 }]}>
                              <Text style={tw.style('text-[11px]', row.status.style)}>{row.status.text}</Text>
                            </View>
                          </View>
                        ))}
                      </View>
                    </View>

                    {/* Attached Visual Previews Gallery (Photo, Signature, Aadhaar, Passbook) */}
                    <View>
                      <Text style={tw`text-xs font-black text-slate-900 mb-1.5`}>
                        संलग्न दस्तावेज़ पूर्वावलोकन (Uploaded Attachments)
                      </Text>
                      <View style={tw`flex-row flex-wrap gap-2.5`}>
                        {/* Photo */}
                        <View style={[tw`p-2 border border-slate-200 rounded-xl bg-slate-50 items-center`, { width: '47%' }]}>
                          <Text style={tw`text-[10px] font-bold text-slate-600 mb-1 text-center`}>सदस्य फ़ोटो</Text>
                          {vm?.photoDoc ? (
                            <DocThumb uri={vm.photoDoc} style={tw`w-20 h-20 rounded-lg border border-slate-200`} />
                          ) : (
                            unavailableBox(tw`w-20 h-20`)
                          )}
                        </View>

                        {/* Signature */}
                        <View style={[tw`p-2 border border-slate-200 rounded-xl bg-slate-50 items-center`, { width: '47%' }]}>
                          <Text style={tw`text-[10px] font-bold text-slate-600 mb-1 text-center`}>हस्ताक्षर / अंगूठा</Text>
                          {vm?.signatureDoc ? (
                            <View style={tw`w-24 h-20 bg-white rounded-lg p-1 border border-slate-200`}>
                              <DocThumb uri={vm.signatureDoc} resizeMode="contain" style={tw`w-full h-full`} />
                            </View>
                          ) : (
                            unavailableBox(tw`w-24 h-20`)
                          )}
                        </View>

                        {/* Aadhaar / ID */}
                        <View style={[tw`p-2 border border-slate-200 rounded-xl bg-slate-50 items-center`, { width: '47%' }]}>
                          <Text style={tw`text-[10px] font-bold text-slate-600 mb-1 text-center`}>आधार / OVD</Text>
                          {vm?.aadhaarDoc ? (
                            <DocThumb
                              uri={vm.aadhaarDoc}
                              style={tw`w-24 h-20 rounded-lg border border-slate-200`}
                              onPress={() => handleViewDoc('Aadhaar / ID', vm.aadhaarDoc)}
                            />
                          ) : (
                            unavailableBox(tw`w-24 h-20`)
                          )}
                        </View>

                        {/* Passbook / PAN */}
                        <View style={[tw`p-2 border border-slate-200 rounded-xl bg-slate-50 items-center`, { width: '47%' }]}>
                          <Text style={tw`text-[10px] font-bold text-slate-600 mb-1 text-center`}>पासबुक / पैन</Text>
                          {vm?.bankPassbookDoc || vm?.panDoc ? (
                            <DocThumb
                              uri={vm.bankPassbookDoc || vm.panDoc}
                              style={tw`w-24 h-20 rounded-lg border border-slate-200`}
                              onPress={() => handleViewDoc('Doc', vm.bankPassbookDoc || vm.panDoc)}
                            />
                          ) : (
                            unavailableBox(tw`w-24 h-20`)
                          )}
                        </View>
                      </View>
                    </View>

                    {/* Sachiv Attestation Declaration */}
                    <View style={tw`bg-emerald-50 border border-emerald-200 p-3 rounded-xl`}>
                      <Text style={tw`text-[11px] text-emerald-900 leading-relaxed`}>
                        <Text style={tw`font-bold`}>सचिव घोषणा:</Text> "मैं (सचिव) प्रमाणित करती हूँ कि मैंने सदस्य के मूल आधार कार्ड/पहचान पत्र, पैन/फॉर्म 60 और बैंक पासबुक की भौतिक जांच कर ली है। उपरोक्त विवरण और अपलोड किए गए दस्तावेज़ प्रामाणिक हैं।"
                      </Text>
                    </View>

                    {/* Official Signatures Section */}
                    <View style={tw`pt-2 gap-3`}>
                      <View style={tw`border border-slate-300 rounded-xl p-2.5 h-24 justify-between items-center`}>
                        {vm?.signatureDoc && !isPdfDataUri(vm.signatureDoc) ? (
                          <Image
                            source={{ uri: vm.signatureDoc }}
                            accessibilityLabel="Signature"
                            resizeMode="contain"
                            style={tw`h-10 w-full`}
                          />
                        ) : (
                          <View style={tw`h-10`} />
                        )}
                        <Text style={tw`text-[10px] font-bold text-slate-800 text-center`}>सदस्य हस्ताक्षर / अंगूठा</Text>
                      </View>
                      <View style={tw`border border-slate-300 rounded-xl p-2.5 h-24 justify-end items-center`}>
                        <Text style={tw`text-[10px] font-bold text-slate-800 text-center`}>सचिव (Secretary) सत्यापन</Text>
                        <Text style={tw`text-[9px] text-slate-500 text-center`}>भौतिक जांच पूर्ण</Text>
                      </View>
                      <View style={tw`border border-slate-300 rounded-xl p-2.5 h-24 justify-end items-center`}>
                        <Text style={tw`text-[10px] font-bold text-slate-800 text-center`}>बैंक शाखा अधिकारी मुहर</Text>
                        <Text style={tw`text-[9px] text-slate-500 text-center`}>ऋण लिंकेज स्वीकृति</Text>
                      </View>
                    </View>
                  </View>
                )}
              </ScrollView>

              {/* Modal Footer */}
              <View style={tw`p-3 bg-white border-t border-slate-200 flex-row items-center justify-between gap-2`}>
                <Pressable
                  onPress={() => setViewingPdf(null)}
                  style={pressFx(tw`px-4 py-2 rounded-xl border border-slate-300`)}
                >
                  <Text style={tw`text-xs font-bold text-slate-700`}>{t('ckyc.close', 'बंद करें (Close)')}</Text>
                </Pressable>

                <Pressable
                  onPress={handleDownloadCurrentPdf}
                  style={pressFx(tw`px-4 py-2 rounded-xl bg-[#165A3E] flex-row items-center gap-1.5 shadow-md`)}
                >
                  <Download size={16} color="#FFFFFF" />
                  <Text style={tw`text-white text-xs font-black`}>{t('ckyc.download_pdf', 'PDF डाउनलोड करें')}</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>

        {/* 7c. Document Preview (opened from the dossier viewer) */}
        {!isEditing && viewingPdf ? renderDocPreview() : null}
      </Modal>
    </View>
  );
}
