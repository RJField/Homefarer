import {
  AVATAR_VIEWBOX,
  avatarShapes,
  defaultAvatar,
  type Avatar,
  type AvatarKind,
  type AvatarNode,
  type AvatarPoseOptions,
} from '@homefarer/shared';
import { useMemo } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

/**
 * A family avatar in the Bean style. Draws the shared shape tree with
 * react-native-svg, so the app, the web build and exports look the same.
 * Someone without a saved avatar gets a steady default from their id.
 */
export function AvatarView({
  avatar,
  fallbackKind,
  seed,
  size = 40,
  label,
  style,
  viewBox = AVATAR_VIEWBOX,
  ...pose
}: AvatarPoseOptions & {
  avatar: Avatar | null | undefined;
  /** The kind to draw when there's no saved avatar. */
  fallbackKind: AvatarKind;
  /** A steady id for the default colors. */
  seed: string;
  size?: number;
  /** Read out by screen readers. Leave out when a name is shown next to it. */
  label?: string;
  style?: StyleProp<ViewStyle>;
  /** Part of the 120 × 120 drawing to show, to crop in on a head or a top. The whole drawing when left out. */
  viewBox?: string;
}) {
  const shown = avatar ?? defaultAvatar(fallbackKind, seed);
  const shapes = useMemo(
    () => avatarShapes(shown, pose),
    // The pose options are a handful of strings, so compare them by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shown, pose.mood, pose.pose, pose.flip],
  );
  return (
    <View
      style={[{ width: size, height: size }, style]}
      accessible={!!label}
      accessibilityRole={label ? 'image' : undefined}
      accessibilityLabel={label}
      importantForAccessibility={label ? 'yes' : 'no-hide-descendants'}>
      <Svg width={size} height={size} viewBox={viewBox}>
        {shapes.map((node, i) => (
          <Shape key={i} node={node} />
        ))}
      </Svg>
    </View>
  );
}

/** One node of a shared shape tree (avatars, recipe header art). */
export function Shape({ node }: { node: AvatarNode }) {
  switch (node.tag) {
    case 'g':
      return (
        <G transform={node.transform}>
          {node.children.map((child, i) => (
            <Shape key={i} node={child} />
          ))}
        </G>
      );
    case 'path':
      return (
        <Path
          d={node.d}
          fill={node.fill}
          stroke={node.stroke}
          strokeWidth={node.strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case 'circle':
      return <Circle cx={node.cx} cy={node.cy} r={node.r} fill={node.fill} opacity={node.opacity} />;
    case 'rect':
      return <Rect x={node.x} y={node.y} width={node.width} height={node.height} rx={node.rx} fill={node.fill} />;
    case 'ellipse':
      return <Ellipse cx={node.cx} cy={node.cy} rx={node.rx} ry={node.ry} fill={node.fill} />;
  }
}

/** The kind to draw for a household member who hasn't made an avatar yet. */
export function personKind(role: string): AvatarKind {
  return role === 'child' ? 'kid' : 'adult';
}
