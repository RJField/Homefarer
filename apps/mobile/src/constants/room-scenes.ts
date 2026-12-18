import type { RoomId, ThemeName } from '@/constants/theme';

/** Each room's scene, painted for every theme in light and dark: 600 by 200 drawn at three times, with the figures in the middle third. */
export const ROOM_SCENES: Record<ThemeName, Record<'light' | 'dark', Record<RoomId, number>>> = {
  field: {
    light: {
      kitchen: require('../../assets/images/rooms/field-kitchen-light.webp'),
      pantry: require('../../assets/images/rooms/field-pantry-light.webp'),
      utility: require('../../assets/images/rooms/field-utility-light.webp'),
      living: require('../../assets/images/rooms/field-living-light.webp'),
    },
    dark: {
      kitchen: require('../../assets/images/rooms/field-kitchen-dark.webp'),
      pantry: require('../../assets/images/rooms/field-pantry-dark.webp'),
      utility: require('../../assets/images/rooms/field-utility-dark.webp'),
      living: require('../../assets/images/rooms/field-living-dark.webp'),
    },
  },
  inkClay: {
    light: {
      kitchen: require('../../assets/images/rooms/inkClay-kitchen-light.webp'),
      pantry: require('../../assets/images/rooms/inkClay-pantry-light.webp'),
      utility: require('../../assets/images/rooms/inkClay-utility-light.webp'),
      living: require('../../assets/images/rooms/inkClay-living-light.webp'),
    },
    dark: {
      kitchen: require('../../assets/images/rooms/inkClay-kitchen-dark.webp'),
      pantry: require('../../assets/images/rooms/inkClay-pantry-dark.webp'),
      utility: require('../../assets/images/rooms/inkClay-utility-dark.webp'),
      living: require('../../assets/images/rooms/inkClay-living-dark.webp'),
    },
  },
  lantern: {
    light: {
      kitchen: require('../../assets/images/rooms/lantern-kitchen-light.webp'),
      pantry: require('../../assets/images/rooms/lantern-pantry-light.webp'),
      utility: require('../../assets/images/rooms/lantern-utility-light.webp'),
      living: require('../../assets/images/rooms/lantern-living-light.webp'),
    },
    dark: {
      kitchen: require('../../assets/images/rooms/lantern-kitchen-dark.webp'),
      pantry: require('../../assets/images/rooms/lantern-pantry-dark.webp'),
      utility: require('../../assets/images/rooms/lantern-utility-dark.webp'),
      living: require('../../assets/images/rooms/lantern-living-dark.webp'),
    },
  },
  workshop: {
    light: {
      kitchen: require('../../assets/images/rooms/workshop-kitchen-light.webp'),
      pantry: require('../../assets/images/rooms/workshop-pantry-light.webp'),
      utility: require('../../assets/images/rooms/workshop-utility-light.webp'),
      living: require('../../assets/images/rooms/workshop-living-light.webp'),
    },
    dark: {
      kitchen: require('../../assets/images/rooms/workshop-kitchen-dark.webp'),
      pantry: require('../../assets/images/rooms/workshop-pantry-dark.webp'),
      utility: require('../../assets/images/rooms/workshop-utility-dark.webp'),
      living: require('../../assets/images/rooms/workshop-living-dark.webp'),
    },
  },
};
