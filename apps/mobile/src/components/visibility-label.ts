import type { Visibility } from '@homefarer/shared';

export function visibilityLabel(visibility: Visibility, householdName?: string): string {
  switch (visibility) {
    case 'private':
      return 'Only you';
    case 'household':
      return householdName ? `Shared with ${householdName}` : 'Shared with household';
    case 'members':
      return 'Shared with some people';
  }
}
