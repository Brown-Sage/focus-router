import { useCallback, useEffect, useState } from 'react';
import { BLOCKLIST_CATEGORIES } from '../shared/blocklist';
import type { BlocklistState } from '../shared/types';

export default function BlocklistView() {
  const [state, setState] = useState<BlocklistState | null>(null);
  const [newDomain, setNewDomain] = useState('');
  const [message, setMessage] = useState('');

  const refresh = useCallback(() => {
    window.api.getBlocklist().then(setState);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  if (state === null) {
    return <div className="loading">Loading…</div>;
  }

  const togglePreset = (domain: string, enabled: boolean) => {
    setState((prev) =>
      prev === null ? prev : { ...prev, presets: { ...prev.presets, [domain]: enabled } },
    );
    void window.api.setPresetEnabled(domain, enabled);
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

  return (
    <section className="blocklist-view">
      <div className="card">
        <h2>Add a site</h2>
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
            Block
          </button>
        </div>
        {message !== '' && <p className="hint error">{message}</p>}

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

      {BLOCKLIST_CATEGORIES.map((category) => (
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
