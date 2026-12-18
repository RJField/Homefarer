import type { RoomStyle, SceneMoment, ScenePlace } from '@homefarer/shared';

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

/**
 * The rooms furnished in each style (see `ROOM_STYLES`): the same walls as the classic scenes, so `ROOM_WALLS` and
 * `ROOM_STENCILS` match them all. Painted by `scripts/scenes`.
 */
export const ROOM_SCENE_STYLES: Record<RoomStyle, Record<ThemeName, Record<'light' | 'dark', Record<RoomId, number>>>> = {
  classic: ROOM_SCENES,
  cosy: {
    field: {
      light: {
        kitchen: require('../../assets/images/rooms/cosy/field-kitchen-light.webp'),
        pantry: require('../../assets/images/rooms/cosy/field-pantry-light.webp'),
        utility: require('../../assets/images/rooms/cosy/field-utility-light.webp'),
        living: require('../../assets/images/rooms/cosy/field-living-light.webp'),
      },
      dark: {
        kitchen: require('../../assets/images/rooms/cosy/field-kitchen-dark.webp'),
        pantry: require('../../assets/images/rooms/cosy/field-pantry-dark.webp'),
        utility: require('../../assets/images/rooms/cosy/field-utility-dark.webp'),
        living: require('../../assets/images/rooms/cosy/field-living-dark.webp'),
      },
    },
    inkClay: {
      light: {
        kitchen: require('../../assets/images/rooms/cosy/inkClay-kitchen-light.webp'),
        pantry: require('../../assets/images/rooms/cosy/inkClay-pantry-light.webp'),
        utility: require('../../assets/images/rooms/cosy/inkClay-utility-light.webp'),
        living: require('../../assets/images/rooms/cosy/inkClay-living-light.webp'),
      },
      dark: {
        kitchen: require('../../assets/images/rooms/cosy/inkClay-kitchen-dark.webp'),
        pantry: require('../../assets/images/rooms/cosy/inkClay-pantry-dark.webp'),
        utility: require('../../assets/images/rooms/cosy/inkClay-utility-dark.webp'),
        living: require('../../assets/images/rooms/cosy/inkClay-living-dark.webp'),
      },
    },
    workshop: {
      light: {
        kitchen: require('../../assets/images/rooms/cosy/workshop-kitchen-light.webp'),
        pantry: require('../../assets/images/rooms/cosy/workshop-pantry-light.webp'),
        utility: require('../../assets/images/rooms/cosy/workshop-utility-light.webp'),
        living: require('../../assets/images/rooms/cosy/workshop-living-light.webp'),
      },
      dark: {
        kitchen: require('../../assets/images/rooms/cosy/workshop-kitchen-dark.webp'),
        pantry: require('../../assets/images/rooms/cosy/workshop-pantry-dark.webp'),
        utility: require('../../assets/images/rooms/cosy/workshop-utility-dark.webp'),
        living: require('../../assets/images/rooms/cosy/workshop-living-dark.webp'),
      },
    },
    lantern: {
      light: {
        kitchen: require('../../assets/images/rooms/cosy/lantern-kitchen-light.webp'),
        pantry: require('../../assets/images/rooms/cosy/lantern-pantry-light.webp'),
        utility: require('../../assets/images/rooms/cosy/lantern-utility-light.webp'),
        living: require('../../assets/images/rooms/cosy/lantern-living-light.webp'),
      },
      dark: {
        kitchen: require('../../assets/images/rooms/cosy/lantern-kitchen-dark.webp'),
        pantry: require('../../assets/images/rooms/cosy/lantern-pantry-dark.webp'),
        utility: require('../../assets/images/rooms/cosy/lantern-utility-dark.webp'),
        living: require('../../assets/images/rooms/cosy/lantern-living-dark.webp'),
      },
    },
  },
  busy: {
    field: {
      light: {
        kitchen: require('../../assets/images/rooms/busy/field-kitchen-light.webp'),
        pantry: require('../../assets/images/rooms/busy/field-pantry-light.webp'),
        utility: require('../../assets/images/rooms/busy/field-utility-light.webp'),
        living: require('../../assets/images/rooms/busy/field-living-light.webp'),
      },
      dark: {
        kitchen: require('../../assets/images/rooms/busy/field-kitchen-dark.webp'),
        pantry: require('../../assets/images/rooms/busy/field-pantry-dark.webp'),
        utility: require('../../assets/images/rooms/busy/field-utility-dark.webp'),
        living: require('../../assets/images/rooms/busy/field-living-dark.webp'),
      },
    },
    inkClay: {
      light: {
        kitchen: require('../../assets/images/rooms/busy/inkClay-kitchen-light.webp'),
        pantry: require('../../assets/images/rooms/busy/inkClay-pantry-light.webp'),
        utility: require('../../assets/images/rooms/busy/inkClay-utility-light.webp'),
        living: require('../../assets/images/rooms/busy/inkClay-living-light.webp'),
      },
      dark: {
        kitchen: require('../../assets/images/rooms/busy/inkClay-kitchen-dark.webp'),
        pantry: require('../../assets/images/rooms/busy/inkClay-pantry-dark.webp'),
        utility: require('../../assets/images/rooms/busy/inkClay-utility-dark.webp'),
        living: require('../../assets/images/rooms/busy/inkClay-living-dark.webp'),
      },
    },
    workshop: {
      light: {
        kitchen: require('../../assets/images/rooms/busy/workshop-kitchen-light.webp'),
        pantry: require('../../assets/images/rooms/busy/workshop-pantry-light.webp'),
        utility: require('../../assets/images/rooms/busy/workshop-utility-light.webp'),
        living: require('../../assets/images/rooms/busy/workshop-living-light.webp'),
      },
      dark: {
        kitchen: require('../../assets/images/rooms/busy/workshop-kitchen-dark.webp'),
        pantry: require('../../assets/images/rooms/busy/workshop-pantry-dark.webp'),
        utility: require('../../assets/images/rooms/busy/workshop-utility-dark.webp'),
        living: require('../../assets/images/rooms/busy/workshop-living-dark.webp'),
      },
    },
    lantern: {
      light: {
        kitchen: require('../../assets/images/rooms/busy/lantern-kitchen-light.webp'),
        pantry: require('../../assets/images/rooms/busy/lantern-pantry-light.webp'),
        utility: require('../../assets/images/rooms/busy/lantern-utility-light.webp'),
        living: require('../../assets/images/rooms/busy/lantern-living-light.webp'),
      },
      dark: {
        kitchen: require('../../assets/images/rooms/busy/lantern-kitchen-dark.webp'),
        pantry: require('../../assets/images/rooms/busy/lantern-pantry-dark.webp'),
        utility: require('../../assets/images/rooms/busy/lantern-utility-dark.webp'),
        living: require('../../assets/images/rooms/busy/lantern-living-dark.webp'),
      },
    },
  },
  tidy: {
    field: {
      light: {
        kitchen: require('../../assets/images/rooms/tidy/field-kitchen-light.webp'),
        pantry: require('../../assets/images/rooms/tidy/field-pantry-light.webp'),
        utility: require('../../assets/images/rooms/tidy/field-utility-light.webp'),
        living: require('../../assets/images/rooms/tidy/field-living-light.webp'),
      },
      dark: {
        kitchen: require('../../assets/images/rooms/tidy/field-kitchen-dark.webp'),
        pantry: require('../../assets/images/rooms/tidy/field-pantry-dark.webp'),
        utility: require('../../assets/images/rooms/tidy/field-utility-dark.webp'),
        living: require('../../assets/images/rooms/tidy/field-living-dark.webp'),
      },
    },
    inkClay: {
      light: {
        kitchen: require('../../assets/images/rooms/tidy/inkClay-kitchen-light.webp'),
        pantry: require('../../assets/images/rooms/tidy/inkClay-pantry-light.webp'),
        utility: require('../../assets/images/rooms/tidy/inkClay-utility-light.webp'),
        living: require('../../assets/images/rooms/tidy/inkClay-living-light.webp'),
      },
      dark: {
        kitchen: require('../../assets/images/rooms/tidy/inkClay-kitchen-dark.webp'),
        pantry: require('../../assets/images/rooms/tidy/inkClay-pantry-dark.webp'),
        utility: require('../../assets/images/rooms/tidy/inkClay-utility-dark.webp'),
        living: require('../../assets/images/rooms/tidy/inkClay-living-dark.webp'),
      },
    },
    workshop: {
      light: {
        kitchen: require('../../assets/images/rooms/tidy/workshop-kitchen-light.webp'),
        pantry: require('../../assets/images/rooms/tidy/workshop-pantry-light.webp'),
        utility: require('../../assets/images/rooms/tidy/workshop-utility-light.webp'),
        living: require('../../assets/images/rooms/tidy/workshop-living-light.webp'),
      },
      dark: {
        kitchen: require('../../assets/images/rooms/tidy/workshop-kitchen-dark.webp'),
        pantry: require('../../assets/images/rooms/tidy/workshop-pantry-dark.webp'),
        utility: require('../../assets/images/rooms/tidy/workshop-utility-dark.webp'),
        living: require('../../assets/images/rooms/tidy/workshop-living-dark.webp'),
      },
    },
    lantern: {
      light: {
        kitchen: require('../../assets/images/rooms/tidy/lantern-kitchen-light.webp'),
        pantry: require('../../assets/images/rooms/tidy/lantern-pantry-light.webp'),
        utility: require('../../assets/images/rooms/tidy/lantern-utility-light.webp'),
        living: require('../../assets/images/rooms/tidy/lantern-living-light.webp'),
      },
      dark: {
        kitchen: require('../../assets/images/rooms/tidy/lantern-kitchen-dark.webp'),
        pantry: require('../../assets/images/rooms/tidy/lantern-pantry-dark.webp'),
        utility: require('../../assets/images/rooms/tidy/lantern-utility-dark.webp'),
        living: require('../../assets/images/rooms/tidy/lantern-living-dark.webp'),
      },
    },
  },
};

