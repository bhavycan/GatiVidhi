// White-label settings for this build (one build per interior firm).
// Set the VITE_* variables in .env.production — keep them in sync with the
// backend's COMPANY_NAME / APP_NAME so emails and the app say the same thing.
const env = import.meta.env
const read = (key, fallback = '') => String(env[key] || '').trim() || fallback

export const BRAND = {
  appName: read('VITE_APP_NAME', 'GatiVidhi'),
  companyName: read('VITE_COMPANY_NAME', 'Tanika Associates'),
  tagline: read('VITE_APP_TAGLINE', 'Your interior project, step by step'),
  supportEmail: read('VITE_SUPPORT_EMAIL'),
  supportPhone: read('VITE_SUPPORT_PHONE'),
}

// First word of the company name, e.g. "Tanika" — used for the assistant's name.
export const companyShortName = BRAND.companyName.split(/\s+/)[0]
export const assistantName = read('VITE_ASSISTANT_NAME', `${companyShortName} AI`)

export const copyright = `© ${new Date().getFullYear()} ${BRAND.companyName}`

// Splits a name for the app's two-tone headings: "GatiVidhi" → ["Gati", "Vidhi"],
// "Tanika AI" → ["Tanika", "AI"], otherwise roughly in half.
export const splitTwoTone = (text) => {
  const value = String(text).trim()
  const space = value.indexOf(' ')
  if (space > 0) return [value.slice(0, space), value.slice(space + 1)]
  const camel = value.slice(1).search(/[A-Z]/)
  if (camel >= 0) return [value.slice(0, camel + 1), value.slice(camel + 1)]
  const middle = Math.ceil(value.length / 2)
  return [value.slice(0, middle), value.slice(middle)]
}
