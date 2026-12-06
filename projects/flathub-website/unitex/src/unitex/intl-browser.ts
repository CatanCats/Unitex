// Unitex: next-intl's server helpers, in the browser (pages run by run-page.tsx import them for their titles,
// which aren't made in the browser). Translations come from the messages the page already has.
const t: any = (key: string) => key
t.rich = (key: string) => key
t.raw = (key: string) => key
t.has = () => false
export const getTranslations = async () => t
export const getLocale = async () => (typeof document !== "undefined" && document.documentElement.lang) || "en"
export const getMessages = async () => ({})
export const getNow = async () => new Date()
export const getTimeZone = async () => "UTC"
export const getFormatter = async () => ({ dateTime: (d: Date) => d.toLocaleDateString(), number: (n: number) => n.toLocaleString(), relativeTime: (d: Date) => d.toLocaleDateString() })
export const setRequestLocale = () => {}
export const getRequestConfig = (f: any) => f
