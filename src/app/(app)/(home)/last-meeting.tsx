import type { LastMeeting } from '@/domain/home';

export function LastMeetingBlock({ lastMeeting }: { lastMeeting: LastMeeting }) {
  void lastMeeting;
  return null;
}
