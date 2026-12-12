// Shared money helpers for the finance screens (Budget, Purchases, Payments).

export const inr = (n) => {
  const v = Number(n) || 0
  return `${v < 0 ? '−' : ''}₹${Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
}

// Short form for tiles: ₹1.2L, ₹3.4Cr.
export const inrShort = (n) => {
  const v = Number(n) || 0
  const a = Math.abs(v)
  if (a >= 1e7) return `${v < 0 ? '−' : ''}₹${(a / 1e7).toFixed(a >= 1e8 ? 0 : 1)}Cr`
  if (a >= 1e5) return `${v < 0 ? '−' : ''}₹${(a / 1e5).toFixed(a >= 1e6 ? 0 : 1)}L`
  return `${v < 0 ? '−' : ''}₹${a.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100

// Same keys as the server's SPENDING_CATEGORIES (models/spendingModel.js).
export const CATEGORIES = [
  { key: 'material', label: 'Material', icon: 'ri-stack-line' },
  { key: 'labour', label: 'Labour', icon: 'ri-hammer-line' },
  { key: 'contractor', label: 'Contractor', icon: 'ri-tools-line' },
  { key: 'transport', label: 'Transport', icon: 'ri-truck-line' },
  { key: 'design', label: 'Design & services', icon: 'ri-pencil-ruler-2-line' },
  { key: 'other', label: 'Other', icon: 'ri-more-line' },
]
export const categoryOf = (key) => CATEGORIES.find((c) => c.key === key) || CATEGORIES[CATEGORIES.length - 1]

export const UNITS = ['nos', 'sq ft', 'rft', 'sqm', 'set', 'lot', 'pcs', 'kg', 'sheet', 'bag', 'ltr']
export const ROOMS = ['Living room', 'Dining', 'Kitchen', 'Master bedroom', 'Bedroom 2', 'Kids room', 'Guest room', 'Bathroom', 'Foyer', 'Pooja room', 'Study', 'Balcony', 'General']

export const card = 'rounded-2xl bg-white/75 backdrop-blur-md border border-white shadow-xl shadow-[#883bbc]/10'
export const fieldBase = 'rounded-lg border border-[#883bbc]/25 bg-white/90 px-2.5 py-2 text-sm font-semibold outline-none focus:border-[#883bbc]'
export const fieldCls = `${fieldBase} w-full`
