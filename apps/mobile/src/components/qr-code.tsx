import { create } from 'qrcode';
import { useMemo } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

/**
 * A QR code for `value`, drawn dark on white whatever the theme, since phone
 * cameras read that best. Made on the device: the value never leaves it.
 */
export function QrCode({ value, size = 180, label }: { value: string; size?: number; label: string }) {
  const { path, cells } = useMemo(() => {
    const { modules } = create(value, { errorCorrectionLevel: 'M' });
    const n = modules.size;
    let d = '';
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) if (modules.get(x, y)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    }
    // Four cells of white all round, as the standard asks.
    return { path: d, cells: n + 8 };
  }, [value]);
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${cells} ${cells}`} accessibilityLabel={label} accessibilityRole="image">
      <Rect width={cells} height={cells} fill="#ffffff" />
      <Path d={path} fill="#000000" />
    </Svg>
  );
}