/** The extra places, in every theme, with no one in them: draw the household over them with `roomSceneArt`. */
export const PLACE_SCENES: Record<ThemeName, Record<'light' | 'dark', Record<ScenePlace, number>>> = {
  field: {
    light: {
      hallway: require('../../assets/images/scenes/places/field-hallway-light.webp'),
      dining: require('../../assets/images/scenes/places/field-dining-light.webp'),
      garden: require('../../assets/images/scenes/places/field-garden-light.webp'),
      market: require('../../assets/images/scenes/places/field-market-light.webp'),
      study: require('../../assets/images/scenes/places/field-study-light.webp'),
      bedroom: require('../../assets/images/scenes/places/field-bedroom-light.webp'),
    },
    dark: {
      hallway: require('../../assets/images/scenes/places/field-hallway-dark.webp'),
      dining: require('../../assets/images/scenes/places/field-dining-dark.webp'),
      garden: require('../../assets/images/scenes/places/field-garden-dark.webp'),
      market: require('../../assets/images/scenes/places/field-market-dark.webp'),
      study: require('../../assets/images/scenes/places/field-study-dark.webp'),
      bedroom: require('../../assets/images/scenes/places/field-bedroom-dark.webp'),
    },
  },
  inkClay: {
    light: {
      hallway: require('../../assets/images/scenes/places/inkClay-hallway-light.webp'),
      dining: require('../../assets/images/scenes/places/inkClay-dining-light.webp'),
      garden: require('../../assets/images/scenes/places/inkClay-garden-light.webp'),
      market: require('../../assets/images/scenes/places/inkClay-market-light.webp'),
      study: require('../../assets/images/scenes/places/inkClay-study-light.webp'),
      bedroom: require('../../assets/images/scenes/places/inkClay-bedroom-light.webp'),
    },
    dark: {
      hallway: require('../../assets/images/scenes/places/inkClay-hallway-dark.webp'),
      dining: require('../../assets/images/scenes/places/inkClay-dining-dark.webp'),
      garden: require('../../assets/images/scenes/places/inkClay-garden-dark.webp'),
      market: require('../../assets/images/scenes/places/inkClay-market-dark.webp'),
      study: require('../../assets/images/scenes/places/inkClay-study-dark.webp'),
      bedroom: require('../../assets/images/scenes/places/inkClay-bedroom-dark.webp'),
    },
  },
  workshop: {
    light: {
      hallway: require('../../assets/images/scenes/places/workshop-hallway-light.webp'),
      dining: require('../../assets/images/scenes/places/workshop-dining-light.webp'),
      garden: require('../../assets/images/scenes/places/workshop-garden-light.webp'),
      market: require('../../assets/images/scenes/places/workshop-market-light.webp'),
      study: require('../../assets/images/scenes/places/workshop-study-light.webp'),
      bedroom: require('../../assets/images/scenes/places/workshop-bedroom-light.webp'),
    },
    dark: {
      hallway: require('../../assets/images/scenes/places/workshop-hallway-dark.webp'),
      dining: require('../../assets/images/scenes/places/workshop-dining-dark.webp'),
      garden: require('../../assets/images/scenes/places/workshop-garden-dark.webp'),
      market: require('../../assets/images/scenes/places/workshop-market-dark.webp'),
      study: require('../../assets/images/scenes/places/workshop-study-dark.webp'),
      bedroom: require('../../assets/images/scenes/places/workshop-bedroom-dark.webp'),
    },
  },
  lantern: {
    light: {
      hallway: require('../../assets/images/scenes/places/lantern-hallway-light.webp'),
      dining: require('../../assets/images/scenes/places/lantern-dining-light.webp'),
      garden: require('../../assets/images/scenes/places/lantern-garden-light.webp'),
      market: require('../../assets/images/scenes/places/lantern-market-light.webp'),
      study: require('../../assets/images/scenes/places/lantern-study-light.webp'),
      bedroom: require('../../assets/images/scenes/places/lantern-bedroom-light.webp'),
    },
    dark: {
      hallway: require('../../assets/images/scenes/places/lantern-hallway-dark.webp'),
      dining: require('../../assets/images/scenes/places/lantern-dining-dark.webp'),
      garden: require('../../assets/images/scenes/places/lantern-garden-dark.webp'),
      market: require('../../assets/images/scenes/places/lantern-market-dark.webp'),
      study: require('../../assets/images/scenes/places/lantern-study-dark.webp'),
      bedroom: require('../../assets/images/scenes/places/lantern-bedroom-dark.webp'),
    },
  },
};

