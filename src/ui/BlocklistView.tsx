import { useCallback, useEffect, useState } from 'react';
import {
  BLOCKLIST_CATEGORIES,
  isValidDomainFormat,
} from '../shared/blocklist';
import type { BlocklistState } from '../shared/types';

const MAX_IMPORT = 500;

export default function BlocklistView() {
  const [state, setState] = useState<BlocklistState | null>(null);
  const [newDomain, setNewDomain] = useState('');
  const [message, setMessage] = useState('');
  const [importMsg, setImportMsg] = useState('');

  const refresh = useCallback(() => {
    window.api.getBlocklist().then(setState);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  if (state === null) {
    return <div className="loading">◎</div>;
  }

  const allowMode = state.mode === 'allow';

  const togglePreset = (domain: string, enabled: boolean) => {
    setState((prev) =>
      prev === null ? prev : { ...prev, presets: { ...prev.presets, [domain]: enabled } },
    );
    void window.api.setPresetEnabled(domain, enabled);
  };

  const setMode = (mode: 'block' | 'allow') => {
    setState((prev) => (prev === null ? prev : { ...prev, mode }));
    void window.api.setSessionMode(mode);
  };

  const addCustom = async () => {
    setMessage('');
    const result = await window.api.addCustomDomain(newDomain);
    if (result.ok) {
      setNewDomain('');
      refresh();
    } else {
      setMessage(result.error ?? 'failed');
    }
  };

  const removeCustom = (domain: string) => {
    setState((prev) =>
      prev === null ? prev : { ...prev, custom: prev.custom.filter((d) => d !== domain) },
    );
    void window.api.removeCustomDomain(domain);
  };

  const importHostsFile = async (file: File): Promise<void> => {
    const text = await file.text();
    const candidates = new Set<string>();
    for (const line of text.split('\n')) {
      const hash = line.indexOf('#');
      const clean = (hash >= 0 ? line.slice(0, hash) : line).trim();
      if (clean.length === 0) continue;
      const token = clean.split(/\s+/)[0].toLowerCase();
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(token)) continue; // skip IPs
      if (!isValidDomainFormat(token)) continue;
      candidates.add(token);
    }
    let added = 0;
    let skipped = 0;
    for (const domain of candidates) {
      if (added >= MAX_IMPORT) {
        skipped += candidates.size - added - skipped > 0 ? candidates.size - added - skipped : 0;
        break;
      }
      if (state.custom.includes(domain)) {
        skipped++;
        continue;
      }
      const result = await window.api.addCustomDomain(domain);
      if (result.ok) added++;
      else skipped++;
    }
    refresh();
    setImportMsg(
      `Imported ${added} domain${added === 1 ? '' : 's'}` +
        (skipped > 0 ? ` · skipped ${skipped}` : '') +
        (candidates.size > MAX_IMPORT ? ` · capped at ${MAX_IMPORT}` : ''),
    );
  };

  return (
    <section className="blocklist-view">
      <div className="mode-block">
        <div className="view-switcher mode-seg">
          <button
            className={!allowMode ? 'active' : ''}
            onClick={() => setMode('block')}
          >
            Blacklist
          </button>
          <button
            className={allowMode ? 'active' : ''}
            onClick={() => setMode('allow')}
          >
            Deep focus
          </button>
        </div>
        <p className="hint">
          {allowMode
            ? 'Deep focus: during sessions only your allowed sites resolve — everything else is blackholed.'
            : 'Chosen categories are blocked during focus sessions.'}
        </p>
      </div>

      <div className="card">
        <h2>{allowMode ? 'Allowed sites' : 'Add a site'}</h2>
        <div className="add-row">
          <input
            type="text"
            placeholder="example.com"
            value={newDomain}
            onChange={(e) => setNewDomain(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void addCustom();
            }}
          />
          <button className="btn primary small" onClick={() => void addCustom()}>
            {allowMode ? 'Allow' : 'Block'}
          </button>
        </div>
        {message !== '' && <p className="hint error">{message}</p>}

        <div className="import-row">
          <input
            id="hosts-import"
            type="file"
            accept=".txt,text/plain"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void importHostsFile(file);
            }}
          />
          <label htmlFor="hosts-import" className="btn secondary small">
            Import hosts file
          </label>
        </div>
        {importMsg !== '' && <p className="hint">{importMsg}</p>}

        {state.custom.length > 0 && (
          <ul className="domain-list">
            {state.custom.map((domain) => (
              <li key={domain}>
                <span>{domain}</span>
                <button className="link-danger" onClick={() => removeCustom(domain)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {!allowMode &&
        BLOCKLIST_CATEGORIES.map((category) => (
          <div key={category.id} className="card">
            <h2>{category.label}</h2>
            <ul className="domain-list">
              {category.domains.map((domain) => (
                <li key={domain}>
                  <label className="toggle">
                    <input
                      type="checkbox"
                      checked={state.presets[domain] ?? true}
                      onChange={(e) => togglePreset(domain, e.target.checked)}
                    />
                    <span>{domain}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        ))}

      <p className="hint">
        Encrypted-DNS bypass endpoints are always blocked during focus sessions.
      </p>
    </section>
  );
}
