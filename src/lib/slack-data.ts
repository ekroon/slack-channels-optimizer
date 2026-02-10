import type { SlackClient } from "./slack-client.js";
import type { SlackChannel, SlackSection, ChannelInfo } from "./types.js";

interface BootChannel {
  id: string;
  name: string;
  is_channel: boolean;
  is_private: boolean;
  is_archived: boolean;
  is_im: boolean;
  is_mpim: boolean;
  purpose: { value: string };
  topic: { value: string };
}

interface CountsChannel {
  id: string;
  last_read: string;
  latest: string;
  has_unreads: boolean;
  mention_count: number;
}

interface SectionData {
  channel_section_id: string;
  name: string;
  type: string;
  emoji: string;
  next_channel_section_id: string;
  channel_ids_page: {
    channel_ids: string[];
    count: number;
  };
}

/** Fetch channels, last_read, and sections using Enterprise Grid-compatible endpoints */
export async function buildChannelInfoList(
  client: SlackClient,
  opts?: { includeMembers?: boolean }
): Promise<ChannelInfo[]> {
  // Parallel fetch: boot data, counts, and sections
  const [bootData, countsData, sections] = await Promise.all([
    client.callJson("client.userBoot", {}),
    client.callJson("client.counts", {}),
    fetchSections(client),
  ]);

  const bootChannels = (bootData.channels as unknown as BootChannel[]) ?? [];
  const countsChannels = (countsData.channels as unknown as CountsChannel[]) ?? [];

  // Build lookups
  const countsMap = new Map(countsChannels.map((c) => [c.id, c]));

  const sectionByChannel = new Map<string, { name: string; id: string }>();
  for (const section of sections) {
    const channelIds = section.channel_ids ?? [];
    for (const cid of channelIds) {
      sectionByChannel.set(cid, { name: section.name, id: section.id });
    }
  }

  // Filter to actual channels (not IMs/MPIMs)
  const channels = bootChannels.filter(
    (ch) => (ch.is_channel || ch.is_private) && !ch.is_im && !ch.is_mpim
  );

  let memberCounts: Map<string, number> | undefined;
  if (opts?.includeMembers) {
    memberCounts = await fetchMemberCounts(client, channels.map((c) => c.id));
  }

  return channels.map((ch) => {
    const counts = countsMap.get(ch.id);
    const sec = sectionByChannel.get(ch.id);

    return {
      id: ch.id,
      name: ch.name,
      isPrivate: ch.is_private,
      isArchived: ch.is_archived,
      memberCount: memberCounts?.get(ch.id) ?? 0,
      purpose: ch.purpose?.value ?? "",
      topic: ch.topic?.value ?? "",
      lastRead: counts?.last_read ?? null,
      hasUnreads: counts?.has_unreads ?? false,
      section: sec?.name ?? null,
      sectionId: sec?.id ?? null,
    };
  });
}

export async function fetchSections(client: SlackClient): Promise<SlackSection[]> {
  try {
    const res = await client.callJson("users.channelSections.list");
    const raw = (res.channel_sections as unknown as SectionData[]) ?? [];
    return raw.map((s) => ({
      id: s.channel_section_id,
      name: s.name,
      type: s.type,
      emoji: s.emoji,
      channel_ids: s.channel_ids_page?.channel_ids ?? [],
      channelCount: s.channel_ids_page?.count ?? 0,
    }));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`Warning: Could not fetch sidebar sections: ${msg}`);
    return [];
  }
}

export async function createSection(
  client: SlackClient,
  name: string,
  emoji?: string
): Promise<SlackSection> {
  const params: Record<string, unknown> = { name };
  if (emoji) params.emoji = emoji;
  const res = await client.call("users.channelSections.create", params);
  const raw = res.channel_section as unknown as SectionData;
  if (!raw) {
    // Fallback: response may just have channel_section_id
    return {
      id: (res.channel_section_id as string) ?? "",
      name,
      type: "standard",
      channel_ids: [],
      channelCount: 0,
    };
  }
  return {
    id: raw.channel_section_id,
    name: raw.name,
    type: raw.type,
    channel_ids: raw.channel_ids_page?.channel_ids ?? [],
    channelCount: raw.channel_ids_page?.count ?? 0,
  };
}

export async function assignChannelsToSection(
  client: SlackClient,
  sectionId: string,
  channelIds: string[],
  removeFromSectionId?: string
): Promise<void> {
  const insert = [{ channel_section_id: sectionId, channel_ids: channelIds }];
  const remove = removeFromSectionId
    ? [{ channel_section_id: removeFromSectionId, channel_ids: channelIds }]
    : [];
  await client.call("users.channelSections.channels.bulkUpdate", {
    insert: JSON.stringify(insert),
    remove: JSON.stringify(remove),
  });
}

/** Fetch member counts via conversations.info (batched with concurrency) */
async function fetchMemberCounts(
  client: SlackClient,
  channelIds: string[],
  concurrency = 5
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  const queue = [...channelIds];

  async function worker() {
    while (queue.length > 0) {
      const id = queue.shift()!;
      try {
        const res = await client.call("conversations.info", {
          channel: id,
          include_num_members: "true",
        });
        const ch = res.channel as Record<string, unknown> | undefined;
        if (ch?.num_members) {
          result.set(id, ch.num_members as number);
        }
      } catch {
        // Skip failures silently
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, () => worker());
  await Promise.all(workers);
  return result;
}
