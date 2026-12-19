import type { HomeScene, RoomStyle, SceneMoment, ScenePlace } from '@homefarer/shared';

import type { RoomId, ThemeName } from '@/constants/theme';

/** Each room's scene, painted for every theme in light and dark: 600 by 200 drawn at three times, with the figures in the middle third. */
export const ROOM_SCENES: Record<ThemeName, Record<'light' | 'dark', Record<RoomId, number>>> = {
  heather: {
    light: {
      kitchen: require('../../assets/images/rooms/heather-kitchen-light.webp'),
      pantry: require('../../assets/images/rooms/heather-pantry-light.webp'),
      utility: require('../../assets/images/rooms/heather-utility-light.webp'),
      living: require('../../assets/images/rooms/heather-living-light.webp'),
    },
    dark: {
      kitchen: require('../../assets/images/rooms/heather-kitchen-dark.webp'),
      pantry: require('../../assets/images/rooms/heather-pantry-dark.webp'),
      utility: require('../../assets/images/rooms/heather-utility-dark.webp'),
      living: require('../../assets/images/rooms/heather-living-dark.webp'),
    },
  },
  claret: {
    light: {
      kitchen: require('../../assets/images/rooms/claret-kitchen-light.webp'),
      pantry: require('../../assets/images/rooms/claret-pantry-light.webp'),
      utility: require('../../assets/images/rooms/claret-utility-light.webp'),
      living: require('../../assets/images/rooms/claret-living-light.webp'),
    },
    dark: {
      kitchen: require('../../assets/images/rooms/claret-kitchen-dark.webp'),
      pantry: require('../../assets/images/rooms/claret-pantry-dark.webp'),
      utility: require('../../assets/images/rooms/claret-utility-dark.webp'),
      living: require('../../assets/images/rooms/claret-living-dark.webp'),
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
    heather: {
      light: {
        kitchen: require('../../assets/images/rooms/cosy/heather-kitchen-light.webp'),
        pantry: require('../../assets/images/rooms/cosy/heather-pantry-light.webp'),
        utility: require('../../assets/images/rooms/cosy/heather-utility-light.webp'),
        living: require('../../assets/images/rooms/cosy/heather-living-light.webp'),
      },
      dark: {
        kitchen: require('../../assets/images/rooms/cosy/heather-kitchen-dark.webp'),
        pantry: require('../../assets/images/rooms/cosy/heather-pantry-dark.webp'),
        utility: require('../../assets/images/rooms/cosy/heather-utility-dark.webp'),
        living: require('../../assets/images/rooms/cosy/heather-living-dark.webp'),
      },
    },
    claret: {
      light: {
        kitchen: require('../../assets/images/rooms/cosy/claret-kitchen-light.webp'),
        pantry: require('../../assets/images/rooms/cosy/claret-pantry-light.webp'),
        utility: require('../../assets/images/rooms/cosy/claret-utility-light.webp'),
        living: require('../../assets/images/rooms/cosy/claret-living-light.webp'),
      },
      dark: {
        kitchen: require('../../assets/images/rooms/cosy/claret-kitchen-dark.webp'),
        pantry: require('../../assets/images/rooms/cosy/claret-pantry-dark.webp'),
        utility: require('../../assets/images/rooms/cosy/claret-utility-dark.webp'),
        living: require('../../assets/images/rooms/cosy/claret-living-dark.webp'),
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
    heather: {
      light: {
        kitchen: require('../../assets/images/rooms/busy/heather-kitchen-light.webp'),
        pantry: require('../../assets/images/rooms/busy/heather-pantry-light.webp'),
        utility: require('../../assets/images/rooms/busy/heather-utility-light.webp'),
        living: require('../../assets/images/rooms/busy/heather-living-light.webp'),
      },
      dark: {
        kitchen: require('../../assets/images/rooms/busy/heather-kitchen-dark.webp'),
        pantry: require('../../assets/images/rooms/busy/heather-pantry-dark.webp'),
        utility: require('../../assets/images/rooms/busy/heather-utility-dark.webp'),
        living: require('../../assets/images/rooms/busy/heather-living-dark.webp'),
      },
    },
    claret: {
      light: {
        kitchen: require('../../assets/images/rooms/busy/claret-kitchen-light.webp'),
        pantry: require('../../assets/images/rooms/busy/claret-pantry-light.webp'),
        utility: require('../../assets/images/rooms/busy/claret-utility-light.webp'),
        living: require('../../assets/images/rooms/busy/claret-living-light.webp'),
      },
      dark: {
        kitchen: require('../../assets/images/rooms/busy/claret-kitchen-dark.webp'),
        pantry: require('../../assets/images/rooms/busy/claret-pantry-dark.webp'),
        utility: require('../../assets/images/rooms/busy/claret-utility-dark.webp'),
        living: require('../../assets/images/rooms/busy/claret-living-dark.webp'),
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
    heather: {
      light: {
        kitchen: require('../../assets/images/rooms/tidy/heather-kitchen-light.webp'),
        pantry: require('../../assets/images/rooms/tidy/heather-pantry-light.webp'),
        utility: require('../../assets/images/rooms/tidy/heather-utility-light.webp'),
        living: require('../../assets/images/rooms/tidy/heather-living-light.webp'),
      },
      dark: {
        kitchen: require('../../assets/images/rooms/tidy/heather-kitchen-dark.webp'),
        pantry: require('../../assets/images/rooms/tidy/heather-pantry-dark.webp'),
        utility: require('../../assets/images/rooms/tidy/heather-utility-dark.webp'),
        living: require('../../assets/images/rooms/tidy/heather-living-dark.webp'),
      },
    },
    claret: {
      light: {
        kitchen: require('../../assets/images/rooms/tidy/claret-kitchen-light.webp'),
        pantry: require('../../assets/images/rooms/tidy/claret-pantry-light.webp'),
        utility: require('../../assets/images/rooms/tidy/claret-utility-light.webp'),
        living: require('../../assets/images/rooms/tidy/claret-living-light.webp'),
      },
      dark: {
        kitchen: require('../../assets/images/rooms/tidy/claret-kitchen-dark.webp'),
        pantry: require('../../assets/images/rooms/tidy/claret-pantry-dark.webp'),
        utility: require('../../assets/images/rooms/tidy/claret-utility-dark.webp'),
        living: require('../../assets/images/rooms/tidy/claret-living-dark.webp'),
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
  heather: {
    light: {
      hallway: require('../../assets/images/scenes/places/heather-hallway-light.webp'),
      dining: require('../../assets/images/scenes/places/heather-dining-light.webp'),
      garden: require('../../assets/images/scenes/places/heather-garden-light.webp'),
      market: require('../../assets/images/scenes/places/heather-market-light.webp'),
      study: require('../../assets/images/scenes/places/heather-study-light.webp'),
      bedroom: require('../../assets/images/scenes/places/heather-bedroom-light.webp'),
    },
    dark: {
      hallway: require('../../assets/images/scenes/places/heather-hallway-dark.webp'),
      dining: require('../../assets/images/scenes/places/heather-dining-dark.webp'),
      garden: require('../../assets/images/scenes/places/heather-garden-dark.webp'),
      market: require('../../assets/images/scenes/places/heather-market-dark.webp'),
      study: require('../../assets/images/scenes/places/heather-study-dark.webp'),
      bedroom: require('../../assets/images/scenes/places/heather-bedroom-dark.webp'),
    },
  },
  claret: {
    light: {
      hallway: require('../../assets/images/scenes/places/claret-hallway-light.webp'),
      dining: require('../../assets/images/scenes/places/claret-dining-light.webp'),
      garden: require('../../assets/images/scenes/places/claret-garden-light.webp'),
      market: require('../../assets/images/scenes/places/claret-market-light.webp'),
      study: require('../../assets/images/scenes/places/claret-study-light.webp'),
      bedroom: require('../../assets/images/scenes/places/claret-bedroom-light.webp'),
    },
    dark: {
      hallway: require('../../assets/images/scenes/places/claret-hallway-dark.webp'),
      dining: require('../../assets/images/scenes/places/claret-dining-dark.webp'),
      garden: require('../../assets/images/scenes/places/claret-garden-dark.webp'),
      market: require('../../assets/images/scenes/places/claret-market-dark.webp'),
      study: require('../../assets/images/scenes/places/claret-study-dark.webp'),
      bedroom: require('../../assets/images/scenes/places/claret-bedroom-dark.webp'),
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

/** The dressing room behind the avatar editor, in every theme: 600 by 200 like the rooms, with the middle left clear for whoever is being dressed. */
export const DRESSING_SCENES: Record<ThemeName, Record<'light' | 'dark', number>> = {
  heather: {
    light: require('../../assets/images/scenes/dressing/heather-light.webp'),
    dark: require('../../assets/images/scenes/dressing/heather-dark.webp'),
  },
  claret: {
    light: require('../../assets/images/scenes/dressing/claret-light.webp'),
    dark: require('../../assets/images/scenes/dressing/claret-dark.webp'),
  },
  inkClay: {
    light: require('../../assets/images/scenes/dressing/inkClay-light.webp'),
    dark: require('../../assets/images/scenes/dressing/inkClay-dark.webp'),
  },
  workshop: {
    light: require('../../assets/images/scenes/dressing/workshop-light.webp'),
    dark: require('../../assets/images/scenes/dressing/workshop-dark.webp'),
  },
  lantern: {
    light: require('../../assets/images/scenes/dressing/lantern-light.webp'),
    dark: require('../../assets/images/scenes/dressing/lantern-dark.webp'),
  },
};

/** The colours each extra place is painted with, like `ROOM_WALLS`: worked out by `placeWall` in `scripts/scenes/paint.ts`. */
export const PLACE_WALLS: Record<ThemeName, Record<'light' | 'dark', Record<ScenePlace, { top: string; bottom: string; glow: string }>>> = {
  heather: {
    light: {
      hallway: { top: '#cdc4a9', bottom: '#e9ddc7', glow: '#f7ead6' },
      dining: { top: '#dabda5', bottom: '#efdac5', glow: '#f9e9d5' },
      garden: { top: '#c6c8a9', bottom: '#e6dfc7', glow: '#f6ebd6' },
      market: { top: '#dac4a2', bottom: '#efddc4', glow: '#f9ead5' },
      study: { top: '#c5bdba', bottom: '#e6dace', glow: '#f6e9d8' },
      bedroom: { top: '#c9b8b6', bottom: '#e7d8cd', glow: '#f7e8d8' },
    },
    dark: {
      hallway: { top: '#2a2419', bottom: '#43402c', glow: '#cab771' },
      dining: { top: '#301f15', bottom: '#513525', glow: '#e6a163' },
      garden: { top: '#252519', bottom: '#39422c', glow: '#b6ba71' },
      market: { top: '#302413', bottom: '#503e1f', glow: '#e5b358' },
      study: { top: '#252023', bottom: '#393843', glow: '#b6a59f' },
      bedroom: { top: '#281f23', bottom: '#403443', glow: '#c49e9f' },
    },
  },
  claret: {
    light: {
      hallway: { top: '#ccc2a9', bottom: '#e9ddc7', glow: '#f7ead6' },
      dining: { top: '#d9bba5', bottom: '#eed9c5', glow: '#f9e9d5' },
      garden: { top: '#c5c6a9', bottom: '#e6dec7', glow: '#f6ead6' },
      market: { top: '#d9c2a2', bottom: '#eedcc4', glow: '#f9ead5' },
      study: { top: '#c4bbba', bottom: '#e5d9ce', glow: '#f6e9d8' },
      bedroom: { top: '#c8b6b7', bottom: '#e7d7cd', glow: '#f6e8d8' },
    },
    dark: {
      hallway: { top: '#2a2419', bottom: '#423f2c', glow: '#c9b472' },
      dining: { top: '#301f16', bottom: '#503425', glow: '#e59f64' },
      garden: { top: '#252519', bottom: '#38412c', glow: '#b5b872' },
      market: { top: '#302313', bottom: '#503d1f', glow: '#e4b158' },
      study: { top: '#252023', bottom: '#383643', glow: '#b5a39f' },
      bedroom: { top: '#281e23', bottom: '#3f3343', glow: '#c39c9f' },
    },
  },
  inkClay: {
    light: {
      hallway: { top: '#cbcdc3', bottom: '#e8e9e5', glow: '#f7f7f6' },
      dining: { top: '#d8c6be', bottom: '#eee6e3', glow: '#f9f6f5' },
      garden: { top: '#c4d1c3', bottom: '#e5ebe5', glow: '#f6f8f6' },
      market: { top: '#d8cdbb', bottom: '#eee9e1', glow: '#f9f7f4' },
      study: { top: '#c3c6d3', bottom: '#e5e6ec', glow: '#f6f6f8' },
      bedroom: { top: '#c7c1d0', bottom: '#e7e4eb', glow: '#f6f5f8' },
    },
    dark: {
      hallway: { top: '#181a13', bottom: '#343828', glow: '#acb986' },
      dining: { top: '#1f1510', bottom: '#412d21', glow: '#da956f' },
      garden: { top: '#131b13', bottom: '#2a3928', glow: '#8bbf86' },
      market: { top: '#1e190d', bottom: '#41361c', glow: '#d9b35c' },
      study: { top: '#13161d', bottom: '#2a2f3f', glow: '#8b9cd1' },
      bedroom: { top: '#17141d', bottom: '#312c3f', glow: '#a291d1' },
    },
  },
  workshop: {
    light: {
      hallway: { top: '#cacfc3', bottom: '#e8eae5', glow: '#f7f8f6' },
      dining: { top: '#d6c8bf', bottom: '#ede7e3', glow: '#f9f6f5' },
      garden: { top: '#c3d3c3', bottom: '#e5ece5', glow: '#f6f8f6' },
      market: { top: '#d6cfbc', bottom: '#edeae2', glow: '#f9f7f5' },
      study: { top: '#c1c8d4', bottom: '#e4e7ec', glow: '#f5f6f8' },
      bedroom: { top: '#c5c2d1', bottom: '#e6e4eb', glow: '#f6f6f8' },
    },
    dark: {
      hallway: { top: '#181a13', bottom: '#333829', glow: '#a9bc88' },
      dining: { top: '#1e1510', bottom: '#402e22', glow: '#d69871' },
      garden: { top: '#131b13', bottom: '#293a29', glow: '#87c288' },
      market: { top: '#1e190d', bottom: '#40371c', glow: '#d5b65e' },
      study: { top: '#13161e', bottom: '#293040', glow: '#879fd4' },
      bedroom: { top: '#16151e', bottom: '#2f2c40', glow: '#9e94d4' },
    },
  },
  lantern: {
    light: {
      hallway: { top: '#9CC25A', bottom: '#DDF2A8', glow: '#f5fbe5' },
      dining: { top: '#F0886A', bottom: '#FFD0B0', glow: '#fff1e7' },
      garden: { top: '#5CC86A', bottom: '#C8F5C0', glow: '#effcec' },
      market: { top: '#F2C23A', bottom: '#FFEBA8', glow: '#fff9e5' },
      study: { top: '#5A8AF0', bottom: '#BFD4FF', glow: '#ecf2ff' },
      bedroom: { top: '#9A7AF0', bottom: '#DCCFFF', glow: '#f5f1ff' },
    },
    dark: {
      hallway: { top: '#14240E', bottom: '#2F4A1C', glow: '#C8F27A' },
      dining: { top: '#2A0F14', bottom: '#5E2430', glow: '#FF9A6A' },
      garden: { top: '#0A2412', bottom: '#164A26', glow: '#7AF2A0' },
      market: { top: '#261C06', bottom: '#574012', glow: '#FFD25A' },
      study: { top: '#0E1638', bottom: '#22357A', glow: '#8AB0FF' },
      bedroom: { top: '#140C33', bottom: '#33206E', glow: '#B89BFF' },
    },
  },
};

/** Anywhere a scene can be set: one of the four rooms, or one of the extra places (see `HomeScene`). */
export type SceneSpot = RoomId | HomeScene;

export const isPlace = (spot: SceneSpot): spot is ScenePlace => spot in PLACE_WALLS.heather.light;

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
  heather: {
    light: {
      kitchen: require('../../assets/images/rooms/stencils/heather-kitchen-light.webp'),
      pantry: require('../../assets/images/rooms/stencils/heather-pantry-light.webp'),
      utility: require('../../assets/images/rooms/stencils/heather-utility-light.webp'),
      living: require('../../assets/images/rooms/stencils/heather-living-light.webp'),
    },
    dark: {
      kitchen: require('../../assets/images/rooms/stencils/heather-kitchen-dark.webp'),
      pantry: require('../../assets/images/rooms/stencils/heather-pantry-dark.webp'),
      utility: require('../../assets/images/rooms/stencils/heather-utility-dark.webp'),
      living: require('../../assets/images/rooms/stencils/heather-living-dark.webp'),
    },
  },
  claret: {
    light: {
      kitchen: require('../../assets/images/rooms/stencils/claret-kitchen-light.webp'),
      pantry: require('../../assets/images/rooms/stencils/claret-pantry-light.webp'),
      utility: require('../../assets/images/rooms/stencils/claret-utility-light.webp'),
      living: require('../../assets/images/rooms/stencils/claret-living-light.webp'),
    },
    dark: {
      kitchen: require('../../assets/images/rooms/stencils/claret-kitchen-dark.webp'),
      pantry: require('../../assets/images/rooms/stencils/claret-pantry-dark.webp'),
      utility: require('../../assets/images/rooms/stencils/claret-utility-dark.webp'),
      living: require('../../assets/images/rooms/stencils/claret-living-dark.webp'),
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
  heather: {
    light: {
      kitchen: { top: '#dfba9d', bottom: '#f1d9c2', glow: '#fae8d4' },
      pantry: { top: '#c7c2a1', bottom: '#e6dcc3', glow: '#f6ead4' },
      utility: { top: '#bcc1b3', bottom: '#e2dccb', glow: '#f5ead7' },
      living: { top: '#cab9c0', bottom: '#e8d8d1', glow: '#f7e8d9' },
    },
    dark: {
      kitchen: { top: '#332115', bottom: '#573824', glow: '#f2a762' },
      pantry: { top: '#2c2718', bottom: '#47452a', glow: '#d3c16e' },
      utility: { top: '#232521', bottom: '#35433d', glow: '#afbc94' },
      living: { top: '#2c2227', bottom: '#483b4b', glow: '#d5acb0' },
    },
  },
  claret: {
    light: {
      kitchen: { top: '#dbbc9d', bottom: '#efdac1', glow: '#f9e9d4' },
      pantry: { top: '#c1c1a4', bottom: '#e4dcc5', glow: '#f5ead5' },
      utility: { top: '#c0bfbb', bottom: '#e4dbcf', glow: '#f5e9d9' },
      living: { top: '#d4c19b', bottom: '#ecdcc1', glow: '#f8e9d4' },
    },
    dark: {
      kitchen: { top: '#332116', bottom: '#563825', glow: '#f0a764' },
      pantry: { top: '#29261a', bottom: '#40452f', glow: '#c6c078' },
      utility: { top: '#272425', bottom: '#3d4046', glow: '#bfb6a5' },
      living: { top: '#312514', bottom: '#524121', glow: '#e8b95c' },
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
