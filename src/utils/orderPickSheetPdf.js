// Pick sheet of one InFlow order (Sales Orders → Print, 2026-12-30): what the
// warehouse takes to the shelves. A4 portrait, plain monochrome like the
// packing list. The barcode at the top right is the ORDER NUMBER (Code 128):
// scanned on the Picking page (InFlow) it opens the order there, and the
// submitted pick is recorded as a dispatch batch. Lines come in shelf order
// with what is left to pick — no prices. Kept plain on the user's word
// (2026-12-30): no barcode column, no tick box per row, no signature line.
//
// buildPickSheetPdf(sheet) — `sheet` as GET /inflow/salesorders/:id/pick-sheet
// answers: { invoiceNumber, customerName, orderDate, orderDateRaw, closed,
// lines: [{ sku, description, ordered, dispatched, toPick, location, bin }],
// totals: { lines, ordered, dispatched, toPick } }.

import { jsPDF } from 'jspdf'
import JsBarcode from 'jsbarcode'

const PAGE_W = 596
const PAGE_H = 842
const MARGIN = 40
const RIGHT = PAGE_W - MARGIN
const DARK = 30
const GREY = 120
const RULE = 205
const BOTTOM = PAGE_H - 64 // rows stop here; the footer sits below

// Column positions: text columns by their left edge, numbers by their right
const COL = {
    idx: MARGIN,
    loc: MARGIN + 18,
    sku: MARGIN + 92,
    desc: MARGIN + 152,
    ordRight: RIGHT - 80,
    doneRight: RIGHT - 40,
    pickRight: RIGHT - 2
}
const LOC_W = COL.sku - COL.loc - 6
const SKU_W = COL.desc - COL.sku - 6
const DESC_W = COL.ordRight - 30 - COL.desc

const BAR_SCALE = 4 // canvas pixels per barcode module

// The order number as a Code 128 image, or null when it holds a character
// Code 128 can't carry (the sheet then says to type the number).
function orderBarcode(value) {
    try {
        const canvas = document.createElement('canvas')
        JsBarcode(canvas, String(value), { format: 'CODE128', displayValue: false, margin: 0, width: BAR_SCALE, height: 120 })
        return { png: canvas.toDataURL('image/png'), modules: canvas.width / BAR_SCALE }
    } catch (e) {
        return null
    }
}

function fmtDay(d, raw) {
    if (raw) return String(raw)
    const x = new Date(d)
    if (!d || isNaN(x.getTime())) return ''
    return x.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Australia/Melbourne' })
}
function fmtNow() {
    return new Date().toLocaleString('en-AU', {
        day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Australia/Melbourne'
    })
}

// The lines the picker walks: only what still has something to pick.
export function pickSheetLines(sheet) {
    return ((sheet && sheet.lines) || []).filter(l => Number(l.toPick) > 0)
}

