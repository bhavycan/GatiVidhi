// Language for the worker app (English / Hindi). Only the worker screens are translated.
//
// Strings are keyed by their English text: t('Submit Update') returns the Hindi text when Hindi is
// on, and the English text otherwise (also for anything not in the dictionary, so a missing entry
// never shows a blank). `{name}` placeholders are filled from the second argument.
// Shared components (photo picker, push prompt, forgot password) take the same `t` as a prop.
// The EN | हिं switch is LanguageToggle.jsx.
import { useCallback, useEffect, useState } from 'react'

const STORAGE_KEY = 'worker-lang'

export const LANGUAGES = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'hi', label: 'हिंदी', short: 'हिं' },
]

const HI = {
  // Login
  'Worker': 'वर्कर',
  'Portal': 'पोर्टल',
  'Track your daily tasks and project updates': 'अपने रोज़ के काम और प्रोजेक्ट अपडेट देखें',
  'Back to Home': 'होम पर वापस',
  'Worker email': 'वर्कर ईमेल',
  'Password': 'पासवर्ड',
  'Login': 'लॉग इन',
  'Logging in…': 'लॉग इन हो रहा है…',
  'Forgot Password?': 'पासवर्ड भूल गए?',
  'Show password': 'पासवर्ड दिखाएँ',
  'Hide password': 'पासवर्ड छिपाएँ',
  'Language': 'भाषा',

  // Dashboard
  'Hi': 'नमस्ते',
  "Ready to post today's site update?": 'आज का साइट अपडेट भेजने के लिए तैयार?',
  'Profile': 'प्रोफ़ाइल',
  'Logout': 'लॉग आउट',
  'My profile': 'मेरी प्रोफ़ाइल',
  'Get told right away when you are assigned to a project or a retake is needed.': 'नया प्रोजेक्ट या नया काम मिलने पर, या फ़ोटो दोबारा माँगे जाने पर तुरंत सूचना पाएँ।',
  'New for you': 'आपके लिए नया',
  'Dismiss': 'हटाएँ',
  'Site Worker': 'साइट वर्कर',
  'Select Project': 'प्रोजेक्ट चुनें',
  'Choose a project': 'प्रोजेक्ट चुनें',
  'No projects assigned yet': 'अभी कोई प्रोजेक्ट नहीं मिला है',
  'Attendance today': 'आज की हाज़िरी',
  'Check in': 'चेक इन (हाज़िरी लगाएँ)',
  'Check out': 'चेक आउट',
  'Checked in at {time}': '{time} बजे चेक इन',
  'Checked out at {time}': '{time} बजे चेक आउट',
  'Not checked in yet': 'अभी चेक इन नहीं किया',
  'Checked in': 'चेक इन हो गया',
  'Checked out': 'चेक आउट हो गया',
  'This month: {n} days on site': 'इस महीने: {n} दिन साइट पर',
  'This month: 1 day on site': 'इस महीने: 1 दिन साइट पर',
  'Sending site photos also marks you present.': 'साइट फ़ोटो भेजने से भी हाज़िरी लग जाती है।',
  'Choose a project above to check in.': 'चेक इन के लिए ऊपर प्रोजेक्ट चुनें।',
  'My tasks': 'मेरे काम',
  'Due {date}': '{date} तक',
  'Due today': 'आज तक',
  'Overdue by {n} days': '{n} दिन की देरी',
  'Overdue by 1 day': '1 दिन की देरी',
  'not started': 'शुरू नहीं हुआ',
  'ongoing': 'चल रहा है',
  'completed': 'पूरा हुआ',
  'Update already posted': 'अपडेट भेज दिया गया है',
  'Videos ({n})': 'वीडियो ({n})',
  'Create Another Update': 'एक और अपडेट भेजें',
  'Post Update': 'अपडेट भेजें',
  'Site notes for today...': 'आज के काम के बारे में लिखें...',
  'Photos (min. 3) · {n} selected': 'फ़ोटो (कम से कम 3) · {n} चुनी गईं',
  '— need {n} more': '— {n} और चाहिए',
  'Add': 'जोड़ें',
  'Videos (optional) · {n} selected': 'वीडियो (ज़रूरी नहीं) · {n} चुने गए',
  'Add Video': 'वीडियो जोड़ें',
  'Please upload at least 3 site photos.': 'कृपया कम से कम 3 साइट फ़ोटो डालें।',
  'Posting...': 'भेजा जा रहा है...',
  'Submit Update': 'अपडेट भेजें',
  'Cancel': 'रद्द करें',
  'Failed to submit update': 'अपडेट नहीं भेजा जा सका',
  'Remove photo': 'फ़ोटो हटाएँ',
  'Replace photo': 'फ़ोटो बदलें',
  'Remove video': 'वीडियो हटाएँ',
  'Close': 'बंद करें',
  'Scroll Up': 'ऊपर जाएँ',
  'Keep Up': 'शाबाश,',
  'The Work': 'काम जारी रखें',

  // Profile
  'My': 'मेरा',
  'Account': 'खाता',
  'Manage your profile & security': 'अपनी प्रोफ़ाइल और सुरक्षा संभालें',
  'Home': 'होम',
  'My Projects': 'मेरे प्रोजेक्ट',
  'Project': 'प्रोजेक्ट',
  'Client': 'क्लाइंट',
  'Attendance this month': 'इस महीने की हाज़िरी',
  '{n} days on site': '{n} दिन साइट पर',
  '1 day on site': '1 दिन साइट पर',
  'No days yet this month.': 'इस महीने अभी कोई दिन नहीं।',
  'My Information': 'मेरी जानकारी',
  'Edit': 'बदलें',
  'Save': 'सेव करें',
  'Saving...': 'सेव हो रहा है...',
  'Full Name': 'पूरा नाम',
  'Email Address': 'ईमेल',
  'Profile updated!': 'प्रोफ़ाइल अपडेट हो गई!',
  'Failed to update': 'अपडेट नहीं हो सका',
  'Change Password': 'पासवर्ड बदलें',
  "We'll send a 6-digit OTP to {email} to verify your identity.": 'आपकी पहचान के लिए {email} पर 6 अंकों का OTP भेजा जाएगा।',
  'Sending OTP...': 'OTP भेजा जा रहा है...',
  'Send OTP to Email': 'ईमेल पर OTP भेजें',
  'OTP Code': 'OTP कोड',
  'New Password': 'नया पासवर्ड',
  'Confirm Password': 'पासवर्ड दोबारा लिखें',
  'Resending...': 'दोबारा भेजा जा रहा है...',
  'Resend OTP': 'OTP दोबारा भेजें',
  'Changing...': 'बदला जा रहा है...',
  'OTP sent to your registered email!': 'आपके ईमेल पर OTP भेज दिया गया!',
  'All fields are required': 'सभी जानकारी भरें',
  'Passwords do not match': 'दोनों पासवर्ड एक जैसे नहीं हैं',
  'Password must be at least 6 characters': 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए',
  'Password changed successfully!': 'पासवर्ड बदल दिया गया!',
  'Failed to send OTP': 'OTP नहीं भेजा जा सका',
  'Failed to change password': 'पासवर्ड नहीं बदला जा सका',

  // Shared components: photo picker, push notifications, forgot password
  'Add Photo': 'फ़ोटो जोड़ें',
  'Camera': 'कैमरा',
  'Gallery': 'गैलरी',
  'Turn on notifications': 'सूचनाएँ चालू करें',
  'Turn on': 'चालू करें',
  'Not now': 'अभी नहीं',
  'Push notifications': 'पुश सूचनाएँ',
  'Checking…': 'जाँच हो रही है…',
  'On for this device': 'इस फ़ोन पर चालू',
  'Off for this device': 'इस फ़ोन पर बंद',
  'Blocked — allow notifications for this app in your browser or phone settings': 'बंद है — फ़ोन की सेटिंग में इस ऐप की सूचनाएँ चालू करें',
  'Not set up on the server yet': 'अभी सर्वर पर चालू नहीं है',
  'Not supported on this device or browser': 'इस फ़ोन या ब्राउज़र पर नहीं चलता',
  'Send a test notification': 'टेस्ट सूचना भेजें',
  'Test sent — it should arrive in a few seconds.': 'टेस्ट भेज दिया — कुछ सेकंड में आ जाएगा।',
  'Could not send a test notification': 'टेस्ट सूचना नहीं भेजी जा सकी',
  'Forgot Password': 'पासवर्ड भूल गए',
  'Enter your email to receive an OTP': 'OTP पाने के लिए अपना ईमेल डालें',
  'Enter OTP and new password': 'OTP और नया पासवर्ड डालें',
  'Your registered email': 'आपका रजिस्टर्ड ईमेल',
  'Send OTP': 'OTP भेजें',
  'New password': 'नया पासवर्ड',
  'Confirm password': 'पासवर्ड दोबारा लिखें',
  'Resetting...': 'बदला जा रहा है...',
  'Reset Password': 'पासवर्ड बदलें',
  'Please enter your email': 'कृपया अपना ईमेल डालें',
  'OTP sent! Check your inbox.': 'OTP भेज दिया! अपना ईमेल देखें।',
  'Password reset successfully! You can now log in.': 'पासवर्ड बदल दिया गया! अब लॉग इन करें।',
  'Password reset successfully!': 'पासवर्ड बदल दिया गया!',
  'You can now log in with your new password.': 'अब नए पासवर्ड से लॉग इन करें।',
  'Failed to reset password': 'पासवर्ड नहीं बदला जा सका',
  '6-digit OTP': '6 अंकों का OTP',
  'Back': 'पीछे',
  'Back to Login': 'लॉग इन पर वापस',

  // Messages from the server
  'Something went wrong': 'कुछ गड़बड़ हो गई, फिर कोशिश करें',
  'No worker account found with this email': 'इस ईमेल से कोई वर्कर खाता नहीं मिला',
  'Incorrect password': 'गलत पासवर्ड',
  'Email and password are required': 'ईमेल और पासवर्ड डालें',
  'Too many failed login attempts, please try again after 15 minutes': 'बहुत बार गलत लॉग इन हुआ, 15 मिनट बाद फिर कोशिश करें',
  'Too many requests, please try again after 15 minutes': 'बहुत बार कोशिश हुई, 15 मिनट बाद फिर कोशिश करें',
  'You are not assigned to this project': 'आप इस प्रोजेक्ट पर नहीं हैं',
  'At least one photo is required': 'कम से कम एक फ़ोटो ज़रूरी है',
  'Check in first': 'पहले चेक इन करें',
  'Name is required': 'नाम ज़रूरी है',
  'File is too large (max 200 MB)': 'फ़ाइल बहुत बड़ी है (200 MB तक)',
  'No OTP requested. Please request a new one.': 'कोई OTP नहीं माँगा गया। नया OTP माँगें।',
  'OTP has expired. Please request a new one.': 'OTP की समय-सीमा खत्म हो गई। नया OTP माँगें।',
  'Too many incorrect attempts. Please request a new OTP.': 'बहुत बार गलत OTP डाला। नया OTP माँगें।',
  'Invalid OTP': 'गलत OTP',
  'OTP sent to your email': 'आपके ईमेल पर OTP भेज दिया गया',
  'Failed to send OTP email. Please try again.': 'OTP ईमेल नहीं भेजा जा सका। फिर कोशिश करें।',
  'Password reset successfully': 'पासवर्ड बदल दिया गया',
  'Password changed successfully': 'पासवर्ड बदल दिया गया',
  'A retake was requested for your latest update. Please upload the photos again.': 'आपके पिछले अपडेट की फ़ोटो दोबारा माँगी गई हैं। कृपया फ़ोटो फिर से डालें।',
  'Network Error': 'इंटरनेट नहीं चल रहा। कनेक्शन देखकर फिर कोशिश करें।',
}

