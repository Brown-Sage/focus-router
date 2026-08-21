import { normalizeDomains } from './domain-utils';

export { normalizeDomains };

export interface BlocklistCategory {
  id: string;
  label: string;
  domains: string[];
}

export const BLOCKLIST_CATEGORIES: BlocklistCategory[] = [
  {
    id: 'social',
    label: 'Social',
    domains: [
      'reddit.com',
      'x.com',
      'twitter.com',
      'instagram.com',
      'facebook.com',
      'tiktok.com',
      'snapchat.com',
      'threads.net',
      'linkedin.com',
      'pinterest.com',
      'tumblr.com',
      'mastodon.social',
      'quora.com',
      '9gag.com',
      'imgur.com',
    ],
  },
  {
    id: 'video',
    label: 'Video & streaming',
    domains: [
      'youtube.com',
      'youtu.be',
      'netflix.com',
      'twitch.tv',
      'hulu.com',
      'primevideo.com',
      'disneyplus.com',
      'vimeo.com',
      'dailymotion.com',
    ],
  },
  {
    id: 'news',
    label: 'News & discussion',
    domains: [
      'cnn.com',
      'nytimes.com',
      'bbc.com',
      'bbc.co.uk',
      'theguardian.com',
      'washingtonpost.com',
      'foxnews.com',
      'news.ycombinator.com',
      'bloomberg.com',
      'reuters.com',
      'buzzfeed.com',
      'medium.com',
      'espn.com',
    ],
  },
  {
    id: 'gaming',
    label: 'Gaming',
    domains: [
      'roblox.com',
      'steampowered.com',
      'epicgames.com',
      'chess.com',
      'lichess.org',
      'poki.com',
      'crazygames.com',
      'miniclip.com',
    ],
  },
  {
    id: 'chat',
    label: 'Chat that can wait',
    domains: ['discord.com', 'slack.com', 'whatsapp.com', 'telegram.org'],
  },
];

export const ALL_PRESET_DOMAINS: string[] = BLOCKLIST_CATEGORIES.flatMap(
  (c) => c.domains,
);

// Encrypted-DNS resolvers used by browsers to bypass local DNS ("Secure DNS").
// Blocking their hostnames during sessions forces the browser back to system DNS.
export const DOH_DOMAINS: string[] = [
  'mozilla.cloudflare-dns.com',
  'cloudflare-dns.com',
  'chrome.cloudflare-dns.com',
  'security.cloudflare-dns.com',
  'family.cloudflare-dns.com',
  'dns.google',
  'dns.quad9.net',
  'dns9.quad9.net',
  'dns11.quad9.net',
  'dns.adguard.com',
  'dns-family.adguard.com',
  'unfiltered.adguard-dns.com',
  'doh.opendns.com',
  'use-application-dns.net',
  'doh.mullvad.net',
  'dns.sb',
  'doh.dns0.eu',
  'doh.cleanbrowsing.org',
];

export function buildSessionPatterns(
  disabledPresets: Iterable<string>,
  customDomains: Iterable<string>,
): string[] {
  const disabled = new Set(disabledPresets);
  const patterns = ALL_PRESET_DOMAINS.filter((d) => !disabled.has(d));
  patterns.push(...normalizeDomains([...customDomains]));
  patterns.push(...DOH_DOMAINS);
  return patterns;
}

export function isValidDomainFormat(domain: string): boolean {
  return /^[a-z0-9*]([a-z0-9*.-]*[a-z0-9*])?$/.test(domain) && domain.includes('.');
}