export function pickSheetFileName(sheet) {
    const no = String((sheet && sheet.invoiceNumber) || 'order').replace(/[\\/:*?"<>|]+/g, '_')
    return `Pick sheet ${no}.pdf`
}

export function buildPickSheetPdf(sheet) {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' })
    const number = String(sheet.invoiceNumber || '')
    const lines = pickSheetLines(sheet)
    const totals = sheet.totals || {}
    const done = (sheet.lines || []).length - lines.length
    const bar = orderBarcode(number)

    const tableHead = (y) => {
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8)
        doc.setTextColor(GREY)
        doc.text('#', COL.idx, y)
        doc.text('LOCATION', COL.loc, y)
        doc.text('SKU', COL.sku, y)
        doc.text('DESCRIPTION', COL.desc, y)
        doc.text('ORD', COL.ordRight, y, { align: 'right' })
        doc.text('DONE', COL.doneRight, y, { align: 'right' })
        doc.text('PICK', COL.pickRight, y, { align: 'right' })
        doc.setDrawColor(DARK)
        doc.setLineWidth(0.8)
        doc.line(MARGIN, y + 6, RIGHT, y + 6)
        return y + 6
    }

    // First page: title, the order's details and its barcode. Returns the y
    // of the rule under the table head.
    const firstHeader = () => {
        doc.setTextColor(DARK)
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(20)
        doc.text('PICK SHEET', MARGIN, 62)

        // the barcode, right-aligned; never squeezed under ~0.5 mm a module
        if (bar) {
            const w = Math.min(250, Math.max(120, bar.modules * 1.6))
            doc.addImage(bar.png, 'PNG', RIGHT - w, 40, w, 46)
            doc.setFontSize(12)
            doc.text(number, RIGHT - w / 2, 101, { align: 'center' })
        } else {
            doc.setFontSize(14)
            doc.text(number, RIGHT, 62, { align: 'right' })
            doc.setFont('helvetica', 'normal')
            doc.setFontSize(8)
            doc.setTextColor(GREY)
            doc.text('No barcode for this number — type it on the PDA', RIGHT, 76, { align: 'right' })
        }

        let y = 88
        const pair = (label, value) => {
            doc.setFont('helvetica', 'normal')
            doc.setFontSize(10)
            doc.setTextColor(GREY)
            doc.text(label, MARGIN, y)
            doc.setTextColor(DARK)
            doc.setFont('helvetica', 'bold')
            doc.text(doc.splitTextToSize(String(value || '—'), 210)[0], MARGIN + 72, y)
            y += 16
        }
        pair('Order #', number)
        // the order's custom number (text only — the barcode is the order number)
        if (String(sheet.customNumber || '').trim()) pair('Custom #', String(sheet.customNumber).trim())
        pair('Customer', sheet.customerName)
        pair('Order date', fmtDay(sheet.orderDate, sheet.orderDateRaw))
        pair('Printed', fmtNow())

        // what this sheet asks for
        y += 8
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(12)
        doc.setTextColor(DARK)
        const units = Number(totals.toPick) || 0
        doc.text(`To pick: ${units} unit${units === 1 ? '' : 's'} · ${lines.length} line${lines.length === 1 ? '' : 's'}`, MARGIN, y)
        if (Number(totals.dispatched) > 0) {
            doc.setFont('helvetica', 'normal')
            doc.setFontSize(9)
            doc.setTextColor(GREY)
            doc.text(`${totals.dispatched} of ${totals.ordered} units already dispatched`, RIGHT, y, { align: 'right' })
        }
        if (sheet.closed) {
            y += 14
            doc.setFont('helvetica', 'bold')
            doc.setFontSize(9)
            doc.setTextColor(DARK)
            doc.text('This order is CLOSED in Order Dispatch — reopen it there before picking.', MARGIN, y)
        }
        return tableHead(y + 20)
    }
    const nextHeader = () => {
        doc.addPage()
        doc.setTextColor(DARK)
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(12)
        doc.text(`PICK SHEET — ${number}`, MARGIN, 52)
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(9)
        doc.setTextColor(GREY)
        doc.text(String(sheet.customerName || ''), RIGHT, 52, { align: 'right' })
        return tableHead(72)
    }

    let y = firstHeader()

    lines.forEach((l, i) => {
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(9)
        const desc = doc.splitTextToSize(String(l.description || '—'), DESC_W).slice(0, 4)
        // the bin in bold; a location that says more than the bin ("Discontinue
        // A4-G1-L2", two bins) goes under it in small print
        const loc = String(l.location || '')
        const bin = String(l.bin || '')
        doc.setFontSize(7)
        const locNote = loc && loc.toUpperCase() !== bin ? doc.splitTextToSize(loc, LOC_W).slice(0, 2) : []
        const textH = Math.max(desc.length * 11, (bin ? 12 : 0) + locNote.length * 8, 12)
        const rowH = Math.max(26, textH + 12)
        if (y + rowH > BOTTOM) y = nextHeader()

        const top = y + 15
        doc.setTextColor(GREY)
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(8)
        doc.text(String(i + 1), COL.idx, top)

        doc.setTextColor(DARK)
        if (bin) {
            doc.setFont('helvetica', 'bold')
            doc.setFontSize(10)
            doc.text(doc.splitTextToSize(bin, LOC_W)[0], COL.loc, top)
        }
        if (locNote.length) {
            doc.setFont('helvetica', 'normal')
            doc.setFontSize(7)
            doc.setTextColor(GREY)
            doc.text(locNote, COL.loc, top + (bin ? 9 : 0))
        } else if (!bin) {
            doc.setFont('helvetica', 'normal')
            doc.setFontSize(9)
            doc.setTextColor(GREY)
            doc.text('—', COL.loc, top)
        }

        doc.setTextColor(DARK)
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(9)
        doc.text(l.sku ? doc.splitTextToSize(String(l.sku), SKU_W)[0] : '—', COL.sku, top)

        doc.setTextColor(DARK)
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(9)
        doc.text(desc, COL.desc, top, { lineHeightFactor: 1.22 })

        doc.setFontSize(9)
        doc.setTextColor(GREY)
        doc.text(String(l.ordered), COL.ordRight, top, { align: 'right' })
        doc.text(l.dispatched ? String(l.dispatched) : '—', COL.doneRight, top, { align: 'right' })
        doc.setTextColor(DARK)
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(12)
        doc.text(String(l.toPick), COL.pickRight, top + 1, { align: 'right' })

        y += rowH
        doc.setDrawColor(RULE)
        doc.setLineWidth(0.4)
        doc.line(MARGIN, y, RIGHT, y)
    })

    // after the lines: what is not listed
    const note = !lines.length
        ? 'Everything on this order has been dispatched — nothing to pick.'
        : done > 0 ? `${done} line${done === 1 ? '' : 's'} already fully dispatched — not listed.` : ''
    if (note) {
        if (y + 30 > BOTTOM) y = nextHeader()
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(9)
        doc.setTextColor(GREY)
        doc.text(note, MARGIN, y + 16)
    }

    // footer on every page
    const pages = doc.internal.getNumberOfPages()
    for (let p = 1; p <= pages; p++) {
        doc.setPage(p)
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(8)
        doc.setTextColor(GREY)
        // plain ASCII: the PDF's built-in font has no arrows
        doc.text('On the PDA: Picking page, InFlow, scan the barcode on page 1. The submitted pick is recorded as a dispatch batch.', MARGIN, PAGE_H - 36)
        doc.text(`Page ${p} of ${pages}`, RIGHT, PAGE_H - 36, { align: 'right' })
    }
    return doc
}
