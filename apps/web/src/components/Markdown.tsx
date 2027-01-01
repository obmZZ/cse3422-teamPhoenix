import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import styles from './Markdown.module.css';

/**
 * Academic bodies are Markdown. Raw HTML is intentionally skipped, links are
 * externalised, and inline remote images are rendered as a discreet note:
 * Qonnect images must go through the moderated upload pipeline instead.
 */
export function Markdown({ children, className = '' }: { children: string; className?: string }) {
  return (
    <div className={`markdown ${styles.wrap} ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          a: ({ href, children: label }) => {
            const safe = typeof href === 'string' && /^https?:\/\//i.test(href);
            return safe ? (
              <a href={href} target="_blank" rel="noreferrer noopener">
                {label}
              </a>
            ) : (
              <span>{label}</span>
            );
          },
          img: ({ alt }) => (
            <span className={styles.imageNote}>
              [External image{alt ? `: ${alt}` : ''} not embedded]
            </span>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
