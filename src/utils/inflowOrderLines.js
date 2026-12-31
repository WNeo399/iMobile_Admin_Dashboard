// Lines of a dashboard-made InFlow sales order, as the "Edit order" dialog
// works on them (2026-12-30). Pure functions — no component state — so the
// rules read in one place and match PUT /inflow/salesorders/:id/lines:
// a quantity can't go under what is dispatched, a line with a dispatch can't
// be removed or become another item, a price is 0 or more.

export const round2 = (v) => Math.round(Number(v) * 100) / 100

// " $1,925.00 " → 1925; blank or junk → 0
export function lineNum(v) {
    const n = Number(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''))
    return isFinite(n) ? n : 0
}

const text = (v) => String(v == null ? '' : v).trim()

// the quantity a new line starts with
export const NEW_QTY = '1'

// One editable row from an order line (GET /inflow/salesorders/:id gives each
// line its lineKey and dispatchedQty), or a blank new one. A new line starts
// with a quantity of 1 (user 2026-12-30).
export function editRow(li) {
    if (!li) {
        return { key: '', sku: '', imbSku: '', description: '', quantity: NEW_QTY, unitPrice: '', discount: '', dispatched: 0, from: null, autoPrice: null }
    }
    const from = {
        sku: text(li.sku), imbSku: text(li.imbSku), description: text(li.description),
        quantity: Number(li.quantity) || 0, unitPrice: round2(li.unitPrice || 0),
        discount: discNum(li.discount)
    }
    return {
        key: li.lineKey || '',
        sku: from.sku, imbSku: from.imbSku, description: from.description,
        quantity: String(from.quantity), unitPrice: from.unitPrice.toFixed(2),
        discount: discText(from.discount),
        dispatched: Number(li.dispatchedQty) || 0,
        from, autoPrice: null
    }
}

export const rowHasName = (r) => !!(text(r.sku) || text(r.imbSku) || text(r.description))
// a new row nothing was typed in: left out when saving. The quantity it
// started with (1) is not something typed.
export const rowBlank = (r) => !r.key && !rowHasName(r) && (!text(r.quantity) || text(r.quantity) === NEW_QTY) && !text(r.unitPrice)

// What is wrong with a row ('' = fine). Only one reason at a time.
// The lowest quantity a line can take: what is dispatched — or, on a line the
// warehouse picked over its quantity (2026-12-31), the quantity it has.
export function qtyFloor(r) {
    const d = Number(r && r.dispatched) || 0
    const was = r && r.from ? Number(r.from.quantity) || 0 : 0
    return was > 0 && was < d ? was : d
}
export function rowError(r) {
    if (rowBlank(r)) return ''
    if (!rowHasName(r)) return 'Needs a description, a barcode or a SKU'
    const q = lineNum(r.quantity)
    if (!(q > 0)) return 'The quantity must be above 0'
    if (q < qtyFloor(r)) return `${r.dispatched} already dispatched — the quantity can't be less`
    const p = text(r.unitPrice) === '' ? 0 : Number(text(r.unitPrice).replace(/[$,\s]/g, ''))
    if (!isFinite(p) || p < 0) return 'The price must be 0 or more'
    if (discBad(r.discount)) return 'The discount is a percentage from 0 to 100'
    return ''
}
export const qtyBad = (r) => !rowBlank(r) && (!(lineNum(r.quantity) > 0) || lineNum(r.quantity) < qtyFloor(r))
export const priceBad = (r) => {
    if (rowBlank(r)) return false
    const p = text(r.unitPrice) === '' ? 0 : Number(text(r.unitPrice).replace(/[$,\s]/g, ''))
    return !isFinite(p) || p < 0
}

export const rowPrice = (r) => round2(lineNum(r.unitPrice))
// before its discount…
export const rowSub = (r) => round2(lineNum(r.quantity) * rowPrice(r))
// …and after it: what the line comes to
export const rowNet = (r) => lineTotal(lineNum(r.quantity), rowPrice(r), discNum(r.discount))

// new / changed / '' for a row, against the order as it was opened
export function rowState(r) {
    if (rowBlank(r)) return ''
    if (!r.from) return 'new'
    const f = r.from
    return text(r.sku) !== f.sku || text(r.imbSku) !== f.imbSku || text(r.description) !== f.description ||
        lineNum(r.quantity) !== f.quantity || rowPrice(r) !== f.unitPrice || discNum(r.discount) !== (f.discount || 0) ? 'changed' : ''
}

// The body's line list: every row that is not a blank new one.
export function linesPayload(rows) {
    return rows.filter(r => !rowBlank(r)).map(r => ({
        ...(r.key ? { key: r.key } : {}),
        sku: text(r.sku), imbSku: text(r.imbSku), description: text(r.description),
        quantity: lineNum(r.quantity), unitPrice: rowPrice(r), discount: discNum(r.discount)
    }))
}