// Server notifications with a project or task name inside.
const HI_PATTERNS = [
  [/^You have been assigned to the project "(.+)"\.$/, (m) => `आपको प्रोजेक्ट "${m[1]}" पर लगाया गया है।`],
  [/^New task on (.+?): (.+?)(?: \(due (.+)\))?$/, (m) => `${m[1]} पर नया काम: ${m[2]}${m[3] ? ` (${m[3]} तक)` : ''}`],
]

const DICTIONARIES = { hi: HI }
const fill = (text, vars) => (vars ? text.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`)) : text)

export const translate = (lang, text, vars) => {
  if (typeof text !== 'string') return text
  const dict = DICTIONARIES[lang]
  if (!dict) return fill(text, vars)
  if (dict[text]) return fill(dict[text], vars)
  if (lang === 'hi') {
    for (const [re, fn] of HI_PATTERNS) {
      const m = text.match(re)
      if (m) return fn(m)
    }
  }
  return fill(text, vars)
}

const readLang = () => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return LANGUAGES.some((l) => l.code === saved) ? saved : 'en'
  } catch {
    return 'en'
  }
}

let current = readLang()
const listeners = new Set()

export const setWorkerLang = (code) => {
  current = LANGUAGES.some((l) => l.code === code) ? code : 'en'
  try {
    localStorage.setItem(STORAGE_KEY, current)
  } catch {
    // private mode: the choice lasts until the app closes
  }
  listeners.forEach((fn) => fn(current))
}

// { lang, setLang, t, formatDate, formatTime } — re-renders every worker screen on change.
export const useWorkerLang = () => {
  const [lang, setLang] = useState(current)
  useEffect(() => {
    listeners.add(setLang)
    return () => listeners.delete(setLang)
  }, [])
  // Screen readers and the Devanagari font fallback follow the page language.
  useEffect(() => {
    document.documentElement.lang = lang
    return () => {
      document.documentElement.lang = 'en'
    }
  }, [lang])

  const t = useCallback((text, vars) => translate(lang, text, vars), [lang])
  const locale = lang === 'hi' ? 'hi-IN' : 'en-IN'
  const formatDate = useCallback((date, options = { day: 'numeric', month: 'short' }) => new Intl.DateTimeFormat(locale, options).format(new Date(date)), [locale])
  const formatTime = useCallback((date) => new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(new Date(date)), [locale])
  return { lang, setLang: setWorkerLang, t, formatDate, formatTime }
}
