import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { useTheme, type ThemeMode } from './ThemeContext';
import styles from './ThemeSelector.module.css';

const OPTIONS: Array<{
  mode: ThemeMode;
  label: string;
  description: string;
  icon: LucideIcon;
}> = [
  {
    mode: 'light',
    label: 'Light',
    description: 'Warm paper and dark ink.',
    icon: Sun,
  },
  {
    mode: 'dark',
    label: 'Dark',
    description: 'Warm charcoal and soft light.',
    icon: Moon,
  },
  {
    mode: 'system',
    label: 'System',
    description: 'Follows your device setting.',
    icon: Monitor,
  },
];

/**
 * Three explicit appearance choices. Native radio inputs keep keyboard
 * behaviour and screen-reader semantics correct; the cards are only styling.
 */
export function ThemeSelector() {
  const { mode, resolved, setMode } = useTheme();

  return (
    <div className={styles.wrap}>
      <div className={styles.options} role="radiogroup" aria-label="Appearance">
        {OPTIONS.map((option) => {
          const Icon = option.icon;
          return (
            <label
              key={option.mode}
              className={mode === option.mode ? `${styles.option} ${styles.selected}` : styles.option}
            >
              <input
                className={styles.input}
                type="radio"
                name="appearance"
                value={option.mode}
                checked={mode === option.mode}
                onChange={() => setMode(option.mode)}
              />
              <span className={styles.icon} aria-hidden="true">
                <Icon size={18} strokeWidth={1.8} />
              </span>
              <span className={styles.copy}>
                <span className={styles.label}>{option.label}</span>
                <span className={styles.description}>{option.description}</span>
              </span>
            </label>
          );
        })}
      </div>
      <p className={styles.status} role="status">
        {mode === 'system'
          ? `System is active — currently showing ${resolved} appearance.`
          : `Using ${mode} appearance.`}
      </p>
    </div>
  );
}
