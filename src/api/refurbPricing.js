import request from '@/utils/request'

// Refurbished Device → Pricing (2026-12-21): the selling price list
// (the same one the Stock Chat uses), grouped by model, against the stock.
const BASE = '/refurbished/pricing'

// { totals, grades, models: [{ model, rows: [{ storage, cells: { grade: … } }] }] }
// fresh: rebuild the stock snapshot
export function getRefurbPricing(fresh) {
  return request({ url: BASE, method: 'get', params: fresh ? { fresh: 1 } : {} })
}
// rows: [{ model, storage, grade, price, currency? }] — each on its Model + Storage + Grade;
// remove: price ids (cleared cells)
export function saveRefurbPrices(rows, remove) {
  return request({ url: `${BASE}/prices`, method: 'put', data: { rows: rows || [], remove: remove || [] } })
}
// The wholesale stock list (xlsx blob): what is in stock with its saved price, ex GST.
export function exportRefurbStockList() {
  return request({ url: `${BASE}/stock-list`, method: 'get', responseType: 'blob', timeout: 120000 })
}
