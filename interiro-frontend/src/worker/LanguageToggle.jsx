import { LANGUAGES, useWorkerLang } from './i18n.js'

// EN | हिं switch for the worker screens.
const LanguageToggle = ({ className = '' }) => {
  const { lang, setLang, t } = useWorkerLang()
  return (
    <div role='group' aria-label={t('Language')} className={`inline-flex rounded-full bg-white/30 backdrop-blur-sm border border-white/50 p-0.5 ${className}`}>
      {LANGUAGES.map((l) => (
        <button
          key={l.code}
          type='button'
          lang={l.code}
          aria-pressed={lang === l.code}
          aria-label={l.label}
          onClick={() => setLang(l.code)}
          className={`px-3 py-1 rounded-full text-sm font-bold transition-colors ${lang === l.code ? 'bg-[#883bbc] text-white' : 'text-black/70'}`}
        >
          {l.short}
        </button>
      ))}
    </div>
  )
}

export default LanguageToggle
