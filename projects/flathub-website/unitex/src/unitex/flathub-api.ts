// Unitex: Flathub's API (https://flathub.org/api/v2, its own OpenAPI types in src/codegen), answered in the browser.
// Every request the front end makes through axios comes here instead of Flathub's server.
import axios, { AxiosResponse, InternalAxiosRequestConfig } from "axios"
import { answer } from "./answers"

axios.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
  const url = new URL(config.url || "", "https://unitex.local/api/v2/")
  const params = { ...(config.params || {}) }
  url.searchParams.forEach((v, k) => { params[k] = v })
  let body: any = config.data
  if (typeof body === "string") { try { body = JSON.parse(body) } catch {} }
  const path = url.pathname.replace(/^\/api\/v2/, "")
  const res = await answer(config.method || "get", path, params, body)
  if (res === undefined) {
    const err: any = new Error(`Not found: ${path}`)
    err.isAxiosError = true; err.config = config
    err.response = { status: 404, statusText: "Not Found", data: { detail: "Not found" }, headers: {}, config }
    throw err
  }
  return { data: res, status: 200, statusText: "OK", headers: {}, config, request: {} }
}