// Shipping cost of an order (user 2026-12-31): typed ex GST like the unit
// prices; an empty box is no shipping. GST — when the order has it — is 10%
// of lines + shipping, as the server works it out.
export const shipNum = (v) => { const n = lineNum(v); return n > 0 ? round2(n) : 0 }
export const shipBad = (v) => {
    const t = text(v)
    if (!t) return false
    const n = Number(t.replace(/[$,\s]/g, ''))
    return !isFinite(n) || n < 0 || n > 1000000
}
// what the box starts with for an order's stored shipping cost
export const shipText = (v) => (Number(v) > 0 ? String(round2(v)) : '')

// Discount (2026-12-31): a rate in percent — each customer has one, a new
// order or credit note takes it, and it can be changed on that order. Every
// line is counted less the discount (as the server does, line by line), so
// the subtotal, GST and total are after discount. Shipping is not discounted.
const discRaw = (v) => String(v == null ? '' : v).replace(/%/g, '').trim()
// what is typed in a Discount box → 0…100 (two decimals); blank or junk → 0
export function discNum(v) {
    const t = discRaw(v)
    const n = t === '' ? 0 : Number(t)
    return isFinite(n) && n >= 0 && n <= 100 ? round2(n) : 0
}
export function discBad(v) {
    const t = discRaw(v)
    if (t === '') return false
    const n = Number(t)
    return !isFinite(n) || n < 0 || n > 100
}
export const discText = (d) => (Number(d) > 0 ? String(round2(d)) : '')
export function lineTotal(quantity, unitPrice, discount) {
    return round2(((Number(quantity) || 0) * (Number(unitPrice) || 0) * (100 - (Number(discount) || 0))) / 100)
}

// The discount is per line (user 2026-12-31): each row has its own rate
// (`discount`, as typed). One box sets a rate on every line at once.
// The rows a shared rate is read from: the filled ones, else all of them.
const rateRows = (rows) => { const live = rows.filter(r => !rowBlank(r)); return live.length ? live : rows }
// the lines carry different rates
export function ratesMixed(rows) {
    const list = rateRows(rows)
    return list.some(r => discNum(r.discount) !== discNum(list[0].discount) || discBad(r.discount) !== discBad(list[0].discount))
}
// What the "all lines" box shows: the rate every line has ('' when they differ).
// The same text on every line is given back as typed, so it can be typed.
export function commonRate(rows) {
    const list = rateRows(rows)
    if (!list.length) return ''
    const t = discRaw(list[0].discount)
    if (list.every(r => discRaw(r.discount) === t)) return t
    return ratesMixed(rows) ? '' : discText(discNum(t))
}
export function setAllRates(rows, v) { rows.forEach(r => { r.discount = v }) }

// gross = the lines before discount; subtotal = after it (each line less its own rate)
export function totalsOf(rows, includeTax, shipping) {
    const live = rows.filter(r => !rowBlank(r))
    const discountPercent = ratesMixed(rows) ? 0 : discNum(commonRate(rows))
    const gross = round2(live.reduce((s, r) => s + rowSub(r), 0))
    const subtotal = round2(live.reduce((s, r) => s + rowNet(r), 0))
    const shippingCost = shipNum(shipping)
    const tax = includeTax ? round2((subtotal + shippingCost) * 0.1) : 0
    return { gross, discountPercent, discountAmount: round2(gross - subtotal), subtotal, shippingCost, tax, totalAmount: round2(subtotal + shippingCost + tax) }
}

// One entry of the order's lineEdits, in words: "1 line added, 2 changed".
export function editSummary(e) {
    if (!e) return ''
    const n = (list) => (Array.isArray(list) ? list.length : 0)
    const bits = []
    if (n(e.added)) bits.push(`${n(e.added)} line${n(e.added) === 1 ? '' : 's'} added`)
    if (n(e.removed)) bits.push(`${n(e.removed)} removed`)
    if (n(e.changed)) bits.push(`${n(e.changed)} changed`)
    if (e.shippingCost) bits.push('shipping cost changed')
    if (e.discountPercent) bits.push(`discount ${e.discountPercent.from || 0}% → ${e.discountPercent.to || 0}%`)
    if (e.invoiced) bits.push('marked as invoiced')
    if (!bits.length) bits.push('GST changed')
    return bits.join(', ')
}

// Payment terms (2026-12-31): the options, in days — each customer has one,
// a new order takes it, and it can be changed on the order.
export const PAYMENT_TERM_DAYS = [10, 15, 30, 60]
export const termText = (d) => (PAYMENT_TERM_DAYS.indexOf(Number(d)) !== -1 ? `${Number(d)} days` : '')
