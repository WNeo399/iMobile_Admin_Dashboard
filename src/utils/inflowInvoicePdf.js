// A sales order / credit note drawn in the browser for an order that has no
// InFlow PDF. Layout = InFlow's own Sales Order (the user's example
// SalesOrder-SO-261558(CPS).pdf, 2026-12-31) — positions in points, measured
// off it: US Letter; the vendor block top left with its bank lines under it
// (Bank / Name / ABN / BSB + ACC); INVOICE (user 2026-12-31) under the order
// number's barcode + invoice # + date top right;
// billing / shipping address, contact, phone; payment terms; the item table
// (ITEM, DESCRIPTION, QUANTITY, UNIT PRICE, [DISCOUNT], SUB-TOTAL); remarks
// left of the totals (SUB-TOTAL, [SHIPPING], GST, TOTAL); "Page x of y".
// Later pages repeat the header block and the table heading.
//
// order: an InFlow sales order (invoiceNumber, customNumber, invoiceDate /
// invoiceDateRaw, isCreditNote, paymentTermDays, remark, lineItems [{ sku,
// description, quantity, unitPrice, subTotal }], subtotal, shippingCost,
// tax, totalAmount) with `invoiceParties` ({ vendor: { name, address, email,
// phone, mobile, abn, bank, accountName, bsb, acc }, customer: { name,
// billingAddress, shippingAddress, contact, phone } }) as the order detail
// endpoints return it for orders without a PDF.
import { jsPDF } from 'jspdf'
import JsBarcode from 'jsbarcode'

const ORANGE = [237, 166, 61]
const TEXT = [88, 88, 88]
const SOFT = [128, 128, 128]
const LABEL = [144, 144, 144]
const RULE = [200, 200, 200]

const PAGE_W = 612
const L = 28.3
const R = 584.3
// the parties: value column on the left, the shipping side on the right
const VAL_X = 100.4
const SHIP_LABEL_X = 325.6
const SHIP_X = 398.3
// table columns (DISCOUNT only when a line carries one)
const COL = { item: L, desc: 108.8, qty: 370.7, unit: 445.3, disc: 504.5, sub: 581.7 }
const ITEM_W = 74
const DESC_W = 152
const ROW_STEP = 17.7
const LINE_STEP = 10.5
const BOTTOM = 728
// remarks left of the totals (which start at x 440.2)
const REMARK_X = 112.6
const REMARK_W = 310
const TOTALS_X = 440.2
const FOOTER_Y = 759.3

const pad = n => String(n).padStart(2, '0')
// InFlow's date style: the day without a leading zero (2/09/2026)
const inflowDay = d => `${d.getDate()}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`
function ddmmyyyy(d) {
    if (!d) return ''
    const x = d instanceof Date ? d : new Date(d)
    if (Number.isNaN(x.getTime())) return ''
    // the order's calendar day as stored (midnight AEST/AEDT is the day before in UTC)
    const local = new Date(x.toLocaleString('en-US', { timeZone: 'Australia/Melbourne' }))
    return inflowDay(local)
}
function parseDMY(s) {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s || '').trim())
    return m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])) : null
}
function money(v) {
    const n = Number(v) || 0
    const s = '$' + Math.abs(n).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    return n < 0 ? '-' + s : s
}
const lines = v => String(v || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)

// The order's payment terms as printed: "30 days". The order's own days
// (2026-12-31); an order from before that falls back to what the customer's
// invoice details held ("Net 30" → "30 days").
export function inflowPaymentTermsText(order) {
    if (!order || order.isCreditNote) return ''
    const d = Number(order.paymentTermDays)
    if (d > 0) return `${d} days`
    const old = String(((order.invoiceParties || {}).customer || {}).paymentTerms || '').trim()
    const m = /(\d+)/.exec(old)
    return m ? `${Number(m[1])} days` : old
}