/** The seasonal touches: see-through layers, the same size as the scenes, to lay over any of them. */
export const SCENE_MOMENT_LAYERS: Record<SceneMoment, Record<'light' | 'dark', number>> = {
  lights: { light: require('../../assets/images/scenes/moments/lights-light.webp'), dark: require('../../assets/images/scenes/moments/lights-dark.webp') },
  bunting: { light: require('../../assets/images/scenes/moments/bunting-light.webp'), dark: require('../../assets/images/scenes/moments/bunting-dark.webp') },
  garland: { light: require('../../assets/images/scenes/moments/garland-light.webp'), dark: require('../../assets/images/scenes/moments/garland-dark.webp') },
  leaves: { light: require('../../assets/images/scenes/moments/leaves-light.webp'), dark: require('../../assets/images/scenes/moments/leaves-dark.webp') },
  blossom: { light: require('../../assets/images/scenes/moments/blossom-light.webp'), dark: require('../../assets/images/scenes/moments/blossom-dark.webp') },
  snow: { light: require('../../assets/images/scenes/moments/snow-light.webp'), dark: require('../../assets/images/scenes/moments/snow-dark.webp') },
};

/** Each room's stencil wallpaper alone, the motifs painted on its walls, to carry them on down the page: one tile, 600 by 190 at one and a half times. */
export const ROOM_STENCILS: Record<ThemeName, Record<'light' | 'dark', Record<RoomId, number>>> = {
  field: {
    light: {
      kitchen: require('../../assets/images/rooms/stencils/field-kitchen-light.webp'),
      pantry: require('../../assets/images/rooms/stencils/field-pantry-light.webp'),
      utility: require('../../assets/images/rooms/stencils/field-utility-light.webp'),
      living: require('../../assets/images/rooms/stencils/field-living-light.webp'),
    },
    dark: {
      kitchen: require('../../assets/images/rooms/stencils/field-kitchen-dark.webp'),
      pantry: require('../../assets/images/rooms/stencils/field-pantry-dark.webp'),
      utility: require('../../assets/images/rooms/stencils/field-utility-dark.webp'),
      living: require('../../assets/images/rooms/stencils/field-living-dark.webp'),
    },
  },
  inkClay: {
    light: {
      kitchen: require('../../assets/images/rooms/stencils/inkClay-kitchen-light.webp'),
      pantry: require('../../assets/images/rooms/stencils/inkClay-pantry-light.webp'),
      utility: require('../../assets/images/rooms/stencils/inkClay-utility-light.webp'),
      living: require('../../assets/images/rooms/stencils/inkClay-living-light.webp'),
    },
    dark: {
      kitchen: require('../../assets/images/rooms/stencils/inkClay-kitchen-dark.webp'),
      pantry: require('../../assets/images/rooms/stencils/inkClay-pantry-dark.webp'),
      utility: require('../../assets/images/rooms/stencils/inkClay-utility-dark.webp'),
      living: require('../../assets/images/rooms/stencils/inkClay-living-dark.webp'),
    },
  },
  workshop: {
    light: {
      kitchen: require('../../assets/images/rooms/stencils/workshop-kitchen-light.webp'),
      pantry: require('../../assets/images/rooms/stencils/workshop-pantry-light.webp'),
      utility: require('../../assets/images/rooms/stencils/workshop-utility-light.webp'),
      living: require('../../assets/images/rooms/stencils/workshop-living-light.webp'),
    },
    dark: {
      kitchen: require('../../assets/images/rooms/stencils/workshop-kitchen-dark.webp'),
      pantry: require('../../assets/images/rooms/stencils/workshop-pantry-dark.webp'),
      utility: require('../../assets/images/rooms/stencils/workshop-utility-dark.webp'),
      living: require('../../assets/images/rooms/stencils/workshop-living-dark.webp'),
    },
  },
  lantern: {
    light: {
      kitchen: require('../../assets/images/rooms/stencils/lantern-kitchen-light.webp'),
      pantry: require('../../assets/images/rooms/stencils/lantern-pantry-light.webp'),
      utility: require('../../assets/images/rooms/stencils/lantern-utility-light.webp'),
      living: require('../../assets/images/rooms/stencils/lantern-living-light.webp'),
    },
    dark: {
      kitchen: require('../../assets/images/rooms/stencils/lantern-kitchen-dark.webp'),
      pantry: require('../../assets/images/rooms/stencils/lantern-pantry-dark.webp'),
      utility: require('../../assets/images/rooms/stencils/lantern-utility-dark.webp'),
      living: require('../../assets/images/rooms/stencils/lantern-living-dark.webp'),
    },
  },
};

