import { useCallback, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { CodeScanner } from 'react-native-vision-camera-barcode-scanner';
import type { Barcode } from 'react-native-vision-camera-barcode-scanner';

/**
 * The live camera with ML Kit / Vision QR detection. Kept in its own module
 * so the native camera never loads in Jest, and so the screen only depends on
 * a plain "a QR value was seen" callback.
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

  return (
    <CodeScanner
      barcodeFormats={['qr-code']}
      isActive={isActive}
      onBarcodeScanned={handleBarcodes}
      onError={onError}
      style={StyleSheet.absoluteFill}
    />
  );
}
