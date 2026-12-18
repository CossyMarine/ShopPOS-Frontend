import { THEMES } from './utils';

export function ThemeSwitch({ theme, onPick }) {
    return (
        <div className="flex flex-wrap gap-1.5">
            {THEMES.map(([id, label]) => (
                <button
                    key={id}
                    onClick={() => onPick(id)}
                    className={`px-3 py-1.5 text-xs ${id === theme ? 'btn' : 'btn2'}`}
                    style={{ borderRadius: 'calc(var(--pr)*.7)' }}
                >
                    {label}
                </button>
            ))}
        </div>
    );
}
