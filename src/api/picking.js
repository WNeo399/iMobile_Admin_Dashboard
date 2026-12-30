import axios from 'axios'
import request from '@/utils/request'
import { getToken } from '@/utils/auth'

// Warehouse picking on the PDA + Pick Records (2026-11-16).

// source: 'zoho' | 'inflow' — the pick page's switch; none = both
export function findPickOrder(code, source) {
  return request({ url: '/picking/find', method: 'get', params: { code, source: source || undefined } })
}

// Which item a scanned code is, when it is on no line (exact SKU / barcode, 2026-12-17)
export function lookupPickCode(code) {
  return request({ url: '/picking/lookup', method: 'get', params: { code } })
}

export function getPickOrder(source, id) {
  return request({ url: '/picking/order', method: 'get', params: { source, id } })
}

// Open an order to pick: its lines + the pick record, started now (2026-12-16).
export function startPick(data) {
  return request({ url: '/picking/start', method: 'post', data, timeout: 30000 })
}

export function submitPick(data) {
  return request({ url: '/picking/submit', method: 'post', data, timeout: 30000 })
}

// Background saves from the PDA (progress while picking, a discarded pick):
// no error pop-ups — the picker carries on, and the submit sends everything
// again anyway.
const quiet = axios.create({ baseURL: process.env.VUE_APP_BASE_API, timeout: 15000 })
const quietPost = (url, data) =>
  quiet.post(url, data, { headers: { Authorization: 'Bearer ' + getToken() } }).then(r => r.data)

export function sendPickProgress(data) {
  return quietPost('/picking/progress', data)
}

// put an unfinished pick on hold (2026-12-17): its last counts are saved and
// the order is unlocked — the picker or a colleague carries it on later
export function holdPick(data) {
  return quietPost('/picking/progress', { ...data, hold: true })
}

export function discardPick(clientId) {
  return quietPost('/picking/discard', { clientId })
}

// An order's pick status: who has it open (the lock) + its last submitted pick.
// ── InFlow orders from the office InFlow server (2026-12-17) ──
// That server (the office's own Node server over the local InFlow
// database) is only reachable on the office network, so the browser asks it
// directly. From the https dashboard Chrome asks once per device to allow
// "local network access"; until someone answers, the request waits.
export const INFLOW_OFFICE_API = process.env.VUE_APP_INFLOW_OFFICE_API || 'http://192.168.1.132:3000'

// One order by its EXACT number → { orderNumber, orderDate, lineItems }, or
// null when InFlow has none. Throws an error with .office = 'timeout' |
// 'unreachable' | 'error' when the server can't be asked.
export async function getOfficeInflowOrder(number, timeoutMs = 30000) {
  const fail = (kind) => Object.assign(new Error('Office InFlow server: ' + kind), { office: kind })
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; if (ctrl) ctrl.abort() }, timeoutMs)
  let res
  try {
    // targetAddressSpace: tells Chrome this is a request to the local network
    // (allowed from an https page once the user allows it); others ignore it
    res = await fetch(INFLOW_OFFICE_API + '/inflowSales?orderNumber=' + encodeURIComponent(number), {
      signal: ctrl ? ctrl.signal : undefined,
      targetAddressSpace: 'local'
    })
  } catch (e) {
    throw fail(timedOut ? 'timeout' : 'unreachable')
  } finally {
    clearTimeout(timer)
  }
  if (res.status === 404) return null
  if (!res.ok) throw fail('error')
  const data = await res.json().catch(() => null)
  if (!data || !Array.isArray(data.lineItems)) throw fail('error')
  return data
}

// the order as the office server answered → kept on our server for the pick;
// answers { candidate } like /find
export function keepInflowOrder(data) {
  return request({ url: '/picking/inflow-order', method: 'post', data })
}

export function getPickStatus(source, id) {
  return request({ url: '/picking/status', method: 'get', params: { source, id } })
}

// Supervisor: release an open pick's lock (Pick Records).
export function releasePick(id) {
  return request({ url: `/picking/records/${id}/release`, method: 'post' })
}

// retry a submitted InFlow pick's Zoho stock deduction (2026-12-17)
export function retryPickAdjustment(id) {
  return request({ url: `/picking/records/${id}/zoho-adjust`, method: 'post' })
}

// write a submitted pick to its order's dispatch record again (2026-12-30) —
// when that failed at the submit; changes nothing if it is already there
export function retryPickDispatchSync(id) {
  return request({ url: `/picking/records/${id}/dispatch-sync`, method: 'post' })
}

export function getMyPicks() {
  return request({ url: '/picking/mine', method: 'get' })
}

export function listPickRecords(params) {
  return request({ url: '/picking/records', method: 'get', params })
}

export function getPickRecord(id) {
  return request({ url: `/picking/records/${id}`, method: 'get' })
}
