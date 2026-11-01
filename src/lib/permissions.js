import * as ImagePicker from 'expo-image-picker';
import { requestRecordingPermissionsAsync } from 'expo-audio';
import { unlockAudio, playChime } from './voice';
import { localStore } from './storage';

/**
 * Request Microphone and Camera permissions and warm up the speaker.
 */
export async function requestDevicePermissions() {
  unlockAudio();

  let audioOk = false;
  let videoOk = false;

  try {
    const mic = await requestRecordingPermissionsAsync();
    audioOk = Boolean(mic?.granted);
  } catch (err) {
    console.warn('Mic permission notice:', err);
  }

  try {
    const cam = await ImagePicker.requestCameraPermissionsAsync();
    videoOk = Boolean(cam?.granted);
  } catch (err) {
    console.warn('Camera permission notice:', err);
  }

  if (audioOk || videoOk) {
    localStore.setItem('sakhinidhi_device_permissions', 'granted');
    playChime('success');
  }

  return { audio: audioOk, video: videoOk, success: audioOk || videoOk };
}

export function isDevicePermissionsGranted() {
  return localStore.getItem('sakhinidhi_device_permissions') === 'granted';
}