export function inflowInvoiceFileName(order) {
    const no = String((order && order.invoiceNumber) || 'invoice').replace(/[\\/:*?"<>|]+/g, '_')
    return `${order && order.isCreditNote ? 'CreditNote' : 'Invoice'}-${no}.pdf`
}

// The number as the document shows it: the order's ref (custom number), when
// it has one, follows it — "ISO-10003-(PO 77)" (user 2026-12-31).
export function inflowInvoiceNumberText(order) {
    const no = String((order && order.invoiceNumber) || '').trim()
    const ref = String((order && order.customNumber) || '').replace(/\s+/g, ' ').trim()
    return ref ? `${no}-(${ref})` : no
}

// The order number as a Code 128 image (what the warehouse scans to pick the
// order), or null when it holds a character Code 128 can't carry.
const BAR_SCALE = 4
function orderBarcode(value) {
    try {
        const canvas = document.createElement('canvas')
        JsBarcode(canvas, String(value), { format: 'CODE128', displayValue: false, margin: 0, width: BAR_SCALE, height: 120 })
        return { png: canvas.toDataURL('image/png'), modules: canvas.width / BAR_SCALE }
    } catch (e) {
        return null
    }
}

export function buildInflowInvoicePdf(order) {
    const doc = new jsPDF({ unit: 'pt', format: 'letter' })
    const parties = order.invoiceParties || {}
    const vendor = parties.vendor || { name: order.vendor || '' }
    const customer = parties.customer || { name: order.customerName || '' }
    const title = order.isCreditNote ? 'CREDIT NOTE' : 'INVOICE'
    // the system number alone (never the ref) — the number picking looks up
    const barNo = String(order.invoiceNumber || '').trim()
    const bar = !order.isCreditNote && barNo ? orderBarcode(barNo) : null
    const raw = parseDMY(order.invoiceDateRaw)
    const dateText = raw ? inflowDay(raw) : order.invoiceDateRaw || ddmmyyyy(order.invoiceDate)
    doc.setProperties({ title: `${order.isCreditNote ? 'CreditNote' : 'Invoice'}-${inflowInvoiceNumberText(order)}` })

    const font = (size, style = 'normal', color = TEXT) => {
        doc.setFont('helvetica', style)
        doc.setFontSize(size)
        doc.setTextColor(color[0], color[1], color[2])
    }
    const hasDiscount = (order.lineItems || []).some(li => Number(li && li.discount) > 0)

    // ── the block every page starts with: vendor (+ its bank lines) on the
    // left, INVOICE / invoice # / date on the right
    const header = () => {
        let y = 51.5
        font(7.5, 'bold', TEXT)
        doc.text(vendor.name || '', L, y)
        font(7, 'normal', SOFT)
        for (const ln of lines(vendor.address)) { y += 12; doc.text(ln, L, y) }
        const kv = [['email', vendor.email], ['tel', vendor.phone], ['mobile', vendor.mobile]].filter(x => x[1])
        for (const [k, v] of kv) { y += 11.8; doc.text(k, L, y); doc.text(String(v), L + 36, y) }
        // how to pay: Bank / Name / ABN / BSB + ACC (a credit note has
        // nothing to pay — only the ABN)
        const bsbAcc = [vendor.bsb ? `BSB: ${vendor.bsb}` : '', vendor.acc ? `ACC:${vendor.acc}` : ''].filter(Boolean).join('  ')
        const bank = (order.isCreditNote
            ? [vendor.abn ? `ABN: ${vendor.abn}` : '']
            : [vendor.bank ? `Bank: ${vendor.bank}` : '', vendor.accountName ? `Name: ${vendor.accountName}` : '', vendor.abn ? `ABN: ${vendor.abn}` : '', bsbAcc]
        ).filter(Boolean)
        bank.forEach((ln, i) => { y += i ? 9.7 : 12.3; doc.text(ln, L, y) })

        if (bar) {
            const w = Math.min(170, bar.modules * 1.05)
            doc.addImage(bar.png, 'PNG', R - w, 28, w, 26)
        }
        font(19, 'normal', ORANGE)
        doc.text(title, R, 78.5, { align: 'right' })
        // number-(ref): the labels move left to keep it on one line; a very
        // long ref wraps under the number and the date moves down
        const noLabel = order.isCreditNote ? 'credit note #' : 'invoice #'
        font(9, 'normal', TEXT)
        const noText = inflowInvoiceNumberText(order)
        const gap = doc.getTextWidth(noLabel) + 14
        const labelX = Math.max(340, Math.min(442.7, R - doc.getTextWidth(noText) - gap))
        const noLines = doc.splitTextToSize(noText, R - labelX - gap).slice(0, 3)
        font(9, 'normal', ORANGE)
        doc.text(noLabel, labelX, 94.6)
        font(9, 'normal', TEXT)
        noLines.forEach((ln, i) => doc.text(ln, R, 94.6 + i * 11, { align: 'right' }))
        const dateY = 112.6 + (noLines.length - 1) * 11
        doc.text(dateText, R, dateY, { align: 'right' })
        font(9, 'normal', ORANGE)
        doc.text('date', labelX, dateY)
        return Math.max(y, dateY)
    }

    const tableHead = (y) => {
        font(8, 'normal', LABEL)
        doc.text('ITEM', COL.item, y)
        doc.text('DESCRIPTION', COL.desc, y)
        doc.text('QUANTITY', COL.qty, y, { align: 'right' })
        doc.text('UNIT PRICE', COL.unit, y, { align: 'right' })
        if (hasDiscount) doc.text('DISCOUNT', COL.disc, y, { align: 'right' })
        doc.text('SUB-TOTAL', COL.sub, y, { align: 'right' })
        doc.setDrawColor(RULE[0], RULE[1], RULE[2])
        doc.setLineWidth(0.6)
        doc.line(L, y + 12.9, R, y + 12.9)
        return y + 25.1 // the first row's baseline
    }

    // ── page 1: the parties, the terms, then the table
    const top = header()
    let y = Math.max(150, top + 9.7)
    font(8, 'normal', ORANGE)
    doc.text('billing address', L, y)
    doc.text('shipping address', SHIP_LABEL_X, y)
    font(8, 'bold', TEXT)
    doc.text(customer.name || '', VAL_X, y)
    doc.text(customer.name || '', SHIP_X, y)
    font(8, 'normal', TEXT)
    const bill = lines(customer.billingAddress)
    const ship = customer.shippingAddress ? lines(customer.shippingAddress) : bill
    bill.forEach((ln, i) => doc.text(ln, VAL_X, y + 12.1 * (i + 1)))
    ship.forEach((ln, i) => doc.text(ln, SHIP_X, y + 12.1 * (i + 1)))
    y += 12.1 * Math.max(bill.length, ship.length)

    const contactRows = [['contact', customer.contact], ['phone', customer.phone]].filter(x => x[1])
    if (contactRows.length) {
        y += 23.9
        for (const [k, v] of contactRows) {
            font(8, 'normal', ORANGE)
            doc.text(k, L, y)
            font(8, 'normal', TEXT)
            doc.text(String(v), VAL_X, y)
            y += 12.2
        }
        y -= 12.2
    }

    const terms = inflowPaymentTermsText(order)
    if (terms) {
        y += 29.7
        font(8, 'normal', LABEL)
        doc.text('payment terms', L, y)
        font(8, 'normal', TEXT)
        doc.text(terms, L, y + 18)
        y += 18
    }

    y = tableHead(y + 33.4)

    // ── the items
    for (const li of order.lineItems || []) {
        font(8, 'normal', TEXT)
        const desc = doc.splitTextToSize(String(li.description || ''), DESC_W)
        // our SKU, then the barcode under it when the line has both (user
        // 2026-12-31); an old line with neither keeps its InFlow item number
        const codes = [li.imbSku, li.sku].map(v => String(v || '').trim()).filter((v, i, arr) => v && arr.indexOf(v) === i)
        const item = [].concat(...(codes.length ? codes : [String(li.itemNo || '')]).map(c => doc.splitTextToSize(c, ITEM_W)))
        const extra = LINE_STEP * (Math.max(desc.length, item.length, 1) - 1)
        if (y + extra > BOTTOM) {
            doc.addPage()
            y = tableHead(header() + 22)
            font(8, 'normal', TEXT)
        }
        doc.text(item, COL.item, y, { lineHeightFactor: LINE_STEP / 8 })
        doc.text(desc, COL.desc, y, { lineHeightFactor: LINE_STEP / 8 })
        doc.text(String(li.quantity != null ? li.quantity : ''), COL.qty, y, { align: 'right' })
        doc.text(money(li.unitPrice), COL.unit, y, { align: 'right' })
        if (Number(li.discount) > 0) doc.text(`${Number(li.discount)} %`, COL.disc, y, { align: 'right' })
        const sub = li.subTotal != null ? li.subTotal : (Number(li.quantity) || 0) * (Number(li.unitPrice) || 0)
        doc.text(money(sub), COL.sub, y, { align: 'right' })
        y += ROW_STEP + extra
    }

    // ── remarks on the left, the totals on the right (a new page when they
    // don't fit). An order with a shipping cost gets its own line.
    font(8, 'normal', TEXT)
    const remarkLines = []
    for (const ln of String(order.remark || '').replace(/\r\n?/g, '\n').trim().split('\n')) {
        // a blank line stays a blank line, as typed
        if (!ln.trim()) remarkLines.push('')
        else remarkLines.push(...doc.splitTextToSize(ln.trim(), REMARK_W))
    }
    const hasRemark = remarkLines.some(Boolean)
    const shipping = Number(order.shippingCost) > 0 ? Number(order.shippingCost) : 0
    const SHIP_STEP = shipping ? 18.7 : 0
    let ty = y + 6.3
    const room = BOTTOM + 18 - ty
    if (37.9 + SHIP_STEP > room || (hasRemark && LINE_STEP * (remarkLines.length - 1) > room && remarkLines.length <= 55)) {
        doc.addPage()
        ty = header() + 46
    }
    if (hasRemark) {
        font(8, 'normal', ORANGE)
        doc.text('remarks', L, ty)
        font(8, 'normal', TEXT)
        remarkLines.slice(0, 60).forEach((ln, i) => { if (ln) doc.text(ln, REMARK_X, ty + LINE_STEP * i) })
    }
    font(8, 'normal', ORANGE)
    doc.text('SUB-TOTAL', TOTALS_X, ty)
    if (shipping) doc.text('SHIPPING', TOTALS_X, ty + 18.7)
    doc.text('GST', TOTALS_X, ty + 18.7 + SHIP_STEP)
    font(10.8, 'normal', ORANGE)
    doc.text('TOTAL', TOTALS_X, ty + 37.9 + SHIP_STEP)
    font(8, 'normal', TEXT)
    doc.text(money(order.subtotal), R, ty, { align: 'right' })
    if (shipping) doc.text(money(shipping), R, ty + 18.7, { align: 'right' })
    doc.text(money(order.tax), R, ty + 18.7 + SHIP_STEP, { align: 'right' })
    font(10.8, 'normal', TEXT)
    doc.text(money(order.totalAmount), R, ty + 37.9 + SHIP_STEP, { align: 'right' })

    // ── Page x of y
    const pages = doc.getNumberOfPages()
    for (let p = 1; p <= pages; p++) {
        doc.setPage(p)
        font(7, 'normal', SOFT)
        doc.text(`Page ${p} of ${pages}`, PAGE_W / 2, FOOTER_Y, { align: 'center' })
    }
    return doc
}
