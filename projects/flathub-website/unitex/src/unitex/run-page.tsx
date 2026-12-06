"use client"
// Unitex: runs one of Flathub's own pages (its page.tsx, kept unchanged as page-upstream.tsx) in the browser.
// On Flathub's server these pages load their data before sending the page; here there is no server, so the
// same function is called after the page opens, with the address's real values (an app's ID, a category, a
// page number), and what it returns is shown.
import { ReactNode, useEffect, useState } from "react"
import { useLocale } from "next-intl"
import Spinner from "src/components/Spinner"

const BASE = "/Unitex/appstore"

// "apps/[appId]" and "/Unitex/appstore/en/apps/org.gimp.GIMP/" → { appId: "org.gimp.GIMP" }
function paramsFor(pattern: string): Record<string, string> {
  const path = decodeURIComponent(location.pathname.slice(BASE.length)).split("/").filter(Boolean).slice(1) // without the locale
  const want = pattern.split("/").filter(Boolean)
  const out: Record<string, string> = {}
  want.forEach((w, i) => { const m = w.match(/^\[(\w+)\]$/); if (m && path[i] != null) out[m[1]] = path[i] })
  return out
}

export default function RunPage({ page, pattern }: { page: (props: any) => Promise<ReactNode> | ReactNode; pattern: string }) {
  const locale = useLocale()
  const [shown, setShown] = useState<ReactNode>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    const params = { locale, ...paramsFor(pattern) }
    const searchParams = Object.fromEntries(new URLSearchParams(location.search))
    Promise.resolve()
      .then(() => page({ params: Promise.resolve(params), searchParams: Promise.resolve(searchParams) }))
      .then(r => { if (live) setShown(r) }, e => { console.warn("Unitex: page couldn't be made", e); if (live) setFailed(true) })
    return () => { live = false }
  }, [locale, page, pattern])
  if (failed) return <div className="mx-auto max-w-11/12 py-16 text-center text-lg">This app couldn't be found. Try searching for it.</div>
  return shown ?? <div className="flex justify-center py-24"><Spinner size="m" /></div>
}
