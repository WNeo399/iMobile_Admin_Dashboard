import axios from 'axios'
import request from '@/utils/request'
import { getToken } from '@/utils/auth'

// Warehouse picking on the PDA + Pick Records (2026-11-16).

export function findPickOrder(code) {
  return request({ url: '/picking/find', method: 'get', params: { code } })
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

export function discardPick(clientId) {
  return quietPost('/picking/discard', { clientId })
}

// An order's pick status: who has it open (the lock) + its last submitted pick.
export function getPickStatus(source, id) {
  return request({ url: '/picking/status', method: 'get', params: { source, id } })
}

// Supervisor: release an open pick's lock (Pick Records).
export function releasePick(id) {
  return request({ url: `/picking/records/${id}/release`, method: 'post' })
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
