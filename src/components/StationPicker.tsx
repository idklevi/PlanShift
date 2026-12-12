import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { searchStations, type StationMatch } from '../domain/railSearch';

interface Props {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onSelect: (match: StationMatch) => void;
  placeholder?: string;
}

export function StationPicker({ label, value, onChange, onSelect, placeholder }: Props) {
  const id = useId();
  const listId = `${id}-listbox`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const container = useRef<HTMLDivElement>(null);
  const matches = useMemo(() => searchStations(value), [value]);

  const choose = (match: StationMatch) => {
    onChange(match.station.name);
    onSelect(match);
    setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((current) => Math.min(current + 1, Math.max(0, matches.length - 1)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      setActive((current) => Math.max(0, current - 1));
    } else if (event.key === 'Enter' && open && active >= 0 && matches[active]) {
      event.preventDefault();
      choose(matches[active]);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div
      className="field station-picker"
      ref={container}
      onBlur={(event) => {
        if (!container.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          setActive(-1);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open && matches.length > 0}
        aria-controls={listId}
        aria-activedescendant={open && active >= 0 && matches[active] ? `${id}-option-${active}` : undefined}
      />
      {open && value.trim() ? (
        matches.length > 0 ? (
          <>
            <ul id={listId} role="listbox" className="station-options" aria-label={`${label} matches`}>
              {matches.map((match, index) => (
                <li
                  key={match.id}
                  id={`${id}-option-${index}`}
                  role="option"
                  aria-selected={index === active}
                  className={index === active ? 'is-active' : undefined}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(match)}
                >
                  <span><strong>{match.station.name}</strong>{match.station.code ? <span className="faint"> · {match.station.code}</span> : null}</span>
                  <span className="field-help">{match.group ? `${match.group} · ` : ''}{match.reason}</span>
                </li>
              ))}
            </ul>
            <p className="visually-hidden" role="status">{matches.length} station {matches.length === 1 ? 'match' : 'matches'}. Use arrow keys to review, then Enter to choose.</p>
          </>
        ) : (
          <p className="field-help station-empty" role="status">No station in the dated identity index matches “{value}”. You can still type a real station name manually.</p>
        )
      ) : null}
    </div>
  );
}
