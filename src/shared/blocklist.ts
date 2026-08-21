export const DEFAULT_BLOCKLIST: string[] = [
  // social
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
  // video & streaming
  'youtube.com',
  'youtu.be',
  'netflix.com',
  'twitch.tv',
  'hulu.com',
  'primevideo.com',
  'disneyplus.com',
  'vimeo.com',
  'dailymotion.com',
  // news & discussion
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
  // gaming
  'roblox.com',
  'steampowered.com',
  'epicgames.com',
  'chess.com',
  'lichess.org',
  'poki.com',
  'crazygames.com',
  'miniclip.com',
  // chat that can wait
  'discord.com',
  'slack.com',
  'whatsapp.com',
  'telegram.org',
];

export function normalizeDomains(input: string[]): string[] {
  const seen = new Set<string>();
  for (const raw of input) {
    let domain = raw.trim().toLowerCase();
    domain = domain.replace(/^[a-z]+:\/\//, '');
    domain = domain.replace(/^www\./, '');
    domain = domain.split('/')[0].split('?')[0];
    domain = domain.replace(/\.$/, '');
    if (domain === '' || !domain.includes('.')) continue;
    if (!/^[a-z0-9*.-]+$/.test(domain)) continue;
    seen.add(domain);
  }
  return [...seen];
}
