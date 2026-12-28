import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Camera } from 'react-native-vision-camera';
import {
  useBarcodeScannerOutput,
  type Barcode,
  type TargetBarcodeFormat,
} from 'react-native-vision-camera-barcode-scanner';
import Text from '../../components/AppText';
import { colors } from '../../theme';

/**
 * Must be a stable reference: the scanner output is memoized on this array,
 * and a new array on each render would rebuild the output and reconfigure
 * the camera session every time.
 */
const QR_FORMATS: TargetBarcodeFormat[] = ['qr-code'];

/**
 * The live camera with ML Kit (Android) / Vision (iOS) QR detection.
 *
 * This deliberately does not use the plugin's `<CodeScanner>`: that view
 * looks the camera up through `useCameraDevice('back')` and throws
 * "No Camera device available!" on any render where VisionCamera's device
 * factory has not finished loading yet, which is always the case on its
 * first render. Passing the position `'back'` to `<Camera>` instead lets the
 * native session pick the default back camera, and any real failure (no
 * camera, camera in use) arrives through `onError` rather than a crash.
 *
 * Kept in its own module so the native camera never loads in Jest.
 */
export default function QrCameraView({
  isActive,
  onScanned,
  onError,
}: {
  isActive: boolean;
  onScanned: (value: string) => void;
  onError: (error: Error) => void;
}) {
  const [previewStarted, setPreviewStarted] = useState(false);
  // The detector reports the same code on many consecutive frames; deliver
  // only the first value until the parent deactivates and reactivates us.
  const delivered = useRef(false);
  if (!isActive) delivered.current = false;

  const handleBarcodes = useCallback(
    (barcodes: Barcode[]) => {
      if (delivered.current) return;
      const value = barcodes.find(
        barcode => barcode.format === 'qr-code' && barcode.rawValue,
      )?.rawValue;
      if (!value) return;
      delivered.current = true;
      onScanned(value);
    },
    [onScanned],
  );

  const scannerOutput = useBarcodeScannerOutput({
    barcodeFormats: QR_FORMATS,
    onBarcodeScanned: handleBarcodes,
    onError,
  });
  const outputs = useMemo(() => [scannerOutput], [scannerOutput]);

  return (
    <>
      <Camera
        device="back"
        isActive={isActive}
        onError={onError}
        onPreviewStarted={() => setPreviewStarted(true)}
        onPreviewStopped={() => setPreviewStarted(false)}
        outputs={outputs}
        style={StyleSheet.absoluteFill}
      />
      {previewStarted ? null : (
        <View pointerEvents="none" style={styles.starting}>
          <ActivityIndicator color={colors.darkText} />
          <Text style={styles.startingText}>Starting camera…</Text>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  starting: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.darkSurface,
  },
  startingText: {
    color: colors.darkText,
    fontSize: 13,
    marginTop: 10,
  },
});
