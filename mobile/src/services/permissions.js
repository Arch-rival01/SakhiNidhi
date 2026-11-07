import { Alert, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Speech from 'expo-speech';

/**
 * SakhiNidhi Native Permissions Service
 * Handles Android runtime permissions (Camera, Storage, Audio)
 * and verifies native voice synthesis.
 */

export async function requestCameraPermission() {
  if (Platform.OS === 'web') return true;
  try {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(
        'कैमरा अनुमति आवश्यक है',
        'सखीनिधि को सदस्यों की CKYC फोटो और दस्तावेज खींचने के लिए कैमरे की अनुमति चाहिए। कृपया सेटिंग्स में जाकर अनुमति दें।',
        [{ text: 'ठीक है' }]
      );
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Error requesting camera permission:', err);
    return false;
  }
}

export async function requestMediaLibraryPermission() {
  if (Platform.OS === 'web') return true;
  try {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(
        'स्टोरेज अनुमति आवश्यक है',
        'दस्तावेज और पासबुक रसीदें सेव करने के लिए गैलरी/स्टोरेज की अनुमति चाहिए।',
        [{ text: 'ठीक है' }]
      );
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Error requesting media library permission:', err);
    return false;
  }
}

/**
 * Checks and requests all essential permissions required for SakhiNidhi
 */
export async function requestAllAppPermissions() {
  if (Platform.OS === 'web') return true;

  const camGranted = await requestCameraPermission();
  const mediaGranted = await requestMediaLibraryPermission();

  return camGranted && mediaGranted;
}

/**
 * Native Text-To-Speech Playback with Hindi (hi-IN) voice
 * Unlike PWA webviews, React Native talks directly to the OS TextToSpeech service.
 */
export async function speakHindi(text, options = {}) {
  try {
    const isSpeaking = await Speech.isSpeakingAsync();
    if (isSpeaking) {
      await Speech.stop();
    }

    Speech.speak(text, {
      language: 'hi-IN',
      pitch: options.pitch || 1.0,
      rate: options.rate || 0.92,
      ...options,
    });
  } catch (err) {
    console.warn('Native speech playback error:', err);
  }
}

