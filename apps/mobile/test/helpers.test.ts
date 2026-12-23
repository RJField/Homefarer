import { askText, normalizePhone, suggestedQuestion } from '@homefarer/shared';
import { describe, expect, it } from 'vitest';

import { helperLabel } from '../src/lib/helpers';

describe('who was asked to help, on the event', () => {
  it('says how it stands in a few words', () => {
    const ruth = { name: 'Ruth Hale', outdated: false };
    expect(helperLabel({ ...ruth, status: 'waiting' })).toBe('asked Ruth');
    expect(helperLabel({ ...ruth, status: 'yes' })).toBe('Ruth said yes');
    expect(helperLabel({ ...ruth, status: 'no' })).toBe("Ruth can't");
    expect(helperLabel({ ...ruth, status: 'yes', outdated: true })).toBe('Ruth has the old time');
    expect(helperLabel({ ...ruth, status: 'cancelled' })).toBeNull();
  });
});

describe('the text before it goes', () => {
  it('starts from the event, and introduces Homefarer the first time only', () => {
    const question = suggestedQuestion({ title: 'School pick-up', day: '2027-01-14', startTime: '15:15', location: 'Hillside Primary' });
    expect(question).toBe('Could you help with "School pick-up" on Thursday 14 January at 15:15, at Hillside Primary?');
    const text = { contact: 'Ruth Hale', asker: 'Robin Field', household: 'Field family', question: 'Free on Thursday?' };
    expect(askText({ ...text, introduce: true })).toContain('the household app Robin uses (Field family). Free on Thursday?');
    expect(askText({ ...text, introduce: false })).toBe('Hi Ruth, Homefarer here for Robin. Free on Thursday? Please reply YES or NO, or in your own words.');
  });

  it('takes numbers however they are written, with a country code', () => {
    expect(normalizePhone('+44 7700 900-123')).toBe('+447700900123');
    expect(normalizePhone('0049 (151) 23456789')).toBe('+4915123456789');
    expect(normalizePhone('07700 900123')).toBeNull();
  });
});
