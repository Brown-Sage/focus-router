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
