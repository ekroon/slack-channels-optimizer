export interface SlackChannel {
  id: string;
  name: string;
  is_channel: boolean;
  is_group: boolean;
  is_im: boolean;
  is_mpim: boolean;
  is_private: boolean;
  is_archived: boolean;
  is_member: boolean;
  num_members: number;
  purpose: { value: string };
  topic: { value: string };
  last_read?: string;
}

export interface SlackSection {
  id: string;
  name: string;
  type?: string;
  emoji?: string;
  channel_ids: string[];
  channelCount: number;
}

export interface ChannelInfo {
  id: string;
  name: string;
  isPrivate: boolean;
  isArchived: boolean;
  memberCount: number;
  purpose: string;
  topic: string;
  lastRead: string | null;
  hasUnreads: boolean;
  section: string | null;
  sectionId: string | null;
}