/** The colours each scene is painted with: its wall from the top down, and its lamp's glow. The page under a room's scene takes these on. */
export const ROOM_WALLS: Record<ThemeName, Record<'light' | 'dark', Record<RoomId, { top: string; bottom: string; glow: string }>>> = {
  field: {
    light: {
      kitchen: { top: '#E9C9A0', bottom: '#F6E7CC', glow: '#FFF6E2' },
      pantry: { top: '#b7cbca', bottom: '#e0e8e8', glow: '#f4f7f7' },
      utility: { top: '#c3cbd6', bottom: '#e5e8ed', glow: '#f6f7f9' },
      living: { top: '#D9C3C6', bottom: '#F0E4E3', glow: '#FFF6F4' },
    },
    dark: {
      kitchen: { top: '#2A2219', bottom: '#4A3826', glow: '#E0A54C' },
      pantry: { top: '#111b19', bottom: '#243a36', glow: '#79C2B4' },
      utility: { top: '#16191e', bottom: '#2f3640', glow: '#9DB4D6' },
      living: { top: '#241B1E', bottom: '#43313A', glow: '#D58E9E' },
    },
  },
  inkClay: {
    light: {
      kitchen: { top: '#e2c0c0', bottom: '#f2e3e4', glow: '#faf5f5' },
      pantry: { top: '#B9CAD0', bottom: '#E3EBEC', glow: '#F6FAFB' },
      utility: { top: '#E3CC9C', bottom: '#F3E8CF', glow: '#FFF8E6' },
      living: { top: '#d1c3ce', bottom: '#ebe5ea', glow: '#f8f6f7' },
    },
    dark: {
      kitchen: { top: '#221314', bottom: '#48282c', glow: '#F08591' },
      pantry: { top: '#141E24', bottom: '#25404A', glow: '#7FB5C2' },
      utility: { top: '#20180d', bottom: '#45321c', glow: '#E6A85C' },
      living: { top: '#1c161b', bottom: '#3c2f3a', glow: '#C99BC0' },
    },
  },
  workshop: {
    light: {
      kitchen: { top: '#e0bcc5', bottom: '#f1e2e6', glow: '#faf5f6' },
      pantry: { top: '#bccfc9', bottom: '#e2eae7', glow: '#f5f8f7' },
      utility: { top: '#c6ccd4', bottom: '#e6e9ec', glow: '#f6f7f8' },
      living: { top: '#d0c4cd', bottom: '#eae5e9', glow: '#f8f6f7' },
    },
    dark: {
      kitchen: { top: '#211318', bottom: '#472832', glow: '#EE86A8' },
      pantry: { top: '#121b17', bottom: '#263b31', glow: '#7DC4A4' },
      utility: { top: '#181a1d', bottom: '#33383d', glow: '#A9B9CC' },
      living: { top: '#1d171c', bottom: '#3f323b', glow: '#D2A6C6' },
    },
  },
  lantern: {
    light: {
      kitchen: { top: '#F59A6A', bottom: '#FFD29C', glow: '#FFF1C2' },
      pantry: { top: '#4FC2A6', bottom: '#B5EFD6', glow: '#F2FFF6' },
      utility: { top: '#E9A93A', bottom: '#FFE2A0', glow: '#FFF6D8' },
      living: { top: '#6E97F0', bottom: '#C4D7FF', glow: '#F4F8FF' },
    },
    dark: {
      kitchen: { top: '#24123A', bottom: '#5A2146', glow: '#FF8A3D' },
      pantry: { top: '#0B2233', bottom: '#124A4C', glow: '#4FE0BC' },
      utility: { top: '#21160A', bottom: '#4E3412', glow: '#FFC24A' },
      living: { top: '#0F1640', bottom: '#26387E', glow: '#7FA8FF' },
    },
  },
};
